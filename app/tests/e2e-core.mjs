// readbook E2E · 核心链路：书架 / 详情 / 导入 / 文字书阅读 / 划线笔记书签 / 阅读记忆（本机摘录）
// 用法：cd app && source ../tools/browser-env.sh && node tests/e2e-core.mjs
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/'
const SHOTS = process.env.SHOTS_DIR || '/tmp/e2e-core'
const CHROME = process.env.CHROME_BIN || '/root/.cache/ms-playwright/chromium-1248/chrome-linux-arm64/chrome'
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
  acceptDownloads: true,
})
const page = await ctx.newPage()
const consoleErrors = []
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text())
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

async function openReaderFromBook(title) {
  await page.goto(BASE + '#/shelf', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.book-card', { timeout: 20000 })
  await page.locator('.book-card', { hasText: title }).first().click()
  await page.waitForSelector('.reader-page', { timeout: 15000 })
}

async function waitChrome() {
  const hidden = await page.locator('.reader-page.chrome-hidden').count()
  if (hidden) {
    await page.mouse.click(195, 420)
    await page.waitForTimeout(450)
  }
}

async function readerBack() {
  await waitChrome()
  await page.locator('.r-back').click()
  await page.waitForTimeout(900)
}

const stageClick = async (x, y = 430) => {
  await page.mouse.click(x, y)
  await page.waitForTimeout(600)
}

async function openSheetByLabel(label) {
  await waitChrome()
  await page.locator(`.reader-page button[aria-label="${label}"]`).click()
  await page.waitForSelector('.sheet', { timeout: 5000 })
  await page.waitForTimeout(300)
}

async function openReaderToc() {
  await waitChrome()
  await page.locator('.r-top button[aria-label="目录"]').click()
  await page.waitForSelector('[data-testid="reader-panel"]', { timeout: 5000 })
  await page.waitForTimeout(420)
}

async function closeSheet() {
  const close = page.locator('.sheet .sheet-head button.icon-btn').first()
  if (await close.count()) await close.click()
  else await page.keyboard.press('Escape')
  await page.waitForTimeout(350)
}

// 在当前可见页里挑一段完全落在页面内的文字并建立选区；variant=0/1 用于选不同的文字段。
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
            const rect = tmp.getBoundingClientRect()
            if (isInside(rect)) okIdx.push(i)
          }
          // 连续 needleLen 个字符都落在页面内
          for (let a = 0; a + needleLen <= okIdx.length; a++) {
            let contiguous = true
            for (let k = 1; k < needleLen; k++) {
              if (okIdx[a + k] !== okIdx[a + k - 1] + 1) {
                contiguous = false
                break
              }
            }
            if (contiguous) {
              const start = okIdx[a]
              candidates.push({ node, start, len: needleLen })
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
console.log('\n[1] 首启与示例书')
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.querySelectorAll('.book-card').length >= 6, null, { timeout: 30000 }).catch(() => {})
await page.waitForTimeout(800)
const cards = await page.locator('.book-card').count()
check(cards === 6, '首次启动自动导入 6 本示例书', `实际 ${cards}`)
const shelfText = await page.locator('.shelf-page').innerText()
for (const t of ['慢读记', '檐下', '二十四节气', 'The Gift of the Magi', '古文三篇', 'readbook 手册']) {
  check(shelfText.includes(t), `书架包含《${t}》`)
}
await page.screenshot({ path: path.join(SHOTS, '01-shelf.png'), fullPage: false })

// 回归：旧 WebView 里 <button> 作为网格项可能不拉伸；卡片必须自己撑满列宽，封面不能塌成 0
await page.addStyleTag({ content: '.cover-wall .book-card{justify-self:start !important}' })
await page.waitForTimeout(300)
const legacyCard = await page.evaluate(() => {
  const card = document.querySelector('.book-card')?.getBoundingClientRect()
  const cover = document.querySelector('.book-card .cover')?.getBoundingClientRect()
  if (!card || !cover) return null
  return { cw: Math.round(card.width), ch: Math.round(card.height), vw: Math.round(cover.width), vh: Math.round(cover.height) }
})
check(
  Boolean(legacyCard && legacyCard.cw >= 80 && legacyCard.ch >= 110 && legacyCard.vw >= 80 && legacyCard.vh >= 110),
  '网格项不拉伸时封面卡片仍有正常宽高（旧 WebView 兜底）',
  JSON.stringify(legacyCard),
)
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.querySelectorAll('.book-card').length >= 6, null, { timeout: 20000 })
await page.waitForTimeout(600)

// 首页顶栏只保留 搜索 / 导入 / 我的；设置与更多已收进「我的」
check(
  (await page.locator('[data-testid="home-more"]').count()) === 0 && (await page.locator('[data-testid="home-settings"]').count()) === 0,
  '首页顶栏不再有设置与更多图标',
)
check(
  (await page.locator('[data-testid="home-search"]').count()) === 1 &&
    (await page.locator('[data-testid="import-button"]').count()) === 1 &&
    (await page.locator('[data-testid="home-me"]').count()) === 1,
  '首页顶栏为 搜索 / 导入 / 我的 三个入口',
)
// 布局诊断收进「我的」
await page.locator('[data-testid="home-me"]').click()
await page.waitForSelector('.settings-page', { timeout: 8000 })
await page.waitForTimeout(600)
await page.locator('[data-testid="open-diag"]').click()
await page.waitForSelector('[data-testid="diag-text"]', { timeout: 5000 })
const diagText = await page.locator('[data-testid="diag-text"]').inputValue()
check(
  diagText.includes('viewport') && diagText.includes('rect card=') && diagText.includes('cover:'),
  '我的页布局诊断可打开并包含关键布局信息',
  diagText.slice(0, 70),
)
await page.locator('.modal-head button.icon-btn').click()
await page.waitForTimeout(400)
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.querySelectorAll('.book-card').length >= 6, null, { timeout: 15000 })
await page.waitForTimeout(600)

// 搜索；首页不再提供筛选/排序图标与抽屉
check((await page.locator('[data-testid="home-filter"]').count()) === 0, '首页顶栏没有筛选/排序入口')
await page.locator('[data-testid="home-search"]').click()
await page.waitForTimeout(400)
await page.locator('[data-testid="shelf-search"]').fill('慢读')
await page.waitForTimeout(500)
check((await page.locator('.book-card').count()) === 1, '搜索“慢读”命中 1 本')
await page.locator('.search-clear').click()
await page.waitForTimeout(400)
check((await page.locator('.book-card').count()) === 6, '清空搜索恢复 6 本')
// 保持搜索状态导入：导入完成后应自动清空搜索，让新书可见
await page.locator('[data-testid="shelf-search"]').fill('慢读')
await page.waitForTimeout(400)
check((await page.locator('.book-card').count()) === 1, '重新搜索“慢读”命中 1 本')

console.log('\n[2] 导入 TXT')
let importOk = true
try {
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 8000 })
  await page.locator('[data-testid="import-button"]').click()
  const chooser = await chooserPromise
  await chooser.setFiles('tests/fixtures/夜航船.txt')
} catch (e) {
  importOk = false
  check(false, '唤起文件选择器', String(e).slice(0, 160))
}
if (importOk) {
  await page.waitForFunction(() => document.querySelectorAll('.book-card').length >= 7, null, { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(700)
  const n = await page.locator('.book-card').count()
  check(n === 7, '导入后书架 7 本（搜索状态已自动清空）', `实际 ${n}`)
  check((await page.locator('[data-testid="shelf-search"]').count()) === 0, '导入完成后搜索框自动收起')
  const toastTxt = (await page.locator('.toast').allInnerTexts()).join(' ')
  check(toastTxt.includes('已把《夜航船》放上书架'), '单本导入成功提示带书名', toastTxt)
  const txt = await page.locator('.shelf-page').innerText()
  check(txt.includes('夜航船'), '书架出现《夜航船》', txt.includes('夜航船') ? '' : '未找到')
  await page.waitForTimeout(3600)
  await page.screenshot({ path: path.join(SHOTS, '02-shelf-imported.png') })
  // 重复导入：不新增书，并明确提示“已经在书架上了”
  const chooser2 = page.waitForEvent('filechooser', { timeout: 8000 })
  await page.locator('[data-testid="import-button"]').click()
  ;(await chooser2).setFiles('tests/fixtures/夜航船.txt')
  await page.waitForSelector('.toast:has-text("已经在书架上了")', { timeout: 9000 }).catch(() => {})
  await page.waitForTimeout(900)
  const dupToast = (await page.locator('.toast').allInnerTexts()).join(' ')
  check(dupToast.includes('已经在书架上了'), '重复导入提示“已经在书架上了”', dupToast)
  const n2 = await page.locator('.book-card').count()
  check(n2 === 7, '重复导入同一文件不新增书', `实际 ${n2}`)
}

console.log('\n[3] 书籍信息：状态 / 评分 / 标签 / 编辑信息（封面长按）')
const dCard = page.locator('.book-card', { hasText: '慢读记' }).first()
const dBox = await dCard.boundingBox()
await page.mouse.move(dBox.x + dBox.width / 2, dBox.y + dBox.height / 2)
await page.mouse.down()
await page.waitForTimeout(700)
await page.mouse.up()
await page.waitForSelector('[data-testid="book-info"]', { timeout: 8000 })
await page.waitForTimeout(400)
check((await page.locator('.bi-title').innerText()).includes('慢读记'), '长按封面打开《慢读记》书籍信息')
await page.locator('.bi-wrap .status-seg-btn', { hasText: '在读' }).click()
await page.waitForTimeout(500)
check((await page.locator('.bi-wrap .pill-status').innerText()) === '在读', '状态改为“在读”')
// 评分：第 3 颗星右半 → 3.0
const third = page.locator('.bi-wrap .star-slot').nth(2)
await third.scrollIntoViewIfNeeded()
await page.waitForTimeout(350)
const starBox = await third.boundingBox()
await page.mouse.click(starBox.x + starBox.width * 0.8, starBox.y + starBox.height * 0.5)
await page.waitForTimeout(600)
check(
  (await page.locator('.bi-wrap .rating-value').innerText()).includes('3.0'),
  '评分设为 3.0 分',
  await page.locator('.bi-wrap .rating-value').innerText(),
)
// 标签
await page.locator('.bi-wrap .tag-add input').fill('重读')
await page.locator('.bi-wrap .tag-add button').click()
await page.waitForTimeout(600)
check((await page.locator('.bi-wrap .tag-chip').count()) === 1, '添加标签“重读”')
// 编辑信息
await page.locator('[data-testid="info-edit"]').click()
await page.waitForSelector('.modal-card', { timeout: 5000 })
await page.locator('.modal-card textarea').fill('五篇关于阅读与记忆的随笔，适合夜里慢慢读。')
await page.locator('.modal-foot .btn-primary').click()
await page.waitForTimeout(900)
check((await page.locator('.bi-desc').innerText()).includes('夜里慢慢读'), '编辑简介保存成功')
await page.screenshot({ path: path.join(SHOTS, '03-info-sheet.png') })
const bookRow = (await dbRows('books')).find((b) => b.title === '慢读记')
check(bookRow && bookRow.status === 'reading' && bookRow.rating === 3 && bookRow.tags.includes('重读'), '书籍信息修改已写入 IndexedDB')
check(bookRow && bookRow.description.includes('夜里慢慢读'), '简介已写入 IndexedDB')

console.log('\n[4] 文字书阅读器')
await page.locator('[data-testid="info-read"]').click()
await page.waitForSelector('[data-testid="vertical-reader"]', { timeout: 15000 })
await page.waitForTimeout(900)
const rp = page.locator('[data-testid="reader-page"]')
check((await rp.count()) === 1, '阅读器打开（默认上下滑动）')
check((await rp.getAttribute('data-flip')) === 'vertical', '默认翻页方式为上下滑动', await rp.getAttribute('data-flip'))
const tocBtnBox = await page.locator('[data-testid="reader-toc-button"]').boundingBox()
const headingBox = await page.locator('.r-heading').boundingBox()
check(
  Boolean(tocBtnBox && headingBox && tocBtnBox.x + tocBtnBox.width <= headingBox.x + 2 && tocBtnBox.x < 90),
  '目录开关在顶栏左侧（返回键旁、标题之前）',
  JSON.stringify({ toc: tocBtnBox && Math.round(tocBtnBox.x), head: headingBox && Math.round(headingBox.x) }),
)
const vInd0 = await page.locator('[data-testid="page-indicator"]').innerText()
check(/第\s*1\s*\/\s*5\s*章/.test(vInd0), '上下滑动时底栏显示章节进度', vInd0)
const vSub0 = await page.locator('.r-sub').innerText()
check(/%/.test(vSub0) && vSub0.includes('第一章'), '顶栏显示当前章名与百分比', vSub0)
const vCh1 = await page.locator('.r-ch-title').first().innerText()
check(vCh1.includes('第一章'), '首章标题为第一章', vCh1)
await page.screenshot({ path: path.join(SHOTS, '04-reader-vertical.png') })
await page.evaluate(() => {
  const s = document.querySelector('.v-reader')
  const ch = document.querySelectorAll('.v-chapter')[1]
  if (s && ch) s.scrollTop = ch.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop + 20
})
await page.waitForTimeout(1000)
const vInd1 = await page.locator('[data-testid="page-indicator"]').innerText()
check(vInd1.includes('第 2 / 5 章'), '上下滑动跨章后章节进度跟随', vInd1)
await page.locator('.v-reader').evaluate((el) => el.scrollTo(0, 0))
await page.waitForTimeout(700)
// 阅读设置里切换为左右翻页
await openSheetByLabel('阅读设置')
check(
  (await page.locator('[data-testid="flip-vertical"]').count()) === 1 && (await page.locator('[data-testid="flip-horizontal"]').count()) === 1,
  '阅读设置含“翻页方式：上下滑动 / 左右翻页”',
)
await page.locator('[data-testid="flip-horizontal"]').click()
await page.waitForTimeout(800)
await closeSheet()
await page.waitForSelector('.flow-content', { timeout: 15000 })
await page.waitForTimeout(1000)
check((await page.locator('[data-testid="reader-page"]').getAttribute('data-flip')) === 'horizontal', '可切换回左右翻页')
const firstCh = await page.locator('.r-ch-title').innerText()
check(firstCh.includes('第一章'), '切换翻页方式后仍停在当前章（第一章）', firstCh)
const ind1 = await page.locator('[data-testid="page-indicator"]').innerText()
const m1 = ind1.match(/第\s*1\s*\/\s*(\d+)\s*页/)
check(Boolean(m1), '页码显示“第 1 / N 页”', ind1)
const pagesCh1 = m1 ? Number(m1[1]) : 1
check(pagesCh1 >= 2, '首章至少 2 页（分页生效）', `pages=${pagesCh1}`)
await page.screenshot({ path: path.join(SHOTS, '04-reader-flow.png') })
// 点右侧翻页
await stageClick(335)
const ind2 = await page.locator('[data-testid="page-indicator"]').innerText()
check(ind2.includes('第 2 /'), '点右侧翻到第 2 页', ind2)
await stageClick(45)
const ind3 = await page.locator('[data-testid="page-indicator"]').innerText()
check(ind3.includes('第 1 /'), '点左侧回到第 1 页', ind3)
// 点中间收起 / 展开工具栏
await stageClick(195, 380)
check((await page.locator('.reader-page.chrome-hidden').count()) === 1, '点中间收起工具栏')
await stageClick(195, 380)
check((await page.locator('.reader-page.chrome-hidden').count()) === 0, '再点中间展开工具栏')

// Aa 设置
await openSheetByLabel('阅读设置')
await page.locator('.aa-theme', { hasText: '夜墨' }).click()
await page.waitForTimeout(500)
check((await page.locator('.reader-page.theme-night').count()) === 1, '切换夜墨主题')
await page.locator('.aa-section', { hasText: '字体' }).locator('.seg-btn', { hasText: '黑体' }).click()
await page.waitForTimeout(400)
check((await page.locator('.reader-page.font-sans').count()) === 1, '切换黑体字体')
const sizeBefore = await page.locator('.aa-size-value').innerText()
await page.locator('.aa-size-btn').last().click()
await page.waitForTimeout(400)
const sizeAfter = await page.locator('.aa-size-value').innerText()
check(sizeBefore !== sizeAfter, '字号增大', `${sizeBefore} → ${sizeAfter}`)
await page.screenshot({ path: path.join(SHOTS, '05-reader-aa.png') })
await closeSheet()
await page.waitForTimeout(700)

// 目录跳转
await openReaderToc()
await page.screenshot({ path: path.join(SHOTS, '06-reader-toc.png') })
await page.locator('[data-testid="panel-toc-item"]', { hasText: '第三章' }).click()
await page.waitForTimeout(1100)
check((await page.locator('[data-testid="reader-panel"]').count()) === 0, '选目录后侧栏关闭（手机）')
const ch3 = await page.locator('.r-ch-title').innerText()
check(ch3.includes('第三章'), '跳到第三章', ch3)
const body3 = await page.locator('.flow-content').innerText()
check(body3.includes('记忆不是仓库') || body3.includes('仓库'), '第三章正文可见')

// 划词高亮
await page.waitForTimeout(500)
const sel1 = await selectInReader(10, 0)
check(sel1 === 'ok', '拖选段落出现划词工具条', sel1)
if (sel1 === 'ok') {
  await page.screenshot({ path: path.join(SHOTS, '07-selection-toolbar.png') })
  await page.locator('.sel-toolbar .hl-dot').first().click()
  await page.waitForTimeout(1200)
  const anns = await dbRows('annotations')
  check(anns.length === 1, '点击颜色生成 1 条划线', `count=${anns.length}`)
  check((await page.locator('.flow-content [data-ann]').count()) >= 1, '正文出现高亮标记')
  check((await page.locator('.toast').count()) >= 1, '出现提示 toast')
  await page.screenshot({ path: path.join(SHOTS, '08-highlighted.png') })
}

// 写笔记
await page.waitForTimeout(500)
const sel2 = await selectInReader(9, 1)
check(sel2 === 'ok', '第二次选区出现工具条', sel2)
if (sel2 === 'ok') {
  await page.locator('.sel-toolbar .sel-note-btn').click()
  await page.waitForSelector('.note-modal', { timeout: 5000 })
  await page.locator('.note-input').fill('这一段讲的是：记忆不是仓库。')
  await page.screenshot({ path: path.join(SHOTS, '09-note-modal.png') })
  await page.locator('.note-modal .note-foot-right .btn-primary').click()
  await page.waitForTimeout(1300)
  const anns = await dbRows('annotations')
  const withNote = anns.filter((a) => a.note && a.note.includes('记忆不是仓库'))
  check(withNote.length === 1, '“写笔记”保存划线 + 笔记', `withNote=${withNote.length}, total=${anns.length}`)
}

// 批注与书签
await openSheetByLabel('批注与书签')
await page.waitForTimeout(400)
await page.screenshot({ path: path.join(SHOTS, '10-marks-sheet.png') })
const markItems = await page.locator('.sheet .mark-item').count()
check(markItems >= 2, '批注抽屉列出至少 2 条', `count=${markItems}`)
await page.locator('.marks-add').click()
await page.waitForTimeout(900)
const bms = await dbRows('bookmarks')
check(bms.length === 1, '给当前页添加书签', `count=${bms.length}`)
const bmItems = await page.locator('.sheet .mark-item').count()
const bmTabOn = await page.locator('.marks-tab.is-on').innerText()
check(bmItems === 1 && bmTabOn.includes('书签'), '书签出现在列表中并自动切到书签页', `items=${bmItems}, tab=${bmTabOn}`)
await page.screenshot({ path: path.join(SHOTS, '11-bookmark-added.png') })
await closeSheet()

// 逐句聚焦
await waitChrome()
await page.locator('.r-bottom button[aria-label="逐句聚焦"]').click()
await page.waitForTimeout(700)
check((await page.locator('.focus-bar').count()) === 1, '进入逐句聚焦，出现控制条')
check((await page.locator('.flow-content .is-focus').count()) >= 1, '当前句高亮、其余压暗')
const focusTextBefore = await page.locator('.flow-content .is-focus').first().innerText()
await page.locator('.focus-btn', { hasText: '下一句' }).click()
await page.waitForTimeout(600)
const focusTextAfter = await page.locator('.flow-content .is-focus').first().innerText()
check(focusTextBefore !== focusTextAfter, '“下一句”移动焦点', `${focusTextBefore.slice(0, 8)} → ${focusTextAfter.slice(0, 8)}`)
await page.screenshot({ path: path.join(SHOTS, '12-focus-mode.png') })
await page.locator('.r-bottom button[aria-label="逐句聚焦"]').click()
await page.waitForTimeout(500)
check((await page.locator('.focus-bar').count()) === 0, '退出逐句聚焦')

// 高亮点击编辑（点已有划线）
await page.waitForTimeout(400)
const hl = page.locator('.flow-content [data-ann]').first()
const hasHl = (await hl.count()) > 0
if (hasHl) {
  await hl.click({ force: true })
  await page.waitForTimeout(700)
  check((await page.locator('.note-modal').count()) === 1, '点击已有划线打开笔记编辑')
  if (await page.locator('.note-modal').count()) {
    await page.locator('.note-modal .modal-foot .btn-ghost', { hasText: '取消' }).click().catch(() => {})
    await page.waitForTimeout(300)
  }
}

// 双指捏合调字号（文字书）
{
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 })
  const tp = (x1, y1, x2, y2) => [{ x: x1, y: y1, id: 1 }, { x: x2, y: y2, id: 2 }]
  const fs0 = await page.locator('.flow-content').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(180, 420, 250, 420) })
  for (let i = 1; i <= 6; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(180 - i * 10, 420, 250 + i * 10, 420) })
    await page.waitForTimeout(30)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(900)
  const fs1 = await page.locator('.flow-content').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  check(fs1 > fs0, '双指捏合可放大文字书字号', `${fs0}px → ${fs1}px`)
  // 把字号调回 18（保留翻页方式与其他偏好）
  await waitChrome()
  await page.locator('.reader-page .r-aa-btn').click()
  await page.waitForSelector('.sheet', { timeout: 5000 })
  await page.waitForTimeout(400)
  for (let i = 0; i < 18; i++) {
    const txt = await page.locator('.aa-size-value').innerText()
    if (txt.includes('18 号')) break
    await page.locator('.sheet button[aria-label="减小字号"]').click()
    await page.waitForTimeout(120)
  }
  const fsBack = await page.locator('.aa-size-value').innerText()
  check(fsBack.includes('18 号'), '捏合后可把字号调回 18 号', fsBack)
  await closeSheet()
  await page.waitForTimeout(500)
}

// 阅读计时（等 3 秒，随后离开时结算）
await page.waitForTimeout(3500)
await readerBack()
await page.waitForSelector('.book-card', { timeout: 15000 })
await page.waitForTimeout(700)
const afterRead = (await dbRows('books')).find((b) => b.title === '慢读记')
check(afterRead && afterRead.readSeconds > 0, '离开阅读器后累计阅读时长 > 0', `readSeconds=${afterRead && afterRead.readSeconds}`)
check(afterRead && afterRead.progress && afterRead.progress.chapterId, '阅读进度已保存', JSON.stringify(afterRead && afterRead.progress || null).slice(0, 120))
check(
  (await page.locator('.book-card', { hasText: '慢读记' }).locator('.book-progress').count()) === 1,
  '书架封面底部显示阅读进度',
)
await page.screenshot({ path: path.join(SHOTS, '13-shelf-after-reading.png') })

// 刷新后信息保持：长按封面再打开书籍信息
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForSelector('.book-card', { timeout: 15000 })
await page.waitForTimeout(800)
const dCard2 = page.locator('.book-card', { hasText: '慢读记' }).first()
const dBox2 = await dCard2.boundingBox()
await page.mouse.move(dBox2.x + dBox2.width / 2, dBox2.y + dBox2.height / 2)
await page.mouse.down()
await page.waitForTimeout(700)
await page.mouse.up()
await page.waitForSelector('[data-testid="book-info"]', { timeout: 8000 })
await page.waitForTimeout(400)
check((await page.locator('.bi-wrap .pill-status').innerText()) === '在读', '刷新后状态保持“在读”')
check((await page.locator('.bi-wrap .rating-value').innerText()).includes('3.0'), '刷新后评分保持')
check((await page.locator('.bi-wrap .tag-chip').count()) === 1, '刷新后标签保持')
await page.locator('.sheet-head button.icon-btn').click()
await page.waitForTimeout(500)

console.log('\n[5] 阅读记忆（本机摘录）')
await page.goto(BASE + '#/memory', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.memory-welcome', { timeout: 10000 })
await page.waitForTimeout(900)
await page.screenshot({ path: path.join(SHOTS, '14-memory.png') })
check((await page.locator('.question-chip').count()) >= 3, '阅读记忆显示示例问题')
await page.locator('.question-chip', { hasText: '记忆为什么不是仓库' }).click()
try {
  await page.waitForFunction(
    () => {
      const cards = document.querySelectorAll('.msg-assistant-card')
      const last = cards[cards.length - 1]
      return last && !last.classList.contains('is-pending') && last.querySelector('.msg-content') && last.querySelector('.source-card')
    },
    null,
    { timeout: 12000 },
  )
} catch {
  /* 下方断言会报 */
}
await page.waitForTimeout(500)
const assistantCards = await page.locator('.msg-assistant-card').count()
check(assistantCards === 1, '本机摘录生成 1 条回答', `cards=${assistantCards}`)
const ansText = await page.locator('.msg-assistant-card .msg-content').last().innerText()
check(ansText.length >= 20, '回答正文非空', ansText.slice(0, 40))
const srcCount = await page.locator('.msg-assistant-card .source-card').count()
check(srcCount >= 1, '回答附有出处卡片', `sources=${srcCount}`)
const srcText = await page.locator('.msg-assistant-card .source-card .source-head').first().innerText()
check(srcText.includes('慢读记'), '出处指向《慢读记》', srcText)
await page.screenshot({ path: path.join(SHOTS, '15-memory-answer.png'), fullPage: true })
// 点出处跳回书中
await page.locator('.msg-assistant-card .source-card').first().click()
await page.waitForSelector('.reader-page', { timeout: 10000 })
await page.waitForTimeout(1400)
check((await page.locator('.flow-content').count()) === 1, '点出处跳转到阅读器')
const jumpedBody = await page.locator('.flow-content').innerText()
check(jumpedBody.includes('仓库') || jumpedBody.includes('记忆'), '跳转后正文与出处相关')
await page.screenshot({ path: path.join(SHOTS, '16-jump-from-source.png') })
await readerBack()

// 自定义提问 + 范围限定
await page.goto(BASE + '#/memory', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(900)
await page.locator('.memory-scope-chips .chip', { hasText: '慢读记' }).click()
await page.waitForTimeout(900)
check(page.url().includes('#/memory/b-'), '范围切换为单书（hash 带书籍 id）', page.url())
const qs = await page.locator('.question-chip').allInnerTexts()
check(qs.some((q) => q.includes('这本书讲了什么')), '单书范围显示与本书相关的示例问题', qs.join(' | '))
await page.locator('.question-chip', { hasText: '这本书讲了什么' }).click()
await page.waitForFunction(
  () => {
    const cards = document.querySelectorAll('.msg-assistant-card')
    const last = cards[cards.length - 1]
    return last && !last.classList.contains('is-pending') && last.querySelector('.source-card')
  },
  null,
  { timeout: 12000 },
)
await page.waitForTimeout(500)
const a2 = await page.locator('.msg-assistant-card').last().innerText()
check(a2.includes('慢读记') || a2.includes('readbook 手册') || a2.includes('原文'), '“这本书讲了什么？”得到回答')
// 发送自定义问题
await page.locator('.composer-box textarea').fill('重读有什么礼物？')
await page.locator('[data-testid="memory-send"]').click()
await page.waitForTimeout(2600)
const cardsNow = await page.locator('.msg-assistant-card').count()
check(cardsNow === 2, '自定义提问生成第 2 条回答', `cards=${cardsNow}`)
const a3 = await page.locator('.msg-assistant-card').last().innerText()
check(a3.length > 30, '自定义回答非空')
const chatRows = await dbRows('chat')
check(chatRows.length >= 4, '对话记录写入 IndexedDB', `rows=${chatRows.length}`)
await page.screenshot({ path: path.join(SHOTS, '17-memory-scoped.png'), fullPage: true })

// 刷新后对话保留
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1600)
const cardsAfterReload = await page.locator('.msg-assistant-card').count()
check(cardsAfterReload === 2, '刷新后记忆对话保持', `cards=${cardsAfterReload}`)
check(page.url().includes('#/memory/b-'), '刷新后范围保持', page.url())

console.log('\n[6] 阅读统计已移除')
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.book-card', { timeout: 15000 })
await page.waitForTimeout(700)
check((await page.locator('[data-testid="home-stats"]').count()) === 0, '首页不再有阅读统计入口')
const navText = (await page.locator('.app-nav').innerText()).replace(/\s+/g, ' ')
check(!navText.includes('统计') && (await page.locator('.app-nav .nav-item').count()) === 4, '底部导航为 4 项且不再有统计', navText)
const homeFootText = await page.locator('.shelf-foot').innerText()
check(!/今天读了|连续/.test(homeFootText), '首页脚注不再显示阅读统计', homeFootText)
await page.goto(BASE + '#/stats', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(900)
check((await page.locator('.stats-page').count()) === 0 && (await page.locator('.stats-hero').count()) === 0, '阅读统计页面已移除（#/stats 不再显示统计页）')
await page.goto(BASE + '#/settings', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.settings-page', { timeout: 10000 })
await page.waitForTimeout(700)
check((await page.locator('[data-testid="top-stats"]').count()) === 0 && (await page.locator('[data-testid="top-settings"]').count()) === 1, '顶栏快捷入口只剩“我的”（统计入口已移除）')
const settingsText = await page.locator('.settings-page').innerText()
check(!settingsText.includes('统计'), '设置页不再出现统计相关文案')
await page.screenshot({ path: path.join(SHOTS, '18-settings.png') })

// 控制台错误汇总
const realErrors = consoleErrors.filter((e) => !/favicon|Download the React DevTools/i.test(e))
check(realErrors.length === 0, '全程无控制台报错', realErrors.slice(0, 3).join(' | '))

console.log(`\n结果：${passed} 通过，${failed} 失败`)
fs.writeFileSync(path.join(SHOTS, 'result.json'), JSON.stringify({ passed, failed, results, consoleErrors }, null, 2))
await browser.close()
process.exit(failed > 0 ? 1 : 0)
