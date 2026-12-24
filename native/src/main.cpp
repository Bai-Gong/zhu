#include "studio.hpp"
#include <fang/application.hpp>
int main(int argc, char **argv) {
  fang::Application app(argc, argv, QStringLiteral("百工·筑"));
  try {
    zhu::initializeFonts();
    qmlRegisterType<Proof>("Baigong.Zhu", 1, 0, "Proof");
    Studio studio;
    return app.run(studio);
  } catch (const std::exception &e) {
    qCritical() << e.what();
    return 1;
  }
}
