# readbook · 截图图集

全部截图由 `app/scripts/build-docs-shots.mjs` 在最新构建产物（`app/dist`）上自动拍摄，原始文件在 [`screenshots/`](screenshots/)。手机视口为 390×844 @2x（输出 780×1688，长页为整页截图）；桌面视口为 1280×900 @1x；`11-settings-prefs.png` 是阅读偏好面板的局部截图（716×1102）。

> 截图数据说明：
> - 除统计页外，截图为示例读本上的真实交互结果（划线、笔记、书签、对话等均通过真实 UI 操作产生）。
> - **`10-stats.png` 在拍摄前向 IndexedDB 写入了演示数据**（最近 14 天的每日时长与各书阅读时长），用于展示图表与排行；不是真实阅读积累。
> - **`09-memory-ai.png` 的 AI 回答来自本地模拟的 OpenAI 兼容 SSE 服务**（`127.0.0.1:4188`，模型名 `demo-reader`），未连接真实第三方模型；`12-settings-ai.png` 中填写的也是该本地占位地址与密钥。

## 手机端（390×844 @2x）

### 1. 书架与书籍详情

| 文件 | 内容 |
| --- | --- |
| [`01-library.png`](screenshots/01-library.png) | 书架首屏：继续阅读卡片（慢读记 · 第三章 · 已读 41%）、6 本示例读本封面墙、搜索框、状态筛选（全部/想读/在读/读完）、排序、右上角「＋ 导入」与底部标签栏（书架/记忆/统计/我的） |
| [`02-detail.png`](screenshots/02-detail.png) | 书籍详情：封面、格式/状态/进度标签、简介与操作（继续阅读、问阅读记忆、编辑信息）、阅读状态三段、0.5 步进评分（4.5 分）、标签、目录（高亮当前章）、划线 2 条与书签 1 个列表 |

### 2. 阅读器

| 文件 | 内容 |
| --- | --- |
| [`03-reader-chapter.png`](screenshots/03-reader-chapter.png) | 文字书阅读（羊皮主题、宋体）：顶部栏（返回、书名/章名/页码、目录、搜索、Aa），正文分页与两处不同颜色划线，底部栏（批注与书签、第 1 / 3 页、逐句聚焦） |
| [`04-reader-toc.png`](screenshots/04-reader-toc.png) | 目录抽屉：五章列表与当前章标记，点击跳转 |
| [`05-reader-aa.png`](screenshots/05-reader-aa.png) | Aa 阅读设置抽屉：四种主题（纸白/护眼/夜墨/羊皮）、字体（宋体/黑体/系统默认）、字号 15–27、行距三档、页边距三档、恢复默认 |
| [`06-reader-focus.png`](screenshots/06-reader-focus.png) | 逐句聚焦（夜墨主题）：当前句提亮、其余文字压暗；底部「上一句 / 2 / 27 / 下一句」指示条；右上搜索与 Aa 仍可用 |
| [`07-reader-marks.png`](screenshots/07-reader-marks.png) | 「批注与书签」抽屉：批注 2 / 书签 1 标签页、给当前页加书签、书签条目（第 1 页 · 第三章 · 摘录）与删除按钮 |

### 3. 阅读记忆

| 文件 | 内容 |
| --- | --- |
| [`08-memory-offline.png`](screenshots/08-memory-offline.png) | 本机摘录模式：范围「慢读记」、已记住 16 段正文 · 2 条划线/笔记、示例问题、离线摘录回答（三条带 `[1][2][3]` 的原文）、出处卡片列表与「点击跳回原文」 |
| [`09-memory-ai.png`](screenshots/09-memory-ai.png) | 接上 AI 后的回答：同一本书范围，问题「记忆为什么不是仓库？」得到连贯回答并标注出处 `[1]`，下方出处卡片可跳回第三章；底部状态切换为「AI 回答已开启 · 模型 demo-reader」（模拟接口） |

### 4. 阅读统计

| 文件 | 内容 |
| --- | --- |
| [`10-stats.png`](screenshots/10-stats.png) | 统计页（**含演示数据**）：今日阅读、连续 6 天、累计 4 小时 59 分、327 次翻页、最近 14 天柱状图（柱下只标日号，今天高亮）、读得最久的书排行、书架与痕迹概览 |

### 5. 我的：偏好、AI 与备份

| 文件 | 内容 |
| --- | --- |
| [`11-settings-prefs.png`](screenshots/11-settings-prefs.png) | 阅读偏好面板（局部）：实时预览「羊皮 · 宋体 · 18」、主题色卡、字体分段、字号/行距滑杆、页边距分段 |
| [`12-settings-ai.png`](screenshots/12-settings-ai.png) | AI 助手设置：「用 AI 组织回答」开关、快速填入（OpenAI / DeepSeek / 通义千问 / 本机 Ollama）、接口地址、模型、密钥（可显示/隐藏）、测试连接与提示（密钥不入备份与口令迁移） |
| [`13-settings-backup.png`](screenshots/13-settings-backup.png) | 数据与备份：当前书目/划线/书签/对话计数、导出完整备份文件、生成备份口令、恢复备份、清空全部本机数据（二次确认） |
| [`14-backup-code.png`](screenshots/14-backup-code.png) | 备份口令弹窗：`RB1:` 开头文本、生成时间与字符数、复制口令与说明（不含封面、正文、原始文件与 AI 密钥） |

### 6. 整页格式与其他书

| 文件 | 内容 |
| --- | --- |
| [`15-reader-pdf.png`](screenshots/15-reader-pdf.png) | 《二十四节气》PDF 整页阅读：自适应页面渲染、顶部返回/书名/页码/目录/搜索、底部书签与页码；PDF 文字已提取，可用于搜索与阅读记忆 |
| [`16-reader-cbz.png`](screenshots/16-reader-cbz.png) | 《檐下》绘本（CBZ）整页阅读：7 页图片、顶部目录（无搜索无 Aa）、底部书签与页码 |
| [`17-reader-epub.png`](screenshots/17-reader-epub.png) | 《The Gift of the Magi》EPUB 阅读：英文正文左对齐与连字符、Part I 章节标题、目录/搜索/Aa 完整可用 |

## 桌面端（1280×900）

| 文件 | 内容 |
| --- | --- |
| [`18-desktop-library.png`](screenshots/18-desktop-library.png) | 桌面书架：左侧导航栏（readbook 印章、书架/记忆/统计/我的）、居中内容区、6 本示例读本与继续阅读卡片 |
| [`19-desktop-reader.png`](screenshots/19-desktop-reader.png) | 桌面阅读器：全屏沉浸、顶底栏与半透明进度线、键盘（方向键/空格/PageUp/PageDown）、滚轮与拖拽翻页 |
| [`20-desktop-memory.png`](screenshots/20-desktop-memory.png) | 桌面阅读记忆：宽版排版下「记忆为什么不是仓库？」的离线摘录回答、三张出处卡片与底部提问框 |

应用图标：[`app-icon.png`](screenshots/app-icon.png)（512×512，「读」字朱砂印章）。

---

## 功能对照：ReadAware 与 readbook

参考对象为 `base(2).apk`，解包后确认为 **ReadAware v0.7.0**（`com.readaware.app`，Tauri 2；AGPL-3.0；项目主页 readaware.app / github.com/ahpxex/read-aware）。下表为功能层面的整理（来源于 APK 的 `tauri.conf.json`、原生库中的 SQLite 结构与官网公开说明）；readbook 按“单机离线 WebView”的约束做了取舍，未使用其任何代码或资源。

| 能力 | ReadAware v0.7.0 | readbook 0.0.1 |
| --- | --- | --- |
| 形态 | Tauri 2 桌面 + Android 应用，Rust 原生核心 + 本地 SQLite | React 单页应用 + IndexedDB；Capacitor 6 包装为 Android 应用（WebView 离线资源） |
| 格式 | 声明关联 EPUB/MOBI/AZW3/FB2/CBZ/CBR/PDF/TXT/HTML/MD/DOCX/ODT/RTF | TXT/MD/HTML/EPUB/FB2/DOCX/ODT/PDF/CBZ（明确不支持 MOBI/AZW3/CBR 等并提示） |
| 书库 | 本地书库、合集/标签、评分 0.5–5、阅读状态、元数据管理、FTS 检索 | 书库、标签、评分 0.5–5、阅读状态、搜索/筛选/排序、书目元信息编辑，检索由本机切块索引承担 |
| 阅读 | 多格式阅读、分页、逐句聚焦、进度保存 | 文字书按章 CSS 分栏分页、四种主题、字体/字号/行距/边距、目录、全文搜索、逐句聚焦、键盘/滚轮/滑动/拖拽翻页、阅读计时与进度 |
| 划线批注与书签 | FTS 检索的批注、书签、逐句定位、spoiler 保护等 | 4 色划线、笔记、书签、按“章节+字符偏移”锚定（重导入/重排后仍命中）、批注抽屉与详情页列表、划词工具条、点击划线补写 |
| 阅读记忆 / AI | 本地阅读记忆与上下文包、AI 对话（BYOK OpenAI 兼容）、章节摘要等 | 本机 BM25 检索 + 离线摘录回答（带出处）；可选 AI 回答（流式 SSE、`[1]` 引用、出处卡片跳转、失败自动降级）；对话按范围保存 |
| 同步与备份 | WebDAV / 中继同步、E2E 加密、domain_events/HLC 等 | 无账号云同步；`.readbook.json` 完整备份文件 + `RB1:` 备份口令（可复制文本，适配 WebView 无下载场景），支持合并/覆盖恢复、校验预览 |
| 插件 / 扩展 | 沙箱插件系统（fs/http/clipboard/dialog/docs/assets/updater） | 无插件机制，减少攻击面与构建复杂度 |
| 隐私 | 本地优先、无 DRM、无账号 | 同左：无账号、无广告、无埋点；AI 仅在主动开启并提问时访问自填接口；密钥只存本机且不入备份 |
| 许可 | AGPL-3.0 | readbook 代码以 MIT 发布；依赖、字体与示例内容许可见 `THIRD_PARTY_NOTICES.md`；功能理念参考 ReadAware 并注明来源，界面/文案/示例/图标/数据模型/代码均为本次新写 |

### 取舍说明

- **单机优先 vs 多端同步**：ReadAware 的同步/加密/E2E 需要复杂的账号与设备密钥体系；readbook 0.0.1 选择“备份文件 + 备份口令”作为迁移路径，恢复后重新导入同一文件由内容哈希接回全部痕迹，更符合离线 WebView 的可靠性边界。
- **插件系统**：参考实现把插件作为扩展边界，但 readbook 的目标是“一个小而稳的本地阅读器”，因此不做插件宿主，转而把九种格式与阅读记忆做成内置能力。
- **Tauri vs Capacitor**：参考实现使用 Rust + SQLite 的原生核心；readbook 全部逻辑在 TypeScript 中完成（Dexie 承担结构化存储、pdf.js 渲染 PDF、手写 ZIP/OPF/XML 解析承担 EPUB/FB2/DOCX/ODT/CBZ），换取更小的安装体积与一套代码同时覆盖 Web/Android。
- **不支持 DRM/加密书**：与 ReadAware 一致，不破解 DRM；MOBI/AZW3 等未内置格式需先转换为 EPUB/PDF。
