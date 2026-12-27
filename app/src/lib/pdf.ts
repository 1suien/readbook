// pdf.js 封装：加载、渲染、提取文字
import * as pdfjsLib from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.js?url'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { assetUrl } from './util'
import { normalizePdfText } from './text'
import type { PdfOutlineItem } from '../types'

let ready = false

export function initPdf(): void {
  if (ready) return
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc
  ready = true
}

/** 打开 PDF；内部复制一份数据，避免把调用方的 ArrayBuffer 转移走 */
export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  initPdf()
  const copy = new Uint8Array(data.slice(0))
  const task = pdfjsLib.getDocument({
    data: copy,
    cMapUrl: assetUrl('pdfjs/cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: assetUrl('pdfjs/standard_fonts/'),
  })
  return task.promise
}

function linesToParagraphs(rawLines: string[]): string {
  const lines = rawLines.map((l) => l.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim()).filter(Boolean)
  const paragraphs: string[] = []
  let buf = ''
  const flush = () => {
    if (buf.trim()) paragraphs.push(buf.trim())
    buf = ''
  }
  for (const line of lines) {
    const lastChar = buf.slice(-1)
    const firstChar = line.slice(0, 1)
    const cjkBoundary = /[\u3000-\u9fff\uff00-\uffef]/.test(lastChar) || /[\u3000-\u9fff\uff00-\uffef]/.test(firstChar)
    if (buf) {
      const prevEnds = /[。！？.!?：:；;”"』」）)]$/.test(buf)
      if (prevEnds) flush()
      else buf += cjkBoundary ? '' : ' '
    }
    buf += line
  }
  flush()
  return paragraphs.join('\n')
}

export async function extractPageText(page: any): Promise<string> {
  try {
    const tc = await page.getTextContent()
    const lines: string[] = []
    let cur = ''
    for (const item of tc.items as any[]) {
      if (typeof item.str !== 'string') continue
      cur += item.str
      if (item.hasEOL) {
        lines.push(cur)
        cur = ''
      }
    }
    if (cur) lines.push(cur)
    return normalizePdfText(linesToParagraphs(lines))
  } catch {
    return ''
  }
}

export interface PdfInfo {
  pageCount: number
  textPages: string[]
  outline: PdfOutlineItem[]
}

/** 解析一个 PDF 目的地（命名目标或显式数组）对应的 1 开始页码；解析不了返回 0 */
async function resolveDestPage(doc: PDFDocumentProxy, dest: unknown): Promise<number> {
  try {
    let d: unknown = dest
    if (typeof d === 'string') d = await doc.getDestination(d)
    if (!Array.isArray(d) || d.length === 0) return 0
    const ref: unknown = d[0]
    if (typeof ref === 'number') return Number.isFinite(ref) ? Math.round(ref) + 1 : 0
    if (ref && typeof ref === 'object') {
      const idx = await doc.getPageIndex(ref as any)
      return Number.isFinite(idx) ? idx + 1 : 0
    }
    if (typeof ref === 'string') return await resolveDestPage(doc, ref)
  } catch {
    /* 个别目标解析不了就跳过 */
  }
  return 0
}

async function readPdfOutline(doc: PDFDocumentProxy): Promise<PdfOutlineItem[]> {
  let raw: any[] | null = null
  try {
    raw = (await doc.getOutline()) as any[] | null
  } catch {
    raw = null
  }
  if (!raw || raw.length === 0) return []
  const items: PdfOutlineItem[] = []
  const walk = async (list: any[], depth: number) => {
    for (const node of list || []) {
      if (items.length >= 400 || depth > 5) return
      const title = String(node?.title || '')
        .replace(/\s+/g, ' ')
        .trim()
      let page = 0
      if (node?.dest) page = await resolveDestPage(doc, node.dest)
      items.push({ title: title || '未命名章节', page, depth })
      if (Array.isArray(node?.items) && node.items.length) await walk(node.items, depth + 1)
    }
  }
  await walk(raw, 0)
  // 少数条目没有 dest：向后借用最近的页码，再向前借
  for (let i = items.length - 1; i >= 0; i--) {
    if (!items[i].page && i + 1 < items.length) items[i].page = items[i + 1].page
  }
  for (let i = 0; i < items.length; i++) {
    if (!items[i].page && i > 0) items[i].page = items[i - 1].page
  }
  return items
}

/** 只读取 PDF 的目录大纲（不拆正文；打开已有 PDF 时按需调用） */
export async function extractPdfOutline(data: ArrayBuffer): Promise<PdfOutlineItem[]> {
  const doc = await openPdf(data)
  try {
    return await readPdfOutline(doc)
  } finally {
    try {
      await doc.destroy()
    } catch {
      /* ignore */
    }
  }
}

export async function extractPdfInfo(
  data: ArrayBuffer,
  onProgress?: (page: number, pages: number) => void,
): Promise<PdfInfo> {
  const doc = await openPdf(data)
  try {
    const pageCount = doc.numPages
    const outline = await readPdfOutline(doc)
    const textPages: string[] = []
    for (let i = 1; i <= pageCount; i++) {
      try {
        const page = await doc.getPage(i)
        textPages.push(await extractPageText(page))
        page.cleanup()
      } catch {
        textPages.push('')
      }
      onProgress?.(i, pageCount)
      // 每几页让出一次事件循环，保证进度提示能刷新、界面不假死
      if (i % 3 === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
    return { pageCount, textPages, outline }
  } finally {
    try {
      await doc.destroy()
    } catch {
      /* ignore */
    }
  }
}

/** 把 PDF 第 pageNumber 页画到 canvas 上，返回渲染后的 CSS 尺寸 */
function abortError(): Error {
  const err = new Error('渲染已取消')
  err.name = 'AbortError'
  return err
}

export function isAbortError(e: unknown): boolean {
  const name = (e as { name?: string } | null)?.name
  return name === 'AbortError' || name === 'RenderingCancelledException'
}

/**
 * 把 PDF 某一页画到 canvas 上。可传入 AbortSignal 取消正在进行的渲染。
 * 注意：pdf.js 同一块 canvas 上不允许并发 render；调用方变更宽度/页码时应先取消旧任务，
 * 或者像本项目这样先画到临时 canvas 再拷贝到可见 canvas。
 */
export async function renderPdfPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  cssWidth: number,
  dpr = Math.min(2, window.devicePixelRatio || 1),
  signal?: AbortSignal,
): Promise<{ width: number; height: number }> {
  if (signal?.aborted) throw abortError()
  const page = await doc.getPage(pageNumber)
  if (signal?.aborted) {
    page.cleanup()
    throw abortError()
  }
  const base = page.getViewport({ scale: 1 })
  const scale = cssWidth / base.width
  const viewport = page.getViewport({ scale })
  canvas.width = Math.max(1, Math.floor(viewport.width * dpr))
  canvas.height = Math.max(1, Math.floor(viewport.height * dpr))
  canvas.style.width = `${Math.floor(viewport.width)}px`
  canvas.style.height = `${Math.floor(viewport.height)}px`
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) {
    page.cleanup()
    throw new Error('无法创建画布')
  }
  let task: { cancel: () => void; promise: Promise<void> } | null = null
  const onAbort = () => {
    try {
      task?.cancel()
    } catch {
      /* 已结束的渲染无法取消，忽略 */
    }
  }
  signal?.addEventListener('abort', onAbort, { once: true })
  ctx.save()
  try {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    task = page.render({
      canvasContext: ctx,
      viewport,
      transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
    } as any) as unknown as { cancel: () => void; promise: Promise<void> }
    await task.promise
  } catch (e) {
    if (signal?.aborted || isAbortError(e)) throw abortError()
    throw e
  } finally {
    signal?.removeEventListener('abort', onAbort)
    ctx.restore()
    page.cleanup()
  }
  return { width: Math.floor(viewport.width), height: Math.floor(viewport.height) }
}

// ---- 页面文字层（PDF 可选中文本用） ----
export interface PdfTextItem {
  str: string
  transform: number[]
  width: number
  height: number
  fontName: string
  hasEOL: boolean
}

export interface PdfPageText {
  width: number
  height: number
  transform: number[]
  items: PdfTextItem[]
  styles: Record<string, { fontFamily?: string; ascent?: number | null; descent?: number | null; vertical?: boolean }>
}

const pageTextCache = new WeakMap<PDFDocumentProxy, Map<number, PdfPageText>>()

/** 取某一页的文字条目（带缓存，仅首次解析；用于叠在画布上的透明文字层） */
export async function getPdfPageText(doc: PDFDocumentProxy, pageNumber: number): Promise<PdfPageText> {
  let per = pageTextCache.get(doc)
  if (!per) {
    per = new Map<number, PdfPageText>()
    pageTextCache.set(doc, per)
  }
  const hit = per.get(pageNumber)
  if (hit) return hit
  const page = await doc.getPage(pageNumber)
  try {
    const vp = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    const items: PdfTextItem[] = []
    for (const raw of tc.items as any[]) {
      if (typeof raw?.str !== 'string' || raw.str.length === 0) continue
      const transform = Array.isArray(raw.transform) ? raw.transform.map(Number) : []
      if (transform.length < 6) continue
      items.push({
        str: raw.str,
        transform,
        width: Number(raw.width) || 0,
        height: Number(raw.height) || 0,
        fontName: typeof raw.fontName === 'string' ? raw.fontName : '',
        hasEOL: Boolean(raw.hasEOL),
      })
    }
    const styles: PdfPageText['styles'] = {}
    const rawStyles = (tc.styles || {}) as Record<string, any>
    for (const key of Object.keys(rawStyles)) {
      const st = rawStyles[key] || {}
      styles[key] = {
        fontFamily: typeof st.fontFamily === 'string' ? st.fontFamily : undefined,
        ascent: typeof st.ascent === 'number' ? st.ascent : null,
        descent: typeof st.descent === 'number' ? st.descent : null,
        vertical: Boolean(st.vertical),
      }
    }
    const out: PdfPageText = {
      width: vp.width,
      height: vp.height,
      transform: (vp.transform || [1, 0, 0, -1, 0, vp.height]).map(Number),
      items,
      styles,
    }
    per.set(pageNumber, out)
    return out
  } finally {
    try {
      page.cleanup()
    } catch {
      /* ignore */
    }
  }
}
