#include "studio.hpp"
#include <QJsonDocument>
#include <fang/files.hpp>
namespace {
QByteArray encode(const QVariantMap &value) {
  return QJsonDocument::fromVariant(value).toJson(QJsonDocument::Indented);
}
} // namespace
Studio::Studio() {
  connect(&autosave, &QTimer::timeout, this, &Studio::persist);
  autosave.setInterval(400);
  autosave.setSingleShot(true);
  try {
    apply(zhu::parse(settings.value("draft").toByteArray()));
  } catch (const std::exception &) {
    apply(zhu::example());
  }
}
Studio::~Studio() {
  if (autosave.isActive())
    persist();
}
void Studio::persist() {
  settings.setValue("draft", encode(draft));
  settings.sync();
  if (settings.status() != QSettings::NoError)
    emit failed("无法自动保存，请另存为筑工程");
}
void Studio::apply(QVariantMap value) {
  auto next = zhu::compose(value);
  draft = std::move(value);
  layout = std::move(next);
  current = qBound(0, current, pages() - 1);
  autosave.start();
  emit changed();
  emit moved();
}
void Studio::set(QString key, QVariant value) {
  if (!draft.contains(key) || key == "version" || draft[key] == value)
    return;
  auto copy = draft;
  copy[key] = value;
  try {
    auto next = zhu::parse(encode(copy));
    if (key == "name")
      next[key] = value.toString();
    if (next == draft)
      return;
    if (past.size() >= 100)
      past.removeFirst();
    past.append(draft);
    future.clear();
    apply(next);
  } catch (const std::exception &e) {
    emit failed(QString::fromUtf8(e.what()));
  }
}
void Studio::history(bool redo) {
  auto &from = redo ? future : past;
  if (from.isEmpty())
    return;
  (redo ? past : future).append(draft);
  apply(from.takeLast());
}
void Studio::reset(bool sample) {
  auto data = zhu::example();
  if (!sample) {
    for (auto key : {"running", "title", "subtitle", "body"})
      data[key] = "";
    data["name"] = "未命名版面";
    data["includeRiver"] = false;
  }
  past.append(draft);
  future.clear();
  current = 0;
  apply(data);
}
void Studio::jump(int p) {
  current = qBound(0, p, pages() - 1);
  emit moved();
}
void Studio::load(QUrl path) {
  try {
    auto doc = zhu::parse(fang::read(path, {"zhu"}, 10 * 1024 * 1024));
    past.append(draft);
    future.clear();
    current = 0;
    apply(doc);
  } catch (const std::exception &e) {
    emit failed(QString::fromUtf8(e.what()));
  }
}
void Studio::save(QUrl path, bool pdf) {
  try {
    fang::save(path, {pdf ? "pdf" : "zhu"},
               pdf ? layout.pdf() : encode(zhu::parse(encode(draft))));
    emit saved(path.fileName());
  } catch (const std::exception &e) {
    emit failed(QString::fromUtf8(e.what()));
  }
}
Proof::Proof() {
  connect(this, &Proof::pageChanged, this, [this] { update(); });
}
void Proof::setStudio(Studio *next) {
  if (model == next)
    return;
  if (model)
    disconnect(model, nullptr, this, nullptr);
  model = next;
  if (model)
    connect(model, &Studio::changed, this, [this] { update(); });
  emit studioChanged();
  update();
}
void Proof::paint(QPainter *p) {
  if (!model)
    return;
  const auto &proof = model->proof();
  p->scale(width() / proof.size.width() / zhu::unit,
           height() / proof.size.height() / zhu::unit);
  proof.paint(*p, index, model->data()["showGrid"].toBool());
}
