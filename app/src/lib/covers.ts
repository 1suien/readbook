// 封面：图片压缩成 dataURL；无封面的书生成一张排版封面
import { hashString } from './util'

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let cur = ''
  for (const ch of text) {
    if (ch === '\n') {
      lines.push(cur)
      cur = ''
      continue
    }
    const test = cur + ch
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur)
      cur = ch.trim() ? ch : ''
    } else {
      cur = test
    }
  }
  if (cur) lines.push(cur)
  return lines
}

export async function imageBlobToDataUrl(blob: Blob, maxWidth = 640, quality = 0.84): Promise<string | null> {
  try {
    let width = 0
    let height = 0
    let source: CanvasImageSource
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(blob)
      width = bmp.width
      height = bmp.height
      source = bmp
    } else {
      const url = URL.createObjectURL(blob)
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image()
        im.onload = () => resolve(im)
        im.onerror = () => reject(new Error('图片解码失败'))
        im.src = url
      })
      width = img.naturalWidth
      height = img.naturalHeight
      source = img
      URL.revokeObjectURL(url)
    }
    if (!width || !height) return null
    const scale = Math.min(1, maxWidth / width)
    const w = Math.max(1, Math.round(width * scale))
    const h = Math.max(1, Math.round(height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#f5efe2'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(source, 0, 0, w, h)
    if (typeof (source as ImageBitmap).close === 'function') (source as ImageBitmap).close()
    return canvas.toDataURL('image/jpeg', quality)
  } catch {
    return null
  }
}

export async function canvasToDataUrl(canvas: HTMLCanvasElement, quality = 0.84): Promise<string> {
  return canvas.toDataURL('image/jpeg', quality)
}

const PALETTES = [
  { bg: '#f3edde', ink: '#2c2a25', accent: '#b5462c', sub: '#6b5e4b', line: 'rgba(44,42,37,.35)' },
  { bg: '#22343b', ink: '#f1e3c2', accent: '#d8a24a', sub: '#cdb98e', line: 'rgba(232,207,154,.5)' },
  { bg: '#e9e2d2', ink: '#2c2a25', accent: '#6f7357', sub: '#6b5e4b', line: 'rgba(44,42,37,.32)' },
  { bg: '#2c2a26', ink: '#f1e6cf', accent: '#c8583a', sub: '#c9b79a', line: 'rgba(241,230,207,.35)' },
  { bg: '#dfe7e2', ink: '#24332e', accent: '#b0462c', sub: '#4f6259', line: 'rgba(36,51,46,.32)' },
  { bg: '#f0e4d4', ink: '#3a2c22', accent: '#7a4a2b', sub: '#7a6652', line: 'rgba(58,44,34,.3)' },
]

/** 生成排版封面（600×860 逻辑像素 → dataURL） */
export function makePlaceholderCover(title: string, author: string, seed?: string): string {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 860
    const ctx = canvas.getContext('2d')
    if (!ctx) return ''
    const pal = PALETTES[hashString(seed || title || 'readbook') % PALETTES.length]
    ctx.fillStyle = pal.bg
    ctx.fillRect(0, 0, 600, 860)

    // 双线框
    ctx.strokeStyle = pal.line
    ctx.lineWidth = 1.5
    ctx.strokeRect(24, 24, 552, 812)
    ctx.globalAlpha = 0.55
    ctx.lineWidth = 0.8
    ctx.strokeRect(32, 32, 536, 796)
    ctx.globalAlpha = 1

    const serif = '"Noto Serif CJK SC","Noto Serif SC","Source Han Serif SC","Songti SC","SimSun",serif'

    // 右侧竖排装饰线
    ctx.fillStyle = pal.line
    ctx.globalAlpha = 0.5
    ctx.fillRect(480, 84, 1.5, 300)
    ctx.globalAlpha = 1

    // 标题
    const chars = Array.from((title || '无题').trim())
    const fontSize = chars.length <= 5 ? 76 : chars.length <= 9 ? 62 : chars.length <= 14 ? 50 : 40
    ctx.fillStyle = pal.ink
    ctx.font = `600 ${fontSize}px ${serif}`
    ctx.textBaseline = 'top'
    const lines = wrapLines(ctx, title || '无题', 430).slice(0, 4)
    const startY = 200
    lines.forEach((line, i) => {
      ctx.fillText(line, 68, startY + i * fontSize * 1.34)
    })

    // 标题下的细线
    const ruleY = startY + lines.length * fontSize * 1.34 + 18
    ctx.fillStyle = pal.accent
    ctx.fillRect(70, ruleY, 64, 2)

    // 作者
    ctx.fillStyle = pal.sub
    ctx.font = `24px ${serif}`
    if (author) ctx.fillText(author, 70, 706)

    // 底部小字
    ctx.fillStyle = pal.sub
    ctx.font = `20px ${serif}`
    ctx.fillText('readbook · 藏书', 70, 764)

    // 朱印
    ctx.fillStyle = pal.accent
    ctx.beginPath()
    const rx = 468
    const ry = 664
    const rw = 52
    const rh = 72
    const r = 3
    ctx.moveTo(rx + r, ry)
    ctx.lineTo(rx + rw - r, ry)
    ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + r)
    ctx.lineTo(rx + rw, ry + rh - r)
    ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - r, ry + rh)
    ctx.lineTo(rx + r, ry + rh)
    ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - r)
    ctx.lineTo(rx, ry + r)
    ctx.quadraticCurveTo(rx, ry, rx + r, ry)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#fbf5e8'
    ctx.font = `600 22px ${serif}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('读', rx + rw / 2, ry + rh * 0.3)
    ctx.fillText('页', rx + rw / 2, ry + rh * 0.7)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'

    return canvas.toDataURL('image/jpeg', 0.86)
  } catch {
    return ''
  }
}
