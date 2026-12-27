# readbook

> 读进去，记得住。

readbook 是一个**本地优先**的电子阅读器：九种常见电子书格式、极简封面墙首页、笔记汇总、阅读器内可同时停靠的**目录（左）与伴读（右）侧栏**、逐句阅读、划线批注与书签、只依据你书架上原文回答的「伴读 / 阅读记忆」、可选的 BYOK AI 助手，以及不依赖账号的备份与迁移。**0.4.0** 起阅读器默认**上下滑动**连续阅读、可在 Aa 中切换左右翻页；「目录」开关移到顶栏左侧，带大纲的 PDF 目录直接列出**章节标题**；并移除阅读统计。**0.4.1** 起取消单独的详情页：**点封面直接进入阅读器**，长按封面（桌面可右键，或点阅读器顶部的书名）打开「书籍信息」管理阅读状态、评分、标签、书名/作者/简介与移出书架；顶栏返回与目录按钮拉开距离、书名居中；PDF / CBZ 支持**缩放与平移**（100%–300%，并修复放大/打开目录时的画布并发渲染报错）；首页顶栏只保留搜索、导入与「我的」，备份、补回示例书、关于与**布局诊断**统一收进「我的」页（0.3.x 的整站无左侧栏顶栏式与旧 WebView 封面宽度兼容修复继续保留）。**0.4.2** 给 PDF 叠上一层可划选的文字层：可以直接划选、四色划线、写笔记，批注在各处以「第 N 页」标注；同时修复双指捏合（PDF 画面缩放，文字书则捏合调字号）。

产品思路参考了开源阅读器 [ReadAware](https://github.com/ahpxex/read-aware)（AGPL-3.0）的功能设定；**readbook 的代码、界面、文案、示例书与图标均为独立实现**，不包含其代码、素材或品牌标识。

## 直接下载

- **GitHub Release（推荐）**：<https://github.com/1suien/readbook/releases/tag/v0.4.2> — 打开后在 **Assets** 里点 `readbook-0.4.2-debug.apk` 即可下载
- **Release 附件直链**：<https://github.com/1suien/readbook/releases/download/v0.4.2/readbook-0.4.2-debug.apk>
- **仓库内 APK 直链**：<https://github.com/1suien/readbook/raw/main/readbook-0.4.2-debug.apk>
- **本机预览（同一环境）**：<http://127.0.0.1:4173/>（Web 版，与 APK 同一套前端代码）
- 仓库首页：<https://github.com/1suien/readbook>（根目录可见 APK 文件；也可 Code → Download ZIP 下载整包）

- Android APK：[`readbook-0.4.2-debug.apk`](readbook-0.4.2-debug.apk)（约 11 MB，`com.readbook.reader`，版本 0.4.2）
- 截图：[`docs/screenshots/`](docs/screenshots/) · 图集：[`docs/GALLERY.md`](docs/GALLERY.md)
- 技术栈：React 18 + TypeScript + Vite 5 + Dexie(IndexedDB) + pdf.js 3.11 + JSZip + marked；Android 壳为 Capacitor 6（Core + App 插件）
- 许可：[MIT](LICENSE)（代码）· [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)（组件、字体与示例内容）
- GitHub 仓库：<https://github.com/1suien/readbook>

---

## 目录

- [功能一览](#功能一览)
- [界面精选](#界面精选)
- [交付物与安装](#交付物与安装)
- [从源码运行](#从源码运行)
- [测试与验证](#测试与验证)
- [项目结构](#项目结构)
- [数据与隐私](#数据与隐私)
- [设计说明](#设计说明)
- [与 ReadAware 的关系](#与-readaware-的关系)
- [已知限制](#已知限制)
- [示例内容与许可](#示例内容与许可)

---

## 功能一览

### 首页、书架与导入

- **首页**：顶栏是「书架 / 笔记 / 伴读」三个文字标签，右侧一排小图标依次为搜索、导入（＋）和「我的」（设置）；下方是**纯封面墙**（只陈列封面，按最近阅读顺序排开，阅读进度以封面底部一条细线表示；书名、作者与状态保留给读屏与无障碍标签）。**点封面直接进入阅读器**（0.4.1 起不再有单独的详情页）；**长按封面**（桌面可右键，或点阅读器顶部的书名）打开「书籍信息」面板——阅读状态、评分、标签、书名/作者/简介、移出书架都在这里，面板里也保留该书的划线与书签列表。搜索以轻量抽屉从顶栏下方展开，点开即用、不占常驻空间。宽屏（≥960px）时整站为**全幅顶栏布局**：没有左侧导航栏，文字标签居中、图标工具栏靠右、内容铺满居中；「笔记」「伴读」页同样以顶部标签切换，顶栏右侧的“我的”小图标可直达对应页面；手机端保留底部导航。
- 九种格式：**TXT / Markdown / HTML / EPUB / FB2 / DOCX / ODT / PDF / CBZ**，支持一次选择多个文件导入（Android 走系统文件选择器；自动识别编码、从 EPUB/FB2/HTML/DOCX/ODT 中提取书名、作者、简介与目录）。
- 首次启动自动放入 6 本示例读本（见下文），可直接体验；可在「我的」里一键补回示例读本。
- 「我的」页集中了阅读偏好、AI 助手、数据与备份、布局诊断与关于 readbook；首页不再有“更多/设置”菜单。
- 首页搜索（书名/作者/标签）；封面固定按最近阅读顺序陈列（0.3.1 起按反馈移除筛选与排序入口，搜索仍在顶栏保留）。
- **重复导入不覆盖批注与进度**：书籍编号由内容哈希得出，重新导入同一文件会自动接回划线、书签、进度与阅读时长；如果这本书已经在书架上，会明确提示“已经在书架上了”，不会重复占位。
- **导入反馈更清楚**：导入结束后搜索框自动清空并收起，新书直接出现在封面上；较大的 PDF 会显示“正在整理正文… 第 x / y 页”的逐页进度（每 3 页让出主线程刷新界面），不会看起来像卡死。
- 不支持的格式（如 MOBI/AZW3/CBR 等）会在导入结果里明确说明，不影响其它文件。

### 笔记页

- 首页「笔记」标签（或底部导航「笔记」）把**所有书里的划线、批注与书签**聚在同一页：按书分组、按类型筛选（全部 / 划线 / 笔记 / 书签）、按关键词搜索；点一条就回到书里那一页；空态给出引导。宽屏下与首页同用顶栏式布局（无左侧栏，标签居中，右侧“我的”入口）。
- 每本书的「书籍信息」面板里仍保留该书自己的划线/书签列表，可与笔记页互补。

### 阅读

- **默认上下滑动**：重排格式（TXT/MD/HTML/EPUB/FB2/DOCX/ODT）单栏连续滚动，章节自动接续，进度按「章名 + 百分比」显示，底栏显示「第 x / y 章」。在「Aa」里可切到**左右翻页**：按章 CSS 分栏分页，点击两侧翻页（桌面也可用方向键、PageUp/PageDown、空格、滚轮与鼠标拖拽，移动端支持左右滑动）；切换方式时会沿用当前阅读位置，不跳回开头。
- **目录与伴读侧栏**（对齐参考视频的平板布局）：顶栏**左侧**（返回键旁）是「目录」按钮，右侧是「伴读」按钮，各自打开一块侧栏——**目录在左、伴读在右**。手机上它们是从两侧滑出的抽屉（一次开一个，点外部或关闭按钮收起）；平板与桌面宽屏（≥1024px）两块侧栏可以**同时停靠**在正文左右两侧，正文自动收窄居中、阅读位置保持在原处——一边看目录定位，一边就书提问、看笔记。目录里点章节即可跳转；**带书签大纲的 PDF 会按章节标题列出目录**（带页码、当前项高亮），可一键切到「按页码」；没有大纲的 PDF 与 CBZ 仍列出页码。伴读可就当前这本书直接提问，回答的出处点击后同样跳到书中或那一页并保持侧栏展开。
- 阅读设置（Aa）：**四种主题**（纸白 / 护眼 / 夜墨 / 羊皮）、**翻页方式（上下滑动 / 左右翻页）**、字体（宋体 / 黑体 / 系统默认）、字号 15–23、行距三档、页边距三档，全部记住；内置 **ReadBook Serif**（思源宋体子集）保证排版一致，英文书自动关闭两端对齐并启用连字符。PDF / CBZ 的 Aa 中也提供主题与翻页方式。
- **逐句聚焦**（仅左右翻页时可用）：压暗当前句以外的内容，提供「上一句 / 下一句」，轻点两侧同样移动；聚焦句不在当前页时自动翻页，读完本章自动进入下一章。上下滑动时使用滚动阅读，底栏不显示逐句聚焦，Aa 里有对应说明。
- 顶栏从左到右：返回与**目录**（两者间留出间距，减少误触）、**居中**的书名/章名与进度（点书名可打开「书籍信息」）、伴读 / 全文搜索 / Aa；**全文搜索**最多 80 条结果，带上下文，点击跳回原文位置。
- 书签：一键给当前页（或当前章节）加书签，在「批注与书签」里回看、跳转、删除；上下滑动模式下同一章内已有书签时会提示，避免重复添加。
- PDF 与 CBZ 为**整页阅读**，同样支持**上下滑动**（连续竖向滚动、滚动时页码跟随、目录/搜索/书签/出处跳转可用）与**左右翻页**（点击两侧 / 方向键 / 滚轮 / 滑动翻页）：PDF 会提取每页文字用于**书内搜索与伴读 / 阅读记忆**，顶栏有目录、伴读、搜索与 Aa；CBZ 顶栏有目录、伴读与 Aa（纯图片无正文可检索，伴读会提示暂无原文）；两种整页格式都不支持划线与逐句聚焦。
- 阅读计时：阅读器打开期间按 10 秒节拍累计时长与翻页数，隐藏页面与退出时也会结算（用于「书籍信息」展示阅读时长与兼容旧备份）；进度实时保存，刷新/重开自动回到上次位置。
- **缩放与平移（PDF / CBZ，0.4.1）**：双指捏合、双击页面，或底部缩放条上的 − / ＋ 在 100%–300% 间调整，桌面也可 Ctrl + 滚轮；放大后可拖动平移，点「1:1」恢复；放大状态下点击页面只收起工具栏，不会误翻页；打开目录、搜索、书签跳转保持当前缩放。画布渲染带取消与旧任务丢弃，连续缩放/打开侧栏触发重排时不再出现“Cannot use the same canvas during multiple render() operations.”报错。
- **PDF 划选文字、划线、写笔记（0.4.2）**：PDF 页面上叠加了与版面一一对应的文字层（不是给整页截图加 OCR）。长按或拖选文字（桌面用鼠标拖选）会出现与文字书一致的四色划线点与「写笔记」；选中文字即时高亮，保存后高亮精确覆盖所选文字，并记入「批注与书签」与首页「笔记」（PDF 批注标题显示「第 N 页」），点条目跳回对应页，可补写/编辑/删除；点已有高亮同样可编辑或补写笔记。文字书在正文上**双指捏合**可直接调整字号（15–23）；PDF/CBZ 的双指捏合缩放 100%–300%（已在 0.4.2 修复进入阅读器时监听未挂载的问题）。

### 划线、批注与书签

- 长按或拖选文字弹出工具条：**4 种颜色**（琥珀 / 苔绿 / 湖蓝 / 胭脂）立刻划线，或「写笔记」先划线下笔；已有划线可随后点开补写/修改笔记与换色，也可以删除。
- 划线按「章内字符偏移」锚定，字号、字体、主题、窗口尺寸变化后仍会落在原句上（重新分页不影响位置）。
- 批注与书签抽屉：按当前书汇总，点击跳回原文；「给当前页加书签」后自动切到书签页。
- 「书籍信息」面板展示划线与书签列表，可直接编辑/删除。

### 伴读 / 阅读记忆

- 界面中叫「伴读」：首页标签、底部导航与阅读器侧栏都指向同一套阅读记忆能力；在阅读器里打开伴读时自动限定为当前这本书，与「伴读」页的单书范围共享对话。
- 对每本有文字的书籍**切块建立本机检索索引**（BM25，中英分词），划线与笔记也会进入检索。
- 提问只依据「当前范围」（全部书架或某一本书）里的原文与划线作答，答案下方附**出处卡片**，点击直接跳到书中那一段或 PDF 那一页。
- 默认 **「本机摘录」模式**：完全离线，只从原文中挑句子并列出引用，不编造书里没有的内容。
- 可选 **AI 回答**：填入任意 OpenAI 兼容接口（地址/模型/密钥，内置 OpenAI、DeepSeek、通义千问、本机 Ollama 预设），检索到的片段作为上下文交给模型，要求标注 `[1][2]` 出处；流式显示、逐条对应出处卡片；接口不可用时自动降级为本机摘录并说明原因。
- 对话按范围分别保存（全部书架 / 每本书），可清空；刷新后保留。

### 备份、迁移与隐私

- **备份口令**：`RB1:` 开头的文本，适合复制到聊天窗口/备忘录保存；不含封面，仅含文字记录（书目信息、划线、书签、进度、记忆对话）。
- **完整备份文件**：`.readbook.json`，可包含封面；导出时会弹出备份内容，可「下载文件」或「复制备份文本」——手机上若 WebView 不支持直接下载，复制文本同样能在「恢复备份」中粘贴识别。
- **恢复**：粘贴备份口令/JSON 文本，或选择 `.readbook.json` 文件；先校验并预览（书目、划线/笔记、书签、对话、是否含封面），再选择**合并恢复**或**覆盖恢复**。恢复后重新导入同一本书的文件，即可按内容哈希接回全部痕迹。
- 备份中**不含书籍正文、PDF/CBZ 原始文件与 AI 密钥**。
- 清空全部本机数据需二次确认；清空后示例读本会自动补回。
- **无账号、无广告、无埋点**；应用不主动联网，只有在你主动开启「用 AI 组织回答」并提问时，才会访问你填写的接口。

### 适配

- 手机 390×844 优先设计（底部标签栏：书架 / 笔记 / 伴读 / 我的；顶栏文字标签为书架 / 笔记 / 伴读）；桌面 ≥960px 时整站为**全幅顶栏式**（无左侧导航栏、标签居中、图标靠右、内容居中铺满）：首页、笔记、伴读、我的均如此；阅读器全屏沉浸、无导航栏，默认上下滑动（可在 Aa 切左右翻页）；阅读器 ≥1024px 时**目录停靠左侧、伴读停靠右侧**，两块可同时打开，正文并排收窄居中。
- Android 实体返回键：先关弹层/清选区 → 记忆单书回全部 → 阅读器回书架 → 其它页回书架 → 书架退到后台（`@capacitor/app`）。
- 允许明文 HTTP（`usesCleartextTraffic`），以便连接局域网内的 Ollama 等本机 AI 服务；不申请额外运行时权限（清单中只有 `INTERNET`，以及 AndroidX 自动加入的应用私有权限 `com.readbook.reader.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`）。

---

## 界面精选

> 全部截图由 Playwright 在真实构建产物上拍摄；完整 30 张见 [docs/GALLERY.md](docs/GALLERY.md)。
> 说明：**AI 回答截图使用本地模拟的 OpenAI 兼容 SSE 接口**（未连接真实模型）；**PDF 标题目录截图**（`14b-reader-pdf-outline.png`）与放大 150% 的 `14c-reader-pdf-zoom.png` 中，标题目录用测试夹具《带目录.pdf》临时导入，缩放截图、划选/笔记/批注截图（14c–14f）均用示例 PDF《二十四节气》；没有演示统计数据（阅读统计已在 0.4.0 移除）。

| 首页 · 纯封面墙（3 个入口） | 书籍信息（长按封面） | 笔记 · 所有书的痕迹 | 阅读 · 上下滑动（默认） |
| --- | --- | --- | --- |
| ![首页](docs/screenshots/01-library.png) | ![书籍信息](docs/screenshots/02-info-sheet.png) | ![笔记页](docs/screenshots/01b-notes.png) | ![上下滑动](docs/screenshots/03-reader.png) |

| 阅读 · 左右翻页 | 目录侧栏（手机抽屉） | 伴读侧栏 | 批注与书签 |
| --- | --- | --- | --- |
| ![左右翻页](docs/screenshots/03b-reader-horizontal.png) | ![目录侧栏](docs/screenshots/04-reader-toc.png) | ![伴读侧栏](docs/screenshots/04b-reader-companion.png) | ![批注与书签](docs/screenshots/07-reader-marks.png) |

| 逐句聚焦（夜墨） | 阅读设置（含翻页方式） | 伴读 · 本机摘录 | 伴读 · AI 回答 |
| --- | --- | --- | --- |
| ![逐句聚焦](docs/screenshots/06-reader-focus.png) | ![阅读设置](docs/screenshots/05-reader-aa.png) | ![本机摘录](docs/screenshots/08-memory-offline.png) | ![AI 回答](docs/screenshots/09-memory-ai.png) |

| 备份口令 | 返回书架（进度保留） | PDF · 上下滑动 | PDF · 标题目录（测试夹具） |
| --- | --- | --- | --- |
| ![备份口令](docs/screenshots/13-backup-code.png) | ![返回书架](docs/screenshots/13b-shelf-after.png) | ![PDF 上下滑动](docs/screenshots/14-reader-pdf.png) | ![PDF 标题目录](docs/screenshots/14b-reader-pdf-outline.png) |

| PDF · 放大 150% | CBZ · 檐下 | EPUB · The Gift of the Magi |
| --- | --- | --- |
| ![PDF 缩放](docs/screenshots/14c-reader-pdf-zoom.png) | ![CBZ](docs/screenshots/15-reader-cbz.png) | ![EPUB](docs/screenshots/16-reader-epub.png) |

| PDF · 划选文字 | PDF · 写笔记 | PDF · 批注（第 1 页） |
| --- | --- | --- |
| ![PDF 划选](docs/screenshots/14d-reader-pdf-select.png) | ![PDF 写笔记](docs/screenshots/14e-reader-pdf-note.png) | ![PDF 批注](docs/screenshots/14f-reader-pdf-marks.png) |

| 桌面端 · 全幅顶栏首页 | 桌面端 · 阅读器（目录停靠左缘） | 桌面端 · 目录与伴读同时停靠 |
| --- | --- | --- |
| ![桌面端首页](docs/screenshots/17-desktop-library.png) | ![桌面端目录](docs/screenshots/18-desktop-reader.png) | ![桌面端双栏](docs/screenshots/19-desktop-reader-ai.png) |

| 桌面端 · 伴读页 | 桌面端 · 笔记页 |
| --- | --- |
| ![桌面端伴读](docs/screenshots/20-desktop-memory.png) | ![桌面端笔记](docs/screenshots/21-desktop-notes.png) |

---

## 交付物与安装

| 文件 | 说明 |
| --- | --- |
| [`readbook-0.4.2-debug.apk`](readbook-0.4.2-debug.apk) | Android 调试签名 APK，11063937 字节。<br>`sha256: 59e0afc48f4c0cd69789e1de9f68687bd373d052217c9e62ee641a9c52da2f6f` |
| [`docs/screenshots/`](docs/screenshots/) | 30 张正式截图 + 应用图标（手机 390×844 @2x、桌面 1280×900；`10-settings-prefs.png` 为阅读偏好面板局部） |
| [`app/`](app/) | 完整源码（Web 应用 + Capacitor Android 工程 + 测试 + 构建脚本） |
| [`README.md`](README.md) / [`docs/GALLERY.md`](docs/GALLERY.md) | 本文档与截图图集 |

APK 信息（`aapt2 dump badging` 与 `apksigner verify` 核对）：

- package `com.readbook.reader`，versionName `0.4.2`，versionCode `8`
- 应用名「readbook」，启动 Activity `com.readbook.reader.MainActivity`
- minSdk 22（Android 5.1），targetSdk / compileSdk 34；仅 `INTERNET` 与 AndroidX 自带的应用私有权限
- debug 签名（APK Signature Scheme v1 + v2，`apksigner verify` 通过），**不是发布版签名**
- 已包含：最新 Web 构建产物（含默认上下滑动与左右翻页、顶栏左目录与 PDF 大纲目录、PDF/CBZ 竖向整页滚动与缩放平移、目录左/伴读右同时停靠、点击封面直进阅读器与「书籍信息」面板、旧 WebView 封面宽度兜底、首页 3 图标 + 我的页布局诊断、覆盖全站的顶栏式布局）、6 本示例书与封面、PDF 字体与 worker、应用图标与启动图（全部密度）

安装方式：

```bash
adb install -r readbook-0.4.2-debug.apk
# 或者把 APK 拷到手机上，用文件管理器点击安装（需允许“安装未知来源应用”）
```

> **验证边界（如实说明）**：本构建环境没有 Android 设备或模拟器，APK **未做真机启动验证**；已完成的验证是：Web 端全量单元测试 161 条与 286 条 Playwright E2E、`tsc --noEmit`、`vite build`、Gradle `assembleDebug` 成功、`aapt2` 包信息核对、`apksigner` 签名校验，以及核对 APK 内包含的 Web 产物哈希与 `dist/` 一致。Android 侧特有逻辑（实体返回键、文件选择器、明文 HTTP、备份文本复制降级）在 Web 端以同一套 React 代码实现并做了行为测试，但未在 WebView 内实测。

---

## 从源码运行

环境：Node.js ≥ 20、npm；Web 端无其它系统依赖。本仓库的开发环境为 Node 24 / npm 11。

```bash
git clone https://github.com/1suien/readbook.git
cd readbook/app
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # 产物在 app/dist（会自动拷入 pdf.js 的 cmaps 与 standard_fonts）
npm run preview    # http://127.0.0.1:4173
```

### 重新生成示例书与 Android 资源

```bash
cd app
source ../tools/browser-env.sh          # 仅本机环境需要：补齐 Chromium 共享库与字体
node scripts/build-samples.mjs          # 生成 public/samples 下的 6 本示例书与封面（依赖 Playwright+Chromium 渲染 PDF/CBZ）
node scripts/build-fixtures.mjs         # 生成 tests/fixtures 下的 DOCX/ODT/HTML/TXT 与 120 页 PDF（运行 E2E 时会自动重建）
node scripts/build-android-assets.mjs   # 生成 Android 各密度图标与启动图到 android/app/src/main/res
node scripts/build-docs-shots.mjs       # 生成 README 截图到 ../docs/screenshots（需要 4173 预览服务）
```

> 示例书源文件在 `app/scripts/sample-data/`（原创文章与公版文本、原创设计 PDF/CBZ 源 HTML），可改后重跑 `build-samples.mjs`；`readbook-manual.md` 在源目录与 `public/samples/` 各有一份，需保持同步。

### 重新构建 Android APK

前置：JDK 17、Android SDK（platform 34 + build-tools 34）、可用的 Gradle 8.2.1 缓存。本环境里 Gradle 缓存位于 `/tmp/gradle-home`，aapt2 位于 `/opt/toolchain/aapt2-bin/aapt2`。

```bash
cd app
npm install
npm run build
NODE_OPTIONS="--require /tmp/patch-userinfo.cjs" npx cap sync android   # 本机 Node os.userInfo 兼容 shim；普通环境直接 npx cap sync android
cd android
printf 'sdk.dir=/opt/android-sdk\n' > local.properties
JAVA_HOME=/opt/toolchain/jdk17 PATH=/opt/toolchain/jdk17/bin:$PATH \
GRADLE_USER_HOME=/tmp/gradle-home \
./gradlew --no-daemon --max-workers=2 \
  -Pandroid.aapt2FromMavenOverride=/opt/toolchain/aapt2-bin/aapt2 \
  -Dorg.gradle.jvmargs="-Xmx900m -XX:MaxMetaspaceSize=320m -Dfile.encoding=UTF-8" \
  assembleDebug
# 输出：app/android/app/build/outputs/apk/debug/app-debug.apk
```

说明：

- `gradle/wrapper/gradle-wrapper.properties` 已改为使用本机缓存的 `gradle-8.2.1-bin.zip`（原模板为 `-all`）。
- 首次构建时若本地 Maven 缓存缺少 `com.google.guava:listenablefuture:1.0`，需要联网一次（本次构建中 Gradle 从 Maven Central 拉取成功）；之后可加 `--offline` 离线构建。
- `capacitor.config.ts`：`appId: com.readbook.reader`、`appName: readbook`、`webDir: dist`、`server.androidScheme: https`。
- 应用图标/启动图由 `scripts/build-android-assets.mjs` 生成（`res/mipmap-*/ic_launcher*.png` 与 `res/drawable-*/splash.png`），应用名/版本在 `android/app/src/main/res/values/strings.xml`、`android/app/build.gradle` 中维护。

---


> 发布提示：仓库已配置 `.github/workflows/release.yml`——推送 `v*` 标签（或手动触发 workflow）时，GitHub Actions 会自动创建/更新对应的 Release，并把根目录的 `readbook-*.apk` 上传为 Release 附件。历史版本 `v0.0.1`、`v0.2.0`、`v0.3.0`、`v0.3.1`、`v0.3.2`、`v0.4.0`、`v0.4.2` 与本次 `v0.4.2` 的 APK 附件均由该工作流生成；本次附件的 Web 构建哈希已核对与 `app/dist` 一致。

## 测试与验证

三套 E2E 共 **286 条断言**，单元测试 **161 条**，全部通过；`tsc --noEmit` 通过。

```bash
cd app
npm test             # tsc --noEmit + tests/unit.mjs（161 条）
npm run build
npm run test:e2e     # 需要 Chromium（本机经 tools/browser-env.sh 配置）；自动起 4173 静态服务并顺序运行三套 E2E
# 或单独跑：
source ../tools/browser-env.sh
node tests/e2e-core.mjs        # 94 条
node tests/e2e-features.mjs    # 146 条
node tests/e2e-formats.mjs     # 46 条
```

| 套件 | 条数 | 覆盖内容 |
| --- | --- | --- |
| `tests/unit.mjs` | 161 | 示例 EPUB（mimetype/OPF/spine/封面/正文）与 CBZ（7 张 JPEG）结构、PDF 页数与内嵌字体、FB2 三篇；6 本示例文件/封面/关键句、慢读记 5 章与字数、手册 8 章与产品承诺关键词（首页/笔记/伴读/侧栏/顶栏式/重复导入/PDF 进度/上下滑动与标题目录）；源码抽查（九种格式、首页顶栏 3 个图标（搜索/导入/我的）、无筛选/排序入口、无统计入口、导入清空搜索、PageTopBar 与全站无左栏、纯封面墙、NotesPage、ReaderPanel 双栏与标题模式、CompanionChat 复用、阅读器按钮、目录按钮位于返回键旁、VerticalReader/ScrollPagedReader、Aa 翻页方式与 focusSupported、PDF 大纲提取与回退、`normalizePdfText`、不再依赖 `aspect-ratio`/`container-type`/`cqw`/`inset` 简写、`dvh` 的 `vh` 回退、PDF 逐页进度、封面卡片显式撑满列宽与布局诊断入口、字体 3 个 `@font-face`、0.4.1 点击封面直进阅读器、顶栏标题居中与返回/目录间距、PDF/CBZ 缩放与画布渲染取消、首页 3 图标与布局诊断入「我的」、详情页已移除、0.4.2 双指捏合监听依赖与字号、PDF 文字层/划选/高亮/批注页号等） |
| `tests/e2e-core.mjs` | 94 | 首启播种、旧内核网格项不拉伸时封面仍是正常宽高（注入 `justify-self: start` 模拟）、「我的 → 布局诊断」入口、首页搜索（无筛选/排序/统计入口）、TXT 导入（提示带书名、导入后自动清空搜索）与重复导入（提示“已经在书架上了”）、长按封面打开「书籍信息」：状态/评分（0.5 步进）/标签/编辑简介、**默认上下滑动的文字书阅读**（目录按钮在返回键旁、底栏「第 x / y 章」、跨章滚动）、切左右翻页后保持章节、Aa 主题/字体/字号/翻页方式、目录侧栏跳章、划词高亮与写笔记、批注/书签抽屉与加书签、逐句聚焦、高亮点击补写、阅读计时与进度、刷新保持、伴读示例问题与出处跳转、单书范围、自定义提问、**统计入口与 `#/stats` 已移除**、控制台无报错；文字书双指捏合调字号并调回 18 号 |
| `tests/e2e-features.mjs` | 146 | PDF（默认上下滑动、页码跟随、切左右翻页后点右翻页、页数/页码侧栏/搜索“立春”跳第 2 页/书签/计时/文本块）、CBZ（7 页/无搜索、Aa 可用、默认上下滑动与切换翻页、页码侧栏跳页/书签）、EPUB、FB2、MD 阅读；AI：配置保存、测试连接、SSE 流式回答、`[1]` 引用与出处卡片、关闭服务后降级提示；备份：导出弹窗 JSON、下载一致性、生成 `RB1:` 口令、清空、恢复合并（旧备份的每日记录仍兼容）、划线重新锚定；桌面 1280×900 布局、键盘与滚轮翻页（左右模式）、默认上下滑动与切水平后保持章节；首页隐藏左栏/标签居中/图标靠右/封面整行；目录停靠左缘后正文舒适列宽；同时打开目录（左）与伴读（右）两栏、正文进一步收窄、目录仍可见、伴读回答附出处；Esc 先关伴读再保留目录；PDF 上下滑动放大 150%（画布重建、无报错）、PDF 文字层划选文字→工具条→高亮→批注列表显示「第 1 页」并删除、双指捏合放大 PDF 并可还原 100%、放大后打开目录不触发画布并发错误、左右翻页放大 125% 后拖动平移且不误翻页、桌面端首页 3 图标、笔记/伴读/我的均为无左栏顶栏式（标签居中、右侧“我的”、我的内容列居中） |
| `tests/e2e-formats.mjs` | 46 | DOCX（标题/作者/两章/列表项）、ODT（两章）、HTML（两章/引用/元数据）导入与阅读；每本建检索块；导入 120 页 PDF《长夜》时显示“第 x / 120 页”逐页进度、入库 120 页与 120 页文字并出现在首页；**PDF 标题目录与上下滑动**（导入 5 页《带目录》：默认竖向整页、目录 5 条章节标题、点标题跳到第 3 页并关闭面板、滚动到第 4 页、切“按页码”跳页、切左右翻页后 `.paged-reader` 出现）；`.mobi` 不支持提示且不入架；移除书籍确认、「书籍信息」的格式/作者/简介、无控制台报错 |

- E2E 用 Playwright Core 驱动 Chromium，手机视口 390×844 @2x + 桌面 1280×900；`tests/fixtures/` 中的 DOCX/ODT/HTML/TXT、120 页 PDF《长夜》与带大纲的《带目录.pdf》（测试 PDF 逐页导入进度与标题目录）由 `scripts/build-fixtures.mjs` 生成，运行 E2E 前会自动重建；`tests/fixtures/` 整体不入库（见 `.gitignore`）。
- 截图脚本 `scripts/build-docs-shots.mjs` 自带本地模拟 AI 服务（127.0.0.1:4188），并在拍摄 PDF 标题目录截图时临时导入《带目录.pdf》夹具；这些只发生在截图用的浏览器 profile 中。
- 未覆盖：真实 Android 设备/模拟器启动与交互、真实第三方 AI 服务、真实手机上的文件下载/选择器行为、旧版 Android System WebView 真机（0.3.2 用注入 `justify-self: start` 模拟用户平板上“网格项不拉伸”的行为做回归；真实 WebView 上的表现仍需用户安装新版确认，若仍有异常可通过「我的 → 布局诊断」把信息发回）；双栏停靠与全幅首页的 E2E 覆盖 1280×900（≥1024px / ≥960px 断点由同一 CSS 媒体查询控制），手机 390×844 覆盖默认上下滑动、左右抽屉一次开一个的切换与 PDF 竖向整页滚动。

---

## 项目结构

```
/root/readbook
├── readbook-0.4.2-debug.apk      # 交付 APK（仓库根目录，直接下载）
├── docs/
│   ├── GALLERY.md                  # 30 张截图图集与说明
│   └── screenshots/                # 正式截图 + app-icon.png
├── tools/                          # 本机环境辅助（Chromium 共享库、字体、browser-env.sh）
├── apk_work/                       # 参考 APK 解包分析（只读资料，不参与构建）
└── app/                            # 应用源码
    ├── src/
    │   ├── pages/                  # Library / Notes / BookInfoSheet / Reader / Memory / Settings
    │   ├── components/             # PageTopBar、HomeTabs、CompanionChat、Cover、Icons、Modal(Confirm/Toasts)、reader/(ReaderPanel、FlowReader、VerticalReader、PdfTextLayer、PagedReader、ScrollPagedReader、Sheets、NoteEditor)
    │   ├── lib/                    # text/importer/pdf/covers/memory/ai/backup/seeds/db/prefs/diag 等
    │   ├── hooks.ts / App.tsx / main.tsx / styles.css / fonts.css
    │   └── assets/fonts/           # ReadBook Serif（思源宋体子集，3 个 woff2 切片，约 3.5 MB）
    ├── public/samples/             # 6 本示例书、封面与 manifest.json
    ├── scripts/                    # 示例书/图标/截图/测试夹具/PDF.js 资源脚本
    ├── tests/                      # unit + 三套 E2E + fixtures
    ├── android/                    # Capacitor Android 工程（图标、启动图、清单、Gradle 配置）
    ├── capacitor.config.ts, vite.config.ts, tsconfig.json, package.json
    └── dist/                       # 最新 Web 构建产物（供预览与 cap sync）
```

### 主要模块

| 模块 | 职责 |
| --- | --- |
| `lib/text.ts` | 九种格式解析为统一的 `Chapter/Block` 结构；TXT 编码与章节识别；EPUB 手写 ZIP/OPF 解析（不依赖第三方 EPUB 库）；PDF 文字清理（见设计说明） |
| `lib/importer.ts` | 基于内容哈希的书籍 ID、重复导入维护、「暂存-导入-入库」流程、封面生成、分块入索引 |
| `lib/memory.ts` | 分块、BM25 检索、离线摘录回答（`offlineAnswer`）、AI 上下文构建（`buildAiRequest`）、引用抽取（`citationsFromContent`）、句级切分（`chapterSentences`） |
| `lib/ai.ts` | OpenAI 兼容 `/chat/completions` SSE 流式请求、测试连接、错误归类 |
| `lib/backup.ts` | 备份快照、`.readbook.json`、`RB1:` 编解码、校验预览、合并/覆盖恢复 |
| `lib/diag.ts` | 布局诊断（视口/UA/CSS 特性支持、封面墙与卡片计算尺寸）与复制文本（剪贴板 + `execCommand` 兜底） |
| `components/BookInfoSheet.tsx` | 「书籍信息」面板（0.4.1 取代详情页）：状态/评分/标签/编辑简介/移出书架，以及该书的划线/书签列表与快捷入口 |
| `lib/db.ts` | Dexie 数据库 `readbook-db-v1`（books/contents/annotations/bookmarks/chunks/chat/daily）与读写 API |
| `pages/ReaderPage.tsx` | 阅读器容器：加载、工具栏、手势/键盘/滚轮、计时、进度、Sheet 管理、跳转定位、双独立侧栏（宽屏目录停靠左、伴读停靠右，手机左右抽屉一次一个）与阅读锚点保持 |
| `components/reader/FlowReader.tsx` | 文字书**左右翻页**引擎（CSS 多栏 + Range 测量）、选区工具条、高亮/笔记渲染、逐句聚焦；`reanchor()` 在容器变宽/变窄时保持当前句位置 |
| `components/reader/VerticalReader.tsx` | 文字书**上下滑动**引擎（单栏滚动）：章节/高亮/笔记渲染、滚动位置记录与恢复、划词工具条与笔记跳转；章内字符偏移与分页引擎共用同一套锚点 |
| `components/reader/ReaderPanel.tsx` | 阅读器单栏面板：目录（章节列表 / **PDF 大纲标题**与「按页码」切换 / 整页格式页码网格）或伴读（复用 CompanionChat）；左侧目录与右侧伴读为两块独立实例，可同时停靠 |
| `components/reader/PagedReader.tsx` | PDF/CBZ **左右翻页**整页渲染与翻页；支持缩放（含放大后拖动平移），渲染任务可取消、旧任务丢弃；PDF 页叠 `PdfTextLayer` 文字层供划选/高亮 |
| `components/reader/PdfTextLayer.tsx` | PDF 可选中文字层（0.4.2）：按 `getTextContent` 定位透明 span、原生划选→四色划线/写笔记、按字符区间渲染高亮与点击反查批注；工具条随选区定位 |
| `components/reader/ScrollPagedReader.tsx` | PDF/CBZ **上下滑动**整页滚动：按比例的页面占位、视口附近懒渲染 canvas（远离卸载）、CBZ 图片懒加载、滚动→当前页二分查找、跳页多次校正；支持缩放（100%–300%）与渲染取消/代数校验；PDF 可见页叠 `PdfTextLayer` 供划选/高亮/笔记 |
| `pages/MemoryPage.tsx` | 伴读页：首页标签与范围 chips、清空对话，主体为共享的 CompanionChat |
| `components/CompanionChat.tsx` | 伴读对话核心：范围化检索（BM25）、本机摘录 / SSE 流式 AI 回答、引用出处卡片、对话持久化；页面与阅读器侧栏共用 |
| `components/HomeTabs.tsx` | 顶栏文字标签（书架 / 笔记 / 伴读）与窄屏尺寸适配 |
| `components/PageTopBar.tsx` | 宽屏各页的顶栏容器：标签居中 + 右侧「我的」快捷图标；手机端只保留标签（底部导航仍在），宽屏下整站因此无需左侧导航栏 |
| `pages/NotesPage.tsx` | 笔记页：全部书的划线/批注/书签汇总、类型筛选、搜索、跳回原文 |

---

## 数据与隐私

- 本机数据库：IndexedDB `readbook-db-v1`。仓库：`books`（书目元信息/进度/阅读时长）、`contents`（正文或 PDF/CBZ 二进制，PDF 含文字页与大纲）、`annotations`、`bookmarks`、`chunks`（检索块）、`chat`（记忆对话）、`daily`（每日阅读记录，界面已无统计页，保留用于兼容旧备份）。偏好与 AI 配置保存在 `localStorage`。
- 备份内容：书目信息（含状态/评分/标签/进度/阅读时长）、划线/笔记、书签、记忆对话、每日阅读记录（兼容字段，界面不再展示）、封面（仅完整备份文件）；**不含**书籍正文、PDF/CBZ 原始文件与 AI 密钥。
- AI 密钥只存在本机浏览器，不写进备份，也不随备份口令迁移。
- 网络访问仅发生在：你开启「用 AI 组织回答」并提问时请求你填写的接口；测试连接时请求同一接口。应用不加载任何远程脚本、字体、统计或广告资源。
- 清空本机数据会删除上述 IndexedDB 数据库与偏好；示例读本随后自动重新导入。

---

## 设计说明

- **名字与视觉**：「readbook」取“读一本书，也读一页书”之意；主色米纸 `#f5f1e8`、墨 `#2c2b26`、朱砂 `#b0462c`，衬线标题 + 宋体正文，界面与图标沿用同一枚「读」字朱砂印章；书架使用细点纸纹与书封投影。
- **字体**：内置 **ReadBook Serif** = 思源宋体（Noto Serif CJK SC）子集，7633 个常用字（GB2312 + 常用标点与约 200 个繁体常用字），切为 3 个 `unicode-range` 切片以适配离线 WebView；源字体以 SIL OFL 1.1 许可分发，子集同样遵循 OFL。系统没有该字体时回退到 Noto Serif CJK / 宋体 / 衬线字体。
- **分页**：文字书用 CSS 多栏（`column-width = 容器宽`、`column-gap = 40px`）+ `translate3d` 翻页；用 `Range.getBoundingClientRect` 把章内字符偏移换算为页码，因此字号/字体/行距/边距/窗口变化后仍能精确回到原句。高亮与逐句聚焦只在原文本上包 `span`，不改行高，避免破坏分页。
- **位置锚定**：划线/书签用「章节 + 章内字符偏移」（章内以 `\n` 连接各块）；位置与书籍内容哈希绑定，重复导入自动接回。
- **PDF 文字提取**：Chromium 导出的 PDF 里，汉字常被映射为部首字（如 `⽴`/`⻚`）且相邻汉字间有空格；`normalizePdfText` 通过 Unicode 部首/兼容区映射还原为统一汉字并清理多余空格，使 PDF 也能被搜索与阅读记忆命中。`textPages` 另存每页纯文本，PDF 的引用卡片按页跳转。
- **阅读记忆**：BM25（中英分词 + 停用词 + 子串加权）在全部或单书范围内检索，叠加该书划线/笔记；离线回答只摘录原文句子并标注序号，AI 回答把检索片段作为上下文并要求模型标注 `[1][2]`，随后只保留能对应到实际片段的引用。
- **备份**：书籍内容可重建（重新导入同一文件），因此备份只搬「痕迹」；口令 `RB1:` 为版本化 base64url(JSON)，完整文件为 `.readbook.json`；恢复先校验再预览，合并为按主键 upsert，覆盖为清空重建。
- **示例书**：全部随应用打包在 `public/samples/`，以 `manifest.json` 描述；首次启动（或补回示例）时导入并生成索引，不联网。
- **首页、顶栏式布局与双栏阅读**：首页以纯封面墙为主，参照用户提供的平板参考图，把「书架 / 笔记 / 伴读」改为顶栏文字标签、把搜索/导入/设置/更多收进右侧一排图标（0.3.1 按反馈删去筛选/排序按钮；0.3.2 补充布局诊断入口，封面固定按最近阅读顺序陈列；0.4.0 移除统计图标；0.4.1 又把“设置/更多”收进「我的」，顶栏只留搜索、导入、我的 3 个入口，长按封面打开「书籍信息」；搜索仍在顶栏下方以抽屉展开）。宽屏（≥960px）时整站（首页、笔记、伴读、我的）统一为无左栏的全幅顶栏式（标签居中、图标靠右、内容居中铺满），手机端保留底部导航。阅读器的目录与伴读参照参考视频拆成**左右两块独立面板**：目录在左、伴读在右，≥1024px 时皆停靠正文两侧且可同时打开，正文用 CSS 让出两侧宽度并重排（FlowReader 的 `reanchor()` 先把当前页首字符偏移记下来，重排后精确回到同一句；测量后分页）；手机上侧栏变为从左/右滑入的抽屉，一次只开一个，点外部或关闭收起；Esc 逐层关闭（先最后打开的侧栏）。0.4.0 参照用户新提供的阅读器截图，把目录按钮移到顶栏左侧紧挨返回键，并让 PDF 目录优先按书签大纲显示章节标题。
- **上下滑动阅读（0.4.0）**：文字书新增独立的 `VerticalReader`（单栏连续滚动，章内字符偏移作为滚动定位；滚动停止后上报「章名 + 百分比」与当前章，底栏显示第 x / y 章；划词、点高亮、跳转与书签与分页引擎共用同一套锚点）。整页格式新增 `ScrollPagedReader`：PDF 先按第一页实测比例排出全部页面高度，观察器只在视口附近渲染 canvas、离开即卸载；CBZ 以 `img` 懒加载并回填比例；滚动时用二分查找当前页，跳页多次校正到页顶。翻页方式是全局偏好（`ReaderPrefs.flip`，默认 `vertical`），切换时以当前章节/偏移或页码重置新引擎的初始位置，因此不跳回开头；逐句聚焦仅在左右翻页时启用，Aa 的提示文案随模式变化。PDF 大纲在导入时提取并随内容保存，旧书在首次打开目录时懒解析；有大纲时目录默认按标题显示（带页码、当前项高亮），并可在面板右上角切到「按页码」，无大纲的 PDF 与 CBZ 回退到页码网格。
- **取消详情页与书籍信息（0.4.1）**：按反馈“点书直接进阅读器、完全去掉详情页”，`BookDetailPage` 移除，改为点封面/卡片直接进阅读器；阅读状态、评分、标签、编辑书名作者简介、移出书架都迁入可复用的 `BookInfoSheet`（宽屏为右侧 Sheet，手机为底部抽屉；长按封面、桌面右键或点阅读器顶部书名打开）；原详情页的划线/书签列表与“重新导入”也一并迁入。旧 `/book/:id` 链接兼容落到阅读器；Android 返回键从阅读器回书架。顶栏按反馈改为三段式：左「返回 + 目录」（gap 10px）、中书名/章名与进度居中、右「伴读 / 搜索 / Aa」，PDF/CBZ 也可用 Aa。首页顶栏收为 3 图标并把备份/补回示例书/关于/**布局诊断**集中到「我的」，`lib/diag.ts` 由原 LibraryPage 内部函数抽出复用。
- **整页缩放与画布并发修复（0.4.1）**：PDF/CBZ 的 `PagedReader` 与 `ScrollPagedReader` 支持 100%–300% 缩放（按钮 / 双指 / 双击 / Ctrl+滚轮），放大后拖动平移（放大时点击只收工具栏、不触发滑动翻页），并修正左右翻页页宽按高度反算（`min(box.w, box.h / aspect)`）。并发报错根因：放大/开侧栏使页面宽度连续变化时，同一 canvas 上的 `page.render()` 未取消就重入；现在 `renderPdfPage` 接受 `AbortSignal`，渲染任务可取消、旧任务结果丢弃，`ScrollPagedReader` 用 `runSeqRef` + `data-gen` 代数校验避免旧 canvas 残留标记，`PagedReader` 同样带取消与 token；画布宽高上限与 DPR 上限控制内存。
- **移除阅读统计（0.4.0）**：按反馈删除独立统计页、首页统计图标、顶栏统计入口与首页脚注里的「今天读了…连续…」，首页脚注回到「日期 · 读进去，记得住。」；`daily` 表、`addReading`、`computeStats` 数据层与备份兼容字段保留，用于旧备份恢复与「书籍信息」里的单书阅读时长，界面不再呈现。
- **PDF 文字层、划选与双指捏合（0.4.2）**：用户反馈“无法双指缩放文章，无法选中文章”。捏合失效的根因不在手势代码，而在 `ReaderPage` 捏合监听 effect 只依赖 `[content]`，而阅读器根节点要等 `initial` 就绪才挂载，监听挂在了 `rootRef.current === null` 上且不再重试；把 `initial` 加入依赖后修复，并用 CDP 触摸事件做真双指回归。PDF 无法选中是因为页面是 canvas：新增 `PdfTextLayer`，用 `getTextContent()` 的 span 自行定位（`Util.transform(pt.transform, item.transform)` 叠加视口翻转/缩放，实测宽度做 `scaleX`），透明文字叠在画布上，由原生 Selection 处理长按/拖选；选区偏移按 Range 文本长度映射为页内字符区间，划线记录 `chapterId='pN'` 与 `start/end`，高亮用 `Range.getClientRects()` 生成矩形覆盖；点高亮通过 `caretRangeFromPoint` 反查字符再找批注；缩放/翻页时文字层重建、设备 DPR 上限控制画布内存。文字书捏合直接改字号。
- **旧 WebView 兼容（0.3.1 → 0.3.2）**：用户两次反馈“导入书籍有 bug / 导入的书籍没显示”，录屏显示导入其实成功（书在伴读、统计里都有），但首页封面墙一片空白。0.3.1 曾判断根因是封面高度依赖 `aspect-ratio`，但改用 `padding-top: 145%` 后并未解决；0.3.2 重新用用户录屏做像素测量：按 7 寸/11 寸平板常见密度换算 CSS 视口约 1152×720，8 本书在 6 列网格里占两行、行距 34px，正好等于页脚被顶下去的距离——也就是说**卡片宽度塌成了 0**（封面百分比高度也随之成 0），而不是高度计算问题。原因是用户平板的系统 WebView 版本较旧：`<button>` 作为网格项没有拉伸到列宽。修复：给 `.book-card` / `.sk-book` 显式 `width: 100%; justify-self: stretch`，`.book-cover-wrap` 同样 `width: 100%`，`.cover` 继续用 `padding-top: 145%` 比例占位，因此“宽度有基准、高度可计算”两重保障；另外保留 `inset` 展开与 `dvh` 回退。E2E 通过注入 `justify-self: start` 复现旧内核行为，校验卡片宽高仍正常。0.3.2 还在「更多」菜单加入「布局诊断」：一键查看/复制视口、UA、CSS 特性支持、网格列宽与卡片/封面计算尺寸，用户可把信息发回继续定位；手册同步说明。0.3.1 的其它改进保留：重复导入提示区分新建 / 接回 / 已在书架，导入后自动清空搜索，PDF 导入逐页进度与每 3 页一次主线程让出。

---

## 与 ReadAware 的关系

对参考 APK（ReadAware v0.7.0，`com.readaware.app`，Tauri 2 + SQLite，AGPL-3.0）做了功能层面的拆解：多格式本地书库、划线批注与书签、带出处的本地阅读记忆与 BYOK AI、阅读统计、本地备份、逐句聚焦阅读、示例/元数据管理、无 DRM、无账号。readbook 据此独立实现，**没有**复制其代码、SQL 结构、品牌、图标、文案或示例内容，也未采用插件系统、WebDAV/中继同步、E2E 加密同步等更重的架构；实现了更适合单机离线 WebView 的等价能力（IndexedDB、内容哈希锚定、`RB1:` 备份口令与可复制文本的备份降级、PDF 文本归一化等）。完整对照与差异见 [`docs/GALLERY.md`](docs/GALLERY.md) 末尾的“功能对照”。

---

## 已知限制

- 不支持 MOBI / AZW3 / KF8 / PRC / CBR / CB7 / CBT / RTF（导入时会明确提示；TXT/EPUB/FB2/HTML/MD/DOCX/ODT/PDF/CBZ 之外的格式需先转换）。
- PDF 与 CBZ 为整页阅读，不参与逐句聚焦；**PDF 自 0.4.2 起可划选文字、划线与写笔记**（依赖页内嵌文字层；扫描版/纯图片 PDF 与 CBZ 无可选文字，也没有 OCR；旋转、竖排等特殊排版的文字层位置可能略有偏差）；DOCX/ODT 只解析正文段落与标题，不保留复杂版式、表格与图片。
- 阅读记忆的 AI 模式需要可访问的 OpenAI 兼容接口；本机摘录模式完全离线但只摘录、不生成概括性长答。
- 没有云同步/多设备实时同步；跨设备迁移通过备份文件或备份口令，恢复后需重新导入书籍文件。
- PDF 标题目录依赖 PDF 自带的书签/大纲；没有大纲的 PDF 与 CBZ 仍按页码列出目录。阅读方式（上下滑动 / 左右翻页）是全局偏好，同一时间所有书共用一种方式；逐句聚焦仅左右翻页时可用。
- APK 为 debug 签名且未做真机启动验证（见“交付物与安装”的验证边界）。
- 备份不含正文与原始文件；清空数据不可恢复，请先备份。
- 旧版 Android System WebView 兼容修复（封面占位、`vh` 回退）未在真实旧版 WebView 设备上验证；若设备系统 WebView 过旧（低于 Android 8 级别的内核），部分现代 CSS 仍可能表现异常，建议更新系统 WebView。

---

## 示例内容与许可

- 《慢读记》（沈知白）、《readbook 手册》、《檐下》绘本与《二十四节气》PDF 为 readbook 原创；《古文三篇》（陶渊明《桃花源记》、刘禹锡《陋室铭》、柳宗元《小石潭记》）与 O. Henry《The Gift of the Magi》（据 Project Gutenberg #7256）为公版内容。
- 字体：Noto Serif CJK SC 子集，SIL Open Font License 1.1；应用不包含 ReadAware 的任何资产。
- readbook 的代码以 MIT 许可发布（见 [`LICENSE`](LICENSE)）；第三方组件、字体与示例内容的许可与出处见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。若公开分发，请保留字体 OFL 声明与公版文本出处说明。
