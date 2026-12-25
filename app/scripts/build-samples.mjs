// 生成示例书：TXT / MD / EPUB / FB2 / PDF / CBZ + 封面 + manifest.json
// 依赖：本地 Chromium（source ../../tools/browser-env.sh 后运行）、JSZip、playwright-core
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import JSZip from 'jszip'
import { chromium } from 'playwright-core'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const data = path.join(here, 'sample-data')
const out = path.join(root, 'public', 'samples')
const covers = path.join(out, 'covers')

fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(covers, { recursive: true })

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// ---------------- 工具：段落合并 ----------------
function paragraphs(text) {
  return text.replace(/\r\n/g, '\n').split(/\n{2,}/).map((p) => p.split('\n').map((l) => l.trim()).filter(Boolean).join(' ')).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

// ---------------- 封面模板（600×860 竖版） ----------------
const coverBase = (bg, inner) => `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{background:#888}
  body{font-family:"Noto Serif CJK SC","Noto Serif SC",serif}
  .cover{position:relative;width:600px;height:860px;overflow:hidden;background:${bg};color:#2c2a25}
  .v{position:absolute;writing-mode:vertical-rl}
</style></head><body><div class="cover">${inner}</div></body></html>`

const coversHtml = {
  slow: coverBase('#f3edde', `
    <div style="position:absolute;inset:26px;border:1.5px solid rgba(44,42,37,.35)"></div>
    <div style="position:absolute;inset:34px;border:0.8px solid rgba(44,42,37,.16)"></div>
    <div style="position:absolute;left:70px;top:96px;width:170px;height:170px;border-radius:50%;border:1.5px solid rgba(44,42,37,.28)"></div>
    <div style="position:absolute;left:128px;top:154px;width:54px;height:54px;border-radius:50%;background:#b5462c"></div>
    <p style="position:absolute;left:78px;top:312px;width:250px;font-size:17px;line-height:2.1;color:#6b5e4b;letter-spacing:2px">把一本书读慢，<br/>让文字在身上发生。</p>
    <div class="v" style="right:74px;top:96px;font-size:86px;letter-spacing:26px;font-weight:600">慢读记</div>
    <div class="v" style="right:186px;top:132px;font-size:23px;letter-spacing:12px;color:#6b5e4b">阅读与记忆的札记</div>
    <div style="position:absolute;left:78px;bottom:110px;font-size:23px;letter-spacing:8px;color:#4d4436">沈知白　著</div>
    <div style="position:absolute;right:74px;bottom:92px;width:44px;height:62px;background:#b5462c;border-radius:2px;color:#fbf5e8;display:flex;align-items:center;justify-content:center"><span style="writing-mode:vertical-rl;font-size:21px;letter-spacing:6px;font-weight:600">读</span></div>
    <div style="position:absolute;left:78px;bottom:68px;font-size:14px;letter-spacing:4px;color:#8a7c66">readbook · 示例读本</div>
  `),
  gift: coverBase('linear-gradient(165deg,#22343b 0%,#1b2a30 60%,#18252b 100%)', `
    <div style="position:absolute;inset:26px;border:1.5px solid rgba(232,207,154,.55)"></div>
    <div style="position:absolute;inset:34px;border:0.8px solid rgba(232,207,154,.25)"></div>
    <div style="position:absolute;left:0;right:0;top:108px;text-align:center;color:#e8cf9a">
      <svg width="120" height="64" viewBox="0 0 120 64" fill="none" stroke="#e8cf9a" stroke-width="3">
        <circle cx="44" cy="32" r="24"/><circle cx="76" cy="32" r="24"/>
      </svg>
    </div>
    <div style="position:absolute;left:60px;right:60px;top:272px;text-align:center;color:#f1e3c2;font-weight:500">
      <div style="font-size:58px;letter-spacing:1px;font-family:Georgia,'Noto Serif',serif;line-height:1.22">The Gift<br/>of the Magi</div>
      <div style="margin:34px auto 0;width:70px;height:2px;background:rgba(232,207,154,.6)"></div>
      <div style="margin-top:28px;font-size:20px;letter-spacing:10px;color:#cdb98e">O. HENRY</div>
    </div>
    <div style="position:absolute;left:0;right:0;bottom:76px;text-align:center;font-size:15px;letter-spacing:6px;color:#a99872">readbook · 公版读本</div>
  `),
  guwen: coverBase('#f4edda', `
    <div style="position:absolute;inset:26px;border:1.5px solid rgba(44,42,37,.32)"></div>
    <div style="position:absolute;left:78px;top:88px;width:3px;height:640px;background:rgba(44,42,37,.14)"></div>
    <div class="v" style="left:96px;top:96px;font-size:19px;letter-spacing:10px;line-height:2.3;color:#6b5e4b">桃花源记<br/>陋室铭<br/>小石潭记</div>
    <div class="v" style="right:88px;top:108px;font-size:80px;letter-spacing:22px;font-weight:600">古文三篇</div>
    <div class="v" style="right:200px;top:132px;font-size:21px;letter-spacing:12px;color:#6b5e4b">陶渊明　刘禹锡　柳宗元</div>
    <div style="position:absolute;left:96px;bottom:104px;width:44px;height:62px;background:#b5462c;border-radius:2px;color:#fbf5e8;display:flex;align-items:center;justify-content:center"><span style="writing-mode:vertical-rl;font-size:21px;letter-spacing:6px;font-weight:600">读</span></div>
    <div style="position:absolute;left:176px;bottom:106px;font-size:15px;letter-spacing:5px;color:#8a7c66">readbook · 公版古文</div>
  `),
  manual: coverBase('linear-gradient(160deg,#f0e9d8 0%,#e9e0ca 100%)', `
    <div style="position:absolute;left:0;top:0;width:100%;height:150px;background:#2c2a25"></div>
    <div style="position:absolute;right:44px;top:44px;width:42px;height:60px;background:#b5462c;border-radius:2px;color:#fbf5e8;display:flex;align-items:center;justify-content:center"><span style="writing-mode:vertical-rl;font-size:20px;letter-spacing:6px;font-weight:600">读</span></div>
    <div style="position:absolute;left:44px;top:52px;color:#f1e6cf;font-size:22px;letter-spacing:8px">READBOOK READER</div>
    <div style="position:absolute;left:44px;top:48px;color:#f1e6cf;font-size:22px;letter-spacing:8px;display:none"></div>
    <div style="position:absolute;left:44px;top:210px;font-size:72px;font-weight:600;letter-spacing:8px">readbook 手册</div>
    <div style="position:absolute;left:48px;top:318px;font-size:24px;letter-spacing:6px;color:#6b5e4b">读进去，记得住。</div>
    <div style="position:absolute;left:48px;top:418px;display:flex;flex-wrap:wrap;gap:12px;width:500px">
      ${['导入', '阅读', '划线', '书签', '记忆', '备份'].map((t) => `<span style="padding:9px 20px;border:1.2px solid rgba(44,42,37,.4);border-radius:99px;font-size:19px;letter-spacing:4px;color:#4d4436">${t}</span>`).join('')}
    </div>
    <div style="position:absolute;left:48px;top:560px;width:500px;font-size:15px;line-height:2.1;color:#7a6d58;letter-spacing:1px">一本内置说明书：从导入一本书，到划线、做记忆、备份与恢复，都写在这里。</div>
    <div style="position:absolute;left:48px;bottom:64px;font-size:14px;letter-spacing:5px;color:#8a7c66">readbook · 内置说明书</div>
  `),
}

// ---------------- 启动浏览器 ----------------
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
})
const context = await browser.newContext({ viewport: { width: 900, height: 1300 }, deviceScaleFactor: 2 })
const page = await context.newPage()

// 封面截图
for (const [name, html] of Object.entries(coversHtml)) {
  await page.setContent(html, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  const buf = await page.locator('.cover').screenshot({ type: 'jpeg', quality: 86 })
  fs.writeFileSync(path.join(covers, `${name}.jpg`), buf)
  console.log('[cover]', name, buf.length)
}

// ---------------- 二十四节气 PDF + 封面 ----------------
await page.goto('file://' + path.join(data, 'solar-terms.html'), { waitUntil: 'load' })
await page.evaluate(() => document.fonts.ready)
{
  const buf = await page.locator('.page').first().screenshot({ type: 'jpeg', quality: 86 })
  fs.writeFileSync(path.join(covers, 'solar-terms.jpg'), buf)
  console.log('[cover] solar-terms', buf.length)
  await page.pdf({ path: path.join(out, 'solar-terms.pdf'), preferCSSPageSize: true, printBackground: true })
  console.log('[pdf] solar-terms.pdf', fs.statSync(path.join(out, 'solar-terms.pdf')).size)
}

// ---------------- 檐下 CBZ + 封面 ----------------
await page.goto('file://' + path.join(data, 'yanxia.html'), { waitUntil: 'load' })
await page.evaluate(() => document.fonts.ready)
{
  const count = await page.locator('.page').count()
  const zip = new JSZip()
  let first = null
  for (let i = 0; i < count; i++) {
    const buf = await page.locator('.page').nth(i).screenshot({ type: 'jpeg', quality: 84 })
    zip.file(`page-${String(i + 1).padStart(2, '0')}.jpg`, buf)
    if (i === 0) first = buf
  }
  fs.writeFileSync(path.join(covers, 'yanxia.jpg'), first)
  const cbz = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } })
  fs.writeFileSync(path.join(out, 'yanxia.cbz'), cbz)
  console.log('[cbz] yanxia.cbz pages=' + count, cbz.length)
}
await browser.close()

// ---------------- TXT / MD 复制 ----------------
fs.copyFileSync(path.join(data, 'man-du-ji.txt'), path.join(out, 'slow-reading.txt'))
fs.copyFileSync(path.join(data, 'readbook-manual.md'), path.join(out, 'readbook-manual.md'))

// ---------------- FB2 ----------------
{
  const g = JSON.parse(fs.readFileSync(path.join(data, 'guwen.json'), 'utf8'))
  const sections = g.sections
    .map(
      (s) => `<section><title><p>${esc(s.title)}</p></title>
${s.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('\n')}
<subtitle>${esc(s.author)}</subtitle></section>`,
    )
    .join('\n')
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
<description>
<title-info>
<genre>classic</genre>
<author><first-name>${esc(g.author || '佚名')}</first-name></author>
<book-title>${esc(g.title)}</book-title>
<annotation><p>${esc(g.description)}</p></annotation>
<lang>zh</lang>
</title-info>
<document-info><program-used>readbook-build-samples</program-used><date value="2025-01-01">2025-01-01</date></document-info>
</description>
<body>
<section><title><p>${esc(g.title)}</p></title></section>
${sections}
</body>
</FictionBook>`
  fs.writeFileSync(path.join(out, 'guwen.fb2'), xml, 'utf8')
  console.log('[fb2] guwen.fb2', Buffer.byteLength(xml))
}

// ---------------- EPUB（The Gift of the Magi） ----------------
{
  const raw = fs.readFileSync(path.join(data, 'gift-of-the-magi.txt'), 'utf8')
  const paras = paragraphs(raw)
  const cut1 = Math.round(paras.length * 0.33)
  const cut2 = Math.round(paras.length * 0.68)
  const parts = [
    { id: 'part1', title: 'I', items: paras.slice(0, cut1) },
    { id: 'part2', title: 'II', items: paras.slice(cut1, cut2) },
    { id: 'part3', title: 'III', items: paras.slice(cut2) },
  ]
  const uid = 'urn:uuid:9d2b6a54-3d0e-4b8e-9f1c-7a4c2e1b5d0a'
  const css = `body{font-family:Georgia,"Noto Serif",serif;line-height:1.75;margin:1.2em;color:#2b2a25}h1{font-size:1.5em;text-align:center;margin:1.6em 0 1.2em;letter-spacing:.12em;font-weight:500}p{text-indent:1.4em;margin:0 0 .72em;text-align:justify}hr{border:0;border-top:1px solid #cfc6b4;margin:2em 0}.cover{margin:0;padding:0;text-align:center}.cover img{max-width:100%;max-height:92vh}`
  const coverXhtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head><title>Cover</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body><div class="cover"><img src="cover.jpg" alt="The Gift of the Magi"/></div></body></html>`
  const partXhtml = (p) => `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head><title>${p.title}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body><h1>${p.title}</h1>
${p.items.map((t) => `<p>${esc(t)}</p>`).join('\n')}
</body></html>`
  const nav = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head><title>Contents</title></head>
<body><nav epub:type="toc" id="toc"><h1>Contents</h1><ol>
<li><a href="cover.xhtml">Cover</a></li>
${parts.map((p) => `<li><a href="${p.id}.xhtml">${p.title}</a></li>`).join('\n')}
</ol></nav></body></html>`
  const ncx = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="${uid}"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>
<docTitle><text>The Gift of the Magi</text></docTitle>
<navMap>
<navPoint id="np-cover" playOrder="1"><navLabel><text>Cover</text></navLabel><content src="cover.xhtml"/></navPoint>
${parts.map((p, i) => `<navPoint id="np-${p.id}" playOrder="${i + 2}"><navLabel><text>${p.title}</text></navLabel><content src="${p.id}.xhtml"/></navPoint>`).join('\n')}
</navMap></ncx>`
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="en">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="book-id">${uid}</dc:identifier>
<dc:title>The Gift of the Magi</dc:title>
<dc:creator>O. Henry</dc:creator>
<dc:language>en</dc:language>
<dc:description>A short story about two young lovers and the gifts they give each other on Christmas Eve.</dc:description>
<meta property="dcterms:modified">2025-01-01T00:00:00Z</meta>
<meta name="cover" content="cover-image"/>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="css" href="style.css" media-type="text/css"/>
<item id="cover-image" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>
<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>
${parts.map((p) => `<item id="${p.id}" href="${p.id}.xhtml" media-type="application/xhtml+xml"/>`).join('\n')}
</manifest>
<spine toc="ncx">
<itemref idref="cover"/>
${parts.map((p) => `<itemref idref="${p.id}"/>`).join('\n')}
</spine>
</package>`
  const container = `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`
  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' })
  zip.file('META-INF/container.xml', container)
  zip.file('OEBPS/content.opf', opf)
  zip.file('OEBPS/nav.xhtml', nav)
  zip.file('OEBPS/toc.ncx', ncx)
  zip.file('OEBPS/style.css', css)
  zip.file('OEBPS/cover.xhtml', coverXhtml)
  zip.file('OEBPS/cover.jpg', fs.readFileSync(path.join(covers, 'gift.jpg')))
  for (const p of parts) zip.file(`OEBPS/${p.id}.xhtml`, partXhtml(p))
  const buf = await zip.generateAsync({ type: 'nodebuffer', mimeType: 'application/epub+zip', compression: 'DEFLATE', compressionOptions: { level: 6 } })
  fs.writeFileSync(path.join(out, 'gift-of-the-magi.epub'), buf)
  console.log('[epub] gift-of-the-magi.epub parts=' + parts.map((p) => p.items.length).join('/'), buf.length)
}

// ---------------- 封面复制 + manifest ----------------
const bookList = [
  { id: 'slow-reading', file: 'slow-reading.txt', title: '慢读记', author: '沈知白', format: 'txt', cover: 'covers/slow.jpg', description: '五篇关于阅读与记忆的随笔：把一本书读慢，让文字在身上发生。' },
  { id: 'yanxia', file: 'yanxia.cbz', title: '檐下', author: 'readbook 绘', format: 'cbz', cover: 'covers/yanxia.jpg', description: '一本七页的小绘本，画的是小院里的四季，和一只总在屋檐下的猫。' },
  { id: 'solar-terms', file: 'solar-terms.pdf', title: '二十四节气', author: 'readbook', format: 'pdf', cover: 'covers/solar-terms.jpg', description: '二十四枚小小的钉子，把流水一样的日子钉在四季的墙上。' },
  { id: 'gift-of-the-magi', file: 'gift-of-the-magi.epub', title: 'The Gift of the Magi', author: 'O. Henry', format: 'epub', cover: 'covers/gift.jpg', description: 'A short story about two young lovers and the gifts they give each other on Christmas Eve. 公版短篇。' },
  { id: 'guwen', file: 'guwen.fb2', title: '古文三篇', author: '陶渊明 等', format: 'fb2', cover: 'covers/guwen.jpg', description: '桃花源记、陋室铭、小石潭记。三篇短短的古文，三种安静的心境。' },
  { id: 'readbook-manual', file: 'readbook-manual.md', title: 'readbook 手册', author: 'readbook', format: 'md', cover: 'covers/manual.jpg', description: 'readbook 的使用说明：导入、阅读、划线、记忆、备份。' },
]
for (const b of bookList) {
  b.size = fs.statSync(path.join(out, b.file)).size
  b.coverSize = fs.statSync(path.join(out, b.cover)).size
}
fs.writeFileSync(
  path.join(out, 'manifest.json'),
  JSON.stringify({ generatedAt: new Date().toISOString(), books: bookList.map(({ coverSize, ...b }) => b) }, null, 2),
)
console.log('[manifest]', bookList.map((b) => `${b.file}:${(b.size / 1024).toFixed(0)}KB`).join(' '))
