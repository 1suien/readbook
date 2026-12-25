// 生成 Android 图标与启动图：把应用标识（朱砂印“读”）渲染成各密度 PNG。
// 运行：cd app && source ../tools/browser-env.sh && node scripts/build-android-assets.mjs
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const resDir = path.join(root, 'android/app/src/main/res')
const work = '/tmp/readbook-iconwork'
fs.mkdirSync(work, { recursive: true })
fs.mkdirSync(resDir, { recursive: true })

const fontSrc = '/tmp/fontwork/NotoSerifSC-Regular.ttf'
const fontDst = path.join(work, 'serif.ttf')
if (!fs.existsSync(fontDst)) fs.copyFileSync(fontSrc, fontDst)

const PAPER = '#f5f1e8'
const SEAL = '#b0462c'
const INK = '#2c2b26'
const MUTED = '#7d7466'
const SEAL_TEXT = '#fbf6ec'

function iconHtml({ size, round = false, transparent = false }) {
  const bodyBg = transparent ? 'transparent' : PAPER
  const seal = transparent ? size * 0.46 : size * 0.6
  const radius = round ? `${size}px` : transparent ? `${seal * 0.22}px` : '0px'
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
  @font-face{font-family:'Serif';src:url('file://${fontDst}') format('truetype');}
  *{margin:0;padding:0;box-sizing:border-box}
  html,body{width:${size}px;height:${size}px;background:${bodyBg};overflow:hidden}
  body{display:flex;align-items:center;justify-content:center;${round ? `border-radius:50%;` : ''}}
  .seal{width:${seal}px;height:${seal}px;border-radius:${Math.round(seal * 0.2)}px;background:${SEAL};
    display:flex;align-items:center;justify-content:center;position:relative;
    box-shadow:0 ${Math.round(seal * 0.03)}px ${Math.round(seal * 0.08)}px rgba(92,36,20,.22)}
  .seal::after{content:'';position:absolute;inset:${Math.max(1, Math.round(seal * 0.065))}px;
    border:${Math.max(1, Math.round(seal * 0.012))}px solid rgba(251,246,236,.55);
    border-radius:${Math.round(seal * 0.14)}px}
  .glyph{font-family:'Serif';color:${SEAL_TEXT};font-size:${Math.round(seal * 0.62)}px;line-height:1;
    font-weight:600;margin-top:${-Math.round(seal * 0.02)}px}
  </style></head><body><div class="seal"><span class="glyph">读</span></div></body></html>`
}

function splashHtml({ w, h }) {
  const m = Math.min(w, h)
  const seal = Math.round(m * 0.2)
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
  @font-face{font-family:'Serif';src:url('file://${fontDst}') format('truetype');}
  *{margin:0;padding:0;box-sizing:border-box}
  html,body{width:${w}px;height:${h}px;background:${PAPER};overflow:hidden}
  body{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;
    background-image:radial-gradient(rgba(44,43,38,.05) 1.2px, transparent 1.3px);
    background-size:${Math.round(m * 0.045)}px ${Math.round(m * 0.045)}px}
  .seal{width:${seal}px;height:${seal}px;border-radius:${Math.round(seal * 0.2)}px;background:${SEAL};
    display:flex;align-items:center;justify-content:center;position:relative;
    box-shadow:0 ${Math.round(seal * 0.04)}px ${Math.round(seal * 0.1)}px rgba(92,36,20,.2)}
  .seal::after{content:'';position:absolute;inset:${Math.round(seal * 0.065)}px;
    border:${Math.max(1, Math.round(seal * 0.013))}px solid rgba(251,246,236,.55);
    border-radius:${Math.round(seal * 0.14)}px}
  .glyph{font-family:'Serif';color:${SEAL_TEXT};font-size:${Math.round(seal * 0.62)}px;line-height:1;font-weight:600;
    margin-top:${-Math.round(seal * 0.02)}px}
  .name{font-family:'Serif';color:${INK};font-size:${Math.round(m * 0.09)}px;letter-spacing:.12em;
    margin-top:${Math.round(m * 0.055)}px;padding-left:.12em}
  .tag{font-family:'Serif';color:${MUTED};font-size:${Math.round(m * 0.032)}px;letter-spacing:.22em;
    margin-top:${Math.round(m * 0.028)}px;padding-left:.22em}
  .foot{position:absolute;bottom:${Math.round(m * 0.09)}px;left:0;right:0;text-align:center;
    font-family:'Serif';color:${MUTED};font-size:${Math.round(m * 0.024)}px;letter-spacing:.18em;opacity:.75}
  </style></head><body>
    <div class="seal"><span class="glyph">读</span></div>
    <div class="name">readbook</div>
    <div class="tag">读进去，记得住。</div>
    <div class="foot">本地优先 · 离线阅读</div>
  </body></html>`
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/root/.cache/ms-playwright/chromium-1248/chrome-linux-arm64/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--allow-file-access-from-files'],
})
const page = await browser.newPage({ deviceScaleFactor: 1 })

const htmlFile = path.join(work, 'page.html')
async function shot(html, w, h, out, transparent = false) {
  await page.setViewportSize({ width: w, height: h })
  // 用 file:// 页面加载同目录字体，保证 @font-face 真正生效（about:blank 里常静默回退系统字体）。
  fs.writeFileSync(htmlFile, html)
  await page.goto('file://' + htmlFile, { waitUntil: 'load' })
  await page.evaluate(async () => {
    await document.fonts.load('80px Serif', 'readbook')
    await document.fonts.ready
  })
  await page.waitForTimeout(80)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  await page.screenshot({ path: out, omitBackground: transparent })
}

const densities = [
  ['mdpi', 1],
  ['hdpi', 1.5],
  ['xhdpi', 2],
  ['xxhdpi', 3],
  ['xxxhdpi', 4],
]

let count = 0
// 旧式图标（48dp）与自适应前景（108dp）
for (const [d, s] of densities) {
  const legacy = Math.round(48 * s)
  const fg = Math.round(108 * s)
  await shot(iconHtml({ size: legacy }), legacy, legacy, path.join(resDir, `mipmap-${d}/ic_launcher.png`))
  await shot(iconHtml({ size: legacy }), legacy, legacy, path.join(resDir, `mipmap-${d}/ic_launcher_round.png`))
  await shot(iconHtml({ size: fg, transparent: true }), fg, fg, path.join(resDir, `mipmap-${d}/ic_launcher_foreground.png`), true)
  count += 3
}

// 启动图：竖屏 / 横屏 / 默认
const splashes = [
  ['drawable-port-mdpi', 320, 480],
  ['drawable-port-hdpi', 480, 720],
  ['drawable-port-xhdpi', 640, 960],
  ['drawable-port-xxhdpi', 960, 1440],
  ['drawable-port-xxxhdpi', 1280, 1920],
  ['drawable-land-mdpi', 480, 320],
  ['drawable-land-hdpi', 720, 480],
  ['drawable-land-xhdpi', 960, 640],
  ['drawable-land-xxhdpi', 1440, 960],
  ['drawable-land-xxxhdpi', 1920, 1280],
  ['drawable', 480, 320],
]
for (const [dir, w, h] of splashes) {
  await shot(splashHtml({ w, h }), w, h, path.join(resDir, dir, 'splash.png'))
  count += 1
}

await browser.close()
console.log(`[android-assets] wrote ${count} png files to ${resDir}`)
