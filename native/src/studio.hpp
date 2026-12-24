#pragma once
#include "layout.hpp"
#include <QQuickPaintedItem>
#include <QSettings>
#include <QTimer>
class Studio : public QObject {
  Q_OBJECT
  Q_PROPERTY(QVariantMap data READ data NOTIFY changed)
  Q_PROPERTY(int pages READ pages NOTIFY changed)
  Q_PROPERTY(double ratio READ ratio NOTIFY changed)
  Q_PROPERTY(int page READ page WRITE jump NOTIFY moved)
  Q_PROPERTY(int lines READ lines NOTIFY changed)
  Q_PROPERTY(int localLines READ localLines NOTIFY moved)
  Q_PROPERTY(QStringList problems READ problems NOTIFY changed)
  Q_PROPERTY(bool canUndo READ canUndo NOTIFY changed)
  Q_PROPERTY(bool canRedo READ canRedo NOTIFY changed)
  QSettings settings;
  QTimer autosave;
  QVariantMap draft;
  zhu::Layout layout;
  QList<QVariantMap> past, future;
  int current = 0;
  void apply(QVariantMap value);
  void persist();

public:
  Studio();
  ~Studio() override;
  QVariantMap data() const { return draft; }
  int pages() const { return int(layout.pages.size()); }
  int page() const { return current; }
  int lines() const { return layout.bodyLines; }
  int localLines() const { return layout.pages[current].bodyLines; }
  double ratio() const { return layout.size.width() / layout.size.height(); }
  QStringList problems() const { return layout.issues; }
  bool canUndo() const { return !past.empty(); }
  bool canRedo() const { return !future.empty(); }
  const zhu::Layout &proof() const { return layout; }
  Q_INVOKABLE void jump(int position);
  Q_INVOKABLE void set(QString field, QVariant value);
  Q_INVOKABLE void load(QUrl path);
  Q_INVOKABLE void save(QUrl path, bool pdf);
  Q_INVOKABLE void reset(bool sample);
  Q_INVOKABLE void history(bool redo);
signals:
  void changed();
  void moved();
  void failed(QString error);
  void saved(QString name);
};
class Proof : public QQuickPaintedItem {
  Q_OBJECT
  Q_PROPERTY(Studio *studio READ studio WRITE setStudio NOTIFY studioChanged)
  Q_PROPERTY(int page MEMBER index NOTIFY pageChanged)
  Studio *model = nullptr;
  int index = 0;

public:
  Proof();
  Studio *studio() const { return model; }
  void setStudio(Studio *studio);
  void paint(QPainter *p) override;
signals:
  void studioChanged();
  void pageChanged();
};
