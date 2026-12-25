// 各文本格式解析为统一的「章节 + 段落块」结构
import { marked } from 'marked'
import JSZip from 'jszip'
import type { Block, BlockType, Chapter } from '../types'
import { detectLang } from './util'

export interface ParsedBook {
  title?: string
  author?: string
  description?: string
  lang?: 'zh' | 'en'
  chapters: Chapter[]
  cover?: Blob | null
  pageCount?: number
}

const CHINESE_NUM = '0-9一二三四五六七八九十百千万零〇两'
const HEADING_RE = new RegExp(
  '^(第[' + CHINESE_NUM + ']{1,8}[章回节卷篇部集](?:[\\s:：、.．·\\-—]*(.*))?|' +
    '(?:Chapter|CHAPTER)\\s+[0-9IVXLC]+(?:[\\s:：.\\-—]*(.*))?|' +
    '(?:Part|PART)\\s+[0-9IVXLC]+(?:[\\s:：.\\-—]*(.*))?|' +
    '序章|序言|自序|前言|引子|楔子|尾声|后记|番外)(?:$|\\s.*)',
)

/** 判断一行是否为章节标题，返回标题文本或 null */
export function detectHeadingLine(line: string): string | null {
  const t = line.trim()
  if (!t || t.length > 42) return null
  if (!HEADING_RE.test(t)) return null
  // 不以句末标点结尾，避免把正文句子误判为标题
  if (/[。！？!?；;，,、”"』」]$/.test(t)) return null
  return t.replace(/\s+/g, ' ')
}

function normalizeInline(s: string): string {
  return s.replace(/[\t\r\n]+/g, ' ').replace(/\u00a0/g, ' ').replace(/ {2,}/g, ' ').trim()
}

function cleanText(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** 收尾：去掉空章节，保证至少一章，并赋稳定的章节 ID */
export function finalizeChapters(chapters: { title: string; blocks: Block[] }[]): Chapter[] {
  const out: Chapter[] = []
  for (const ch of chapters) {
    const blocks = ch.blocks
      .map((b) => ({ type: b.type, text: normalizeInline(b.text) }))
      .filter((b) => b.text.length > 0)
    if (blocks.length === 0) continue
    out.push({
      id: `c${out.length + 1}`,
      title: normalizeInline(ch.title || '') || `第 ${out.length + 1} 节`,
      blocks,
    })
  }
  if (out.length === 0) out.push({ id: 'c1', title: '正文', blocks: [] })
  return out
}

export function chaptersText(chapters: Chapter[]): string {
  return chapters.map((c) => `${c.title}\n${c.blocks.map((b) => b.text).join('\n')}`).join('\n')
}

// ---------------- 文本分章（TXT / FB2 之外的纯文本） ----------------

function paragraphsOfBlock(raw: string, zh: boolean): string[] {
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean)
  if (lines.length === 0) return []
  if (zh) return lines
  return [normalizeInline(lines.join(' '))]
}

export function parseTxt(text: string, fileName?: string): ParsedBook {
  const clean = cleanText(text)
  const lang = detectLang(clean)
  const zh = lang === 'zh'
  const lines = clean.split('\n')
  const headingIdx: number[] = []
  lines.forEach((line, i) => {
    if (detectHeadingLine(line)) headingIdx.push(i)
  })

  const chapters: { title: string; blocks: Block[] }[] = []
  const pushText = (raw: string, title: string) => {
    const blocks: Block[] = []
    const pieces = raw.split(/\n\s*\n/)
    for (const piece of pieces) {
      for (const p of paragraphsOfBlock(piece, zh)) blocks.push({ type: 'p', text: p })
    }
    if (blocks.length) chapters.push({ title, blocks })
  }

  if (headingIdx.length === 0) {
    pushText(clean, '正文')
  } else {
    const first = headingIdx[0]
    if (first > 0) pushText(lines.slice(0, first).join('\n'), '序')
    for (let k = 0; k < headingIdx.length; k++) {
      const start = headingIdx[k]
      const end = k + 1 < headingIdx.length ? headingIdx[k + 1] : lines.length
      const title = detectHeadingLine(lines[start]) || lines[start].trim()
      const body = lines.slice(start + 1, end).join('\n')
      pushText(body, title)
    }
  }

  const titleFallback = (fileName || '').replace(/\.[^.]+$/, '')
  return {
    title: titleFallback || undefined,
    lang,
    chapters: finalizeChapters(chapters),
  }
}

// ---------------- HTML 块解析 ----------------

const BLOCK_TAGS = new Set(['p', 'div', 'section', 'article', 'main', 'header', 'footer', 'aside', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'pre', 'table', 'figure', 'figcaption', 'hr', 'nav', 'dl', 'dt', 'dd', 'address'])
const INLINE_TAGS = new Set(['a', 'span', 'em', 'strong', 'b', 'i', 'u', 's', 'small', 'sub', 'sup', 'code', 'mark', 'br', 'img', 'abbr', 'cite', 'q', 'time', 'label', 'font', 'ins', 'del', 'kbd', 'var', 'samp', 'ruby', 'rt', 'rp', 'wbr'])
const SKIP_TAGS = new Set(['script', 'style', 'head', 'title', 'meta', 'link', 'svg', 'noscript', 'template'])

interface ChapterSink {
  block(type: BlockType, text: string): void
  heading(level: number, text: string): void
}

function hasBlockDescendant(el: Element): boolean {
  const all = el.getElementsByTagName('*')
  for (let i = 0; i < all.length; i++) {
    if (BLOCK_TAGS.has(all[i].tagName.toLowerCase())) return true
  }
  return false
}

function listItems(el: Element, sink: ChapterSink): void {
  for (const child of Array.from(el.children)) {
    const tag = child.tagName.toLowerCase()
    if (tag === 'li') {
      // 只取本层 li 的直接文本（不含嵌套列表）
      let text = ''
      for (const node of Array.from(child.childNodes)) {
        if (node.nodeType === 3) text += node.textContent || ''
        else if (node.nodeType === 1 && INLINE_TAGS.has((node as Element).tagName.toLowerCase())) text += node.textContent || ''
      }
      text = normalizeInline(text)
      if (text) sink.block('li', text)
      // 嵌套列表单独展开
      for (const sub of Array.from(child.children)) {
        const st = sub.tagName.toLowerCase()
        if (st === 'ul' || st === 'ol') listItems(sub, sink)
        else if (st !== 'p' && hasBlockDescendant(sub)) walkChildren(sub, sink)
      }
    } else if (tag === 'ul' || tag === 'ol') {
      listItems(child, sink)
    }
  }
}

function handleElement(el: Element, sink: ChapterSink): void {
  const tag = el.tagName.toLowerCase()
  if (SKIP_TAGS.has(tag)) return
  if (tag === 'br' || tag === 'img') return
  if (tag === 'hr') return
  if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
    const text = normalizeInline(el.textContent || '')
    if (!text) return
    const level = Number(tag[1])
    if (level <= 2) sink.heading(level, text)
    else sink.block('h3', text)
    return
  }
  if (tag === 'p') {
    const text = normalizeInline(el.textContent || '')
    if (text) sink.block('p', text)
    return
  }
  if (tag === 'blockquote') {
    const hasBlocks = hasBlockDescendant(el)
    if (!hasBlocks) {
      for (const part of (el.textContent || '').split(/\n{2,}/)) {
        const t = normalizeInline(part)
        if (t) sink.block('quote', t)
      }
      return
    }
    // 块引用内可能含多个 p
    const ps = Array.from(el.querySelectorAll('p'))
    if (ps.length) {
      for (const p of ps) {
        const t = normalizeInline(p.textContent || '')
        if (t) sink.block('quote', t)
      }
    } else {
      const t = normalizeInline(el.textContent || '')
      if (t) sink.block('quote', t)
    }
    return
  }
  if (tag === 'ul' || tag === 'ol') {
    if (el.closest('li')) return
    listItems(el, sink)
    return
  }
  if (tag === 'li') {
    const text = normalizeInline(el.textContent || '')
    if (text) sink.block('li', text)
    return
  }
  if (tag === 'pre') {
    const text = (el.textContent || '').replace(/\r\n?/g, '\n').replace(/\s+$/, '')
    if (text.trim()) sink.block('pre', text)
    return
  }
  if (tag === 'table') {
    for (const row of Array.from(el.querySelectorAll('tr'))) {
      const cells = Array.from(row.querySelectorAll('th,td'))
        .map((c) => normalizeInline(c.textContent || ''))
        .filter(Boolean)
      if (cells.length) sink.block('p', cells.join(' · '))
    }
    return
  }
  if (tag === 'figure') {
    const cap = el.querySelector('figcaption')
    const t = normalizeInline(cap?.textContent || '')
    if (t) sink.block('p', t)
    return
  }
  if (tag === 'dt') {
    const t = normalizeInline(el.textContent || '')
    if (t) sink.block('h3', t)
    return
  }
  if (tag === 'dd') {
    const t = normalizeInline(el.textContent || '')
    if (t) sink.block('p', t)
    return
  }
  // div / section / article / main / ...
  if (hasBlockDescendant(el)) {
    walkChildren(el, sink)
  } else {
    const text = normalizeInline(el.textContent || '')
    if (text) sink.block('p', text)
  }
}

function walkChildren(parent: Element | DocumentFragment, sink: ChapterSink): void {
  let inline = ''
  const flush = () => {
    const t = normalizeInline(inline)
    inline = ''
    if (t) sink.block('p', t)
  }
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === 3) {
      inline += node.textContent || ''
      continue
    }
    if (node.nodeType !== 1) continue
    const el = node as Element
    const tag = el.tagName.toLowerCase()
    if (SKIP_TAGS.has(tag)) continue
    if (tag === 'br') {
      inline += ' '
      continue
    }
    if (INLINE_TAGS.has(tag)) {
      inline += el.textContent || ''
      continue
    }
    if (BLOCK_TAGS.has(tag)) {
      flush()
      handleElement(el, sink)
      continue
    }
    if (hasBlockDescendant(el)) {
      flush()
      walkChildren(el, sink)
    } else {
      inline += el.textContent || ''
    }
  }
  flush()
}

class SinkBuilder implements ChapterSink {
  chapters: { title: string; blocks: Block[] }[] = []
  private currentTitle = ''
  private currentBlocks: Block[] | null = null
  private leading: Block[] = []
  private leadingStarted = false

  constructor(private chapterTags: Set<string> = new Set(['h1', 'h2'])) {}

  private ensure() {
    if (!this.currentBlocks) {
      this.currentBlocks = []
      this.chapters.push({ title: this.currentTitle, blocks: this.currentBlocks })
    }
  }

  heading(level: number, text: string): void {
    const tag = `h${level}`
    if (this.chapterTags.has(tag)) {
      if (this.currentBlocks && this.currentBlocks.length === 0 && this.chapters.length) {
        // 上一个空章节直接改名，避免出现空章
        this.currentTitle = text
        this.chapters[this.chapters.length - 1].title = text
        return
      }
      this.currentTitle = text
      this.currentBlocks = []
      this.chapters.push({ title: text, blocks: this.currentBlocks })
    } else {
      this.block('h3', text)
    }
  }

  block(type: BlockType, text: string): void {
    if (!this.currentBlocks) {
      this.leading.push({ type, text })
      this.leadingStarted = true
      return
    }
    this.currentBlocks.push({ type, text })
  }

  finish(): { title: string; blocks: Block[] }[] {
    const out: { title: string; blocks: Block[] }[] = []
    if (this.leading.length) out.push({ title: '正文', blocks: this.leading })
    for (const ch of this.chapters) {
      if (ch.blocks.length > 0) out.push({ title: ch.title || '正文', blocks: ch.blocks })
      else if (!ch.title) continue
      else out.push({ title: ch.title, blocks: [] })
    }
    return out
  }
}

function parseHtmlString(html: string, mime: 'text/html' | 'application/xhtml+xml' = 'text/html'): Document {
  const parser = new DOMParser()
  let doc = parser.parseFromString(html || '', mime)
  if (doc.getElementsByTagName('parsererror').length > 0 || (!doc.body && !doc.documentElement)) {
    doc = parser.parseFromString(html || '', 'text/html')
  }
  return doc
}

function metaContent(doc: Document | Element, names: string[]): string {
  const all = doc.getElementsByTagName('*')
  for (const name of names) {
    for (let i = 0; i < all.length; i++) {
      const el = all[i]
      if (el.localName === 'meta' && (el.getAttribute('name') || el.getAttribute('property') || '').toLowerCase() === name.toLowerCase()) {
        const content = el.getAttribute('content')
        if (content) return content
      }
    }
  }
  return ''
}

/** 解析 HTML 正文（也用于 EPUB 内页 / DOCX 内部 XHTML） */
export function parseHtml(html: string, opts: { title?: string; author?: string; defaultChapterTitle?: string; chapterTags?: Set<string> } = {}): ParsedBook {
  const doc = parseHtmlString(html)
  const root = doc.body || doc.documentElement
  const sink = new SinkBuilder(opts.chapterTags || new Set(['h1', 'h2']))
  walkChildren(root, sink)
  const title =
    opts.title ||
    normalizeInline(doc.querySelector('title')?.textContent || '') ||
    normalizeInline(doc.querySelector('h1')?.textContent || '') ||
    undefined
  const author = opts.author || metaContent(doc, ['author', 'dc:creator', 'og:article:author']) || undefined
  const description = metaContent(doc, ['description', 'og:description']) || undefined
  let raw = sink.finish()
  if (!raw.length && opts.defaultChapterTitle) {
    raw = [{ title: opts.defaultChapterTitle, blocks: [] }]
  }
  return { title, author, description, chapters: finalizeChapters(raw) }
}

export function parseMarkdown(md: string, fileName?: string): ParsedBook {
  const html = marked.parse(md || '', { gfm: true, breaks: false, async: false }) as string
  const parsed = parseHtml(html)
  // 去掉标题与正文重复的情况：若第一章标题是书名且正文以「# 标题」开头，章节自动成为后续 h2
  const title = parsed.title || (fileName ? fileName.replace(/\.[^.]+$/, '') : undefined)
  const lang = detectLang(md || '')
  return { title, author: parsed.author, description: parsed.description, lang, chapters: parsed.chapters }
}

// ---------------- 通用 XML 帮助 ----------------

function elementsByLocal(root: Document | Element, localName: string): Element[] {
  const all = root.getElementsByTagName('*')
  const out: Element[] = []
  for (let i = 0; i < all.length; i++) {
    if (all[i].localName === localName) out.push(all[i])
  }
  return out
}

function firstByLocal(root: Document | Element, localName: string): Element | undefined {
  const all = root.getElementsByTagName('*')
  for (let i = 0; i < all.length; i++) {
    if (all[i].localName === localName) return all[i]
  }
  return undefined
}

function textOf(el: Element | undefined): string {
  return normalizeInline(el?.textContent || '')
}

function parseXml(text: string, mime: DOMParserSupportedType = 'application/xml'): Document {
  const doc = new DOMParser().parseFromString(text, mime)
  if (doc.getElementsByTagName('parsererror').length > 0) throw new Error('文件内容不是有效的 XML')
  return doc
}

// ---------------- FB2 ----------------

export function parseFb2(xml: string): ParsedBook {
  const doc = parseXml(xml)
  const titleInfo = firstByLocal(doc, 'title-info') || doc.documentElement
  const title = textOf(firstByLocal(titleInfo, 'book-title')) || undefined
  const authors: string[] = []
  for (const a of elementsByLocal(titleInfo, 'author')) {
    const parts = ['first-name', 'middle-name', 'last-name']
      .map((n) => textOf(firstByLocal(a, n)))
      .filter(Boolean)
    const nick = textOf(firstByLocal(a, 'nickname'))
    const name = parts.join(' ') || nick
    if (name) authors.push(name)
  }
  const annotationEl = firstByLocal(titleInfo, 'annotation')
  const description = annotationEl ? normalizeInline(Array.from(annotationEl.children).map((p) => p.textContent || '').join(' ')) : ''
  const langCode = textOf(firstByLocal(titleInfo, 'lang'))
  const lang: 'zh' | 'en' = /^(zh|ru)/i.test(langCode || '') ? 'zh' : detectLang(xml)

  const raw: { title: string; blocks: Block[] }[] = []
  let current: { title: string; blocks: Block[] } | null = null
  const start = (t: string) => {
    current = { title: t, blocks: [] }
    raw.push(current)
  }
  const push = (type: BlockType, text: string) => {
    const t = normalizeInline(text)
    if (!t) return
    if (!current) start('正文')
    current!.blocks.push({ type, text: t })
  }
  const walkSection = (section: Element, depth: number) => {
    const titleEl = Array.from(section.children).find((c) => c.localName === 'title')
    const titleText = titleEl
      ? normalizeInline(Array.from(titleEl.querySelectorAll('p')).map((p) => p.textContent || '').join(' ')) || textOf(titleEl)
      : ''
    if (titleText) {
      if (depth <= 1) start(titleText)
      else push('h3', titleText)
    }
    for (const child of Array.from(section.children)) {
      const name = child.localName
      if (name === 'title') continue
      if (name === 'p') {
        push('p', child.textContent || '')
      } else if (name === 'subtitle') {
        const t = normalizeInline(child.textContent || '')
        if (t) push('p', `—— ${t}`)
      } else if (name === 'v' || name === 'text-author') {
        push('p', child.textContent || '')
      } else if (name === 'poem' || name === 'stanza' || name === 'cite' || name === 'epigraph') {
        for (const p of Array.from(child.children)) {
          if (p.localName === 'p' || p.localName === 'v' || p.localName === 'text-author') push(p.localName === 'v' ? 'p' : 'p', p.textContent || '')
          else if (p.localName === 'stanza') {
            for (const v of Array.from(p.children)) push('p', v.textContent || '')
          }
        }
      } else if (name === 'empty-line') {
        // 忽略空行
      } else if (name === 'section') {
        walkSection(child, depth + 1)
      }
    }
  }
  const body = firstByLocal(doc, 'body')
  if (body) {
    for (const child of Array.from(body.children)) {
      if (child.localName === 'section') walkSection(child, 1)
      else if (child.localName === 'title') {
        const t = normalizeInline(Array.from(child.querySelectorAll('p')).map((p) => p.textContent || '').join(' ')) || textOf(child)
        if (t) start(t)
      } else if (child.localName === 'p') {
        push('p', child.textContent || '')
      }
    }
  }
  return {
    title,
    author: authors.join('、') || undefined,
    description: description || undefined,
    lang,
    chapters: finalizeChapters(raw),
  }
}

// ---------------- EPUB ----------------

function resolvePath(baseDir: string, href: string): string {
  const cleanHref = decodeURIComponent(href.split('#')[0])
  const parts = (baseDir ? `${baseDir}/` : '') + cleanHref
  const out: string[] = []
  for (const seg of parts.split('/')) {
    if (!seg || seg === '.') continue
    if (seg === '..') out.pop()
    else out.push(seg)
  }
  return out.join('/')
}

function dirOf(p: string): string {
  const i = p.lastIndexOf('/')
  return i >= 0 ? p.slice(0, i) : ''
}

function mimeFromName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() || ''
  const map: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    bmp: 'image/bmp',
    css: 'text/css',
    xhtml: 'application/xhtml+xml',
  }
  return map[ext] || 'application/octet-stream'
}

export async function parseEpub(buf: ArrayBuffer): Promise<ParsedBook> {
  const zip = await JSZip.loadAsync(buf)
  const containerFile = zip.file('META-INF/container.xml')
  if (!containerFile) throw new Error('EPUB 缺少 META-INF/container.xml')
  const containerXml = await containerFile.async('string')
  const containerDoc = parseXml(containerXml)
  const rootfile = firstByLocal(containerDoc, 'rootfile')
  const opfPath = rootfile?.getAttribute('full-path')
  if (!opfPath) throw new Error('EPUB 缺少 OPF 文件')
  const opfFile = zip.file(opfPath)
  if (!opfFile) throw new Error('EPUB 的 OPF 文件不存在')
  const opfDoc = parseXml(await opfFile.async('string'))
  const opfDir = dirOf(opfPath)

  const metadata = firstByLocal(opfDoc, 'metadata') || opfDoc.documentElement
  const title = textOf(firstByLocal(metadata, 'title')) || undefined
  const authors = elementsByLocal(metadata, 'creator')
    .map((el) => textOf(el))
    .filter(Boolean)
  const description = textOf(firstByLocal(metadata, 'description')) || undefined
  const langCode = textOf(firstByLocal(metadata, 'language'))
  const lang: 'zh' | 'en' = /^zh/i.test(langCode) ? 'zh' : langCode ? 'en' : detectLang(description || title || '')

  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>()
  for (const item of elementsByLocal(opfDoc, 'item')) {
    const id = item.getAttribute('id')
    const href = item.getAttribute('href')
    if (!id || !href) continue
    manifest.set(id, {
      href: resolvePath(opfDir, href),
      mediaType: item.getAttribute('media-type') || mimeFromName(href),
      properties: item.getAttribute('properties') || '',
    })
  }

  // 封面图
  let cover: Blob | null = null
  let coverId = ''
  for (const meta of elementsByLocal(metadata, 'meta')) {
    if ((meta.getAttribute('name') || '') === 'cover' && meta.getAttribute('content')) coverId = meta.getAttribute('content') || ''
  }
  let coverItem = coverId ? manifest.get(coverId) : undefined
  if (!coverItem) {
    for (const item of manifest.values()) {
      if (item.properties.split(/\s+/).includes('cover-image')) {
        coverItem = item
        break
      }
    }
  }
  if (coverItem && zip.file(coverItem.href)) {
    const data = await zip.file(coverItem.href)!.async('uint8array')
    cover = new Blob([data as unknown as BlobPart], { type: coverItem.mediaType || 'image/jpeg' })
  }

  // 正文：按 spine 顺序解析
  const raw: { title: string; blocks: Block[] }[] = []
  const spine = firstByLocal(opfDoc, 'spine')
  let chapterNo = 0
  if (spine) {
    for (const itemref of elementsByLocal(spine, 'itemref')) {
      const idref = itemref.getAttribute('idref') || ''
      if (itemref.getAttribute('linear') === 'no') continue
      const item = manifest.get(idref)
      if (!item) continue
      if (item.properties.split(/\s+/).includes('nav')) continue
      if (!/html|xml/i.test(item.mediaType) && !/\.(x?html?|htm)$/i.test(item.href)) continue
      const f = zip.file(item.href)
      if (!f) continue
      const html = await f.async('string')
      const doc = parseHtmlString(html, 'application/xhtml+xml')
      const root = doc.body || doc.documentElement
      const docTitle = normalizeInline(doc.querySelector('title')?.textContent || '')
      chapterNo++
      // 按 h1/h2 分章；没有标题时整份文件作为一章
      const sink = new SinkBuilder(new Set(['h1', 'h2']))
      walkChildren(root, sink)
      const parts = sink.finish().filter((c) => c.blocks.length > 0)
      if (parts.length === 0) continue
      const fallbackTitle =
        docTitle && docTitle.toLowerCase() !== 'cover' && docTitle !== title && !/^(untitled|unknown)$/i.test(docTitle)
          ? docTitle
          : `第 ${chapterNo} 节`
      for (const part of parts) {
        if (!part.title || part.title === '正文') part.title = parts.length > 1 ? '前言' : fallbackTitle
      }
      raw.push(...parts)
    }
  }

  if (raw.length === 0) {
    // 没有 spine（或无法解析）：退化为读取所有 xhtml
    const names = Object.keys(zip.files)
      .filter((n) => /\.(x?html?)$/i.test(n) && !/nav\.xhtml$/i.test(n))
      .sort()
    for (const name of names) {
      const html = await zip.file(name)!.async('string')
      const doc = parseHtmlString(html, 'application/xhtml+xml')
      const root = doc.body || doc.documentElement
      const blocks: Block[] = []
      walkChildren(root, { block: (type, text) => blocks.push({ type, text }), heading: (_l, text) => blocks.push({ type: 'h3', text }) })
      if (blocks.length) raw.push({ title: normalizeInline(doc.querySelector('title')?.textContent || '') || name, blocks })
    }
  }

  return {
    title,
    author: authors.join('、') || undefined,
    description: description || undefined,
    lang,
    cover,
    chapters: finalizeChapters(raw),
  }
}

// ---------------- DOCX ----------------

export async function parseDocx(buf: ArrayBuffer): Promise<ParsedBook> {
  const zip = await JSZip.loadAsync(buf)
  const docFile = zip.file('word/document.xml')
  if (!docFile) throw new Error('不是有效的 DOCX 文件（缺少 word/document.xml）')
  const doc = parseXml(await docFile.async('string'))
  const body = firstByLocal(doc, 'body') || doc.documentElement
  const raw: { title: string; blocks: Block[] }[] = []
  let current: { title: string; blocks: Block[] } | null = null
  const push = (type: BlockType, text: string) => {
    const t = normalizeInline(text)
    if (!t) return
    if (!current) {
      current = { title: '正文', blocks: [] }
      raw.push(current)
    }
    current.blocks.push({ type, text: t })
  }

  const paragraphs: Element[] = []
  const collect = (el: Element) => {
    for (const child of Array.from(el.children)) {
      const name = child.localName
      if (name === 'p') paragraphs.push(child)
      else if (name === 'tbl' || name === 'tr' || name === 'tc' || name === 'sdt' || name === 'sdtContent' || name === 'body') collect(child)
      // 其他容器（如边注）忽略
    }
  }
  collect(body)

  for (const p of paragraphs) {
    // 段落文本
    let text = ''
    const gather = (el: Element) => {
      for (const child of Array.from(el.children)) {
        const name = child.localName
        if (name === 't') text += child.textContent || ''
        else if (name === 'tab') text += ' '
        else if (name === 'br' || name === 'cr') text += '\n'
        else if (name === 'delText' || name === 'instrText') continue
        else gather(child)
      }
    }
    gather(p)
    text = text.replace(/\n+/g, '\n').trim()
    if (!text) continue
    // 标题样式
    let style = ''
    let outline = ''
    for (const pr of Array.from(p.children)) {
      if (pr.localName === 'pPr') {
        for (const c of Array.from(pr.children)) {
          if (c.localName === 'pStyle') style = c.getAttribute('w:val') || c.getAttribute('val') || ''
          if (c.localName === 'outlineLvl') outline = c.getAttribute('w:val') || c.getAttribute('val') || ''
        }
      }
    }
    const m = /^heading\s*(\d)/i.exec(style) || /^标题\s*(\d)/.exec(style) || /^Heading(\d)/i.exec(style)
    let level = m ? Number(m[1]) : 0
    if (!level && outline !== '') level = Number(outline) + 1
    if (level === 1 || level === 2) {
      current = { title: text, blocks: [] }
      raw.push(current)
    } else if (level >= 3) {
      push('h3', text)
    } else if (/^(quote|blockquote|引用)$/i.test(style)) {
      push('quote', text)
    } else if (/^(ListParagraph|List|列表)/i.test(style) || /^•/.test(text)) {
      push('li', text.replace(/^[•·▪◦]\s*/, ''))
    } else {
      for (const line of text.split('\n')) push('p', line)
    }
  }

  // 文档属性中的标题
  let title: string | undefined
  let author: string | undefined
  const core = zip.file('docProps/core.xml')
  if (core) {
    try {
      const cdoc = parseXml(await core.async('string'))
      title = textOf(firstByLocal(cdoc, 'title')) || undefined
      author = textOf(firstByLocal(cdoc, 'creator')) || undefined
    } catch {
      /* 忽略属性解析失败 */
    }
  }
  return { title, author, lang: detectLang(chaptersText(finalizeChapters(raw))), chapters: finalizeChapters(raw) }
}

// ---------------- ODT ----------------

export async function parseOdt(buf: ArrayBuffer): Promise<ParsedBook> {
  const zip = await JSZip.loadAsync(buf)
  const contentFile = zip.file('content.xml')
  if (!contentFile) throw new Error('不是有效的 ODT 文件（缺少 content.xml）')
  const doc = parseXml(await contentFile.async('string'))
  const raw: { title: string; blocks: Block[] }[] = []
  let current: { title: string; blocks: Block[] } | null = null
  const push = (type: BlockType, text: string) => {
    const t = normalizeInline(text)
    if (!t) return
    if (!current) {
      current = { title: '正文', blocks: [] }
      raw.push(current)
    }
    current.blocks.push({ type, text: t })
  }

  const gatherText = (el: Element): string => {
    let out = ''
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType === 3) {
        out += node.textContent || ''
      } else if (node.nodeType === 1) {
        const e = node as Element
        const name = e.localName
        if (name === 's') out += ' '
        else if (name === 'tab') out += ' '
        else if (name === 'line-break') out += '\n'
        else if (name === 'note' || name === 'annotation') continue
        else out += gatherText(e)
      }
    }
    return out
  }

  const visited = new Set<Element>()
  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      const name = child.localName
      if (visited.has(child)) continue
      visited.add(child)
      if (name === 'h') {
        const text = normalizeInline(gatherText(child))
        const level = Number(child.getAttribute('text:outline-level') || child.getAttribute('outline-level') || '1') || 1
        if (!text) continue
        if (level <= 2) {
          current = { title: text, blocks: [] }
          raw.push(current)
        } else push('h3', text)
      } else if (name === 'p') {
        const text = gatherText(child).trim()
        if (!text) continue
        // 跳过目录、页眉页脚等
        const style = child.getAttribute('text:style-name') || ''
        if (/^(Contents|Index|Header|Footer|TOC)/i.test(style)) continue
        const listItem = child.parentElement?.localName === 'list-item'
        let type: BlockType = listItem ? 'li' : 'p'
        if (/^Quotations$/i.test(style)) type = 'quote'
        for (const line of normalizeInline(text).split(/\n+/)) push(type, line)
      } else if (name === 'list') {
        walk(child)
      } else if (name === 'list-item' || name === 'section' || name === 'body' || name === 'text' || name === 'table' || name === 'table-row' || name === 'table-cell' || name === 'frame' || name === 'soft-page-break') {
        walk(child)
      } else if (name === 'table-of-content' || name === 'index-body' || name === 'tracked-changes') {
        continue
      } else {
        walk(child)
      }
    }
  }
  const body = firstByLocal(doc, 'body') || doc.documentElement
  walk(body)

  let title: string | undefined
  let author: string | undefined
  const metaFile = zip.file('meta.xml')
  if (metaFile) {
    try {
      const mdoc = parseXml(await metaFile.async('string'))
      title = textOf(firstByLocal(mdoc, 'title')) || undefined
      author = textOf(firstByLocal(mdoc, 'creator')) || undefined
    } catch {
      /* ignore */
    }
  }
  return { title, author, lang: detectLang(chaptersText(finalizeChapters(raw))), chapters: finalizeChapters(raw) }
}

// ---------------------------------------------------------------------------
// PDF 文字清理
// 不少 PDF（包括 Chromium 导出的 PDF）会把部分汉字映射成「部首」或「兼容表意字」
// 码位，例如 ⽴(U+2F74)、⻚(U+2EDA)、⻛(U+2EDB)，直接搜索会搜不到；另外 pdf.js
// 会在汉字之间插入空格。这里做一次逐字归一，还原成常用汉字并去掉汉字间的空格。
// 部首对照表来自 Unicode EquivalentUnifiedIdeograph.txt（仅取 NFKC 不处理的部分）。
// ---------------------------------------------------------------------------
const RADICAL_PAIRS =
  '⺁厂⺂乛⺃乚⺄乙⺅亻⺆冂⺇𠘨⺈刀⺉刂⺊卜⺋㔾⺌小⺍小⺎兀⺏尣⺐尢⺑𡯂⺒巳⺓幺⺔彑⺕𫜹⺖忄⺗心⺘扌⺙攵⺛旡⺜日⺝月⺞歺⺠民⺡氵⺢氺⺣灬⺤爫⺥爫⺦丬⺧牛⺨犭⺩王⺪𤴔⺫目⺬示⺭礻⺮𥫗⺯糹⺰纟⺱罓⺲罒⺳㓁⺴冗⺵𦉫⺶羊⺷𦍌⺸𦍋⺹耂⺺肀⺻聿⺼肉⺽𦥑⺾艹⺿艹⻀艹⻁虎⻂衤⻃覀⻄西⻅见⻆角⻇𧢲⻈讠⻉贝⻊𧾷⻋车⻌辶⻍辶⻎辶⻏邑⻐钅⻑長⻒镸⻓长⻔门⻕𨸏⻖阝⻗雨⻘青⻙韦⻚页⻛风⻜飞⻝食⻞𩙿⻟飠⻠饣⻡𩠐⻢马⻣骨⻤鬼⻥鱼⻦鸟⻧卤⻨麦⻩黄⻪黾⻫斉⻬齐⻭歯⻮齿⻯竜⻰龙⻱龜⻲亀㇆𠃌㇏乀㇐一㇑丨㇒丿㇓丿㇔丶㇕𠃍㇖乛㇗𠃊㇘𠃎㇙𠄌㇚亅㇛𡿨㇜𠃋㇝乀㇞𠃑㇟乚㇠乙㇡𠄎'
const RADICAL_MAP = new Map<string, string>()
{
  const chars = Array.from(RADICAL_PAIRS)
  for (let i = 0; i + 1 < chars.length; i += 2) RADICAL_MAP.set(chars[i], chars[i + 1])
}

function pdfChar(ch: string): string {
  const direct = RADICAL_MAP.get(ch)
  if (direct) return direct
  const cp = ch.codePointAt(0) ?? 0
  // 康熙部首、CJK 兼容表意字、CJK 笔画：逐字 NFKC（不会影响全角标点）
  if ((cp >= 0x2f00 && cp <= 0x2fdf) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0x2f800 && cp <= 0x2fa1f) || (cp >= 0x31c0 && cp <= 0x31ef)) {
    const n = ch.normalize('NFKC')
    if (n && n !== ch) return n
  }
  return ch
}

/** 清理由 PDF 抽取出的文字：还原部首字、去掉汉字/全角标点之间的多余空格 */
export function normalizePdfText(raw: string): string {
  let out = ''
  for (const ch of raw) out += pdfChar(ch)
  out = out
    .replace(/(?<=[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef])[ \t]+/g, '')
    .replace(/[ \t]+(?=[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef])/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
  return out
}
