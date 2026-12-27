// readbook · 数据与示例书校验（不依赖浏览器，直接检查 public/samples 产物与手册承诺）
// 用法：cd app && node tests/unit.mjs
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const root = path.resolve('.')
const samples = path.join(root, 'public', 'samples')
const results = []
let passed = 0
let failed = 0
function check(ok, name, detail = '') {
  results.push({ ok: Boolean(ok), name, detail })
  if (ok) {
    passed++
    console.log(`  ✓ ${name}`)
  } else {
    failed++
    console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`)
  }
}

// 极简 ZIP 读取（仅用 zlib 解压，足够校验我们自己的示例归档）
function readZip(file) {
  const buf = fs.readFileSync(file)
  const entries = new Map()
  let eocd = -1
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('不是 ZIP：' + file)
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP 目录损坏：' + file)
    const method = buf.readUInt16LE(p + 10)
    const compSize = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const localOffset = buf.readUInt32LE(p + 42)
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8')
    const lnameLen = buf.readUInt16LE(localOffset + 26)
    const lextraLen = buf.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + lnameLen + lextraLen
    const raw = buf.subarray(dataStart, dataStart + compSize)
    entries.set(name, { method, raw })
    p += 46 + nameLen + extraLen + commentLen
  }
  return {
    names: Array.from(entries.keys()),
    has: (n) => entries.has(n),
    buffer: (n) => {
      const e = entries.get(n)
      if (!e) return null
      if (e.method === 0) return e.raw
      if (e.method === 8) return zlib.inflateRawSync(e.raw)
      throw new Error('不支持的压缩方式 ' + e.method)
    },
    text: (n) => {
      const b = entries.get(n)
      return b ? null : null
    },
  }
}
function zipText(zip, name) {
  const b = zip.buffer(name)
  return b ? b.toString('utf8') : ''
}

console.log('\n[1] manifest 与示例书文件')
const manifest = JSON.parse(fs.readFileSync(path.join(samples, 'manifest.json'), 'utf8'))
check(Array.isArray(manifest.books) && manifest.books.length === 6, 'manifest 列出 6 本示例书', `n=${manifest.books?.length}`)
const ids = manifest.books.map((b) => b.id).sort().join(',')
check(ids === 'gift-of-the-magi,guwen,readbook-manual,slow-reading,solar-terms,yanxia', '示例书 id 集合正确', ids)
for (const b of manifest.books) {
  const f = path.join(samples, b.file)
  check(fs.existsSync(f) && fs.statSync(f).size > 1000, `示例文件存在：${b.file}`, fs.existsSync(f) ? `size=${fs.statSync(f).size}` : 'missing')
  if (b.cover) {
    const c = path.join(samples, b.cover)
    check(fs.existsSync(c) && fs.statSync(c).size > 20000, `封面存在：${b.cover}`)
  }
}
check(manifest.books.every((b) => b.title && b.author && b.description && b.format), '每本书都有标题/作者/简介/格式')
check(manifest.books.some((b) => b.title === '慢读记') && manifest.books.some((b) => b.title === 'The Gift of the Magi'), '示例书含中文随笔与公版英文短篇')

console.log('\n[2] 慢读记（TXT 分章源）')
const slow = fs.readFileSync(path.join(samples, 'slow-reading.txt'), 'utf8')
check(slow.includes('第一章 把一本书读慢') && slow.includes('第五章 夜读札记'), '慢读记含五章')
check((slow.match(/^第[一二三四五]章 /gm) || []).length === 5, '慢读记正好五个章标题')
check(slow.includes('阅读不是把文字搬进脑子') && slow.includes('重读是给旧句子发新芽'), '慢读记含关键句')
check(slow.length > 2500 && slow.length < 20000, '慢读记篇幅适中', `chars=${slow.length}`)

console.log('\n[3] The Gift of the Magi（EPUB）')
const epub = readZip(path.join(samples, 'gift-of-the-magi.epub'))
check(epub.has('mimetype'), 'EPUB 含 mimetype')
check(zipText(epub, 'mimetype').trim() === 'application/epub+zip', 'EPUB mimetype 正确')
check(epub.has('META-INF/container.xml'), 'EPUB 含 container.xml')
const opf = zipText(epub, 'OEBPS/content.opf')
check(opf.includes('The Gift of the Magi') && opf.includes('O. Henry'), 'EPUB OPF 含书名与作者')
const part1 = zipText(epub, 'OEBPS/part1.xhtml')
check(part1.includes('One dollar and eighty-seven cents'), 'EPUB Part I 正文开头正确')
check(epub.has('OEBPS/part2.xhtml') && epub.has('OEBPS/part3.xhtml'), 'EPUB 有三部分')
check(epub.has('OEBPS/cover.jpg'), 'EPUB 内嵌封面')
check(part1.includes('</h1>') || part1.includes('<h1'), 'EPUB 章节带标题')

console.log('\n[4] 檐下（CBZ）')
const cbz = readZip(path.join(samples, 'yanxia.cbz'))
const jpgs = cbz.names.filter((n) => /\.jpe?g$/i.test(n)).sort()
check(jpgs.length === 7, 'CBZ 含 7 页图片', `n=${jpgs.length}`)
const firstJpg = cbz.buffer(jpgs[0])
check(firstJpg && firstJpg[0] === 0xff && firstJpg[1] === 0xd8, 'CBZ 页面是 JPEG')
check(firstJpg.length > 80000, 'CBZ 画页清晰度足够', `bytes=${firstJpg.length}`)

console.log('\n[5] 二十四节气（PDF）')
const pdfBuf = fs.readFileSync(path.join(samples, 'solar-terms.pdf'))
check(pdfBuf.subarray(0, 5).toString() === '%PDF-', 'PDF 文件头正确')
const pdfText = pdfBuf.toString('latin1')
const pageCount = (pdfText.match(/\/Type\s*\/Page\b/g) || []).length
check(pageCount === 6, 'PDF 正好 6 页', `pages=${pageCount}`)
check(pdfText.includes('/FontFile') || pdfText.includes('/FontDescriptor'), 'PDF 内嵌了字体')
const pdfSize = pdfBuf.length
check(pdfSize > 150000 && pdfSize < 1500000, 'PDF 体积适中', `bytes=${pdfSize}`)

console.log('\n[6] 古文三篇（FB2）')
const fb2 = fs.readFileSync(path.join(samples, 'guwen.fb2'), 'utf8')
check(fb2.includes('<FictionBook') && fb2.includes('</FictionBook>'), 'FB2 根元素完整')
for (const sec of ['桃花源记', '陋室铭', '小石潭记']) {
  check(fb2.includes(`<title><p>${sec}</p></title>`), `FB2 含章节《${sec}》`)
}
check(fb2.includes('陶渊明') && fb2.includes('刘禹锡') && fb2.includes('柳宗元'), 'FB2 含三位作者')
check(fb2.includes('山不在高，有仙则名'), 'FB2 含《陋室铭》正文')

console.log('\n[7] readbook 手册（Markdown，兼作产品承诺清单）')
const manual = fs.readFileSync(path.join(root, 'scripts', 'sample-data', 'readbook-manual.md'), 'utf8')
const manualPublic = fs.readFileSync(path.join(samples, 'readbook-manual.md'), 'utf8')
check(manual === manualPublic, '手册源与公开副本一致')
const sections = (manual.match(/^## /gm) || []).length
check(sections === 8, '手册 8 个章节', `sections=${sections}`)
for (const kw of ['九种常见电子书格式', 'PDF 为整页阅读', 'CBZ 为纯图片', '其余七种格式', '系统默认', '用 AI 组织回答', '备份口令', '首页顶栏是「书架 / 笔记 / 伴读」', '目录、伴读、全文搜索', '首页的「笔记」标签', '没有左侧导航栏', '已经在书架上了', '正在整理正文']) {
  check(manual.includes(kw), `手册包含承诺：“${kw}”`)
}
check(!manual.includes('其余八种'), '手册已修正“其余八种”')
check(!manual.includes('包含可重排书籍的正文'), '手册已修正备份含正文的说法')
check(manual.includes('书籍正文、PDF / CBZ 原始文件与 AI 密钥不包含在内'), '手册写明备份不含正文、原始文件与 AI 密钥')

console.log('\n[8] 前后端文案一致性抽查')
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8')
const styles = src('src/styles.css')
const readerPage = src('src/pages/ReaderPage.tsx')
check(readerPage.includes('aria-label="目录"') && readerPage.includes('aria-label="全文搜索"') && readerPage.includes('aria-label="阅读设置"'), '阅读器提供目录/全文搜索/阅读设置按钮')
check(readerPage.includes('aria-label="伴读"') && readerPage.includes('data-testid="reader-ai-button"'), '阅读器提供伴读侧栏按钮')
check(
  readerPage.includes('ReaderPanel') && readerPage.includes('toggleToc') && readerPage.includes('toggleAi') && readerPage.includes('toc-docked') && readerPage.includes('ai-docked'),
  '阅读器接入目录/伴读两个独立侧栏（宽屏可同时停靠）',
)
const readerPanel = src('src/components/reader/ReaderPanel.tsx')
check(
  readerPanel.includes("panel: PanelKind") && readerPanel.includes("side: 'left' | 'right'") && readerPanel.includes('data-panel={panel}') && !readerPanel.includes('panel-tab-'),
  '阅读器侧栏按目录（左）/伴读（右）拆分，不再共用标签',
)
check(
  /\.reader-page\.toc-docked \.r-stage[\s\S]{0,80}left: var\(--r-toc-w\)/.test(styles) &&
    /\.reader-page\.ai-docked \.r-stage[\s\S]{0,80}right: var\(--r-ai-w\)/.test(styles),
  '宽屏同时停靠时正文左右同时让位',
)
check(readerPanel.includes('CompanionChat') && readerPanel.includes('compact'), '阅读器侧栏复用伴读对话组件')
const companion = src('src/components/CompanionChat.tsx')
check(companion.includes('MANUAL_QUESTIONS') && companion.includes('BOOK_QUESTIONS') && companion.includes('citationUrl'), '伴读组件提供示例问题与出处跳转')
const homeTabs = src('src/components/HomeTabs.tsx')
check(homeTabs.includes('书架') && homeTabs.includes('笔记') && homeTabs.includes('伴读'), '首页标签为书架/笔记/伴读')
const libraryPage = src('src/pages/LibraryPage.tsx')
check(homeTabs.includes('data-testid="home-tabs"') && libraryPage.includes('HomeTabs'), '首页顶栏挂载分区标签')
for (const id of ['home-search', 'import-button', 'home-me']) {
  check(libraryPage.includes(`data-testid="${id}"`), `首页顶栏提供 ${id}`)
}
check(!libraryPage.includes('home-settings') && !libraryPage.includes('home-more'), '首页顶栏移除设置与更多（收进「我的」）')
check(!libraryPage.includes('home-filter') && !libraryPage.includes('shelf-filters') && !libraryPage.includes('sort-select'), '首页已移除筛选/排序图标与抽屉（顶栏 4 个图标）')
check(!libraryPage.includes('home-stats') && !libraryPage.includes('computeStats') && !libraryPage.includes('todayLine'), '首页已移除阅读统计入口与脚注统计')
check(libraryPage.includes('已经在书架上了') && libraryPage.includes('setQuery(\'\')'), '重复导入提示与导入后清空搜索已处理')
check(libraryPage.includes('cover-wall') && !libraryPage.includes('book-meta'), '首页书架为纯封面墙')
const pageTopBar = src('src/components/PageTopBar.tsx')
check(pageTopBar.includes('PageTopBar') && pageTopBar.includes('top-settings') && !pageTopBar.includes('top-stats'), '宽屏顶栏组件仅提供「我的」快捷入口（已移除统计）')
check(
  src('src/pages/NotesPage.tsx').includes('PageTopBar') &&
    src('src/pages/MemoryPage.tsx').includes('PageTopBar') &&
    src('src/pages/SettingsPage.tsx').includes('PageTopBar'),
  '笔记/伴读/我的接入宽屏顶栏',
)
// 0.4.0：删除阅读统计
check(!fs.existsSync(path.join(root, 'src/pages/StatsPage.tsx')) && !fs.existsSync(path.join(root, 'src/lib/stats.ts')), '已删除阅读统计页面与统计模块')
const appSrc0 = src('src/App.tsx')
check(!appSrc0.includes('StatsPage') && !appSrc0.includes("/stats'") && !appSrc0.includes("page: 'stats'"), '导航与路由中移除统计入口')
check(!src('src/hooks.ts').includes("'stats'") && !src('src/components/Icons.tsx').includes("'stats'"), '路由表与图标表移除 stats')
check(!src('src/pages/SettingsPage.tsx').includes('阅读天数') && !src('src/pages/SettingsPage.tsx').includes('统计与对话'), '设置页移除统计相关文案与预览行')
check(!src('src/styles.css').includes('home-stats') && !src('src/styles.css').includes('stats-'), '样式表移除统计入口样式')
// 0.4.0：目录按钮置左、PDF 标题目录、上下滑动
const topLeft = readerPage.indexOf('r-top-left')
const tocBtn = readerPage.indexOf('data-testid="reader-toc-button"')
const heading = readerPage.indexOf('r-heading-btn')
check(topLeft > 0 && tocBtn > topLeft && tocBtn < heading, '阅读器目录按钮移到顶栏左侧（返回键旁）')
check(readerPage.includes("title=\"目录\"") && !readerPage.includes("title={isFlow ? '目录' : '页码'}"), '目录按钮标题固定为「目录」')
check(readerPage.includes('VerticalReader') && readerPage.includes('ScrollPagedReader') && readerPage.includes('data-flip={readerPrefs.flip}'), '阅读器按翻页方式接入上下滑动读者（文字流 + 整页）')
check(src('src/lib/prefs.ts').includes('flip: \'vertical\''), '默认阅读方式为上下滑动')
check(src('src/lib/labels.ts').includes('FLIP_OPTIONS') && src('src/lib/labels.ts').includes('上下滑动') && src('src/lib/labels.ts').includes('左右翻页'), '提供翻页方式选项（上下滑动 / 左右翻页）')
check(src('src/components/reader/VerticalReader.tsx').includes('data-testid="vertical-reader"') && src('src/components/reader/VerticalReader.tsx').includes('scrollPage'), '文字流上下滑动读者就绪')
check(src('src/components/reader/ScrollPagedReader.tsx').includes('vertical-paged-reader') && src('src/components/reader/ScrollPagedReader.tsx').includes('IntersectionObserver'), '整页上下滑动读者按需渲染页面')
check(src('src/lib/pdf.ts').includes('extractPdfOutline') && src('src/lib/pdf.ts').includes('getOutline') && src('src/types.ts').includes('PdfOutlineItem'), 'PDF 支持大纲标题提取')
check(src('src/components/reader/ReaderPanel.tsx').includes('panel-outline-item') && src('src/components/reader/ReaderPanel.tsx').includes('toc-mode-pages'), '目录侧栏支持按标题/按页码切换')
const aaSrc = src('src/components/reader/Sheets.tsx')
check(aaSrc.includes('FLIP_OPTIONS') && aaSrc.includes('data-testid={`flip-${o.value}`}') && aaSrc.includes('focusSupported'), '阅读设置提供翻页方式与逐句聚焦可用性提示')
check(styles.includes('.v-reader') && styles.includes('.vp-scroller') && styles.includes('.r-top-left') && styles.includes('.rp-outline-item'), '样式包含上下滑动、整页滚动与标题目录规则')
check(!src('src/App.tsx').includes('home-shell'), '外壳不再区分首页/其它页（宽屏统一无左侧栏）')
check(styles.includes('padding-top: 145%') && !styles.includes('aspect-ratio') && !styles.includes('container-type') && !styles.includes('cqw'), '封面用 padding 占位，不依赖 aspect-ratio / 容器查询（兼容旧 WebView）')
check(!/inset:\s*0/.test(styles), '样式不使用 inset 简写（兼容旧 WebView）')
check(styles.includes('0.3.2') && styles.includes('justify-self: stretch') && /\.book-cover-wrap \{\s*width: 100%;/.test(styles), '封面墙卡片显式撑满列宽（旧 WebView 网格项不拉伸时的兜底）')
const settingsSrc = src('src/pages/SettingsPage.tsx')
check(
  settingsSrc.includes('buildLayoutDiagnostics') &&
    settingsSrc.includes('data-testid="open-diag"') &&
    settingsSrc.includes('diag-text') &&
    !libraryPage.includes('home-diag') &&
    src('src/lib/diag.ts').includes('buildLayoutDiagnostics'),
  '布局诊断移入「我的」页，首页不再有「更多」菜单'
)
check(styles.includes('min-height: 100vh') && styles.includes('min-height: 100dvh'), 'dvh 提供 vh 回退')
check(/\.app-nav \{\s*display: none;/.test(styles) && styles.includes('.page-top'), '宽屏隐藏左侧栏，提供顶栏样式')
check(src('src/lib/pdf.ts').includes('onProgress') && libraryPage.includes('import-page-progress') && libraryPage.includes('正在整理正文'), 'PDF 导入显示逐页整理进度')

// 0.4.1：点书直进阅读器并移除详情页；顶栏居中；整页缩放；PDF 渲染并发修复
check(!fs.existsSync(path.join(root, 'src/pages/BookDetailPage.tsx')), '已删除书籍详情页组件')
check(!appSrc0.includes('BookDetailPage') && !appSrc0.includes("page: 'book'"), '路由与导航中移除详情页')
check(!src('src/hooks.ts').includes("page: 'book'") && src('src/hooks.ts').includes('book') && src('src/hooks.ts').includes("page: 'read'"), '旧 /book/:id 链接兼容直达阅读器')
check(libraryPage.includes('BookInfoSheet') && libraryPage.includes('onInfo') && !libraryPage.includes('`/book/${'), '封面点击进入阅读器，信息面板代替详情页')
check(libraryPage.includes("hasContent") && libraryPage.includes("navigate(`/read/"), '有正文的书点封面直接进入阅读器')
const infoSheet = src('src/components/BookInfoSheet.tsx')
check(
  infoSheet.includes('data-testid="book-info"') &&
    infoSheet.includes('data-testid="info-edit"') &&
    infoSheet.includes('data-testid="info-delete"') &&
    infoSheet.includes('RatingStars') &&
    infoSheet.includes('TagEditor') &&
    infoSheet.includes('updateBookStatus') &&
    infoSheet.includes('updateBookMeta'),
  '书籍信息面板承接评分/标签/状态/编辑/移出书架'
)
check(readerPage.includes('reader-info') && readerPage.includes('BookInfoSheet'), '阅读器顶栏书名按钮可打开书籍信息面板')
check(styles.includes('.r-heading-btn') && styles.includes('.r-top-left {\n  gap: 10px;'), '顶栏返回与目录间距加大、书名按钮居中')
check(!readerPage.includes('/book/'), '阅读器内不再链接到详情页')
check(!src('src/pages/NotesPage.tsx').includes('/book/') && !src('src/components/CompanionChat.tsx').includes('/book/'), '笔记与伴读的书籍链接改为进入阅读器')
check(readerPage.includes('zoom-chip') && readerPage.includes('data-testid="zoom-in"') && readerPage.includes('data-testid="zoom-out"') && readerPage.includes('data-testid="zoom-reset"'), '整页阅读提供缩放条（− / % / ＋ / 1:1）')
check(readerPage.includes('zoom={zoom}') && readerPage.includes('pinchRef') && readerPage.includes("addEventListener('touchmove'"), '整页阅读支持双指捏合缩放')
check(readerPage.includes('e.ctrlKey') && readerPage.includes('setZoom'), '桌面支持 Ctrl+滚轮缩放与双击缩放')
check(styles.includes('.zoom-chip') && styles.includes('.paged-inner') && styles.includes('transform: translate3d'), '样式包含缩放浮条与平移容器')
check(src('src/components/reader/PagedReader.tsx').includes('zoom?: number') && src('src/components/reader/PagedReader.tsx').includes('paged-inner'), '左右翻页读者支持缩放平移')
check(src('src/components/reader/ScrollPagedReader.tsx').includes('zoom?: number') && src('src/components/reader/ScrollPagedReader.tsx').includes('contentW'), '上下滑动整页读者支持缩放')
const prSrc = src('src/components/reader/PagedReader.tsx')
const sprSrc = src('src/components/reader/ScrollPagedReader.tsx')
const pdfSrc = src('src/lib/pdf.ts')
check(prSrc.includes('scratch') && prSrc.includes('isAbortError') && prSrc.includes('ac.abort()'), '左右翻页读者先画到临时画布、可取消渲染（修并发渲染报错）')
check(sprSrc.includes('AbortController') && sprSrc.includes('isAbortError') && sprSrc.includes('canvasGen') && sprSrc.includes('data-gen'), '上下滑动整页读者使用新画布与可取消渲染（修目录打开时报错）')
check(pdfSrc.includes('signal?: AbortSignal') && pdfSrc.includes('abortError') && pdfSrc.includes('task?.cancel()'), 'PDF 渲染任务支持取消')
check(styles.includes('.vp-scroller {\n  overflow: auto;') || styles.includes('.paged-reader.scroll-paged .vp-scroller {\n  overflow: auto;'), '整页滑动在放大后允许横向滚动')

const notesPage = src('src/pages/NotesPage.tsx')
check(notesPage.includes('全部') && notesPage.includes('划线') && notesPage.includes('笔记') && notesPage.includes('书签'), '笔记页按划线/笔记/书签汇总')
const appSrc = src('src/App.tsx')
check(appSrc.includes("page: 'notes'") && appSrc.includes("label: '笔记'") && appSrc.includes("label: '伴读'"), '导航与路由包含笔记/伴读')
const settings = src('src/pages/SettingsPage.tsx')
check(settings.includes('用 AI 组织回答'), '设置页 AI 开关文案与手册一致')
check(settings.includes('data-testid="export-backup"') && settings.includes('data-testid="make-backup-code"') && settings.includes('data-testid="clear-data"'), '设置页提供导出/口令/清空入口')
const memory = src('src/pages/MemoryPage.tsx')
check(memory.includes('本机摘录') && memory.includes('缓存') === false, '记忆页包含本机摘录模式')
const importer = src('src/lib/importer.ts')
check(importer.includes("'epub'") && importer.includes("'docx'") && importer.includes("'odt'") && importer.includes("'fb2'") && importer.includes("'cbz'") && importer.includes("'pdf'") && importer.includes("'html'") && importer.includes("'md'") && importer.includes("'txt'"), '导入器支持九种格式')
check(importer.includes('暂不支持 MOBI'), '不支持的格式有明确提示')
const pdf = src('src/lib/pdf.ts')
check(pdf.includes('normalizePdfText'), 'PDF 抽字做部首/空格归一')
const text = src('src/lib/text.ts')
check(text.includes('normalizePdfText') && text.includes('⻚页'), 'PDF 文字归一是按 Unicode 部首表实现')
const css = src('src/styles.css')
for (const cls of ['.app-shell', '.book-grid', '.reader-page', '.flow-content', '.sel-toolbar', '.paged-reader', '.sheet-backdrop', '.modal-card', '.toc-list', '.mark-list', '.home-bar', '.home-tabs', '.cover-wall', '.r-panel', '.companion-compact', '.notes-page']) {
  check(css.includes(cls), `样式覆盖 ${cls}`)
}
const app = src('src/App.tsx')
check(app.includes('ensureSeeded') && app.includes('Toasts'), 'App 负责示例书播种与 Toast')
const main = src('src/main.tsx')
check(main.includes('fonts.css') && main.includes('styles.css'), '入口引入字体与样式')

// 0.4.2：PDF 文字层 / 划选 / 双指缩放
const readerSrc = src('src/pages/ReaderPage.tsx')
check(
  readerSrc.includes("el.addEventListener('touchmove', onMove, { passive: false })") && readerSrc.includes('}, [content, initial])'),
  '双指捏合监听随阅读器挂载后重新挂载',
)
check(readerSrc.includes("allowAnnotations={isFlow || content.kind === 'pdf'}") && readerSrc.includes('annotationChapterTitles'), 'PDF 划线可进入批注列表并显示页码')
const layer = src('src/components/reader/PdfTextLayer.tsx')
check(
  layer.includes('getPdfPageText') && layer.includes('caretRangeFromPoint') && layer.includes('pdf-hl') && layer.includes('sel-toolbar'),
  'PDF 文字层支持划选、划线高亮与点按批注',
)
check(
  src('src/components/reader/PagedReader.tsx').includes('PdfTextLayer') && src('src/components/reader/ScrollPagedReader.tsx').includes('PdfTextLayer'),
  '左右翻页与上下滑动都挂载 PDF 文字层',
)
check(pdf.includes('getPdfPageText') && pdf.includes('pageTextCache'), 'PDF 文字内容按页缓存')
check(/pinchRef[\s\S]{0,600}setReaderPrefs\(\{ fontSize/.test(readerSrc), '文字书支持双指捏合调字号')

console.log('\n[9] 安全与体积抽查')
const allSrc = fs
  .readdirSync(path.join(root, 'src'), { recursive: true })
  .filter((f) => /\.(tsx?|css)$/.test(f))
  .map((f) => fs.readFileSync(path.join(root, 'src', f), 'utf8'))
  .join('\n')
check(!/eval\(/.test(allSrc), '源码不含 eval')
check(!/dangerouslySetInnerHTML/.test(allSrc) || allSrc.includes('sanitizeHtml'), '源码不直接注入未净化 HTML（或已净化）')
check(!/api\.openai\.com\/v1\/chat\/completions/.test(allSrc) || allSrc.includes('baseUrl'), 'AI 地址可配置而非写死调用')
check(allSrc.includes('本地') || allSrc.includes('本机'), '界面文案强调本地优先')
const woffTotal = ['readbook-serif-0.woff2', 'readbook-serif-1.woff2', 'readbook-serif-2.woff2'].reduce((n, f) => {
  const p = path.join(root, 'src', 'assets', 'fonts', f)
  return n + (fs.existsSync(p) ? fs.statSync(p).size : 0)
}, 0)
check(woffTotal > 2000000 && woffTotal < 5000000, '内置中文字体切片体积合理', `bytes=${woffTotal}`)
const fontsCss = src('src/fonts.css')
check((fontsCss.match(/@font-face/g) || []).length === 3 && fontsCss.includes('unicode-range'), '字体按 unicode-range 切片加载')

console.log(`\n结果：${passed} 通过，${failed} 失败`)
fs.writeFileSync('/tmp/readbook-unit-result.json', JSON.stringify({ passed, failed, results }, null, 2))
process.exit(failed > 0 ? 1 : 0)
