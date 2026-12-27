// 导入：识别格式 → 解析 → 封面 → 写入数据库与检索块
import JSZip from 'jszip'
import type { BookContent, BookFormat, BookRow, Chapter, Chunk } from '../types'
import { persistBook } from './db'
import { imageBlobToDataUrl, makePlaceholderCover } from './covers'
import { buildFlowChunks, buildPdfChunks, chapterToText } from './memory'
import { extractPdfInfo, openPdf, renderPdfPage } from './pdf'
import { parseDocx, parseEpub, parseFb2, parseHtml, parseMarkdown, parseOdt, parseTxt } from './text'
import { countWords, detectLang, sha256Hex } from './util'

export interface ImportOverride {
  title?: string
  author?: string
  description?: string
  cover?: string | null
  sampleId?: string
  source?: BookRow['source']
}

export interface ImportInput {
  name: string
  arrayBuffer: () => Promise<ArrayBuffer>
}

export const EXT_FORMAT: Record<string, BookFormat> = {
  txt: 'txt',
  text: 'txt',
  md: 'md',
  markdown: 'md',
  html: 'html',
  htm: 'html',
  xhtml: 'html',
  epub: 'epub',
  fb2: 'fb2',
  fbz: 'fb2',
  docx: 'docx',
  odt: 'odt',
  pdf: 'pdf',
  cbz: 'cbz',
}

export const ACCEPT_ATTR = '.txt,.md,.markdown,.html,.htm,.xhtml,.epub,.fb2,.fbz,.docx,.odt,.pdf,.cbz'

const UNSUPPORTED_HINTS: Record<string, string> = {
  mobi: '暂不支持 MOBI，可先转换为 EPUB 或 PDF 再导入',
  prc: '暂不支持 PRC，可先转换为 EPUB 或 PDF 再导入',
  azw: '暂不支持 AZW/AZW3（含 DRM 的电子书），可先去除 DRM 或转换为 EPUB',
  azw3: '暂不支持 AZW/AZW3（含 DRM 的电子书），可先去除 DRM 或转换为 EPUB',
  kf8: '暂不支持 KF8，可先转换为 EPUB',
  cbr: '暂不支持 CBR，可解压为 CBZ 或图片文件夹后重新打包',
  cb7: '暂不支持 CB7，可转换为 CBZ',
  cbt: '暂不支持 CBT，可转换为 CBZ',
  rtf: '暂不支持 RTF，可另存为 TXT 或 DOCX 后导入',
  mobi8: '暂不支持 MOBI8，可先转换为 EPUB',
}

export function extOf(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim())
  return m ? m[1].toLowerCase() : ''
}

export function detectFormat(name: string): BookFormat | null {
  return EXT_FORMAT[extOf(name)] || null
}

export function unsupportedHint(name: string): string {
  const ext = extOf(name)
  return UNSUPPORTED_HINTS[ext] || '不支持这种文件格式'
}

export function decodeText(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf).replace(/^\uFEFF/, '')
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(buf).replace(/^\uFEFF/, '')
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\uFEFF/, '')
  } catch {
    try {
      return new TextDecoder('gb18030').decode(buf).replace(/^\uFEFF/, '')
    } catch {
      return new TextDecoder('utf-8').decode(buf).replace(/^\uFEFF/, '')
    }
  }
}

function baseName(name: string): string {
  return name.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').trim() || '未命名'
}

function isImageName(name: string): boolean {
  return /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(name)
}

function naturalCompare(a: string, b: string): number {
  const re = /(\d+)|(\D+)/g
  const ax = a.match(re) || []
  const bx = b.match(re) || []
  for (let i = 0; i < Math.max(ax.length, bx.length); i++) {
    const x = ax[i]
    const y = bx[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    const nx = /^\d+$/.test(x)
    const ny = /^\d+$/.test(y)
    if (nx && ny) {
      const d = Number(x) - Number(y)
      if (d !== 0) return d
    } else if (x !== y) {
      return x < y ? -1 : 1
    }
  }
  return 0
}

function imageMime(name: string): string {
  const e = extOf(name)
  if (e === 'png') return 'image/png'
  if (e === 'gif') return 'image/gif'
  if (e === 'webp') return 'image/webp'
  if (e === 'bmp') return 'image/bmp'
  if (e === 'avif') return 'image/avif'
  return 'image/jpeg'
}

async function parseCbz(buf: ArrayBuffer): Promise<BookContent> {
  const zip = await JSZip.loadAsync(buf)
  const names = Object.keys(zip.files)
    .filter((n) => {
      const f = zip.files[n]
      if (f.dir) return false
      if (n.startsWith('__MACOSX/') || /\/\.[^/]*$/.test(n) || /^\./.test(n.split('/').pop() || '')) return false
      return isImageName(n)
    })
    .sort(naturalCompare)
  if (names.length === 0) throw new Error('CBZ 里没有找到图片页')
  const pages: Blob[] = []
  for (const n of names) {
    const data = await zip.files[n].async('uint8array')
    pages.push(new Blob([data as unknown as BlobPart], { type: imageMime(n) }))
  }
  return { kind: 'cbz', pages }
}

async function pdfCoverDataUrl(buf: ArrayBuffer): Promise<string> {
  try {
    const doc = await openPdf(buf)
    const canvas = document.createElement('canvas')
    await renderPdfPage(doc, 1, canvas, 420, 1.6)
    const url = canvas.toDataURL('image/jpeg', 0.84)
    await doc.destroy()
    return url
  } catch {
    return ''
  }
}

export interface ImportDetail {
  phase: 'text'
  page: number
  pages: number
}

export interface ImportResult {
  book: BookRow
  created: boolean
  reattached: boolean
}

/** 导入一个文件：返回写入后的书籍行 */
export async function importBook(
  input: ImportInput,
  override: ImportOverride = {},
  onDetail?: (detail: ImportDetail) => void,
): Promise<ImportResult> {
  const name = input.name
  const format = detectFormat(name)
  if (!format) throw new Error(`「${name}」：${unsupportedHint(name)}`)
  const buf = await input.arrayBuffer()
  if (buf.byteLength === 0) throw new Error(`「${name}」是空文件`)
  const hash = await sha256Hex(buf)
  const id = `b-${hash.slice(0, 20)}`
  const fileName = baseName(name)
  const ext = extOf(name)

  let content: BookContent
  let chapters: Chapter[] = []
  let parsedTitle: string | undefined
  let parsedAuthor: string | undefined
  let parsedDescription: string | undefined
  let parsedLang: 'zh' | 'en' | undefined
  let parsedCoverBlob: Blob | null = null
  let coverDataUrl = ''

  if (format === 'txt') {
    const text = decodeText(buf)
    if (!text.trim()) throw new Error(`「${name}」里没有文字`)
    const parsed = parseTxt(text, name)
    chapters = parsed.chapters
    parsedTitle = parsed.title
    parsedLang = parsed.lang
    content = { kind: 'flow', chapters }
  } else if (format === 'md') {
    const text = decodeText(buf)
    if (!text.trim()) throw new Error(`「${name}」里没有文字`)
    const parsed = parseMarkdown(text, name)
    chapters = parsed.chapters
    parsedTitle = parsed.title
    parsedAuthor = parsed.author
    parsedDescription = parsed.description
    parsedLang = parsed.lang
    content = { kind: 'flow', chapters }
  } else if (format === 'html') {
    const text = decodeText(buf)
    if (!text.trim()) throw new Error(`「${name}」里没有文字`)
    const parsed = parseHtml(text)
    chapters = parsed.chapters
    parsedTitle = parsed.title
    parsedAuthor = parsed.author
    parsedDescription = parsed.description
    parsedLang = detectLang(text.replace(/<[^>]+>/g, ' '))
    content = { kind: 'flow', chapters }
  } else if (format === 'fb2') {
    let xml = ''
    if (ext === 'fbz') {
      const zip = await JSZip.loadAsync(buf)
      const fb2Name = Object.keys(zip.files).find((n) => /\.fb2$/i.test(n) && !zip.files[n].dir)
      if (!fb2Name) throw new Error(`「${name}」里没有找到 FB2 文件`)
      xml = decodeText(await zip.files[fb2Name].async('arraybuffer'))
    } else {
      xml = decodeText(buf)
    }
    const parsed = parseFb2(xml)
    chapters = parsed.chapters
    parsedTitle = parsed.title
    parsedAuthor = parsed.author
    parsedDescription = parsed.description
    parsedLang = parsed.lang
    if (parsed.cover) parsedCoverBlob = parsed.cover
    content = { kind: 'flow', chapters }
  } else if (format === 'epub') {
    const parsed = await parseEpub(buf)
    chapters = parsed.chapters
    parsedTitle = parsed.title
    parsedAuthor = parsed.author
    parsedDescription = parsed.description
    parsedLang = parsed.lang
    if (parsed.cover) parsedCoverBlob = parsed.cover
    content = { kind: 'flow', chapters }
  } else if (format === 'docx') {
    const parsed = await parseDocx(buf)
    chapters = parsed.chapters
    parsedTitle = parsed.title
    parsedAuthor = parsed.author
    parsedLang = parsed.lang
    content = { kind: 'flow', chapters }
  } else if (format === 'odt') {
    const parsed = await parseOdt(buf)
    chapters = parsed.chapters
    parsedTitle = parsed.title
    parsedAuthor = parsed.author
    parsedLang = parsed.lang
    content = { kind: 'flow', chapters }
  } else if (format === 'pdf') {
    let pageCount = 0
    let textPages: string[] = []
    let outline: import('../types').PdfOutlineItem[] = []
    try {
      const info = await extractPdfInfo(buf, (page, pages) => onDetail?.({ phase: 'text', page, pages }))
      pageCount = info.pageCount
      textPages = info.textPages
      outline = info.outline
    } catch (err) {
      throw new Error(`无法读取这份 PDF：${err instanceof Error ? err.message : '文件可能已损坏或被加密'}`)
    }
    content = { kind: 'pdf', data: buf, pageCount, textPages, outline }
    parsedLang = detectLang(textPages.join(' '))
  } else {
    // cbz
    content = await parseCbz(buf)
    parsedLang = 'zh'
  }

  const flowText = content.kind === 'flow' ? content.chapters.map((c) => chapterToText(c)).join('\n') : ''
  if (content.kind === 'flow' && flowText.replace(/\s+/g, '').length === 0) {
    throw new Error(`「${name}」里没有读到可显示的文本`)
  }

  // 标题 / 作者 / 描述 / 语言
  const title = (override.title || parsedTitle || fileName || '未命名').trim()
  const author = (override.author !== undefined ? override.author : parsedAuthor || '').trim()
  const description = (override.description !== undefined ? override.description : parsedDescription || '').trim()
  const lang: 'zh' | 'en' = parsedLang || detectLang(`${title} ${description}`)

  // 封面
  let cover: string | null = null
  if (override.cover !== undefined && override.cover !== null) {
    cover = override.cover || null
  }
  if (!cover) {
    if (parsedCoverBlob) cover = await imageBlobToDataUrl(parsedCoverBlob, 640, 0.84)
    if (!cover && content.kind === 'cbz' && content.pages.length > 0) {
      cover = await imageBlobToDataUrl(content.pages[0], 640, 0.84)
    }
    if (!cover && content.kind === 'pdf') {
      const rendered = await pdfCoverDataUrl(buf)
      if (rendered) cover = rendered
    }
    if (!cover) cover = makePlaceholderCover(title, author, id) || null
  }

  // 字数 / 章数 / 页数
  let wordCount = 0
  let chapterCount = 0
  let pageCount = 0
  if (content.kind === 'flow') {
    chapterCount = content.chapters.length
    wordCount = countWords(flowText)
  } else if (content.kind === 'pdf') {
    pageCount = content.pageCount
    chapterCount = 0
  } else {
    pageCount = content.pages.length
  }

  // 检索块
  let chunks: Chunk[] = []
  if (content.kind === 'flow') chunks = buildFlowChunks(id, content.chapters)
  else if (content.kind === 'pdf') chunks = buildPdfChunks(id, content.textPages || [])

  const now = Date.now()
  const book: BookRow = {
    id,
    title,
    author,
    format,
    description,
    cover,
    source: override.source || 'import',
    sampleId: override.sampleId,
    hasContent: true,
    addedAt: now,
    updatedAt: now,
    lastOpenedAt: null,
    status: 'want',
    rating: 0,
    tags: [],
    progress: null,
    wordCount,
    lang,
    readSeconds: 0,
    chapters: chapterCount,
    pages: pageCount,
    fileSize: buf.byteLength,
    fileName: name,
  }

  const { created, reattached } = await persistBook(book, content, chunks)
  return { book, created, reattached }
}
