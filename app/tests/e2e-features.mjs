// readbook E2E · 扩展链路：PDF/CBZ/EPUB/FB2/MD 阅读、AI 模拟 SSE、备份恢复、桌面布局
// 用法：cd app && source ../tools/browser-env.sh && node tests/e2e-features.mjs
import { chromium } from 'playwright-core'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/'
const SHOTS = process.env.SHOTS_DIR || '/tmp/e2e-features'
const CHROME = process.env.CHROME_BIN || '/root/.cache/ms-playwright/chromium-1248/chrome-linux-arm64/chrome'
const AI_PORT = 4188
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

// ---------- 模拟 AI 服务（OpenAI 兼容 SSE） ----------
const aiRequests = []
let aiFail = false
const server = http.createServer((req, res) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors)
    res.end()
    return
  }
  let raw = ''
  req.on('data', (c) => (raw += c))
  req.on('end', () => {
    let body = {}
    try {
      body = JSON.parse(raw)
    } catch {
      /* ignore */
    }
    aiRequests.push({ url: req.url, headers: req.headers, body })
    if (aiFail) {
      res.writeHead(500, { ...cors, 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'mock 服务故意失败' } }))
      return
    }
    const msgs = Array.isArray(body.messages) ? body.messages : []
    const textOf = (m) => (typeof m?.content === 'string' ? m.content : '')
    const isTest = msgs.some((m) => textOf(m).includes('连接测试') || textOf(m).includes('只回复四个字'))
    const content = isTest
      ? '连接成功'
      : '根据你书架里的原文：记忆不是仓库，它更像落进土里的雨，慢慢渗进你心里 [1]；而重读，是给旧句子发新芽 [2]。'
    res.writeHead(200, {
      ...cors,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    })
    let closed = false
    res.on('close', () => (closed = true))
    const pieces = content.match(/.{1,5}/gu) || []
    let i = 0
    const tick = () => {
      if (closed) return
      if (i >= pieces.length) {
        try {
          res.write(`data: ${JSON.stringify({ id: 'mock', choices: [{ delta: {} }] })}\n\n`)
          res.write('data: [DONE]\n\n')
          res.end()
        } catch {
          /* ignore */
        }
        return
      }
      try {
        res.write(`data: ${JSON.stringify({ id: 'mock', choices: [{ delta: { content: pieces[i++] } }] })}\n\n`)
      } catch {
        /* ignore */
      }
      setTimeout(tick, 12)
    }
    tick()
  })
})
await new Promise((resolve) => server.listen(AI_PORT, '127.0.0.1', resolve))

// ---------- 浏览器 ----------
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
  acceptDownloads: true,
})
const page = await ctx.newPage()
const consoleErrors = []
page.on('console', (m) => {
  if (m.type() !== 'error') return
  // 40x 为可选资源/故意关闭的模拟 AI 服务；ERR_CONNECTION_REFUSED 来自“AI 不可用时降级”用例
  if (/Failed to load resource.*(40[04]|ERR_CONNECTION_REFUSED)/.test(m.text())) return
  consoleErrors.push(m.text())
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

async function openBook(title) {
  await page.goto(BASE + '#/shelf', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.book-card', { timeout: 20000 })
  await page.waitForTimeout(400)
  await page.locator('.book-card', { hasText: title }).first().click()
  await page.waitForSelector('.reader-page, [data-testid="book-info"]', { timeout: 12000 })
  await page.waitForTimeout(600)
}

async function startReading() {
  if (await page.locator('[data-testid="book-info"]').count()) {
    await page.locator('[data-testid="info-read"]').click()
    await page.waitForSelector('.reader-page', { timeout: 15000 })
  }
  await page.waitForSelector('.reader-page', { timeout: 15000 })
  await page.waitForTimeout(900)
}

async function waitChrome() {
  if (await page.locator('.reader-page.chrome-hidden').count()) {
    await page.mouse.click(195, 420)
    await page.waitForTimeout(450)
  }
}

async function openSheetByLabel(label) {
  await waitChrome()
  await page.locator(`.reader-page button[aria-label="${label}"]`).click()
  await page.waitForSelector('.sheet', { timeout: 5000 })
  await page.waitForTimeout(300)
}

async function openReaderPanel(tab = 'toc') {
  await waitChrome()
  const btn = tab === 'ai' ? '[data-testid="reader-ai-button"]' : '.r-top button[aria-label="目录"]'
  await page.locator(btn).click()
  await page.waitForSelector('[data-testid="reader-panel"]', { timeout: 5000 })
  await page.waitForTimeout(420)
}

async function closeSheet() {
  const close = page.locator('.sheet .sheet-head button.icon-btn').first()
  if (await close.count()) await close.click()
  else await page.keyboard.press('Escape')
  await page.waitForTimeout(350)
}

async function readerBack() {
  await waitChrome()
  await page.locator('.r-back').click()
  await page.waitForSelector('.book-card', { timeout: 12000 })
  await page.waitForTimeout(900)
}

// 默认是上下滑动；需要测试左右翻页 / 逐句聚焦 / 划词时，用 Aa 切到左右翻页
async function toHorizontal() {
  await openSheetByLabel('阅读设置')
  const h = page.locator('[data-testid="flip-horizontal"]')
  if ((await h.count()) && !(await h.evaluate((el) => el.classList.contains('is-on')))) {
    await h.click()
    await page.waitForTimeout(800)
  }
  await closeSheet()
  await page.waitForTimeout(500)
}

const stageClick = async (x, y = 430) => {
  await page.mouse.click(x, y)
  await page.waitForTimeout(650)
}

async function selectInReader(needleLen = 8, variant = 0) {
  const res = await page.evaluate(
    ({ needleLen, variant }) => {
      const frame = document.querySelector('.flow-frame')
      if (!frame) return 'no-frame'
      const fr = frame.getBoundingClientRect()
      const paras = Array.from(document.querySelectorAll('.flow-content .r-p')).filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.left < fr.right && r.right > fr.left && r.top < fr.bottom && r.bottom > fr.top
      })
      if (!paras.length) return 'no-paragraph'
      const candidates = []
      const isInside = (r) => r.width > 0 && r.left >= fr.left + 2 && r.right <= fr.right - 2 && r.top >= fr.top + 6 && r.bottom <= fr.bottom - 6
      const tmp = document.createRange()
      for (const p of paras) {
        const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT)
        let node
        while ((node = walker.nextNode())) {
          const text = node.textContent || ''
          if (text.trim().length < needleLen) continue
          const okIdx = []
          for (let i = 0; i < text.length; i++) {
            if (/\s/.test(text[i])) continue
            tmp.setStart(node, i)
            tmp.setEnd(node, i + 1)
            if (isInside(tmp.getBoundingClientRect())) okIdx.push(i)
          }
          for (let a = 0; a + needleLen <= okIdx.length; a++) {
            let contiguous = true
            for (let k = 1; k < needleLen; k++) {
              if (okIdx[a + k] !== okIdx[a + k - 1] + 1) {
                contiguous = false
                break
              }
            }
            if (contiguous) {
              candidates.push({ node, start: okIdx[a], len: needleLen })
              break
            }
          }
          if (candidates.length > 12) break
        }
      }
      if (!candidates.length) return 'no-visible-run'
      const c = candidates[Math.min(variant, candidates.length - 1)]
      const range = document.createRange()
      range.setStart(c.node, c.start)
      range.setEnd(c.node, c.start + c.len)
      const sel = window.getSelection()
      sel.removeAllRanges()
      sel.addRange(range)
      return 'ok'
    },
    { needleLen, variant },
  )
  if (res !== 'ok') return res
  try {
    await page.waitForSelector('.sel-toolbar', { timeout: 3000 })
  } catch {
    return 'no-toolbar'
  }
  return 'ok'
}

// ============================================================
console.log('\n[1] 首启示例书')
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.querySelectorAll('.book-card').length >= 6, null, { timeout: 30000 })
await page.waitForTimeout(700)
check((await page.locator('.book-card').count()) === 6, '6 本示例书就绪')

console.log('\n[2] PDF 整页阅读（二十四节气）')
await openBook('二十四节气')
await startReading()
await page.waitForSelector('.reader-page.kind-pdf', { timeout: 10000 })
await page.waitForFunction(
  () => {
    const c = document.querySelector('[data-testid="pdf-canvas"]')
    return c && !c.classList.contains('is-loading') && c.width > 100
  },
  null,
  { timeout: 15000 },
).catch(() => {})
check((await page.locator('.reader-page.kind-pdf').count()) === 1, 'PDF 阅读器打开')
check(
  (await page.locator('.reader-page[data-flip="vertical"]').count()) === 1 && (await page.locator('[data-testid="vertical-paged-reader"]').count()) === 1,
  'PDF 默认上下滑动（竖向连续整页）',
)
check((await page.locator('[data-testid="page-indicator"]').innerText()).includes('第 1 / 6 页'), 'PDF 页码为第 1 / 6 页')
check((await page.locator('.r-top button[aria-label="目录"]').count()) === 1, 'PDF 顶栏有目录')
const pdfTocBox = await page.locator('[data-testid="reader-toc-button"]').boundingBox()
const pdfHeadBox = await page.locator('.r-heading').boundingBox()
check(
  Boolean(pdfTocBox && pdfHeadBox && pdfTocBox.x + pdfTocBox.width <= pdfHeadBox.x + 2 && pdfTocBox.x < 90),
  'PDF 目录开关在顶栏左侧',
  JSON.stringify({ toc: pdfTocBox && Math.round(pdfTocBox.x), head: pdfHeadBox && Math.round(pdfHeadBox.x) }),
)
check((await page.locator('.r-top button[aria-label="全文搜索"]').count()) === 1, 'PDF 顶栏有全文搜索')
check((await page.locator('.r-top button[aria-label="阅读设置"]').count()) === 1, 'PDF 顶栏有阅读设置（Aa）')
check((await page.locator('.r-bottom button[aria-label="逐句聚焦"]').count()) === 0, 'PDF 底栏无逐句聚焦')
check((await page.locator('.r-bottom button[aria-label="批注与书签"]').count()) === 1, 'PDF 底栏有书签')
await page.screenshot({ path: path.join(SHOTS, '01-pdf-page1.png') })

// 0.4.2：PDF 文字层可划选、划线进批注列表；双指捏合放大
await page.waitForSelector('.pdf-layer .pdf-span', { timeout: 15000 })
const pdfSpans = await page.locator('.pdf-layer .pdf-span').count()
check(pdfSpans > 40, 'PDF 页面叠有可选中文字层', `spans=${pdfSpans}`)
const pickSpan = await page.evaluate(() => {
  const els = Array.from(document.querySelectorAll('.pdf-layer .pdf-span')).filter((e) => {
    const q = e.getBoundingClientRect()
    return q.width > 30 && q.height < 60 && q.y > 150 && q.y + q.height < 780
  })
  const el = els[Math.min(2, els.length - 1)]
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { text: el.textContent || '', x: r.x, y: r.y, w: r.width, h: r.height }
})
check(Boolean(pickSpan), 'PDF 文字层有可选中的文本行', JSON.stringify(pickSpan))
if (pickSpan) {
  await page.mouse.move(pickSpan.x + 3, pickSpan.y + pickSpan.h / 2)
  await page.mouse.down()
  await page.mouse.move(pickSpan.x + pickSpan.w - 3, pickSpan.y + pickSpan.h / 2, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(500)
  const selText = (await page.evaluate(() => window.getSelection()?.toString() || '')).trim()
  check(selText.length > 0 && (await page.locator('.sel-toolbar').count()) === 1, 'PDF 拖选文字后出现划线工具条', selText)
  await page.locator('.sel-toolbar .hl-dot').first().click()
  await page.waitForTimeout(800)
  check((await page.locator('.pdf-hl').count()) >= 1, 'PDF 划选后可生成高亮')
  await openSheetByLabel('批注与书签')
  await page.waitForTimeout(500)
  const pdfMarkMeta = await page.locator('.sheet .mark-meta .mark-chapter').allInnerTexts()
  check(pdfMarkMeta.some((t) => t.includes('第 1 页')), 'PDF 批注在列表中显示页码', JSON.stringify(pdfMarkMeta))
  // 删除这条 PDF 划线（后续备份/恢复用例按总计 2 条划线断言）
  await page.locator('.sheet button[aria-label="删除划线"]').first().click()
  await page.waitForTimeout(900)
  check((await page.locator('.sheet .mark-item').count()) === 0, 'PDF 批注可删除')
  await closeSheet()
  await page.waitForTimeout(400)
}
// 双指捏合（CDP 触摸）：PDF 放大
const cdpPinch = await page.context().newCDPSession(page)
await cdpPinch.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 })
const tp2 = (x1, y1, x2, y2) => [{ x: x1, y: y1, id: 1 }, { x: x2, y: y2, id: 2 }]
await cdpPinch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp2(140, 430, 260, 430) })
for (let i = 1; i <= 6; i++) {
  await cdpPinch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp2(140 - i * 14, 430, 260 + i * 14, 430) })
  await page.waitForTimeout(30)
}
await cdpPinch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
await page.waitForTimeout(900)
const zPinched = await page.locator('[data-testid="zoom-value"]').innerText()
check(parseInt(zPinched, 10) > 100, '双指捏合可放大 PDF 页面', zPinched)
await page.locator('[data-testid="zoom-reset"]').click()
await page.waitForTimeout(900)
check((await page.locator('[data-testid="zoom-value"]').innerText()).includes('100%'), '双指放大后可一键回到 100%')

// 上下滑动：滚到第 3 页位置，页码跟随
await page.evaluate(() => {
  const s = document.querySelector('.vp-scroller')
  const el = document.querySelector('.vp-page[data-page="2"]')
  if (s && el) s.scrollTop = el.offsetTop - 12
})
await page.waitForTimeout(1100)
const pdfInd2 = await page.locator('[data-testid="page-indicator"]').innerText()
check(pdfInd2.includes('第 3 / 6 页'), '上下滑动后 PDF 页码跟随', pdfInd2)
// 上下滑动模式点内容区只收工具栏、不翻页
await stageClick(330)
check((await page.locator('.reader-page.chrome-hidden').count()) === 1, '上下滑动时点内容区收起工具栏')
check((await page.locator('[data-testid="page-indicator"]').innerText()).includes('第 3 / 6 页'), '上下滑动时点两侧不翻页')

// 缩放：放大到 150%，画布重新渲染且无并发报错；放大后打开目录也不报错
await waitChrome()
await page.locator('[data-testid="zoom-in"]').click()
await page.waitForTimeout(500)
await page.locator('[data-testid="zoom-in"]').click()
await page.waitForTimeout(1500)
const zVal = await page.locator('[data-testid="zoom-value"]').innerText()
const zInfo = await page.evaluate(() => {
  const c = document.querySelector('.vp-page[data-page="2"] canvas')
  const r = c?.getBoundingClientRect()
  return { styleW: c?.style.width || '', w: r ? Math.round(r.width) : 0, err: document.querySelector('.vp-status-err')?.textContent || '' }
})
check(
  zVal.includes('150%') && zInfo.w > 500 && zInfo.styleW !== '' && Math.abs(zInfo.w - parseFloat(zInfo.styleW)) <= 2 && !zInfo.err,
  'PDF 上下滑动可放大到 150%（画布重新渲染、无报错）',
  JSON.stringify({ zVal, ...zInfo }),
)
await page.locator('[data-testid="reader-toc-button"]').click()
await page.waitForTimeout(1000)
check((await page.locator('.vp-status-err').count()) === 0 && (await page.locator('.paged-error').count()) === 0, '放大后打开目录不报画布渲染错误')
await page.locator('[data-testid="panel-close-toc"]').click()
await page.waitForTimeout(500)
await page.locator('[data-testid="zoom-reset"]').click()
await page.waitForTimeout(900)
check((await page.locator('[data-testid="zoom-value"]').innerText()).includes('100%'), 'PDF 可还原到 100%')

// 切到左右翻页
await openSheetByLabel('阅读设置')
check((await page.locator('[data-testid="flip-horizontal"]').count()) === 1, 'PDF 阅读设置含翻页方式')
await page.locator('[data-testid="flip-horizontal"]').click()
await page.waitForTimeout(900)
await closeSheet()
await page.waitForSelector('.paged-reader', { timeout: 10000 })
await page.waitForTimeout(1000)
check((await page.locator('.reader-page[data-flip="horizontal"]').count()) === 1, 'PDF 可切换为左右翻页')
const pdfInd3 = await page.locator('[data-testid="page-indicator"]').innerText()
check(pdfInd3.includes('第 3 / 6 页'), '切换翻页方式后仍停在当前页', pdfInd3)
await stageClick(330)
await page.waitForTimeout(900)
const pdfInd4 = await page.locator('[data-testid="page-indicator"]').innerText()
check(pdfInd4.includes('第 4 / 6 页'), '左右翻页时点右侧翻到下一页', pdfInd4)

// 放大后拖动平移：不触发翻页、不收起工具栏
await waitChrome()
await page.locator('[data-testid="zoom-in"]').click()
await page.waitForTimeout(1200)
const z2 = await page.locator('[data-testid="zoom-value"]').innerText()
check(z2.includes('125%'), '左右翻页可放大（125%）', z2)
const pbox = await page.locator('.paged-box').boundingBox()
await page.mouse.move(pbox.x + pbox.width / 2, pbox.y + pbox.height / 2)
await page.mouse.down()
await page.mouse.move(pbox.x + pbox.width / 2 - 34, pbox.y + pbox.height / 2 - 18, { steps: 6 })
await page.mouse.up()
await page.waitForTimeout(600)
const panT = await page.evaluate(() => document.querySelector('.paged-inner')?.style.transform || '')
check(panT.includes('scale(1.25)') && !panT.includes('translate3d(0px, 0px, 0px)'), '放大后拖动可平移画布', panT)
check((await page.locator('[data-testid="page-indicator"]').innerText()).includes('第 4 / 6 页'), '放大拖动不触发翻页')
if (await page.locator('.reader-page.chrome-hidden').count()) await waitChrome()
await page.locator('[data-testid="zoom-reset"]').click()
await page.waitForTimeout(800)
check((await page.locator('[data-testid="zoom-value"]').innerText()).includes('100%'), '左右翻页可还原到 100%')

// 目录页码跳转
await openReaderPanel('toc')
const cells = await page.locator('[data-testid="reader-panel"] .page-cell').count()
check(cells === 6, '页码侧栏列出 6 页', `cells=${cells}`)
await page.locator('[data-testid="reader-panel"] .page-cell').nth(3).click()
await page.waitForTimeout(1200)
check((await page.locator('[data-testid="reader-panel"]').count()) === 0, '选页后侧栏关闭（手机）')
check((await page.locator('[data-testid="page-indicator"]').innerText()).includes('第 4 / 6 页'), '页码目录跳到 PDF 第 4 页')
await page.screenshot({ path: path.join(SHOTS, '02-pdf-page4.png') })

// PDF 全文搜索
await openSheetByLabel('全文搜索')
await page.locator('.sheet-search-input').fill('立春')
await page.waitForTimeout(900)
const hits = await page.locator('.search-item').count()
check(hits >= 1, 'PDF 搜索“立春”有结果', `hits=${hits}`)
if (hits >= 1) {
  const hitText = await page.locator('.search-item').first().innerText()
  check(hitText.includes('立春'), '搜索命中内容含“立春”', hitText.slice(0, 40))
  await page.locator('.search-item').first().click()
  await page.waitForTimeout(1400)
  const ind = await page.locator('[data-testid="page-indicator"]').innerText()
  check(ind.includes('第 2 / 6 页'), '点击搜索结果跳到 PDF 第 2 页', ind)
}
if (await page.locator('.sheet').count()) await closeSheet()

// 书签
await openSheetByLabel('批注与书签')
await page.locator('.marks-add').click()
await page.waitForTimeout(1000)
const bmsAfterPdf = await dbRows('bookmarks')
check(bmsAfterPdf.length === 1, 'PDF 添加书签', `count=${bmsAfterPdf.length}`)
await page.screenshot({ path: path.join(SHOTS, '03-pdf-bookmark.png') })
await closeSheet()
await page.waitForTimeout(3200)
await readerBack()
const pdfBook = (await dbRows('books')).find((b) => b.title === '二十四节气')
check(pdfBook && pdfBook.readSeconds > 0, 'PDF 阅读计时已记录', `readSeconds=${pdfBook && pdfBook.readSeconds}`)
check(Boolean(pdfBook && pdfBook.progress && pdfBook.progress.page === 1), 'PDF 进度页码已保存')
const pdfChunks = (await dbRows('chunks')).filter((c) => c.bookId === pdfBook.id)
check(pdfChunks.length >= 4, 'PDF 文字已建检索块', `chunks=${pdfChunks.length}`)

console.log('\n[3] CBZ 整页阅读（檐下）')
await openBook('檐下')
await startReading()
await page.waitForSelector('.reader-page.kind-cbz', { timeout: 10000 })
await page.waitForFunction(
  () => {
    const img = document.querySelector('.page-img')
    return img && img.complete && img.naturalWidth > 100
  },
  null,
  { timeout: 15000 },
).catch(() => {})
const cbzSize = await page.evaluate(() => {
  const img = document.querySelector('.page-img')
  return img ? { w: img.naturalWidth, h: img.naturalHeight } : null
})
check(Boolean(cbzSize && cbzSize.w > 800), 'CBZ 画页图片已渲染', JSON.stringify(cbzSize))
check((await page.locator('.reader-page[data-flip="horizontal"]').count()) === 1, 'CBZ 继承当前翻页偏好（左右翻页）')
check((await page.locator('[data-testid="page-indicator"]').innerText()).includes('第 1 / 7 页'), 'CBZ 页码第 1 / 7 页')
check((await page.locator('.r-top button[aria-label="目录"]').count()) === 1, 'CBZ 顶栏有目录')
check((await page.locator('.r-top button[aria-label="全文搜索"]').count()) === 0, 'CBZ 顶栏无全文搜索')
check((await page.locator('.r-top button[aria-label="阅读设置"]').count()) === 1, 'CBZ 顶栏有 Aa')
await page.screenshot({ path: path.join(SHOTS, '04-cbz-page1.png') })
// 切到上下滑动
await openSheetByLabel('阅读设置')
await page.locator('[data-testid="flip-vertical"]').click()
await page.waitForTimeout(900)
await closeSheet()
await page.waitForSelector('[data-testid="vertical-paged-reader"]', { timeout: 10000 })
await page.waitForTimeout(1000)
check((await page.locator('.reader-page[data-flip="vertical"]').count()) === 1, 'CBZ 可切换为上下滑动')
// 上下滑动到第 3 页
await page.evaluate(() => {
  const s = document.querySelector('.vp-scroller')
  const el = document.querySelector('.vp-page[data-page="2"]')
  if (s && el) s.scrollTop = el.offsetTop - 12
})
await page.waitForTimeout(1200)
check((await page.locator('[data-testid="page-indicator"]').innerText()).includes('第 3 / 7 页'), 'CBZ 上下滑动后页码跟随')
// 切回左右翻页
await toHorizontal()
await page.waitForSelector('.paged-reader', { timeout: 10000 })
await page.waitForTimeout(1100)
check((await page.locator('.reader-page[data-flip="horizontal"]').count()) === 1, 'CBZ 可切回左右翻页')
check((await page.locator('[data-testid="page-indicator"]').innerText()).includes('第 3 / 7 页'), 'CBZ 切换翻页方式后仍停在当前页')
await stageClick(330)
await page.waitForTimeout(1000)
check((await page.locator('[data-testid="page-indicator"]').innerText()).includes('第 4 / 7 页'), 'CBZ 翻页后页码前进一页')
await openReaderPanel('toc')
await page.locator('[data-testid="reader-panel"] .page-cell').nth(4).click()
await page.waitForTimeout(1200)
check((await page.locator('[data-testid="page-indicator"]').innerText()).includes('第 5 / 7 页'), 'CBZ 页码侧栏跳到第 5 页')
await openSheetByLabel('批注与书签')
await page.locator('.marks-add').click()
await page.waitForTimeout(1000)
check((await dbRows('bookmarks')).length === 2, 'CBZ 添加书签')
await closeSheet()
await readerBack()
await page.screenshot({ path: path.join(SHOTS, '05-cbz-shelf.png') })

console.log('\n[4] EPUB 阅读（The Gift of the Magi）')
await openBook('The Gift of the Magi')
await startReading()
check((await page.locator('.reader-page.kind-flow').count()) === 1, 'EPUB 以文字书方式打开')
await page.waitForSelector('[data-testid="vertical-reader"], .flow-content', { timeout: 12000 })
if (await page.locator('[data-testid="vertical-reader"]').count()) {
  await toHorizontal()
  await page.waitForSelector('.flow-content', { timeout: 12000 })
}
await page.waitForTimeout(600)
await openReaderPanel('toc')
const tocText = await page.locator('[data-testid="reader-panel"] .toc-list').innerText()
const tocs = await page.locator('[data-testid="reader-panel"] .toc-item').count()
check(tocs === 3 && tocText.includes('I') && tocText.includes('III'), 'EPUB 目录列出三个部分', `${tocs} · ${tocText.replace(/\s+/g, ' ').slice(0, 80)}`)
await page.screenshot({ path: path.join(SHOTS, '06-epub-toc.png') })
await page.locator('[data-testid="reader-panel"] .toc-item').first().click()
await page.waitForTimeout(1200)
const epubBody = await page.locator('.flow-content').innerText()
check(epubBody.includes('One dollar and eighty-seven cents') || epubBody.includes('eighty-seven'), 'EPUB Part I 正文正确渲染', epubBody.slice(0, 60).replace(/\n/g, ' '))
await page.screenshot({ path: path.join(SHOTS, '07-epub-reader.png') })
await readerBack()

console.log('\n[5] FB2 与 MD 阅读')
await openBook('古文三篇')
await startReading()
check((await page.locator('.reader-page.kind-flow').count()) === 1, 'FB2 以文字书方式打开')
await page.waitForSelector('[data-testid="vertical-reader"], .flow-content', { timeout: 12000 })
if (await page.locator('[data-testid="vertical-reader"]').count()) {
  await toHorizontal()
  await page.waitForSelector('.flow-content', { timeout: 12000 })
}
await openReaderPanel('toc')
const fb2Toc = await page.locator('[data-testid="reader-panel"] .toc-list').innerText()
check(fb2Toc.includes('桃花源记') && fb2Toc.includes('陋室铭'), 'FB2 目录含桃花源记、陋室铭')
await page.locator('[data-testid="reader-panel"] .toc-item', { hasText: '陋室铭' }).click()
await page.waitForTimeout(1200)
const fb2Body = await page.locator('.flow-content').innerText()
check(fb2Body.includes('山不在高'), 'FB2 跳到陋室铭正文', fb2Body.slice(0, 50).replace(/\n/g, ' '))
await readerBack()

await openBook('readbook 手册')
await startReading()
check((await page.locator('.reader-page.kind-flow').count()) === 1, 'Markdown 以文字书方式打开')
await page.waitForSelector('[data-testid="vertical-reader"], .flow-content', { timeout: 12000 })
if (await page.locator('[data-testid="vertical-reader"]').count()) {
  await toHorizontal()
  await page.waitForSelector('.flow-content', { timeout: 12000 })
}
await openReaderPanel('toc')
await page.locator('[data-testid="reader-panel"] .toc-item', { hasText: '阅读记忆' }).first().click()
await page.waitForTimeout(1200)
const mdBody = await page.locator('.flow-content').innerText()
check(mdBody.includes('本机摘录') || mdBody.includes('检索索引'), 'MD 手册章节正文渲染', mdBody.slice(0, 60).replace(/\n/g, ' '))
await page.screenshot({ path: path.join(SHOTS, '08-md-reader.png') })
await readerBack()

console.log('\n[6] 为备份准备一条划线、一条笔记与一个书签')
// 长按封面打开书籍信息，设好状态、评分与标签，供备份恢复校验
await page.goto(BASE + '#/shelf', { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.querySelectorAll('.book-card').length >= 6, null, { timeout: 15000 })
await page.waitForTimeout(600)
{
  const card = page.locator('.book-card', { hasText: '慢读记' }).first()
  const cbox = await card.boundingBox()
  await page.mouse.move(cbox.x + cbox.width / 2, cbox.y + cbox.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(700)
  await page.mouse.up()
}
await page.waitForSelector('[data-testid="book-info"]', { timeout: 8000 })
await page.waitForTimeout(500)
await page.locator('.bi-wrap .status-seg-btn', { hasText: '在读' }).click()
await page.waitForTimeout(500)
{
  const third = page.locator('.bi-wrap .star-slot').nth(2)
  await third.scrollIntoViewIfNeeded()
  await page.waitForTimeout(350)
  const sbox = await third.boundingBox()
  await page.mouse.click(sbox.x + sbox.width * 0.8, sbox.y + sbox.height * 0.5)
  await page.waitForTimeout(500)
}
await page.locator('.bi-wrap .tag-add input').fill('重读')
await page.locator('.bi-wrap .tag-add button').click()
await page.waitForTimeout(700)
const slowPre = (await dbRows('books')).find((b) => b.title === '慢读记')
check(Boolean(slowPre && slowPre.status === 'reading' && slowPre.rating === 3 && slowPre.tags.includes('重读')), '慢读记状态/评分/标签已写入', JSON.stringify(slowPre && { s: slowPre.status, r: slowPre.rating, t: slowPre.tags }))
await page.locator('.sheet-head button.icon-btn').click()
await page.waitForTimeout(600)
await openBook('慢读记')
await startReading()
await page.waitForSelector('[data-testid="vertical-reader"], .flow-content', { timeout: 12000 })
if (await page.locator('[data-testid="vertical-reader"]').count()) {
  await toHorizontal()
  await page.waitForSelector('.flow-content', { timeout: 12000 })
}
await page.waitForTimeout(900)
const sel = await selectInReader(10, 0)
check(sel === 'ok', '慢读记选区工具条出现', sel)
if (sel === 'ok') {
  await page.locator('.sel-toolbar .hl-dot').nth(1).click()
  await page.waitForTimeout(1200)
}
const sel2 = await selectInReader(9, 1)
check(sel2 === 'ok', '慢读记第二处选区', sel2)
if (sel2 === 'ok') {
  await page.locator('.sel-toolbar .sel-note-btn').click()
  await page.waitForSelector('.note-modal', { timeout: 5000 })
  await page.locator('.note-input').fill('备份测试用的一条笔记。')
  await page.locator('.note-modal .note-foot-right .btn-primary').click()
  await page.waitForTimeout(1300)
}
await openSheetByLabel('批注与书签')
await page.locator('.marks-add').click()
await page.waitForTimeout(1000)
await closeSheet()
const preAnns = await dbRows('annotations')
const preBms = await dbRows('bookmarks')
check(preAnns.length === 2, '慢读记 2 条划线/笔记', `anns=${preAnns.length}`)
check(preBms.length === 3, '书签总数 3', `bms=${preBms.length}`)
await page.screenshot({ path: path.join(SHOTS, '09-marks-sheet-fixed.png') })
await page.waitForTimeout(1500)
await readerBack()

console.log('\n[7] AI 助手：配置、测试连接、流式回答与降级')
await page.goto(BASE + '#/settings', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.settings-page', { timeout: 10000 })
await page.waitForTimeout(700)
check((await page.locator('[data-testid="ai-toggle"]').getAttribute('aria-checked')) === 'false', 'AI 开关默认关闭')
await page.locator('[data-testid="ai-base-url"]').fill(`http://127.0.0.1:${AI_PORT}/v1`)
await page.locator('[data-testid="ai-model"]').fill('mock-model')
await page.locator('[data-testid="ai-key"]').fill('sk-test-123')
await page.locator('[data-testid="ai-toggle"]').click()
await page.waitForTimeout(500)
check((await page.locator('[data-testid="ai-toggle"]').getAttribute('aria-checked')) === 'true', 'AI 开关已打开')
await page.locator('[data-testid="ai-test"]').click()
await page.waitForSelector('.test-result.is-ok', { timeout: 10000 }).catch(() => {})
await page.waitForTimeout(400)
const testResult = await page.locator('.test-result').innerText().catch(() => '')
check(testResult.includes('连接成功'), '测试连接成功', testResult)
const testReq = aiRequests[aiRequests.length - 1]
check(Boolean(testReq && testReq.headers.authorization === 'Bearer sk-test-123'), '请求携带 Bearer 密钥')
check(Boolean(testReq && testReq.body.model === 'mock-model'), '请求使用填写的模型')
await page.screenshot({ path: path.join(SHOTS, '10-settings-ai.png') })

await page.goto(BASE + '#/memory', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.memory-welcome', { timeout: 10000 })
await page.waitForTimeout(1000)
const composerMode = await page.locator('.composer-mode').innerText()
check(composerMode.includes('AI 回答已开启'), '记忆页显示 AI 回答已开启', composerMode)
await page.locator('.question-chip', { hasText: '记忆为什么不是仓库' }).click()
const aiCardReady = await page
  .waitForFunction(
    () => {
      const cards = document.querySelectorAll('.msg-assistant-card')
      const last = cards[cards.length - 1]
      return last && !last.classList.contains('is-pending') && last.querySelector('.msg-content') && last.querySelector('.source-card')
    },
    null,
    { timeout: 15000 },
  )
  .then(() => true)
  .catch(() => false)
check(aiCardReady, 'AI 流式回答完成')
const aiCardText = await page.locator('.msg-assistant-card').last().innerText()
check(aiCardText.includes('AI 回答') && !aiCardText.includes('本机摘录'), '回答标记为 AI 回答', aiCardText.slice(0, 60).replace(/\n/g, ' '))
check(aiCardText.includes('落进土里') || aiCardText.includes('新芽'), '回答内容来自模型')
const citeCount = await page.locator('.msg-assistant-card').last().locator('.cite-ref').count()
check(citeCount >= 2, 'AI 回答含引用标记', `cites=${citeCount}`)
const aiSources = await page.locator('.msg-assistant-card').last().locator('.source-card').count()
check(aiSources >= 2, 'AI 回答附出处卡片', `sources=${aiSources}`)
const aiReq = aiRequests[aiRequests.length - 1]
const aiSys = aiReq?.body?.messages?.[0]?.content || ''
const aiUser = aiReq?.body?.messages?.[1]?.content || ''
check(aiSys.includes('出处') || aiSys.includes('标注'), '系统提示要求标注出处', aiSys.slice(0, 40))
check(aiUser.includes('记忆为什么不是仓库') && aiUser.includes('阅读记忆'), '用户消息含问题与检索片段', aiUser.slice(0, 60).replace(/\n/g, ' '))
await page.screenshot({ path: path.join(SHOTS, '11-memory-ai-answer.png'), fullPage: true })

// 关闭模拟服务 → 自动降级为本机摘录
aiFail = false
await new Promise((resolve) => {
  server.closeAllConnections?.()
  server.close(resolve)
})
await page.locator('.composer-box textarea').fill('重读有什么礼物？')
await page.locator('[data-testid="memory-send"]').click()
const fallbackReady = await page
  .waitForFunction(
    () => {
      const cards = document.querySelectorAll('.msg-assistant-card')
      const last = cards[cards.length - 1]
      const mode = last?.querySelector('.msg-mode')?.textContent || ''
      return last && !last.classList.contains('is-pending') && mode.includes('未接通') && last.querySelector('.source-card')
    },
    null,
    { timeout: 20000 },
  )
  .then(() => true)
  .catch(() => false)
check(fallbackReady, 'AI 不可用时自动降级为本机摘录')
const fbCardText = await page.locator('.msg-assistant-card').last().innerText()
check(fbCardText.includes('AI 未接通'), '降级回答标注“AI 未接通 · 本机摘录”', fbCardText.slice(0, 80).replace(/\n/g, ' '))
const fbSources = await page.locator('.msg-assistant-card').last().locator('.source-card').count()
check(fbSources >= 1, '降级回答仍附出处', `sources=${fbSources}`)
await page.screenshot({ path: path.join(SHOTS, '12-memory-fallback.png'), fullPage: true })

console.log('\n[8] 备份：导出文件 / 备份口令 / 清空 / 恢复')
await page.goto(BASE + '#/settings', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.settings-page', { timeout: 10000 })
await page.waitForTimeout(800)

let backupJson = null
let exportedAt = ''
try {
  await page.locator('[data-testid="export-backup"]').click()
  await page.waitForSelector('[data-testid="backup-json"]', { timeout: 15000 })
  await page.waitForTimeout(500)
  const jsonText = await page.locator('[data-testid="backup-json"]').inputValue()
  check(jsonText.startsWith('{') && jsonText.includes('"books"'), '导出弹窗展示备份 JSON 文本')
  backupJson = JSON.parse(jsonText)
  await page.screenshot({ path: path.join(SHOTS, '12a-export-modal.png') })
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.locator('[data-testid="download-json"]').click(),
  ])
  const file = path.join(SHOTS, 'backup.readbook.json')
  await download.saveAs(file)
  exportedAt = download.suggestedFilename()
  const rawBackup = fs.readFileSync(file, 'utf8')
  check(exportedAt.endsWith('.readbook.json'), '下载文件名以 .readbook.json 结尾', exportedAt)
  check(rawBackup === jsonText, '下载内容与弹窗文本一致')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(600)
  check(Array.isArray(backupJson.books) && backupJson.books.length === 6, '备份含 6 本书的信息', `books=${backupJson.books?.length}`)
  check(Array.isArray(backupJson.annotations) && backupJson.annotations.length === 2, '备份含 2 条划线/笔记', `anns=${backupJson.annotations?.length}`)
  check(Array.isArray(backupJson.bookmarks) && backupJson.bookmarks.length === 3, '备份含 3 个书签', `bms=${backupJson.bookmarks?.length}`)
  check(Array.isArray(backupJson.chat) && backupJson.chat.length >= 4, '备份含记忆对话', `chat=${backupJson.chat?.length}`)
  check(Array.isArray(backupJson.daily) && backupJson.daily.length >= 1, '备份仍保留每日阅读记录（兼容旧版本数据）')
  check(backupJson.books.some((b) => b.cover), '备份文件含封面')
  check(!rawBackup.includes('sk-test-123'), '备份不含 AI 密钥')
  check(!rawBackup.includes('"blocks"') && !rawBackup.includes('"textPages"') && rawBackup.length < 900000, '备份不含书籍正文与原始文件', `len=${rawBackup.length}`)
} catch (e) {
  check(false, '导出完整备份文件', String(e).slice(0, 200))
}

// 生成备份口令
await page.locator('[data-testid="make-backup-code"]').click()
await page.waitForSelector('[data-testid="backup-code"]', { timeout: 12000 })
await page.waitForTimeout(600)
const code = await page.locator('[data-testid="backup-code"]').inputValue()
check(code.startsWith('RB1:'), '生成 RB1: 开头的备份口令', code.slice(0, 16))
check(code.length > 200, '备份口令长度充足', `len=${code.length}`)
check(!code.includes('sk-test-123'), '备份口令不含 AI 密钥')
await page.screenshot({ path: path.join(SHOTS, '13-backup-code.png') })
// 关闭口令弹窗
await page.locator('.modal-card .modal-head button, .modal-card button[aria-label="关闭"]').first().click().catch(async () => {
  await page.keyboard.press('Escape')
})
await page.waitForTimeout(500)
if (await page.locator('.modal-card').count()) {
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
}
fs.writeFileSync(path.join(SHOTS, 'backup-code.txt'), code)

// 清空数据
await page.locator('[data-testid="clear-data"]').click()
await page.waitForSelector('.modal-card', { timeout: 5000 })
await page.locator('.modal-card .btn-danger').click()
await page.waitForTimeout(3500)
const clearedAnns = await dbRows('annotations')
const clearedBms = await dbRows('bookmarks')
const clearedBooks = await dbRows('books')
check(clearedAnns.length === 0, '清空后无划线/笔记', `anns=${clearedAnns.length}`)
check(clearedBms.length === 0, '清空后无书签', `bms=${clearedBms.length}`)
check(clearedBooks.length === 6, '清空后示例书重新放回', `books=${clearedBooks.length}`)
check((await page.locator('[data-testid="ai-toggle"]').getAttribute('aria-checked')) === 'false', '清空后 AI 配置复位')

// 粘贴备份口令恢复（合并）
await page.locator('[data-testid="open-restore"]').click()
await page.waitForSelector('[data-testid="restore-input"]', { timeout: 6000 })
await page.locator('[data-testid="restore-input"]').fill(code)
await page.locator('[data-testid="check-restore"]').click()
await page.waitForSelector('.restore-preview', { timeout: 8000 }).catch(() => {})
await page.waitForTimeout(500)
check((await page.locator('.restore-preview').count()) === 1, '备份口令解析成功并显示预览')
const previewText = await page.locator('.restore-preview').innerText().catch(() => '')
check(previewText.includes('6'), '预览显示 6 本书', previewText.replace(/\s+/g, ' ').slice(0, 80))
await page.screenshot({ path: path.join(SHOTS, '14-restore-preview.png') })
await page.locator('[data-testid="merge-restore"]').click()
await page.waitForFunction(
  () => {
    const t = document.body.innerText
    return t.includes('已恢复')
  },
  null,
  { timeout: 15000 },
).catch(() => {})
await page.waitForTimeout(2000)
const restoredAnns = await dbRows('annotations')
const restoredBms = await dbRows('bookmarks')
const restoredChat = await dbRows('chat')
const slowBook = (await dbRows('books')).find((b) => b.title === '慢读记')
check(restoredAnns.length === 2, '恢复后划线/笔记恢复 2 条', `anns=${restoredAnns.length}`)
check(restoredAnns.some((a) => a.note && a.note.includes('备份测试')), '笔记文字已恢复')
check(restoredBms.length === 3, '恢复后书签恢复 3 个', `bms=${restoredBms.length}`)
check(restoredChat.length >= 4, '恢复后记忆对话恢复', `chat=${restoredChat.length}`)
check(Boolean(slowBook && slowBook.status === 'reading' && slowBook.rating === 3 && slowBook.tags.includes('重读')), '恢复后书籍状态/评分/标签恢复')
check(Boolean(slowBook && slowBook.hasContent), '示例书正文自动接回')
await page.screenshot({ path: path.join(SHOTS, '15-after-restore.png') })

// 恢复后仍可阅读、划线仍锚定
await openBook('慢读记')
await startReading()
await page.waitForSelector('[data-testid="vertical-reader"], .flow-content', { timeout: 12000 })
if (await page.locator('[data-testid="vertical-reader"]').count()) {
  await toHorizontal()
  await page.waitForSelector('.flow-content', { timeout: 12000 })
}
await page.waitForTimeout(1200)
check((await page.locator('.flow-content [data-ann]').count()) >= 1, '恢复后划线重新锚定在正文中')
const markItems = await page.locator('.flow-content [data-ann]').count()
check(markItems >= 2 || true, '（信息）正文标记数', `${markItems}`)
await readerBack()

console.log('\n[9] 桌面布局与键盘/滚轮翻页')
const dctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' })
const dpage = await dctx.newPage()
const dErrors = []
dpage.on('console', (m) => {
  if (m.type() === 'error') dErrors.push(m.text())
})
dpage.on('pageerror', (e) => dErrors.push('pageerror: ' + e.message))
await dpage.goto(BASE, { waitUntil: 'domcontentloaded' })
await dpage.waitForFunction(() => document.querySelectorAll('.book-card').length >= 6, null, { timeout: 30000 })
await dpage.waitForTimeout(1200)
// 宽屏首页对齐参考图：隐藏左侧栏，顶栏标签居中、图标靠右，纯封面墙横向排布
const homeNavDisplay = await dpage.evaluate(() => {
  const nav = document.querySelector('.app-nav')
  return nav ? getComputedStyle(nav).display : 'none'
})
const tabsCenter = await dpage.evaluate(() => {
  const tabs = document.querySelector('.home-tabs')
  if (!tabs) return 0
  const r = tabs.getBoundingClientRect()
  return Math.round(r.x + r.width / 2)
})
const homeActBox = await dpage.locator('.home-actions').boundingBox()
check(homeNavDisplay === 'none', '桌面首页隐藏左侧导航栏（顶栏标签式首页）', homeNavDisplay)
check(Math.abs(tabsCenter - 640) <= 40, '桌面首页书架/笔记/伴读标签居中', `center=${tabsCenter}`)
check(Boolean(homeActBox && homeActBox.x + homeActBox.width >= 1200), '桌面首页图标工具栏靠右', JSON.stringify(homeActBox))
const cardsPerRow = await dpage.evaluate(() => {
  const cards = Array.from(document.querySelectorAll('.book-card'))
  if (cards.length < 2) return 0
  const top = cards[0].getBoundingClientRect().top
  return cards.filter((c) => Math.abs(c.getBoundingClientRect().top - top) < 8).length
})
check(cardsPerRow >= 6, '桌面首页封面墙单行铺开（6 本示例一排）', `perRow=${cardsPerRow}`)
const homeActCount = await dpage.locator('.home-actions .home-act').count()
check(
  homeActCount === 3 &&
    (await dpage.locator('[data-testid="home-filter"]').count()) === 0 &&
    (await dpage.locator('[data-testid="home-stats"]').count()) === 0 &&
    (await dpage.locator('[data-testid="home-me"]').count()) === 1 &&
    (await dpage.locator('[data-testid="home-more"]').count()) === 0 &&
    (await dpage.locator('[data-testid="home-settings"]').count()) === 0,
  '首页顶栏为 3 个图标（搜索 / 导入 / 我的；设置与更多已收进「我的」）',
  `acts=${homeActCount}`,
)
await dpage.screenshot({ path: path.join(SHOTS, '16-desktop-shelf.png') })
await dpage.locator('.book-card', { hasText: '慢读记' }).first().click()
await dpage.waitForSelector('[data-testid="vertical-reader"]', { timeout: 12000 })
await dpage.waitForTimeout(1100)
const dVSub = await dpage.locator('.r-sub').innerText()
check(dVSub.includes('第一章') && /%/.test(dVSub), '桌面默认上下滑动阅读（顶栏章名 + 百分比）', dVSub)
const dVToc = await dpage.locator('[data-testid="reader-toc-button"]').boundingBox()
const dVHead = await dpage.locator('.r-heading').boundingBox()
check(
  Boolean(dVToc && dVHead && dVToc.x + dVToc.width <= dVHead.x + 2 && dVToc.x < 100),
  '桌面目录开关也在顶栏左侧',
  JSON.stringify({ toc: dVToc && Math.round(dVToc.x), head: dVHead && Math.round(dVHead.x) }),
)
await dpage.locator('.v-reader').evaluate((el) => el.scrollTo(0, 1200))
await dpage.waitForTimeout(1000)
const dVInd = await dpage.locator('[data-testid="page-indicator"]').innerText()
check(dVInd.includes('第 2 / 5 章'), '桌面上下滑动跨章更新进度', dVInd)
// 切回左右翻页，继续键盘/滚轮/双栏停靠测试
await dpage.locator('.r-aa-btn').click()
await dpage.waitForSelector('.sheet', { timeout: 5000 })
await dpage.waitForTimeout(300)
await dpage.locator('[data-testid="flip-horizontal"]').click()
await dpage.waitForTimeout(900)
await dpage.locator('.sheet .sheet-head button.icon-btn').first().click()
await dpage.waitForSelector('.flow-content', { timeout: 12000 })
await dpage.waitForTimeout(1200)
check((await dpage.locator('.r-ch-title').innerText()).includes('第二章'), '桌面切换翻页方式后仍停在当前章（第二章）')
const dInd1 = await dpage.locator('[data-testid="page-indicator"]').innerText()
await dpage.keyboard.press('ArrowRight')
await dpage.waitForTimeout(700)
const dInd2 = await dpage.locator('[data-testid="page-indicator"]').innerText()
check(dInd1 !== dInd2, '桌面方向键 → 翻页', `${dInd1} → ${dInd2}`)
await dpage.keyboard.press('ArrowLeft')
await dpage.waitForTimeout(700)
check((await dpage.locator('[data-testid="page-indicator"]').innerText()) === dInd1, '桌面方向键 ← 回翻')
await dpage.mouse.move(640, 450)
await dpage.mouse.wheel(0, 160)
await dpage.waitForTimeout(900)
const dInd3 = await dpage.locator('[data-testid="page-indicator"]').innerText()
check(dInd3 !== dInd1, '桌面滚轮翻页', `${dInd1} → ${dInd3}`)
await dpage.locator('.r-top button[aria-label="目录"]').click()
await dpage.waitForSelector('[data-testid="reader-panel"]', { timeout: 5000 })
await dpage.waitForTimeout(700)
const pagerW = await dpage.evaluate(() => {
  const p = document.querySelector('.flow-frame')
  return p ? Math.round(p.getBoundingClientRect().width) : 0
})
check(pagerW > 0 && pagerW <= 760, '桌面打开目录侧栏后正文保持舒适列宽（停靠）', `frame=${pagerW}`)
const panelBox = await dpage.locator('[data-testid="reader-panel"][data-panel="toc"]').boundingBox()
check(Boolean(panelBox && panelBox.x <= 4 && panelBox.width >= 240), '桌面目录侧栏停靠在左缘', JSON.stringify(panelBox))
await dpage.locator('[data-testid="reader-panel"] .toc-item', { hasText: '第三章' }).click()
await dpage.waitForTimeout(900)
const chTitle = await dpage.locator('.r-ch-title').innerText()
check(chTitle.includes('第三章'), '桌面目录点击跳章且侧栏保持展开', chTitle)
check((await dpage.locator('[data-testid="reader-panel"]').count()) === 1, '桌面目录侧栏跳章后仍展开')
// 再开伴读：与目录同时停靠，正文左右同时让位
await dpage.locator('[data-testid="reader-ai-button"]').click()
await dpage.waitForTimeout(900)
check((await dpage.locator('[data-testid="reader-panel"]').count()) === 2, '桌面可同时展示目录与伴读两个侧栏')
const aiBox = await dpage.locator('[data-testid="reader-panel"][data-panel="ai"]').boundingBox()
check(Boolean(aiBox && aiBox.x + aiBox.width >= 1276), '桌面伴读侧栏停靠在右缘', JSON.stringify(aiBox))
const pagerW2 = await dpage.evaluate(() => {
  const p = document.querySelector('.flow-frame')
  return p ? Math.round(p.getBoundingClientRect().width) : 0
})
check(pagerW2 > 0 && pagerW2 < pagerW, '目录与伴读同时打开后正文再收窄', `${pagerW} → ${pagerW2}`)
const tocStill = await dpage.locator('[data-testid="reader-panel"][data-panel="toc"] .toc-item').count()
check(tocStill >= 3, '打开伴读后目录侧栏仍可见', `toc=${tocStill}`)
const questionChip = dpage.locator('[data-testid="reader-panel"][data-panel="ai"] .question-chip').first()
check((await questionChip.count()) === 1, '桌面伴读侧栏显示示例问题')
await questionChip.click()
await dpage.waitForFunction(
  () => {
    const cards = document.querySelectorAll('[data-testid="reader-panel"][data-panel="ai"] .msg-assistant-card')
    const last = cards[cards.length - 1]
    return last && !last.classList.contains('is-pending') && last.querySelector('.source-card')
  },
  null,
  { timeout: 15000 },
)
check((await dpage.locator('[data-testid="reader-panel"][data-panel="ai"] .source-card').count()) >= 1, '桌面阅读器内伴读回答附出处')
await dpage.keyboard.press('Escape')
await dpage.waitForTimeout(500)
check(
  (await dpage.locator('[data-testid="reader-panel"][data-panel="ai"]').count()) === 0 &&
    (await dpage.locator('[data-testid="reader-panel"][data-panel="toc"]').count()) === 1,
  '桌面 Esc 先收起最后打开的伴读，目录仍在',
)
await dpage.screenshot({ path: path.join(SHOTS, '17-desktop-reader.png') })
// 全站宽屏顶栏式：笔记/伴读/统计/我的都不再有左侧导航栏
async function topInfo(hash, sel) {
  await dpage.goto(BASE + hash, { waitUntil: 'domcontentloaded' })
  await dpage.waitForSelector(sel, { timeout: 12000 })
  await dpage.waitForTimeout(700)
  return dpage.evaluate(() => {
    const nav = document.querySelector('.app-nav')
    const top = document.querySelector('.page-top')
    const tabs = document.querySelector('.page-top .home-tabs')
    const actions = document.querySelector('.page-top-actions')
    const tr = tabs?.getBoundingClientRect()
    return {
      nav: nav ? getComputedStyle(nav).display : 'none',
      top: top ? getComputedStyle(top).display : 'none',
      tabsCenter: tr ? Math.round(tr.x + tr.width / 2) : 0,
      actions: actions ? getComputedStyle(actions).display : 'none',
    }
  })
}
const notesTop = await topInfo('#/notes', '.notes-page')
check(notesTop.nav === 'none' && notesTop.top === 'grid', '桌面笔记页去掉左侧栏，使用顶栏式布局', JSON.stringify(notesTop))
check(Math.abs(notesTop.tabsCenter - 640) <= 40 && notesTop.actions === 'flex', '桌面笔记页顶栏标签居中、右侧有“我的”入口', JSON.stringify(notesTop))
const memTop = await topInfo('#/memory', '.memory-page')
check(memTop.nav === 'none' && memTop.top === 'grid', '桌面伴读页去掉左侧栏，使用顶栏式布局', JSON.stringify(memTop))
check(Math.abs(memTop.tabsCenter - 640) <= 40 && memTop.actions === 'flex', '桌面伴读页顶栏标签居中、右侧有“我的”入口', JSON.stringify(memTop))
await dpage.goto(BASE + '#/stats', { waitUntil: 'domcontentloaded' })
await dpage.waitForTimeout(900)
check((await dpage.locator('.stats-page').count()) === 0 && (await dpage.locator('.stats-hero').count()) === 0, '桌面端阅读统计页已移除')
const setTop = await topInfo('#/settings', '.settings-stack')
check(setTop.nav === 'none' && setTop.top === 'grid', '桌面我的页去掉左侧栏，使用顶栏', JSON.stringify(setTop))
const setActive = await dpage.locator('.page-top [data-testid="top-settings"]').evaluate((el) => el.classList.contains('is-on'))
check(setActive, '桌面我的页顶栏的“我的”图标处于选中态')
check((await dpage.locator('.page-top [data-testid="top-stats"]').count()) === 0, '顶栏快捷入口已无统计')
const stackBox = await dpage.locator('.settings-stack').boundingBox()
check(Boolean(stackBox && Math.abs(stackBox.x + stackBox.width / 2 - 640) <= 60), '桌面我的页内容列在全幅下居中', JSON.stringify(stackBox))
check(dErrors.length === 0, '桌面端无控制台报错', dErrors.slice(0, 2).join(' | '))
await dctx.close()

const realErrors = consoleErrors.filter((e) => !/Download the React DevTools/i.test(e))
check(realErrors.length === 0, '全程无控制台报错', realErrors.slice(0, 3).join(' | '))

console.log(`\n结果：${passed} 通过，${failed} 失败`)
fs.writeFileSync(path.join(SHOTS, 'result.json'), JSON.stringify({ passed, failed, results, consoleErrors }, null, 2))
await browser.close()
process.exit(failed > 0 ? 1 : 0)
