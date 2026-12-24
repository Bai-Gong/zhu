# 百工·筑原生预览

使用 Qt 6.10 Quick、QuickControls2，测试依赖 Qt Test、Pdf。先安装坊的 0.1.0 CMake 包，设置 CMAKE_PREFIX_PATH 指向两者的安装前缀。

```sh
cmake -S native -B build-native -DCMAKE_BUILD_TYPE=Release
cmake --build build-native
ctest --test-dir build-native --output-on-failure
cmake --install build-native --prefix "$HOME/BaiGongPreview"
```

支持版本 1 的 .zhu 工程、稿件编辑、A4/A5、行距、字级、页边距、版面网格、自动分页、校样缩放和印前检查。预览和 PDF 共用同一组文字、基线和矢量插图。排版使用原工程附带的两份 WOFF 字库，随包嵌入 src/assets/OFL.txt。两版使用的字形测量引擎不同，换行位置可能有差异。自动保存的草稿使用独立的原生应用设置，跨版本使用另存的 .zhu 文件。

字号或页边距导致内容溢出、字库缺字时，先修正印前提示再导出。预览网格和标尺不进入 PDF。建议用原工程的副本对照检查后再切换工作流。
