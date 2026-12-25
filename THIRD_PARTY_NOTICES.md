# 第三方组件与素材说明

readbook 的代码、界面、文案、示例书与图标均为独立实现。以下是随项目分发或构建产物中使用的第三方组件与素材：

## 运行时依赖

| 组件 | 版本 | 许可 | 用途 |
| --- | --- | --- | --- |
| React / React DOM | 18.3.1 | MIT | 界面 |
| Dexie | 4.0.10 | Apache-2.0 | 浏览器 IndexedDB 封装 |
| pdf.js（pdfjs-dist） | 3.11.174 | Apache-2.0 | PDF 渲染与文字提取 |
| JSZip | 3.10.1 | MIT（双许可 MIT/GPLv3） | EPUB/CBZ/DOCX/ODT 解包与示例书生成 |
| marked | 12.0.2 | MIT | Markdown 解析 |
| Capacitor（core / android / app） | 6.x | MIT | Android 容器与返回键处理 |

## 字体

- 界面与正文衬线字体 **ReadBook Serif** 是思源宋体（Noto Serif CJK SC）的 7,633 字子集，按 unicode-range 拆成 3 个 woff2 切片，位于 `app/src/assets/fonts/`。
- 思源宋体由 Adobe 与 Google 开发，以 **SIL Open Font License 1.1** 发布（见 https://openfontlicense.org ）。子集仅包含常用汉字、ASCII 与标点，仍受同一许可约束；字体名已改为 ReadBook Serif，以免与上游混淆。

## 示例内容

- 《慢读记》《檐下》《二十四节气》《readbook 手册》为 readbook 原创示例内容（散文、绘本、设计 PDF、使用手册）。
- 《古文三篇》（陶渊明《桃花源记》、刘禹锡《陋室铭》、柳宗元《小石潭记》）为公版古文。
- 《The Gift of the Magi》（O. Henry, 1905）为公版短篇，文本取自 Project Gutenberg（#7256），仅截取正文。

## 功能参考

- 产品功能设定参考了开源项目 **ReadAware**（https://github.com/ahpxex/read-aware ，AGPL-3.0）及其公开网站描述。
- readbook 不包含 ReadAware 的代码、素材、字体或品牌标识，仅借鉴「本地优先阅读器 + 阅读记忆 + 可选 BYOK AI + 备份迁移」的功能方向，界面、文案与实现均为独立完成。readbook 自身以 MIT 许可发布。

## 开发与测试工具（不随应用分发）

Vite 5、TypeScript 5、@vitejs/plugin-react、playwright-core、@capacitor/cli、subset-font、fontkit 等仅用于开发、构建与测试阶段。
