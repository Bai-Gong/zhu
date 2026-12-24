#pragma once
#include <QPainter>
#include <QVariantMap>
namespace zhu {
constexpr int unit = 8;
constexpr double mm(double value) { return value * 72 / 25.4; }
struct Run {
  QString text;
  double x, y, size;
  bool bold;
  QColor ink;
};
struct Page {
  QList<Run> text;
  QList<double> lines;
  QRectF art;
  int bodyLines = 0;
  bool overflow = false;
};
struct Layout {
  QList<Page> pages;
  QSizeF size;
  double margin, grid;
  int bodyLines = 0;
  QStringList issues;
  void paint(QPainter &paint, int index, bool gridEnabled) const;
  QByteArray pdf() const;
};
QString initializeFonts();
QVariantMap parse(QByteArray json);
QVariantMap example();
Layout compose(const QVariantMap &data);
} // namespace zhu
