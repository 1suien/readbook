// 生成 README 用的正式截图（手机 390×844 @2x + 桌面 1280×900），写入 ../docs/screenshots。
// 运行：cd app && source ../tools/browser-env.sh && npm run build && node scripts/build-docs-shots.mjs
// 说明：AI 回答截图由本地模拟接口生成（未连接真实模型）；PDF 标题目录截图使用测试夹具《带目录.pdf》。
import { chromium } from 'playwright-core'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.resolve(root, '..', 'docs', 'screenshots')
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/'
const CHROME = process.env.CHROME_BIN || '/root/.cache/ms-playwright/chromium-1248/chrome-linux-arm64/chrome'
const AI_PORT = 4188
fs.mkdirSync(OUT, { recursive: true })

// ---------- 模拟 AI 服务（OpenAI 兼容 SSE），仅用于截图演示 ----------
const AI_ANSWER =
  '书里说，记忆不是仓库：读过的书更像落进土里的雨，有些渗得很深，有些很快蒸发；你忽然用上了很久以前读过的一句话，那一刻，记忆就发生了 [1]。'
const aiServer = http.createServer((req, res) => {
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
    const msgs = Array.isArray(body.messages) ? body.messages : []
    const textOf = (m) => (typeof m?.content === 'string' ? m.content : '')
    const isTest = msgs.some((m) => textOf(m).includes('连接测试') || textOf(m).includes('只回复四个字'))
    const content = isTest ? '连接成功' : AI_ANSWER
    res.writeHead(200, {
      ...cors,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    })
    let closed = false
    res.on('close', () => (closed = true))
    const pieces = content.match(/.{1,4}/gu) || []
    let i = 0
    const tick = () => {
      if (closed) return
      if (i >= pieces.length) {
        try {
          res.write(`data: ${JSON.stringify({ id: 'demo', choices: [{ delta: {} }] })}\n\n`)
          res.write('data: [DONE]\n\n')
          res.end()
        } catch {
          /* ignore */
        }
        return
      }
      try {
        res.write(`data: ${JSON.stringify({ id: 'demo', choices: [{ delta: { content: pieces[i++] } }] })}\n\n`)
      } catch {
        /* ignore */
      }
      setTimeout(tick, 10)
    }
    tick()
  })
})
await new Promise((resolve) => aiServer.listen(AI_PORT, '127.0.0.1', resolve))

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
const errors = []
page.on('console', (m) => {
  if (m.type() !== 'error') return
  if (/Failed to load resource.*(40[04]|ERR_CONNECTION_REFUSED)/.test(m.text())) return
  errors.push(m.text())
})
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))

// 截图辅助：隐藏固定导航/Toast，并把吸底的输入框还原为普通文档流，避免 fullPage 截图错位。
// 注意：样式注入不跨导航保留，所以每次调用都确保 style 标签存在。
async function setClean(on) {
  await page.evaluate((v) => {
    document.documentElement.classList.toggle('shots-clean', v)
    let style = document.getElementById('shots-clean-style')
    if (!style) {
      style = document.createElement('style')
      style.id = 'shots-clean-style'
      style.textContent =
        '.shots-clean .app-nav, .shots-clean .toasts { display: none !important; }' +
        '.shots-clean .memory-composer { position: static !important; box-shadow: none !important; margin-top: 18px; }' +
        '.shots-clean .memory-thread { overflow: visible !important; max-height: none !important; height: auto !important; flex: none !important; }'
      document.head.appendChild(style)
    }
  }, on)
}

const shot = async (name, opts = {}) => {
  await page.waitForTimeout(opts.wait ?? 700)
  await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: Boolean(opts.full) })
  console.log('  ·', name + '.png')
}

const waitChrome = async () => {
  if (await page.locator('.reader-page.chrome-hidden').count()) {
    await page.mouse.click(195, 420)
    await page.waitForTimeout(450)
  }
}

const openReaderByTitle = async (title) => {
  await page.goto(BASE + '#/shelf', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => document.querySelectorAll('.book-card').length >= 6, null, { timeout: 30000 })
  await page.locator('.book-card', { hasText: title }).first().click()
  await page.waitForSelector('.reader-page', { timeout: 15000 })
  await page.waitForTimeout(900)
}

const readerBack = async () => {
  await waitChrome()
  await page.locator('.r-back').click()
  await page.waitForTimeout(900)
}

// 阅读设置（Aa）里切换翻页方式：上下滑动 / 左右翻页
const setReaderFlip = async (kind) => {
  if (await page.locator(`.reader-page[data-flip="${kind}"]`).count()) return
  await waitChrome()
  await page.locator('.reader-page .r-aa-btn').click()
  await page.waitForSelector('.sheet', { timeout: 5000 })
  await page.waitForTimeout(300)
  await page.locator(`[data-testid="flip-${kind}"]`).click()
  await page.waitForTimeout(900)
  await page.locator('.sheet .sheet-head button.icon-btn').first().click()
  await page.waitForTimeout(400)
}

// 在可见页里挑一段连续文字并建立选区（与 e2e-core 同一思路）
async function selectInReader(needleLen = 12, variant = 0) {
  const res = await page.evaluate(
    ({ needleLen, variant }) => {
      const frame = document.querySelector('.flow-frame')
      if (!frame) return 'no-frame'
      const fr = frame.getBoundingClientRect()
      const paras = Array.from(document.querySelectorAll('.flow-content .r-p')).filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.left < fr.right && r.right > fr.left && r.top < fr.bottom && r.bottom > fr.top
      })
      const isInside = (r) => r.width > 0 && r.left >= fr.left + 2 && r.right <= fr.right - 2 && r.top >= fr.top + 6 && r.bottom <= fr.bottom - 6
      const candidates = []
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
            const rect = tmp.getBoundingClientRect()
            if (isInside(rect)) okIdx.push(i)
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
          if (candidates.length > 8) break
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

// 选中页面里某个指定短语（用于截图里更可读的划线）
async function selectPhraseInReader(phrase) {
  const res = await page.evaluate((phrase) => {
    const frame = document.querySelector('.flow-frame')
    if (!frame) return 'no-frame'
    const fr = frame.getBoundingClientRect()
    const walker = document.createTreeWalker(document.querySelector('.flow-content'), NodeFilter.SHOW_TEXT)
    const tmp = document.createRange()
    let node
    while ((node = walker.nextNode())) {
      const text = node.textContent || ''
      const idx = text.indexOf(phrase)
      if (idx < 0) continue
      let ok = true
      for (let i = 0; i < phrase.length; i++) {
        tmp.setStart(node, idx + i)
        tmp.setEnd(node, idx + i + 1)
        const r = tmp.getBoundingClientRect()
        if (!(r.width > 0 && r.left >= fr.left + 2 && r.right <= fr.right - 2 && r.top >= fr.top + 6 && r.bottom <= fr.bottom - 6)) {
          ok = false
          break
        }
      }
      if (!ok) continue
      const range = document.createRange()
      range.setStart(node, idx)
      range.setEnd(node, idx + phrase.length)
      const sel = window.getSelection()
      sel.removeAllRanges()
      sel.addRange(range)
      return 'ok'
    }
    return 'no-phrase'
  }, phrase)
  if (res !== 'ok') return res
  try {
    await page.waitForSelector('.sel-toolbar', { timeout: 3000 })
  } catch {
    return 'no-toolbar'
  }
  return 'ok'
}

console.log('拍照中…')

// ---------- 1. 首次播种：长按封面看「书籍信息」，再点封面直接进入阅读器 ----------
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.querySelectorAll('.book-card').length >= 6, null, { timeout: 30000 })
await page.waitForTimeout(900)

const firstCard = page.locator('.book-card', { hasText: '慢读记' }).first()
const fcBox = await firstCard.boundingBox()
await page.mouse.move(fcBox.x + fcBox.width / 2, fcBox.y + fcBox.height / 2)
await page.mouse.down()
await page.waitForTimeout(700)
await page.mouse.up()
await page.waitForSelector('[data-testid="book-info"]', { timeout: 8000 })
await page.waitForTimeout(600)
await page.locator('.bi-wrap .status-seg-btn', { hasText: '在读' }).click()
await page.waitForTimeout(400)
const fifth = page.locator('.bi-wrap .star-slot').nth(4)
await fifth.scrollIntoViewIfNeeded()
await page.waitForTimeout(350)
const fb = await fifth.boundingBox()
await page.mouse.click(fb.x + fb.width * 0.25, fb.y + fb.height * 0.5)
await page.waitForTimeout(500)
await page.locator('.bi-wrap .tag-add input').fill('重读')
await page.locator('.bi-wrap .tag-add button').click()
await page.waitForTimeout(700)
await shot('02-info-sheet', { wait: 500 })
await page.locator('.sheet-head button.icon-btn').click()
await page.waitForTimeout(700)
// 点封面直接进阅读器（0.4.1 起不再有详情页）
await firstCard.click()
await page.waitForSelector('[data-testid="vertical-reader"]', { timeout: 15000 })
const bookId = page.url().split('#/read/')[1].split('?')[0]
await page.waitForTimeout(1100)
await waitChrome()
await shot('03-reader', { wait: 700 })

// ---------- 2. 阅读器：上下滑动 / 目录 / 翻页方式 / 划线 / 笔记 / 书签 / Aa / 逐句聚焦 ----------

// 目录面板跳第三章（手机为抽屉，跳转后自动收起）
await page.locator('[data-testid="reader-toc-button"]').click()
await page.waitForSelector('[data-testid="reader-panel"]', { timeout: 5000 })
await page.waitForTimeout(600)
await shot('04-reader-toc', { wait: 500 })
await page.locator('[data-testid="panel-toc-item"]', { hasText: '第三章' }).click()
await page.waitForTimeout(1300)
await waitChrome()

// 阅读设置（Aa）：含「翻页方式」（默认上下滑动）
await page.locator('.reader-page .r-aa-btn').click()
await page.waitForSelector('.sheet', { timeout: 5000 })
await page.waitForTimeout(500)
await shot('05-reader-aa', { wait: 500 })
await page.locator('[data-testid="flip-horizontal"]').click()
await page.waitForTimeout(900)
await page.locator('.sheet .sheet-head button.icon-btn').first().click()
await page.waitForSelector('.flow-pager', { timeout: 10000 })
await page.waitForTimeout(1100)
await waitChrome()
await shot('03b-reader-horizontal', { wait: 700 })

// 第一段 12 字：写笔记
let sel = await selectInReader(12, 0)
if (sel === 'ok') {
  await page.locator('.sel-toolbar .sel-note-btn').click()
  await page.waitForSelector('.note-modal', { timeout: 5000 })
  await page.locator('.note-input').fill('记忆不是仓库，它更像落进土里的雨。')
  await page.locator('.note-modal .note-foot-right .btn-primary').click()
  await page.waitForTimeout(1200)
} else {
  console.log('  ! 第一次选区失败：', sel)
}

// 再划一条（苔绿）：第二段里的“所以，阅读不是把文字搬进脑子”
await page.waitForTimeout(700)
sel = await selectPhraseInReader('所以，阅读不是把文字搬进脑子')
if (sel === 'ok') {
  await page.locator('.sel-toolbar .hl-dot').nth(1).click()
  await page.waitForTimeout(1200)
} else {
  console.log('  ! 第二次选区失败：', sel)
}

// 加书签
await waitChrome()
await page.locator('.reader-page button[aria-label="批注与书签"]').click()
await page.waitForSelector('.sheet', { timeout: 5000 })
await page.waitForTimeout(500)
await page.locator('.sheet .marks-add').click()
await page.waitForTimeout(1000)
await setClean(true)
await shot('07-reader-marks', { wait: 500 })
await setClean(false)
await page.locator('.sheet .sheet-head button.icon-btn').first().click()
await page.waitForTimeout(600)

// 逐句聚焦（夜墨主题下，左右翻页模式）
await waitChrome()
await page.locator('.reader-page .r-aa-btn').click()
await page.waitForSelector('.sheet', { timeout: 5000 })
await page.waitForTimeout(400)
await page.locator('.sheet .aa-theme', { hasText: '夜墨' }).click()
await page.waitForTimeout(500)
await page.locator('.sheet .sheet-head button.icon-btn').first().click()
await page.waitForTimeout(600)
await waitChrome()
await page.locator('.r-bottom button[aria-label="逐句聚焦"]').click()
await page.waitForTimeout(800)
for (let i = 0; i < 2; i++) {
  await page.locator('.focus-bar .focus-btn', { hasText: '下一句' }).click()
  await page.waitForTimeout(450)
}
await shot('06-reader-focus', { wait: 800 })
await page.locator('.r-bottom button[aria-label="逐句聚焦"]').click()
await page.waitForTimeout(600)

// 切回羊皮
await waitChrome()
await page.locator('.reader-page .r-aa-btn').click()
await page.waitForSelector('.sheet', { timeout: 5000 })
await page.waitForTimeout(400)
await page.locator('.sheet .aa-theme', { hasText: '羊皮' }).click()
await page.waitForTimeout(400)
await page.locator('.sheet .sheet-head button.icon-btn').first().click()
await page.waitForTimeout(500)

// 阅读器内的伴读侧栏：就地围绕这本书提问（离线摘录即可回答）
await waitChrome()
await page.locator('[data-testid="reader-ai-button"]').click()
await page.waitForSelector('[data-testid="reader-panel"]', { timeout: 5000 })
await page.waitForTimeout(500)
await page.locator('[data-testid="reader-panel"] .question-chip', { hasText: '有哪些句子值得重读' }).click()
await page.waitForFunction(
  () => {
    const cards = document.querySelectorAll('[data-testid="reader-panel"] .msg-assistant-card')
    const last = cards[cards.length - 1]
    return last && !last.classList.contains('is-pending') && last.querySelector('.source-card')
  },
  null,
  { timeout: 20000 },
)
await page.waitForTimeout(1100)
await shot('04b-reader-companion', { wait: 500 })
await page.locator('[data-testid="panel-close-ai"]').click()
await page.waitForTimeout(500)

// 返回书架（0.4.1 起不再有详情页）：此时已有阅读进度、划线、书签
await readerBack()
await page.waitForTimeout(900)
await setClean(true)
await shot('13b-shelf-after', { wait: 800 })
await setClean(false)

// 笔记页：所有书里的划线/批注/书签汇总
await page.goto(BASE + '#/notes', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.note-card', { timeout: 10000 })
await page.waitForTimeout(900)
await setClean(true)
await shot('01b-notes', { full: true, wait: 500 })
await setClean(false)

// 返回首页：纯封面墙
await page.goto(BASE + '#/shelf', { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.querySelectorAll('.book-card').length >= 6, null, { timeout: 10000 })
await page.waitForTimeout(900)
await shot('01-library', { wait: 600 })

// ---------- 3. 阅读记忆：本机摘录 ----------
await page.goto(BASE + '#/memory', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.memory-scope-chips .chip', { timeout: 10000 })
await page.waitForTimeout(700)
await page.locator('.memory-scope-chips .chip', { hasText: '慢读记' }).click()
await page.waitForFunction(() => location.hash.startsWith('#/memory/b-'), null, { timeout: 10000 })
await page.waitForFunction(() => !!document.querySelector('.memory-page .composer-box textarea'), null, { timeout: 10000 })
await page.waitForTimeout(800)
// 这本书的伴读对话已从阅读器侧栏开始，这里接着问第二个问题（共享同一段对话）
await page.locator('.memory-page .composer-box textarea').fill('这本书讲了什么？')
await page.locator('.memory-page [data-testid="memory-send"]').click()
await page.waitForFunction(
  () => {
    const cards = document.querySelectorAll('.memory-page .msg-assistant-card')
    const last = cards[cards.length - 1]
    return last && !last.classList.contains('is-pending') && last.querySelector('.source-card')
  },
  null,
  { timeout: 20000 },
)
await page.waitForTimeout(1200)
await setClean(true)
await shot('08-memory-offline', { full: true, wait: 500 })
await setClean(false)

// ---------- 5. 我的：偏好 / AI / 备份 ----------
await page.goto(BASE + '#/settings', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.settings-card', { timeout: 10000 })
await page.waitForTimeout(1000)
const cards = page.locator('.settings-card')
await setClean(true)
await cards.nth(0).screenshot({ path: path.join(OUT, '10-settings-prefs.png') })
console.log('  · 11-settings-prefs.png')

// 配置本地模拟 AI 接口 + 测试连接
await page.locator('[data-testid="ai-base-url"]').fill(`http://127.0.0.1:${AI_PORT}/v1`)
await page.locator('[data-testid="ai-base-url"]').blur()
await page.locator('[data-testid="ai-model"]').fill('demo-reader')
await page.locator('[data-testid="ai-model"]').blur()
await page.locator('[data-testid="ai-key"]').fill('sk-readbook-demo')
await page.locator('[data-testid="ai-key"]').blur()
await page.waitForTimeout(500)
if (!(await page.locator('[data-testid="ai-toggle"]').getAttribute('aria-checked') === 'true')) {
  await page.locator('[data-testid="ai-toggle"]').click()
  await page.waitForTimeout(600)
}
await page.locator('[data-testid="ai-test"]').click()
await page.waitForSelector('.test-result', { timeout: 10000 }).catch(() => {})
await page.waitForTimeout(1400)
await cards.nth(1).screenshot({ path: path.join(OUT, '11-settings-ai.png') })
console.log('  · 12-settings-ai.png')
await cards.nth(2).screenshot({ path: path.join(OUT, '12-settings-backup.png') })
console.log('  · 13-settings-backup.png')
await setClean(false)

// 备份口令弹窗
await page.locator('[data-testid="make-backup-code"]').click()
await page.waitForSelector('.modal-card', { timeout: 10000 })
await page.waitForTimeout(900)
await shot('13-backup-code', { wait: 300 })
await page.keyboard.press('Escape')
await page.waitForTimeout(500)

// ---------- 6. 阅读记忆：AI 回答（本地模拟接口） ----------
await page.goto(BASE + '#/memory', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.memory-scope-chips .chip', { timeout: 10000 })
await page.waitForTimeout(700)
await page.locator('.memory-scope-chips .chip', { hasText: '慢读记' }).click()
await page.waitForTimeout(1200)
await page.locator('.composer-box textarea').fill('记忆为什么不是仓库？')
await page.locator('[data-testid="memory-send"]').click()
await page.waitForFunction(
  () => {
    const cards = Array.from(document.querySelectorAll('.msg-assistant-card'))
    const last = cards[cards.length - 1]
    return last && !last.classList.contains('is-pending') && last.textContent && last.textContent.includes('记忆不是仓库') && last.querySelector('.msg-sources')
  },
  null,
  { timeout: 20000 },
)
await page.waitForTimeout(900)
await setClean(true)
await shot('09-memory-ai', { full: true, wait: 500 })
await setClean(false)

// ---------- 6. 其它格式：PDF / 标题目录 / CBZ / EPUB ----------
// PDF《二十四节气》：上下滑动，整页竖向滚动
await openReaderByTitle('二十四节气')
await page.waitForSelector('.reader-page', { timeout: 12000 })
await page.waitForTimeout(700)
await setReaderFlip('vertical')
await page.waitForSelector('[data-testid="vertical-paged-reader"]', { timeout: 20000 })
await page.waitForFunction(
  () => {
    const c = document.querySelector('[data-testid="pdf-canvas"]')
    return c && c.width > 100
  },
  null,
  { timeout: 15000 },
).catch(() => {})
await page.waitForTimeout(1600)
await waitChrome()
await shot('14-reader-pdf', { wait: 600 })
// 放大到 150%（缩放条 − / ＋；放大后仍可切上下滑动与打开目录）
await page.locator('[data-testid="zoom-in"]').click()
await page.waitForTimeout(400)
await page.locator('[data-testid="zoom-in"]').click()
await page.waitForTimeout(1300)
await shot('14c-reader-pdf-zoom', { wait: 600 })
await page.locator('[data-testid="zoom-reset"]').click()
await page.waitForTimeout(700)

// PDF 文字层：拖选 → 工具条 → 写笔记 → 批注列表显示页码
await page.waitForSelector('.pdf-layer .pdf-span', { timeout: 15000 })
await page.waitForTimeout(500)
const pickPdfSpan = await page.evaluate(() => {
  const els = Array.from(document.querySelectorAll('.pdf-layer .pdf-span')).filter((e) => {
    const q = e.getBoundingClientRect()
    return q.width > 30 && q.height < 60 && q.y > 150 && q.y + q.height < 780
  })
  const el = els[Math.min(2, els.length - 1)]
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
})
if (pickPdfSpan) {
  await page.mouse.move(pickPdfSpan.x + 3, pickPdfSpan.y + pickPdfSpan.h / 2)
  await page.mouse.down()
  await page.mouse.move(pickPdfSpan.x + pickPdfSpan.w - 3, pickPdfSpan.y + pickPdfSpan.h / 2, { steps: 8 })
  await page.mouse.up()
  await page.waitForSelector('.sel-toolbar', { timeout: 5000 })
  await page.waitForTimeout(400)
  await shot('14d-reader-pdf-select', { wait: 300 })
  await page.locator('.sel-toolbar .sel-note-btn').click()
  await page.waitForSelector('.note-modal textarea', { timeout: 5000 })
  await page.locator('.note-modal textarea').fill('把节气写成了可以翻的纸页。')
  await page.waitForTimeout(300)
  await shot('14e-reader-pdf-note', { wait: 300 })
  await page.locator('.note-modal .btn-primary').click()
  await page.waitForTimeout(900)
  await waitChrome()
  await page.locator('.r-bottom button[aria-label="批注与书签"]').click()
  await page.waitForSelector('.marks-tab', { timeout: 5000 })
  await page.waitForTimeout(650)
  await shot('14f-reader-pdf-marks', { wait: 350 })
  await page.locator('.sheet-head button.icon-btn').first().click()
  await page.waitForTimeout(500)
}
await waitChrome()
await readerBack()

// 导入带目录的测试 PDF：左侧目录按章节标题列出，可切「按页码」
await page.goto(BASE + '#/shelf', { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.querySelectorAll('.book-card').length >= 6, null, { timeout: 15000 })
await page.waitForTimeout(500)
const [chooser] = await Promise.all([
  page.waitForEvent('filechooser', { timeout: 8000 }),
  page.locator('[data-testid="import-button"]').click(),
])
await chooser.setFiles(path.resolve(root, 'tests', 'fixtures', '带目录.pdf'))
await page.waitForFunction(() => document.querySelectorAll('.book-card').length >= 7, null, { timeout: 20000 }).catch(() => {})
await page.waitForTimeout(800)
await page.locator('.book-card', { hasText: '带目录' }).first().click()
await page.waitForSelector('.reader-page', { timeout: 12000 })
await page.waitForTimeout(900)
await setReaderFlip('vertical')
await page.waitForSelector('[data-testid="vertical-paged-reader"]', { timeout: 20000 })
await page.waitForFunction(
  () => {
    const c = document.querySelector('[data-testid="pdf-canvas"]')
    return c && c.width > 100
  },
  null,
  { timeout: 15000 },
).catch(() => {})
await page.waitForTimeout(1100)
await waitChrome()
await page.locator('[data-testid="reader-toc-button"]').click()
await page.waitForSelector('[data-testid="reader-panel"] .rp-outline-list', { timeout: 8000 })
await page.waitForTimeout(700)
await shot('14b-reader-pdf-outline', { wait: 500 })
await page.locator('[data-testid="panel-outline-item"]', { hasText: '第二章 灯塔' }).click()
await page.waitForTimeout(1000)
await readerBack()

// CBZ《檐下》：左右翻页翻到第 2 页（春雨）
await openReaderByTitle('檐下')
await page.waitForSelector('.reader-page', { timeout: 12000 })
await page.waitForTimeout(800)
await setReaderFlip('horizontal')
await page.waitForSelector('.page-img', { timeout: 15000 })
await page.waitForTimeout(1200)
await page.mouse.click(350, 430)
await page.waitForTimeout(1300)
await shot('15-reader-cbz', { wait: 700 })
await readerBack()

// EPUB《The Gift of the Magi》
await openReaderByTitle('The Gift of the Magi')
await page.waitForSelector('.flow-pager', { timeout: 15000 })
await page.waitForTimeout(1100)
await shot('16-reader-epub', { wait: 600 })
await readerBack()

// ---------- 8. 桌面端（1280×900） ----------
const dctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' })
const dpage = await dctx.newPage()
await dpage.goto(BASE, { waitUntil: 'domcontentloaded' })
await dpage.waitForFunction(() => document.querySelectorAll('.book-card').length >= 6, null, { timeout: 30000 })
await dpage.waitForTimeout(1100)
await dpage.screenshot({ path: path.join(OUT, '17-desktop-library.png') })
console.log('  · 18-desktop-library.png')

await dpage.locator('.book-card', { hasText: '慢读记' }).first().click()
await dpage.waitForSelector('[data-testid="vertical-reader"]', { timeout: 15000 })
await dpage.waitForTimeout(1400)
// 宽屏：上下滑动正文 + 目录停靠在左侧
await dpage.locator('[data-testid="reader-toc-button"]').click()
await dpage.waitForSelector('[data-testid="reader-panel"][data-panel="toc"]', { timeout: 5000 })
await dpage.waitForTimeout(1200)
await dpage.screenshot({ path: path.join(OUT, '18-desktop-reader.png') })
console.log('  · 18-desktop-reader.png')
// 再开伴读：目录与伴读同时停靠在正文左右（对齐参考视频）
await dpage.locator('[data-testid="reader-ai-button"]').click()
await dpage.waitForTimeout(900)
await dpage.locator('[data-testid="reader-panel"][data-panel="ai"] .question-chip').first().click()
await dpage.waitForFunction(
  () => {
    const cards = document.querySelectorAll('[data-testid="reader-panel"][data-panel="ai"] .msg-assistant-card')
    const last = cards[cards.length - 1]
    return last && !last.classList.contains('is-pending') && last.querySelector('.source-card')
  },
  null,
  { timeout: 20000 },
)
await dpage.waitForTimeout(1200)
await dpage.screenshot({ path: path.join(OUT, '19-desktop-reader-ai.png') })
console.log('  · 19-desktop-reader-ai.png')

await dpage.goto(BASE + '#/memory', { waitUntil: 'domcontentloaded' })
await dpage.waitForSelector('.question-chip', { timeout: 10000 })
await dpage.waitForTimeout(800)
await dpage.locator('.question-chip', { hasText: '记忆为什么不是仓库' }).click()
await dpage.waitForSelector('.msg-assistant-card:not(.is-pending)', { timeout: 20000 })
await dpage.waitForTimeout(1200)
await dpage.locator('.msg-assistant-card').last().scrollIntoViewIfNeeded()
await dpage.waitForTimeout(600)
await dpage.screenshot({ path: path.join(OUT, '20-desktop-memory.png') })
console.log('  · 20-desktop-memory.png')

// 桌面笔记页（复用有数据的手机上下文，仅切换视口宽度）
await page.setViewportSize({ width: 1280, height: 900 })
await page.goto(BASE + '#/notes', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.note-card', { timeout: 10000 })
await page.waitForTimeout(900)
await page.screenshot({ path: path.join(OUT, '21-desktop-notes.png') })
console.log('  · 21-desktop-notes.png')

// ---------- 收尾 ----------
// 方便 README 引用同一份应用图标
const iconFile = path.join(root, 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png')
if (fs.existsSync(iconFile)) fs.copyFileSync(iconFile, path.join(OUT, 'app-icon.png'))

console.log(`\n截图完成 → ${OUT}`)
console.log('errors:', errors.length ? errors.join('\n') : 'none')
console.log('readBookId:', bookId)
await browser.close()
aiServer.close()
