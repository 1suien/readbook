// pdf.js 封装：加载、渲染、提取文字
import * as pdfjsLib from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.js?url'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { assetUrl } from './util'
import { normalizePdfText } from './text'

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
}

export async function extractPdfInfo(
  data: ArrayBuffer,
  onProgress?: (page: number, pages: number) => void,
): Promise<PdfInfo> {
  const doc = await openPdf(data)
  try {
    const pageCount = doc.numPages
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
    return { pageCount, textPages }
  } finally {
    try {
      await doc.destroy()
    } catch {
      /* ignore */
    }
  }
}

/** 把 PDF 第 pageNumber 页画到 canvas 上，返回渲染后的 CSS 尺寸 */
export async function renderPdfPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  cssWidth: number,
  dpr = Math.min(2, window.devicePixelRatio || 1),
): Promise<{ width: number; height: number }> {
  const page = await doc.getPage(pageNumber)
  const base = page.getViewport({ scale: 1 })
  const scale = cssWidth / base.width
  const viewport = page.getViewport({ scale })
  canvas.width = Math.max(1, Math.floor(viewport.width * dpr))
  canvas.height = Math.max(1, Math.floor(viewport.height * dpr))
  canvas.style.width = `${Math.floor(viewport.width)}px`
  canvas.style.height = `${Math.floor(viewport.height)}px`
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('无法创建画布')
  ctx.save()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({
    canvasContext: ctx,
    viewport,
    transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
  } as any).promise
  ctx.restore()
  page.cleanup()
  return { width: Math.floor(viewport.width), height: Math.floor(viewport.height) }
}
