#include "studio.hpp"
#include <QBuffer>
#include <QJsonDocument>
#include <QPdfDocument>
#include <QTemporaryDir>
#include <QTest>
class LayoutTests : public QObject {
  Q_OBJECT
  QTemporaryDir dir;
private slots:
  void initTestCase() {
    QSettings::setDefaultFormat(QSettings::IniFormat);
    QSettings::setPath(QSettings::IniFormat, QSettings::UserScope, dir.path());
    QCoreApplication::setOrganizationName("BaiGongTest");
    QVERIFY(!zhu::initializeFonts().isEmpty());
  }
  void first() {
    auto l = zhu::compose(zhu::example());
    QCOMPARE(l.pages.size(), 1);
    QVERIFY(!l.pages[0].art.isEmpty());
    QVERIFY2(l.issues.isEmpty(), qPrintable(l.issues.join(",")));
    QVERIFY(qAbs(l.size.width() - zhu::mm(148)) < .01);
    auto data = l.pdf();
    QBuffer buf(&data);
    buf.open(QIODevice::ReadOnly);
    QPdfDocument pdf;
    pdf.load(&buf);
    QCOMPARE(pdf.pageCount(), 1);
    auto text = pdf.getAllText(0).text();
    QVERIFY2(text.contains("河边的早晨"), qPrintable(text.left(100)));
  }
  void longStory() {
    auto data = zhu::example();
    data["body"] =
        QString("河边的早晨。今天天气晴朗，沿着河流漫步。").repeated(280);
    auto layout = zhu::compose(data);
    QVERIFY(layout.pages.size() > 2);
    QVERIFY(layout.issues.isEmpty());
    for (int i = 1; i < layout.pages.size(); ++i) {
      QVERIFY(layout.pages[i].art.isEmpty());
      QVERIFY(layout.pages[i].bodyLines > 0);
    }
    auto bytes = layout.pdf();
    QBuffer buf(&bytes);
    buf.open(QIODevice::ReadOnly);
    QPdfDocument pdf;
    pdf.load(&buf);
    QCOMPARE(pdf.pageCount(), layout.pages.size());
    data["body"] = QString(200, 'X');
    auto bad = zhu::compose(data);
    QVERIFY(!bad.issues.isEmpty());
    QVERIFY_THROWS_EXCEPTION(std::runtime_error, bad.pdf());
  }
  void spacingAndPunctuation() {
    auto data = zhu::example();
    data["body"] = "河A";
    data["includeRiver"] = false;
    auto latinX = [](const zhu::Layout &d) {
      for (auto &r : d.pages.first().text)
        if (r.text == "A")
          return r.x;
      return 0.;
    };
    auto wide = latinX(zhu::compose(data));
    data["autoSpacing"] = false;
    auto narrow = latinX(zhu::compose(data));
    QVERIFY(qAbs(wide - narrow - 11. / 8) < .001);
    data["body"] = QString("「河流」走到河流，下雨。").repeated(30);
    auto d = zhu::compose(data);
    QMap<double, QString> lines;
    for (const auto &r : d.pages.first().text)
      if (r.size == 11)
        lines[r.y] += r.text;
    QVERIFY(lines.size() > 2);
    for (auto line : lines) {
      QVERIFY(!line.endsWith("「") && !line.startsWith("，") &&
              !line.startsWith("」") && !line.startsWith("。"));
    }
    data["body"] = QString::fromUcs4(U"\U0010fffd");
    QVERIFY(!zhu::compose(data).issues.isEmpty());
  }
  void project() {
    auto url = QUrl::fromLocalFile(dir.filePath("版面.zhu"));
    Studio s;
    s.set("paper", "A4");
    s.set("title", "标题");
    s.save(url, false);
    s.reset(false);
    s.load(url);
    QCOMPARE(s.data()["title"], QString("标题"));
    QCOMPARE(s.data()["paper"], QString("A4"));
    s.history(false);
    QCOMPARE(s.data()["title"], QString(""));
    s.history(true);
    QCOMPARE(s.data()["title"], QString("标题"));
    auto invalid = zhu::example();
    invalid["body"] = QString(8001, 'a');
    QVERIFY_THROWS_EXCEPTION(
        std::runtime_error,
        zhu::parse(QJsonDocument::fromVariant(invalid).toJson()));
    QVERIFY_THROWS_EXCEPTION(std::runtime_error, zhu::parse("{}"));
  }
};
QTEST_MAIN(LayoutTests)
#include "layout.moc"
