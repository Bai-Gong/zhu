# 百工·筑 (Zhu)

排版设计工具，对标 Adobe InDesign。

产品分析见 [docs/产品分析.md](docs/产品分析.md)。

属于「百工」项目集群，约定参见上级目录 [AGENTS.md](../AGENTS.md)。

## 本机开发

需要 Node.js 22.12+、Rust 和 Tauri 的平台编译环境。仓库自带坊的固定 npm 包，独立检出后可直接安装。

```sh
npm ci
npm run tauri dev
npm test
npm run build
cargo check --manifest-path src-tauri/Cargo.toml --locked
```

浏览器预览使用 `npm run dev`。在属性面板编辑页眉、标题、副题和正文，可调整 A5/A4、字级、行距、页边距及排版网格。应用自动保存当前校样，也可打开或另存 `.zhu` 工程。选择「印前检查」可检查单页是否溢出，并导出带可选文字的普通 PDF。

## 文字和版面实现

应用用 WebView 测量随应用发布的宋体字形，再按可选的中英文留隙和标点避头尾规则断行。DOM 校样与 PDF 共用同一套行、字色、基线和图形坐标，因此页边距和换行以同一份排版结果为准。PDF 按毫米计算纸张尺寸并嵌入已使用的字形，保留中文的选择和检索。遇到文件内字库不覆盖的文字或内容溢出时，界面指出问题并暂停导出。

字库为 [Noto Serif SC](https://github.com/google/fonts/tree/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/notoserifsc) 的 400、700 字重静态实例，分别以 WOFF 保存，许可随源文件附带于 [OFL.txt](src/assets/OFL.txt)。

字体资源的 TrueType 字形按双字节对齐，保证 PDF 子集编码后各字形仍可正确绘制。npm 测试同时检查该条件。
