// readbook E2E · 导入与格式：DOCX / ODT / HTML 导入阅读 + 不支持格式提示
// 用法：cd app && node scripts/build-fixtures.mjs && source ../tools/browser-env.sh && node tests/e2e-formats.mjs
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/'
const SHOTS = process.env.SHOTS_DIR || '/tmp/e2e-formats'
const CHROME = process.env.CHROME_BIN || '/root/.cache/ms-playwright/chromium-1248/chrome-linux-arm64/chrome'
const FIX = path.resolve('tests/fixtures')
fs.mkdirSync(SHOTS, { recursive: true })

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

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
})
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'zh-CN',
})
const page = await ctx.newPage()
const consoleErrors = []
page.on('console', (m) => {
  if (m.type() === 'error' && !/Failed to load resource.*40[04]/.test(m.text())) consoleErrors.push(m.text())
})
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message))

async function dbRows(store) {
  return page.evaluate(
    (store) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('readbook-db-v1')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const req = db.transaction(store, 'readonly').objectStore(store).getAll()
          req.onsuccess = () => {
            const rows = req.result
            db.close()
            resolve(rows)
          }
          req.onerror = () => reject(req.error)
        }
      }),
    store,
  )
}

async function importFile(file, expectCount) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), page.locator('[data-testid="import-button"]').click()])
  await chooser.setFiles(path.join(FIX, file))
  if (expectCount) {
    await page.waitForFunction((n) => document.querySelectorAll('.book-card').length >= n, expectCount, { timeout: 20000 }).catch(() => {})
  }
  await page.waitForTimeout(900)
}

async function openBook(title) {
  await page.goto(BASE + '#/shelf', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.book-card', { timeout: 15000 })
  await page.waitForTimeout(400)
  await page.locator('.book-card', { hasText: title }).first().click()
  await page.waitForSelector('.reader-page, [data-testid="book-info"]', { timeout: 12000 })
  await page.waitForTimeout(450)
  if (await page.locator('[data-testid="book-info"]').count()) {
    await page.locator('[data-testid="info-read"]').click()
    await page.waitForSelector('.reader-page', { timeout: 15000 })
    await page.waitForTimeout(450)
  }
}

// 长按封面打开书籍信息（评分、标签、格式、作者、简介等都在这里）
async function openInfo(title) {
  await page.goto(BASE + '#/shelf', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.book-card', { timeout: 15000 })
  await page.waitForTimeout(500)
  const card = page.locator('.book-card', { hasText: title }).first()
  const b = await card.boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(700)
  await page.mouse.up()
  await page.waitForSelector('[data-testid="book-info"]', { timeout: 8000 })
  await page.waitForTimeout(400)
}

async function startReading() {
  if (await page.locator('[data-testid="book-info"]').count()) {
    await page.locator('[data-testid="info-read"]').click()
    await page.waitForSelector('.reader-page', { timeout: 15000 })
    await page.waitForTimeout(450)
  }
  await page.waitForSelector('.reader-page', { timeout: 15000 })
  await page.waitForSelector('[data-testid="vertical-reader"], .flow-content', { timeout: 12000 })
  // 默认是上下滑动；若当前偏好已经是左右翻页则保持；需要时切到左右翻页验证流式分页/目录/正文
  if (await page.locator('[data-testid="vertical-reader"]').count()) {
    await page.waitForTimeout(600)
    if (await page.locator('.reader-page.chrome-hidden').count()) {
      await page.mouse.click(195, 420)
      await page.waitForTimeout(400)
    }
    await page.locator('.r-aa-btn').click()
    await page.waitForSelector('.sheet', { timeout: 5000 })
    await page.waitForTimeout(300)
    await page.locator('[data-testid="flip-horizontal"]').click()
    await page.waitForTimeout(800)
    await page.locator('.sheet .sheet-head button.icon-btn').first().click()
  }
  await page.waitForSelector('.flow-content', { timeout: 12000 })
  await page.waitForTimeout(700)
}

async function openToc() {
  if (await page.locator('.reader-page.chrome-hidden').count()) {
    await page.mouse.click(195, 420)
    await page.waitForTimeout(450)
  }
  await page.locator('.r-top button[aria-label="目录"]').click()
  await page.waitForSelector('[data-testid="reader-panel"]', { timeout: 5000 })
  await page.waitForTimeout(420)
}

console.log('\n[1] 首启 + 导入 DOCX / ODT / HTML')
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.querySelectorAll('.book-card').length >= 6, null, { timeout: 30000 })
await page.waitForTimeout(600)

await importFile('雨天札记.docx', 7)
check((await page.locator('.book-card').count()) === 7, '导入 DOCX 后书架 7 本', `count=${await page.locator('.book-card').count()}`)
check((await page.locator('.book-card', { hasText: '雨天札记' }).count()) === 1, 'DOCX 标题取自文档属性')
check((await page.locator('.book-card', { hasText: '林间' }).count()) === 1, 'DOCX 作者取自文档属性')

await importFile('四季的院子.odt', 8)
check((await page.locator('.book-card').count()) === 8, '导入 ODT 后书架 8 本')
check((await page.locator('.book-card', { hasText: '四季的院子' }).count()) === 1, 'ODT 标题取自 meta.xml')
check((await page.locator('.book-card', { hasText: '周小满' }).count()) === 1, 'ODT 作者取自 meta.xml')

await importFile('海边札记.html', 9)
check((await page.locator('.book-card').count()) === 9, '导入 HTML 后书架 9 本')
check((await page.locator('.book-card', { hasText: '海边札记' }).count()) === 1, 'HTML 标题取自 <title>')
check((await page.locator('.book-card', { hasText: '许潮生' }).count()) === 1, 'HTML 作者取自 meta author')
await page.screenshot({ path: path.join(SHOTS, '01-shelf-9-books.png'), fullPage: true })

const imported = (await dbRows('books')).filter((b) => b.source === 'import')
check(imported.length === 3, '数据库记录 3 本导入书', `n=${imported.length}`)
check(imported.every((b) => b.hasContent && b.wordCount > 20), '导入书均有正文与字数')
check(imported.every((b) => Boolean(b.cover)), '导入书均有占位封面')
const chunks = await dbRows('chunks')
for (const title of ['雨天札记', '四季的院子', '海边札记']) {
  const b = imported.find((x) => x.title === title)
  check(Boolean(b) && chunks.some((c) => c.bookId === b.id), `《${title}》已建检索块`)
}

console.log('\n[2] 阅读 DOCX《雨天札记》')
await openInfo('雨天札记')
check((await page.locator('.bi-chips').innerText()).toUpperCase().includes('DOCX'), 'DOCX 格式标签（书籍信息）')
check((await page.locator('.bi-meta').innerText()).includes('林间'), 'DOCX 书籍信息显示作者')
await page.locator('[data-testid="info-read"]').click()
await page.waitForSelector('.reader-page', { timeout: 15000 })
await page.waitForTimeout(450)
await startReading()
check((await page.locator('.flow-content .r-li').count()) >= 1, 'DOCX 列表项识别为列表样式')
await page.screenshot({ path: path.join(SHOTS, '02a-docx-first-chapter.png') })
await openToc()
const docxToc = await page.locator('[data-testid="reader-panel"] .toc-list').innerText()
check(docxToc.includes('第一章 雨天的书') && docxToc.includes('第二章 灯下'), 'DOCX 两章目录', docxToc.replace(/\s+/g, ' ').slice(0, 60))
await page.locator('[data-testid="reader-panel"] .toc-item', { hasText: '第二章 灯下' }).click()
await page.waitForTimeout(1100)
const docxBody = await page.locator('.flow-content').innerText()
check(docxBody.includes('灯下读旧信'), 'DOCX 正文渲染', docxBody.slice(0, 40).replace(/\n/g, ' '))
await page.screenshot({ path: path.join(SHOTS, '02-docx-reader.png') })
await page.locator('.r-back').click()
await page.waitForSelector('.book-card', { timeout: 12000 })
await page.waitForTimeout(500)

console.log('\n[3] 阅读 ODT《四季的院子》')
await openInfo('四季的院子')
check((await page.locator('.bi-chips').innerText()).toUpperCase().includes('ODT'), 'ODT 格式标签（书籍信息）')
await page.locator('[data-testid="info-read"]').click()
await page.waitForSelector('.reader-page', { timeout: 15000 })
await page.waitForTimeout(450)
await startReading()
await openToc()
const odtToc = await page.locator('[data-testid="reader-panel"] .toc-list').innerText()
check(odtToc.includes('第一辑 早春') && odtToc.includes('第二辑 长夏'), 'ODT 两章目录', odtToc.replace(/\s+/g, ' ').slice(0, 60))
await page.locator('[data-testid="reader-panel"] .toc-item', { hasText: '第二辑 长夏' }).click()
await page.waitForTimeout(1100)
const odtBody = await page.locator('.flow-content').innerText()
check(odtBody.includes('蝉声把午后拉得很长'), 'ODT 正文渲染', odtBody.slice(0, 40).replace(/\n/g, ' '))
await page.screenshot({ path: path.join(SHOTS, '03-odt-reader.png') })
await page.locator('.r-back').click()
await page.waitForSelector('.book-card', { timeout: 12000 })
await page.waitForTimeout(500)

console.log('\n[4] 阅读 HTML《海边札记》')
await openInfo('海边札记')
check((await page.locator('.bi-chips').innerText()).toUpperCase().includes('HTML'), 'HTML 格式标签（书籍信息）')
check((await page.locator('.bi-desc').innerText()).includes('潮水与沙子'), 'HTML description 取自 meta')
await page.locator('[data-testid="info-read"]').click()
await page.waitForSelector('.reader-page', { timeout: 15000 })
await page.waitForTimeout(450)
await startReading()
await openToc()
const htmlToc = await page.locator('[data-testid="reader-panel"] .toc-list').innerText()
check(htmlToc.includes('一 潮声') && htmlToc.includes('二 沙上的字'), 'HTML 两章目录', htmlToc.replace(/\s+/g, ' ').slice(0, 60))
await page.locator('[data-testid="reader-panel"] .toc-item', { hasText: '二 沙上的字' }).click()
await page.waitForTimeout(1100)
const htmlBody = await page.locator('.flow-content').innerText()
check(htmlBody.includes('在沙上写了半个下午的字'), 'HTML 正文渲染', htmlBody.slice(0, 40).replace(/\n/g, ' '))
check(htmlBody.includes('可写下的时候'), 'HTML 段落完整')
await page.screenshot({ path: path.join(SHOTS, '04-html-reader.png') })
await page.locator('.r-back').click()
await page.waitForSelector('.book-card', { timeout: 12000 })
await page.waitForTimeout(500)

console.log('\n[5] 导入 PDF：显示逐页整理进度')
await page.goto(BASE + '#/shelf', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.book-card', { timeout: 10000 })
await page.waitForTimeout(400)
{
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), page.locator('[data-testid="import-button"]').click()])
  await chooser.setFiles(path.join(FIX, '长夜.pdf'))
  let progressText = ''
  try {
    await page.waitForSelector('[data-testid="import-page-progress"]', { timeout: 6000 })
    progressText = await page.locator('[data-testid="import-page-progress"]').innerText()
  } catch {}
  check(/第 \d+ \/ 120 页/.test(progressText), '导入 PDF 时显示逐页整理进度', progressText.replace(/\s+/g, ' ').slice(0, 50))
  await page.waitForFunction(() => !document.querySelector('.import-overlay'), null, { timeout: 30000 }).catch(() => {})
  await page.waitForTimeout(900)
  check((await page.locator('.book-card').count()) === 10, 'PDF《长夜》导入后出现在首页')
  const pdfBook = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('readbook-db-v1')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const req = db.transaction(['books', 'contents'], 'readonly').objectStore('books').getAll()
          req.onsuccess = () => {
            const book = req.result.find((b) => b.title === '长夜')
            if (!book) return resolve({ found: false })
            const cReq = db.transaction('contents', 'readonly').objectStore('contents').get(book.id)
            cReq.onsuccess = () => {
              db.close()
              resolve({ found: true, format: book.format, pageCount: cReq.result?.content?.pageCount || 0, textPages: cReq.result?.content?.textPages?.length || 0 })
            }
            cReq.onerror = () => reject(cReq.error)
          }
          req.onerror = () => reject(req.error)
        }
      }),
  )
  check(Boolean(pdfBook.found) && pdfBook.format === 'pdf' && pdfBook.pageCount === 120 && pdfBook.textPages === 120, 'PDF 导入后保留 120 页与页内文字', JSON.stringify(pdfBook))
  const pdfRow = page.locator('[data-testid="book-card"]').filter({ hasText: '长夜' })
  check((await pdfRow.count()) === 1, '首页显示《长夜》封面卡片')
}

console.log('\n[5b] PDF 标题目录与上下滑动（带目录.pdf）')
await page.goto(BASE + '#/shelf', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.book-card', { timeout: 10000 })
await page.waitForTimeout(400)
await importFile('带目录.pdf', 11)
await page.waitForFunction(() => !document.querySelector('.import-overlay'), null, { timeout: 30000 }).catch(() => {})
await page.waitForTimeout(900)
check((await page.locator('.book-card').count()) === 11, '《带目录》导入后书架 11 本', `count=${await page.locator('.book-card').count()}`)
await openBook('带目录')
await page.waitForTimeout(1000)
// 翻页偏好是全局的：前面的文字书已切成左右翻页，这里先切回上下滑动再看垂直整页效果
if ((await page.locator('.reader-page[data-flip="vertical"]').count()) === 0) {
  if (await page.locator('.reader-page.chrome-hidden').count()) {
    await page.mouse.click(195, 420)
    await page.waitForTimeout(400)
  }
  await page.locator('.r-aa-btn').click()
  await page.waitForSelector('.sheet', { timeout: 5000 })
  await page.waitForTimeout(300)
  await page.locator('[data-testid="flip-vertical"]').click()
  await page.waitForTimeout(900)
  await page.locator('.sheet .sheet-head button.icon-btn').first().click()
}
await page.waitForSelector('[data-testid="vertical-paged-reader"]', { timeout: 12000 })
await page.waitForFunction(
  () => {
    const c = document.querySelector('[data-testid="pdf-canvas"]')
    return c && c.width > 100
  },
  null,
  { timeout: 12000 },
).catch(() => {})
await page.waitForTimeout(700)
check((await page.locator('.reader-page[data-flip="vertical"]').count()) === 1, '带目录 PDF 默认上下滑动')
check((await page.locator('[data-testid="page-indicator"]').innerText()).includes('第 1 / 5 页'), '带目录 PDF 起始第 1 / 5 页')
// 左侧目录：按标题列出
await openToc()
await page.waitForSelector('[data-testid="reader-panel"] .rp-outline-list', { timeout: 6000 }).catch(() => {})
const outlineCount = await page.locator('[data-testid="reader-panel"] [data-testid="panel-outline-item"]').count()
const outlineText = await page.locator('[data-testid="reader-panel"] .rp-outline-list').innerText().catch(() => '')
check(outlineCount === 5, 'PDF 目录按标题列出 5 条', `count=${outlineCount}`)
check(
  outlineText.includes('第一章 雾港') && outlineText.includes('第二章 灯塔'),
  'PDF 目录项显示章节标题（而非页码）',
  outlineText.replace(/\s+/g, ' ').slice(0, 60),
)
await page.screenshot({ path: path.join(SHOTS, '06-pdf-outline-toc.png') })
await page.locator('[data-testid="panel-outline-item"]', { hasText: '第二章 灯塔' }).click()
await page.waitForTimeout(1300)
check((await page.locator('[data-testid="page-indicator"]').innerText()).includes('第 3 / 5 页'), '点击目录标题跳到第 3 页（第二章 灯塔）')
check((await page.locator('[data-testid="reader-panel"]').count()) === 0, '选标题后左侧目录关闭（手机）')
// 上下滑动到第 4 页
await page.evaluate(() => {
  const s = document.querySelector('.vp-scroller')
  const el = document.querySelector('.vp-page[data-page="3"]')
  if (s && el) s.scrollTop = el.offsetTop - 12
})
await page.waitForTimeout(1200)
check((await page.locator('[data-testid="page-indicator"]').innerText()).includes('第 4 / 5 页'), 'PDF 上下滑动到第 4 页')
// 目录可切回按页码
await openToc()
await page.locator('[data-testid="toc-mode-pages"]').click()
await page.waitForTimeout(500)
check((await page.locator('[data-testid="reader-panel"] .page-cell').count()) === 5, '目录可切回按页码（5 页）')
await page.locator('[data-testid="reader-panel"] .page-cell').first().click()
await page.waitForTimeout(1200)
check((await page.locator('[data-testid="page-indicator"]').innerText()).includes('第 1 / 5 页'), '按页码目录可跳回第 1 页')
// 切到左右翻页
if (await page.locator('.reader-page.chrome-hidden').count()) {
  await page.mouse.click(195, 420)
  await page.waitForTimeout(450)
}
await page.locator('.r-aa-btn').click()
await page.waitForSelector('.sheet', { timeout: 5000 })
await page.waitForTimeout(300)
await page.locator('[data-testid="flip-horizontal"]').click()
await page.waitForTimeout(900)
await page.locator('.sheet .sheet-head button.icon-btn').first().click()
await page.waitForSelector('.paged-reader', { timeout: 10000 })
await page.waitForTimeout(900)
check(
  (await page.locator('.reader-page[data-flip="horizontal"]').count()) === 1 && (await page.locator('.paged-reader .paged-box').count()) === 1,
  '带目录 PDF 可切换为左右翻页',
)
await page.screenshot({ path: path.join(SHOTS, '07-pdf-outline-paged.png') })
await page.locator('.r-back').click()
await page.waitForSelector('.book-card', { timeout: 12000 })
await page.waitForTimeout(500)

console.log('\n[6] 不支持的格式给出明确提示')
await page.goto(BASE + '#/shelf', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.book-card', { timeout: 10000 })
await page.waitForTimeout(400)
// 临时生成一个 .mobi 文件
const mobi = path.join(SHOTS, '旧书.mobi')
fs.writeFileSync(mobi, Buffer.from('fake mobi content'))
{
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), page.locator('[data-testid="import-button"]').click()])
  await chooser.setFiles(mobi)
  await page.waitForSelector('.modal-card', { timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(500)
  const modalText = await page.locator('.modal-card').innerText().catch(() => '')
  check(modalText.includes('MOBI') || modalText.includes('暂不支持'), 'MOBI 文件给出不支持提示', modalText.replace(/\s+/g, ' ').slice(0, 90))
  await page.screenshot({ path: path.join(SHOTS, '05-unsupported.png') })
  // 关闭弹窗
  const okBtn = page.locator('.modal-card .btn, .modal-card button').last()
  if (await okBtn.count()) await okBtn.click()
  await page.waitForTimeout(600)
}
check((await page.locator('.book-card').count()) === 11, '不支持的文件未加入书架')

check(consoleErrors.length === 0, '全程无控制台报错', consoleErrors.slice(0, 2).join(' | '))
console.log(`\n结果：${passed} 通过，${failed} 失败`)
fs.writeFileSync(path.join(SHOTS, 'result.json'), JSON.stringify({ passed, failed, results, consoleErrors }, null, 2))
await browser.close()
process.exit(failed > 0 ? 1 : 0)
