# 百工·筑 (Zhu)

排版设计工具，对标 Adobe InDesign。

产品分析见 [docs/产品分析.md](docs/产品分析.md)。

属于「百工」项目集群，约定参见上级目录 [AGENTS.md](../AGENTS.md)。

## Qt 桌面预览

[构建、使用与验证](native/README.md) · Qt Quick、QML、C++20。排版与 PDF 导出使用随附字体。字体和许可与应用一起打包。以下保留原有 Tauri 版本的说明。

## 本机开发

需要 Node.js 22.12+、Rust 和 Tauri 的平台编译环境。仓库自带坊的固定 npm 包，独立检出后可直接安装。

```sh
npm ci
npm run tauri dev
npm test
npm run build
cargo check --manifest-path src-tauri/Cargo.toml --locked
```

浏览器预览使用 `npm run dev`。在属性面板编辑页眉、标题、副题和正文，可调整 A5/A4、字级、行距、页边距及排版网格。正文按统一文本自动续排，可用画布上的上一页、下一页或底部页缩略图查看。应用自动保存当前校样，也可打开或另存 `.zhu` 工程。选择「印前检查」可查看当前页和全文的排版统计，并导出带可选文字的整份普通 PDF。

## 文字和版面实现

应用用 WebView 测量随应用发布的宋体字形，再按可选的中英文留隙和标点避头尾规则断行。首页使用预设版式，标题、副题和插画位于首页，续页重复页眉并顺序编号。DOM 校样与 PDF 共用同一套分页、行、字色、基线和图形坐标。工程文件保存文字和排版属性，保留版本 1 的格式并在打开时重新排版。PDF 按毫米计算纸张尺寸并嵌入已使用的字形，保留中文的选择和检索。遇到字库缺字，或固定区域与单个不可断开的词确实装不下时，界面报告问题并暂停导出。

字库为 [Noto Serif SC](https://github.com/google/fonts/tree/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/notoserifsc) 的 400、700 字重静态实例，分别以 WOFF 保存，许可随源文件附带于 [OFL.txt](src/assets/OFL.txt)。

字体资源的 TrueType 字形按双字节对齐，保证 PDF 子集编码后各字形仍可正确绘制。npm 测试同时检查该条件。
