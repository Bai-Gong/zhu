#include "layout.hpp"
#include <QBuffer>
#include <QFile>
#include <QFontDatabase>
#include <QJsonDocument>
#include <QPdfWriter>
#include <QRawFont>
#include <QTextBoundaryFinder>
#include <QtEndian>
#include <algorithm>
#include <bit>
#include <cmath>
#include <stdexcept>
namespace zhu {
namespace {
void ensure(bool test, const char *message = "筑工程数据不完整或版本不受支持") {
  if (!test)
    throw std::runtime_error(message);
}
QByteArray sfnt(QString path) {
  QFile file(path);
  ensure(file.open(QIODevice::ReadOnly), "缺少排版字库");
  auto woff = file.readAll();
  auto get = [&](int at) {
    return qFromBigEndian<quint32>(woff.constData() + at);
  };
  ensure(woff.size() >= 44 && get(0) == 0x774f4646 && get(8) == woff.size(),
         "字库文件损坏");
  int count = qFromBigEndian<quint16>(woff.constData() + 12);
  ensure(count > 0 && count < 512 && 44 + 20 * count <= woff.size() &&
         get(16) <= 64 * 1024 * 1024);
  QByteArray result(12 + 16 * count, 0);
  auto write = [&](int at, quint32 n) { qToBigEndian(n, result.data() + at); };
  unsigned power = std::bit_floor(unsigned(count));
  write(0, get(4));
  write(4, (quint32(count) << 16) + 16 * power);
  write(8, quint32((std::bit_width(power) - 1) << 16) + 16 * (count - power));
  int checkAt = 0;
  for (int i = 0; i < count; ++i) {
    int off = 44 + 20 * i, entry = 12 + 16 * i;
    auto tag = get(off), pos = get(off + 4), packed = get(off + 8),
         size = get(off + 12);
    ensure(quint64(pos) + packed <= quint64(woff.size()) && packed <= size &&
           result.size() + size <= get(16));
    auto data = woff.mid(pos, packed);
    if (packed < size)
      data = qUncompress(woff.mid(off + 12, 4) + data);
    ensure(data.size() == size);
    write(entry, tag);
    write(entry + 4, get(off + 16));
    write(entry + 8, quint32(result.size()));
    write(entry + 12, size);
    if (tag == 0x68656164 && size >= 12)
      checkAt = int(result.size()) + 8;
    result += data;
    while (result.size() % 4)
      result.append(char(0));
  }
  ensure(checkAt && result.size() == get(16));
  write(checkAt, 0);
  quint32 sum = 0;
  for (int off = 0; off < result.size(); off += 4)
    sum += qFromBigEndian<quint32>(result.constData() + off);
  write(checkAt, 0xb1b0afba - sum);
  return result;
}
QFont font(double size, bool bold) {
  QFont f(initializeFonts());
  f.setBold(bold);
  f.setPixelSize(qRound(size * unit));
  f.setStyleStrategy(QFont::NoFontMerging);
  f.setHintingPreference(QFont::PreferNoHinting);
  return f;
}
const QColor ink("#192c29"), green("#23604d"), accent("#986022");
const QString opening = "“‘（《「『【〔〈〖〘〚([{";
const QString closing = "”’），。！？；：、》」』】〕〉〗〙〛％…—)]},.!?:;%";
bool latin(QChar c) { return c.script() == QChar::Script_Latin || c.isDigit(); }
bool cjk(QChar c) {
  auto s = c.script();
  return s == QChar::Script_Han || s == QChar::Script_Hiragana ||
         s == QChar::Script_Katakana || s == QChar::Script_Bopomofo;
}
struct Line {
  QList<Run> runs;
  double width = 0;
  int paragraph = 0;
};
QList<Line> lines(QString text, double width, double size, bool bold,
                  QColor color, bool spacing, bool emphasis) {
  QList<Line> result;
  if (text.isEmpty())
    return result;
  QFontMetricsF metrics(font(size, bold));
  int paragraph = 0;
  for (auto content : text.replace("\r\n", "\n")
                          .replace('\r', '\n')
                          .replace('\t', ' ')
                          .split('\n')) {
    QStringList atoms;
    QTextBoundaryFinder finder(QTextBoundaryFinder::Grapheme, content);
    int start = 0;
    for (int end = finder.toNextBoundary(); end >= 0;
         end = finder.toNextBoundary()) {
      auto part = content.mid(start, end - start);
      start = end;
      int prev = int(atoms.size()) - 1;
      while (prev >= 0 && atoms[prev] == " ")
        --prev;
      if (part != " " && prev >= 0) {
        auto last = atoms[prev].back();
        if (opening.contains(last) || closing.contains(part.front()) ||
            (prev == atoms.size() - 1 && latin(part.front()) &&
             (latin(last) || QString("-’/").contains(last)))) {
          while (atoms.size() > prev + 1)
            atoms[prev] += atoms.takeLast();
          atoms[prev] += part;
          continue;
        }
      }
      atoms << part;
    }
    Line line;
    QString spaces;
    QChar previous;
    auto seal = [&] {
      line.paragraph = paragraph;
      result.append(line);
      line = {};
      spaces.clear();
      previous = QChar();
    };
    auto gap = [&](QChar a, QChar b) {
      return spacing && ((latin(a) && cjk(b)) || (latin(b) && cjk(a)))
                 ? size / 8
                 : 0.;
    };
    for (auto &atom : atoms) {
      if (atom == " ") {
        if (line.width > 0)
          spaces += atom;
        continue;
      }
      double before = spaces.isEmpty()
                          ? gap(previous, atom.front())
                          : metrics.horizontalAdvance(spaces) / unit;
      QList<Run> pieces;
      double w = 0;
      for (int i = 0; i < atom.size();) {
        int end = i + 1;
        bool highlight = emphasis && latin(atom[i]);
        while (end < atom.size() &&
               highlight == (emphasis && latin(atom[end])) &&
               !gap(atom[end - 1], atom[end]))
          ++end;
        if (i)
          w += gap(atom[i - 1], atom[i]);
        auto piece = atom.mid(i, end - i);
        pieces.append({piece, w, 0, size, bold, highlight ? green : color});
        w += metrics.horizontalAdvance(piece) / unit;
        i = end;
      }
      if (line.width > 0 && line.width + before + w > width) {
        seal();
        before = 0;
      }
      if (!spaces.isEmpty())
        line.runs.append({spaces, line.width, 0, size, bold, color});
      for (auto &piece : pieces) {
        piece.x += line.width + before;
        line.runs.append(piece);
      }
      line.width += before + w;
      previous = atom.back();
      spaces.clear();
    }
    seal();
    ++paragraph;
  }
  return result;
}
int cut(const QList<Line> &body, int start, int capacity) {
  int end = qMin(start + capacity, int(body.size()));
  if (capacity < 2 || end == body.size() ||
      body[end - 1].paragraph != body[end].paragraph)
    return end;
  int last = end - 1;
  while (last > start && body[last - 1].paragraph == body[end].paragraph)
    --last;
  bool orphan =
      end + 1 == body.size() || body[end + 1].paragraph != body[end].paragraph;
  if (last > start && (end - last == 1 || (orphan && end - last == 2)))
    return last;
  return orphan && end - last > 2 ? end - 1 : end;
}
void river(QPainter &p, QRectF box) {
  p.save();
  p.translate(box.topLeft() * unit);
  p.scale(box.width() * unit, box.height() * unit);
  p.setPen(Qt::NoPen);
  p.fillRect(QRectF(0, 0, 1, 1), QColor("#c9d8cb"));
  p.setBrush(QColor("#eabf78"));
  p.drawEllipse(QPointF(.745, .235), .07, .07 * box.width() / box.height());
  p.setBrush(QColor("#96b29e"));
  p.drawPolygon(QPolygonF{{0, .46},
                          {.13, .28},
                          {.25, .31},
                          {.41, .56},
                          {.55, .40},
                          {.70, .44},
                          {.85, .56},
                          {1, .31},
                          {1, 1},
                          {0, 1}});
  p.setBrush(QColor("#729382"));
  p.drawPolygon(QPolygonF{{0, .63},
                          {.12, .54},
                          {.28, .50},
                          {.43, .64},
                          {.59, .58},
                          {.75, .63},
                          {.86, .55},
                          {1, .49},
                          {1, 1},
                          {0, 1}});
  p.setBrush(QColor("#527c6f"));
  p.drawPolygon(QPolygonF{{0, .87},
                          {.14, .74},
                          {.31, .67},
                          {.45, .68},
                          {.58, .74},
                          {.71, .70},
                          {.85, .61},
                          {1, .58},
                          {1, 1},
                          {0, 1}});
  p.setBrush(QColor("#355d53"));
  p.drawPolygon(QPolygonF{{0, .91},
                          {.14, .84},
                          {.31, .75},
                          {.50, .79},
                          {.61, .86},
                          {.79, .84},
                          {1, .64},
                          {1, 1},
                          {0, 1}});
  p.setBrush(QColor("#244941"));
  p.drawPolygon(QPolygonF{{0, .97},
                          {.20, .88},
                          {.33, .86},
                          {.48, .93},
                          {.61, .91},
                          {.72, .97},
                          {1, .83},
                          {1, 1},
                          {0, 1}});
  p.setPen(QPen(QColor("#dfe9d9"), .002));
  p.drawLine(QPointF(.09, .80), QPointF(.09 + .14, .80));
  p.drawLine(QPointF(.20, .82), QPointF(.20 + .09, .82));
  p.drawLine(QPointF(.27, .72), QPointF(.27 + .18, .72));
  p.drawLine(QPointF(.54, .83), QPointF(.54 + .14, .83));
  p.drawLine(QPointF(.66, .77), QPointF(.66 + .13, .77));
  p.drawLine(QPointF(.74, .69), QPointF(.74 + .15, .69));
  p.drawLine(QPointF(.85, .66), QPointF(.85 + .08, .66));
  p.restore();
}
} // namespace
QString initializeFonts() {
  static auto family = [] {
    QString name;
    for (auto weight : {"Regular", "Bold"}) {
      auto data = sfnt(QString(":/fonts/ZhuSerif-%1.woff").arg(weight));
      int id = QFontDatabase::addApplicationFontFromData(data);
      ensure(id >= 0, "无法注册筑的宋体字库");
      name = QFontDatabase::applicationFontFamilies(id).value(0);
    }
    ensure(!name.isEmpty(), "字库缺少字体名称");
    return name;
  }();
  return family;
}
QVariantMap example() {
  return {{"version", 1},
          {"name", "沿河散步手册"},
          {"running", "沿河散步手册"},
          {"title", "河边的早晨"},
          {"subtitle", "MORNINGS AT THE WATER"},
          {"body", "沿着石阶下去，河水比街道先亮起来。在North "
                   "Bank的老码头，第一班渡船从对岸出发，船尾的波纹慢慢把天空分"
                   "成两半。\n\n从东门前往水闸，步行约45分钟。请留意「坡道与河"
                   "岸之间」的低栏杆，雨后经过时尽量走内侧。"},
          {"paper", "A5"},
          {"marginMm", 12.},
          {"sizePt", 11.},
          {"leading", 1.65},
          {"gridMm", 5.},
          {"autoSpacing", true},
          {"emphasizeLatin", true},
          {"includeRiver", true},
          {"showGrid", false}};
}
QVariantMap parse(QByteArray json) {
  auto data = QJsonDocument::fromJson(json).toVariant().toMap();
  ensure(data.value("version").toDouble() == 1 &&
         data.value("version").typeId() != QMetaType::Bool &&
         data.value("version").typeId() != QMetaType::QString);
  auto out = example();
  for (auto key : {"name", "running", "title", "subtitle", "body"}) {
    ensure(data.value(key).typeId() == QMetaType::QString);
    auto value = data[key].toString();
    int limit = QString(key) == "name"   ? 64
                : QString(key) == "body" ? 8000
                                         : 200;
    ensure(value.size() <= limit, "文字超过当前支持的长度");
    out[key] = value;
  }
  auto name = out["name"].toString().trimmed();
  out["name"] = name.isEmpty() ? "未命名版面" : name;
  out["paper"] = data.value("paper") == "A4" ? "A4" : "A5";
  for (auto key : {"autoSpacing", "emphasizeLatin", "includeRiver", "showGrid"})
    if (data.value(key).typeId() == QMetaType::Bool)
      out[key] = data[key];
  auto number = [&](QString key, double lo, double hi) {
    auto n = data.value(key);
    if (n.typeId() == QMetaType::LongLong || n.typeId() == QMetaType::Double ||
        n.typeId() == QMetaType::Int)
      out[key] = qBound(lo, n.toDouble(), hi);
  };
  number("marginMm", 8, 28);
  number("sizePt", 8, 24);
  number("leading", 1.1, 2.5);
  number("gridMm", 2, 15);
  return out;
}
Layout compose(const QVariantMap &data) {
  Layout layout;
  bool a4 = data["paper"] == "A4";
  double w = mm(a4 ? 210 : 148), h = mm(a4 ? 297 : 210),
         m = mm(data["marginMm"].toDouble()), width = w - 2 * m;
  layout.size = {w, h};
  layout.margin = m;
  layout.grid = mm(data["gridMm"].toDouble());
  double size = data["sizePt"].toDouble(), leading = data["leading"].toDouble(),
         floor = h - m - mm(9);
  bool spacing = data["autoSpacing"].toBool();
  auto body = lines(data["body"].toString(), width, size, false, ink, spacing,
                    data["emphasizeLatin"].toBool());
  while (!body.empty() && body.last().runs.empty())
    body.removeLast();
  auto metrics = [&](double size, bool bold) {
    return QFontMetricsF(font(size, bold));
  };
  double art = qMin(mm(63), width * .49);
  int cursor = 0;
  do {
    bool first = layout.pages.empty();
    Page page;
    double y = m;
    auto write = [&](const QList<Line> &lines, int start, int end, double pt,
                     bool bold, double multiplier) {
      auto f = metrics(pt, bold);
      for (int i = start; i < end; ++i) {
        auto &line = lines[i];
        if (!line.runs.empty() &&
            (y + f.height() / unit > floor + .1 || line.width > width + .1))
          page.overflow = true;
        for (auto run : line.runs) {
          run.x += m;
          run.y = y + f.ascent() / unit;
          page.text.append(run);
        }
        y += pt * multiplier;
      }
    };
    auto title = [&](QString value, double pt, bool bold, QColor color,
                     double multiplier) {
      auto rows = lines(value, width, pt, bold, color, spacing, false);
      write(rows, 0, int(rows.size()), pt, bold, multiplier);
    };
    title(data["running"].toString(), 8, true, green, 1.5);
    page.lines << y + mm(2);
    y += mm(9);
    if (first) {
      title(data["title"].toString(), size * 2.35, true, ink, 1.24);
      if (!data["title"].toString().isEmpty())
        y += mm(1);
      title(data["subtitle"].toString().toUpper(), 9, true, accent, 1.35);
      page.lines << y + mm(3);
      y += mm(11);
    }
    bool illustrated = first && data["includeRiver"].toBool();
    double room =
        floor - y + .001 -
        (illustrated ? mm(10) + art + metrics(8, false).height() / unit
                     : metrics(size, false).height() / unit);
    int capacity =
        int(std::floor(room / (size * leading))) + (illustrated ? 0 : 1);
    if (!first)
      while (cursor < body.size() && body[cursor].runs.empty())
        ++cursor;
    if (!first && capacity <= 0 && cursor < body.size()) {
      page.overflow = true;
      cursor = int(body.size());
    }
    int end = cut(body, cursor, qMax(0, capacity)), visible = end;
    while (visible > cursor && body[visible - 1].runs.empty())
      --visible;
    for (int i = cursor; i < visible; ++i)
      if (!body[i].runs.isEmpty())
        ++page.bodyLines;
    write(body, cursor, visible, size, false, leading);
    cursor = end;
    if (illustrated) {
      y += mm(6);
      page.art = {m, y, width, art};
      y += art + mm(4);
      title("图 1　清晨的河湾与旧水闸", 8, false, green, 1.4);
    }
    page.lines << h - m - mm(4);
    auto number =
        QString::number(layout.pages.size() + 1).rightJustified(2, '0');
    page.text.append(
        {number, w - m - metrics(8, false).horizontalAdvance(number) / unit,
         h - m + mm(1), 8, false, green});
    if (page.overflow)
      layout.issues << "第 " + QString::number(layout.pages.size() + 1) +
                           " 页超出版心";
    layout.bodyLines += page.bodyLines;
    layout.pages.append(std::move(page));
  } while (cursor < body.size());
  QRawFont regular = QRawFont::fromFont(font(11, false)),
           bold = QRawFont::fromFont(font(11, true));
  QSet<char32_t> missing;
  for (auto &page : layout.pages)
    for (auto &run : page.text)
      for (auto ch : run.text.toUcs4())
        if (!(run.bold ? bold : regular).supportsCharacter(ch))
          missing.insert(ch);
  if (!missing.empty())
    layout.issues << "字库缺字 " + QString::number(missing.size()) +
                         " 个，首个 U+" +
                         QString::number(*missing.begin(), 16).toUpper();
  return layout;
}
void Layout::paint(QPainter &p, int index, bool gridEnabled) const {
  if (index < 0 || index >= pages.size())
    return;
  p.save();
  p.setRenderHint(QPainter::Antialiasing);
  p.fillRect(QRectF({}, size * unit), QColor("#fbf7eb"));
  const auto &page = pages[index];
  if (gridEnabled) {
    p.setPen(QPen(QColor("#3379998a"), .25 * unit));
    for (double x = margin; x < size.width() - margin; x += grid)
      p.drawLine(QPointF(x, margin) * unit,
                 QPointF(x, size.height() - margin) * unit);
    for (double y = margin; y < size.height() - margin; y += grid)
      p.drawLine(QPointF(margin, y) * unit,
                 QPointF(size.width() - margin, y) * unit);
  }
  p.setPen(QPen(QColor("#79998a"), .5 * unit));
  for (auto y : page.lines)
    p.drawLine(QPointF(margin, y) * unit,
               QPointF(size.width() - margin, y) * unit);
  if (!page.art.isEmpty())
    river(p, page.art);
  for (auto &run : page.text) {
    p.setPen(run.ink);
    p.setFont(font(run.size, run.bold));
    p.drawText(QPointF(run.x, run.y) * unit, run.text);
  }
  p.restore();
}
QByteArray Layout::pdf() const {
  ensure(issues.empty(), "印前检查存在问题，请调整版面后导出");
  QByteArray bytes;
  QBuffer buf(&bytes);
  buf.open(QIODevice::WriteOnly);
  {
    QPdfWriter writer(&buf);
    writer.setCreator("百工·筑");
    writer.setResolution(72 * unit);
    writer.setPageSize(
        QPageSize(size, QPageSize::Point, {}, QPageSize::ExactMatch));
    writer.setPageMargins({}, QPageLayout::Point);
    QPainter painter(&writer);
    ensure(painter.isActive(), "PDF 创建失败");
    for (int i = 0; i < pages.size(); ++i) {
      if (i)
        ensure(writer.newPage(), "PDF 分页失败");
      paint(painter, i, false);
    }
    ensure(painter.end(), "PDF 写入失败");
  }
  ensure(!bytes.isEmpty() && bytes.size() <= 10 * 1024 * 1024,
         "输出文件为空或超过 10 MiB");
  return bytes;
}
} // namespace zhu
