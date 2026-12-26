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
for (const id of ['home-search', 'import-button', 'home-stats', 'home-settings', 'home-more']) {
  check(libraryPage.includes(`data-testid="${id}"`), `首页顶栏提供 ${id}`)
}
check(!libraryPage.includes('home-filter') && !libraryPage.includes('shelf-filters') && !libraryPage.includes('sort-select'), '首页已移除筛选/排序图标与抽屉（顶栏 5 个图标）')
check(libraryPage.includes('已经在书架上了') && libraryPage.includes('setQuery(\'\')'), '重复导入提示与导入后清空搜索已处理')
check(libraryPage.includes('cover-wall') && !libraryPage.includes('book-meta'), '首页书架为纯封面墙')
const pageTopBar = src('src/components/PageTopBar.tsx')
check(pageTopBar.includes('PageTopBar') && pageTopBar.includes('top-stats') && pageTopBar.includes('top-settings'), '宽屏顶栏组件提供统计/我的快捷入口')
const statsPageSrc = src('src/pages/StatsPage.tsx')
check(src('src/pages/NotesPage.tsx').includes('PageTopBar') && src('src/pages/MemoryPage.tsx').includes('PageTopBar') && statsPageSrc.includes('PageTopBar') && src('src/pages/SettingsPage.tsx').includes('PageTopBar'), '笔记/伴读/统计/我的接入宽屏顶栏')
check(!src('src/App.tsx').includes('home-shell'), '外壳不再区分首页/其它页（宽屏统一无左侧栏）')
check(styles.includes('padding-top: 145%') && !styles.includes('aspect-ratio') && !styles.includes('container-type') && !styles.includes('cqw'), '封面用 padding 占位，不依赖 aspect-ratio / 容器查询（兼容旧 WebView）')
check(!/inset:\s*0/.test(styles), '样式不使用 inset 简写（兼容旧 WebView）')
check(styles.includes('0.3.2') && styles.includes('justify-self: stretch') && /\.book-cover-wrap \{\s*width: 100%;/.test(styles), '封面墙卡片显式撑满列宽（旧 WebView 网格项不拉伸时的兜底）')
check(libraryPage.includes('buildLayoutDiagnostics') && libraryPage.includes('data-testid="home-diag"') && libraryPage.includes('diag-text'), '首页「更多」提供布局诊断信息')
check(styles.includes('min-height: 100vh') && styles.includes('min-height: 100dvh'), 'dvh 提供 vh 回退')
check(/\.app-nav \{\s*display: none;/.test(styles) && styles.includes('.page-top'), '宽屏隐藏左侧栏，提供顶栏样式')
check(src('src/lib/pdf.ts').includes('onProgress') && libraryPage.includes('import-page-progress') && libraryPage.includes('正在整理正文'), 'PDF 导入显示逐页整理进度')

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
