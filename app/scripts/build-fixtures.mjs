// 生成 E2E 用的最小 DOCX / ODT / HTML 测试文件（放到 tests/fixtures/）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import JSZip from 'jszip'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, 'tests', 'fixtures')
fs.mkdirSync(dir, { recursive: true })

// ---------- DOCX：两章 + 文档属性 ----------
{
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`,
  )
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`,
  )
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>第一章 雨天的书</w:t></w:r></w:p>
    <w:p><w:r><w:t>雨落在窗台上，像有人轻轻翻动纸页。这样的天气适合读一本旧书，也适合把没写完的句子补完。</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="ListParagraph"/></w:pPr><w:r><w:t>听雨</w:t></w:r></w:p>
    <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>第二章 灯下</w:t></w:r></w:p>
    <w:p><w:r><w:t>灯下读旧信，字迹比记忆更诚实。窗外的雨声小了，只剩下钢笔落在纸上的沙沙声。</w:t></w:r></w:p>
  </w:body>
</w:document>`,
  )
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>雨天札记</dc:title>
  <dc:creator>林间</dc:creator>
</cp:coreProperties>`,
  )
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  fs.writeFileSync(path.join(dir, '雨天札记.docx'), buf)
}

// ---------- ODT：两章 + meta ----------
{
  const zip = new JSZip()
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text')
  zip.file(
    'content.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.3">
  <office:body>
    <office:text>
      <text:h text:outline-level="1">第一辑 早春</text:h>
      <text:p>风还带着凉意，玉兰先开了。巷口的早点铺子把蒸笼掀开，白汽一下子涌到街上。</text:p>
      <text:h text:outline-level="1">第二辑 长夏</text:h>
      <text:p>蝉声把午后拉得很长。西瓜在井水里浸着，等一家人到齐了才切开。</text:p>
    </office:text>
  </office:body>
</office:document-content>`,
  )
  zip.file(
    'meta.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <office:meta>
    <dc:title>四季的院子</dc:title>
    <dc:creator>周小满</dc:creator>
  </office:meta>
</office:document-meta>`,
  )
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  fs.writeFileSync(path.join(dir, '四季的院子.odt'), buf)
}

// ---------- HTML：带标题与章节的完整页面 ----------
{
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>海边札记</title>
  <meta name="author" content="许潮生" />
  <meta name="description" content="两则关于潮水与沙子的短章。" />
</head>
<body>
  <h1>一 潮声</h1>
  <p>潮声从很远的地方来，先是一层薄薄的响，后来才铺满整个夜晚。</p>
  <blockquote>海不退让，人也不必。</blockquote>
  <h1>二 沙上的字</h1>
  <p>在沙上写了半个下午的字，一个浪头过来，就全还给了海。可写下的时候，每个字都是真的。</p>
</body>
</html>
`
  fs.writeFileSync(path.join(dir, '海边札记.html'), html)
}

// TXT 测试文件：导入后改名再重复导入，验证“编号由内容哈希得出、重复导入自动接回”。
fs.writeFileSync(
  path.join(dir, '夜航船.txt'),
  `夜航船

第一章 出发

夜里十一点，码头只剩下一盏灯。船在雾里等着，像一句还没说完的话。

风从水面吹过来，带着一点咸味。我把外套裹紧，听见船夫喊了一声：上船。

第二章 海上

天亮的时候，雾散了。海面平得像一张摊开的纸，远处的岛是一滴墨。

我把手伸进水里，凉的。原来读过的书，也是这样的温度。
`,
)

// PDF 测试文件《长夜》（120 页）：用于验证 PDF 导入时的逐页整理进度。
{
  const { chromium } = await import('playwright-core')
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || '/root/.cache/ms-playwright/chromium-1248/chrome-linux-arm64/chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  })
  const page = await browser.newPage()
  const sections = []
  for (let i = 1; i <= 120; i++) {
    sections.push(
      `<section><h1>第 ${i} 页 · 长夜手记</h1><p>夜色落在书页上，像一层薄薄的霜。第 ${i} 段，讲一个安静的人，在灯下把一句话读了很多遍。他并不着急翻过去，因为有些句子，需要等一等，才会在心里亮起来。</p><p>这一段记的是窗外的风、桌上的茶，以及某一年冬天没能说完的话。翻到下一页时，故事仍会继续。</p></section>`,
    )
  }
  await page.setContent(
    `<html><head><style>@page{size:A5;margin:14mm}body{font-family:'Noto Serif CJK SC',serif;color:#222;font-size:11pt;line-height:1.8}section{page-break-after:always}h1{font-size:15pt;margin:0 0 10pt}section:last-child{page-break-after:auto}</style></head><body>${sections.join('')}</body></html>`,
    { waitUntil: 'load' },
  )
  await page.evaluate(() => document.fonts.ready)
  await page.pdf({ path: path.join(dir, '长夜.pdf'), format: 'A5', printBackground: true })
  await browser.close()
}

// PDF 测试文件《带目录》（5 页 + 书签大纲）：用于验证“目录是标题”与 PDF 上下滑动阅读。
{
  // 极简 PDF 生成器：不压缩内容流，仅放空白页与 /Outlines 大纲，标题用 UTF-16BE 十六进制串
  const enc = (t) => '<FEFF' + Array.from(t).map((c) => c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')).join('') + '>'
  const pageCount = 5
  // 对象编号：1 Catalog, 2 Pages, 3 Outlines, 4..8 页面, 之后按大纲顺序
  const outline = [
    { title: '第一章 雾港', page: 1, depth: 0, children: [{ title: '1.1 夜航船', page: 2, depth: 1 }] },
    { title: '第二章 灯塔', page: 3, depth: 0, children: [{ title: '2.1 守灯人', page: 4, depth: 1 }] },
    { title: '第三章 归航', page: 5, depth: 0 },
  ]
  const items = []
  const flat = (list, parent) => {
    for (const it of list) {
      const id = nextId++
      const node = { ...it, id, parent, children: [], next: null, prev: null }
      items.push(node)
      if (it.children) {
        node.children = flat(it.children, id)
        node.first = node.children[0].id
        node.last = node.children[node.children.length - 1].id
        node.count = node.children.length
      }
      if (parent == null) roots.push(node)
    }
    return items.filter((n) => n.parent === parent)
  }
  let nextId = 9
  const roots = []
  flat(outline, null)
  for (let i = 0; i < roots.length; i++) {
    roots[i].prev = roots[i - 1] ? roots[i - 1].id : null
    roots[i].next = roots[i + 1] ? roots[i + 1].id : null
  }
  for (let i = 0; i < items.length; i++) {
    const node = items[i]
    if (node.parent == null) continue
    const sibs = items.filter((n) => n.parent === node.parent)
    node.prev = sibs[sibs.indexOf(node) - 1]?.id || null
    node.next = sibs[sibs.indexOf(node) + 1]?.id || null
  }
  const objs = []
  const add = (id, body) => {
    objs[id] = body
  }
  const pageIds = Array.from({ length: pageCount }, (_, i) => 4 + i)
  add(1, '<< /Type /Catalog /Pages 2 0 R /Outlines 3 0 R /PageMode /UseOutlines >>')
  add(2, `<< /Type /Pages /Kids [${pageIds.map((i) => `${i} 0 R`).join(' ')}] /Count ${pageCount} >>`)
  add(3, `<< /Type /Outlines /First ${roots[0].id} 0 R /Last ${roots[roots.length - 1].id} 0 R /Count ${items.length} >>`)
  for (let i = 0; i < pageCount; i++) {
    add(pageIds[i], `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Resources << >> >>`)
  }
  for (const node of items) {
    const parts = [`/Title ${enc(node.title)}`, `/Parent ${node.parent == null ? 3 : node.parent} 0 R`, `/Dest [${pageIds[node.page - 1]} 0 R /Fit]`]
    if (node.prev) parts.push(`/Prev ${node.prev} 0 R`)
    if (node.next) parts.push(`/Next ${node.next} 0 R`)
    if (node.first) parts.push(`/First ${node.first} 0 R /Last ${node.last} 0 R /Count ${node.count}`)
    add(node.id, `<< ${parts.join(' ')} >>`)
  }
  let out = '%PDF-1.5\n'
  const offsets = []
  for (let id = 1; id < objs.length; id++) {
    offsets[id] = out.length
    out += `${id} 0 obj\n${objs[id]}\nendobj\n`
  }
  const xrefPos = out.length
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`
  for (let id = 1; id < objs.length; id++) out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`
  fs.writeFileSync(path.join(dir, '带目录.pdf'), Buffer.from(out, 'latin1'))
}

console.log('fixtures written:', fs.readdirSync(dir).join(', '))
