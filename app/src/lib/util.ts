// 通用小工具：时间、格式化、ID、资源路径

export const pad2 = (n: number) => String(n).padStart(2, '0')

export function dateKey(ts: number | Date = Date.now()): string {
  const d = ts instanceof Date ? ts : new Date(ts)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function todayKey(): string {
  return dateKey(new Date())
}

export function dayOffsetKey(delta: number): string {
  const d = new Date()
  d.setHours(12, 0, 0, 0)
  d.setDate(d.getDate() + delta)
  return dateKey(d)
}

export function formatClock(ts: number): string {
  const d = new Date(ts)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function formatDate(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

export function formatDateShort(ts: number): string {
  const d = new Date(ts)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function weekdayLabel(dateKeyStr: string): string {
  const [y, m, d] = dateKeyStr.split('-').map(Number)
  // 周一到周日
  const wd = new Date(y, m - 1, d).getDay()
  return ['日', '一', '二', '三', '四', '五', '六'][wd]
}

export function greeting(): string {
  const h = new Date().getHours()
  if (h < 5) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export function formatDuration(sec: number): string {
  if (sec < 60) return `${Math.max(0, Math.round(sec))} 秒`
  const min = Math.round(sec / 60)
  if (min < 60) return `${min} 分钟`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`
}

export function formatMinutesShort(sec: number): { value: string; unit: string } {
  if (sec < 60) return { value: String(Math.max(0, Math.round(sec))), unit: '秒' }
  const min = sec / 60
  if (min < 10) return { value: min.toFixed(1), unit: '分钟' }
  return { value: String(Math.round(min)), unit: '分钟' }
}

export function formatCount(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)} 万`
  return n.toLocaleString('zh-CN')
}

export function uid(prefix = ''): string {
  const rnd = Math.random().toString(36).slice(2, 10)
  const t = Date.now().toString(36)
  return `${prefix}${t}${rnd}`
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n))
}

export function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buf)
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }
  // 极端环境下的退化：用长度 + 采样做稳定指纹
  const bytes = new Uint8Array(buf)
  let h = 2166136261
  for (let i = 0; i < bytes.length; i += Math.max(1, Math.floor(bytes.length / 4096))) {
    h ^= bytes[i]
    h = Math.imul(h, 16777619)
  }
  return `f${bytes.length.toString(16)}${(h >>> 0).toString(16)}`
}

/** 应用内资源路径（public 目录下的文件） */
export function assetUrl(path: string): string {
  const base = (import.meta as any).env?.BASE_URL || './'
  return `${base}${path.replace(/^\//, '')}`
}

export function truncate(s: string, n: number): string {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > n ? t.slice(0, n).trimEnd() + '…' : t
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function isCjkChar(ch: string): boolean {
  return /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/.test(ch)
}

export function detectLang(text: string): 'zh' | 'en' {
  const sample = text.slice(0, 4000)
  let cjk = 0
  let latin = 0
  for (const ch of sample) {
    if (isCjkChar(ch)) cjk++
    else if (/[A-Za-z]/.test(ch)) latin++
  }
  return cjk >= latin ? 'zh' : 'en'
}

/** 字数：中文按字，英文按词 */
export function countWords(text: string): number {
  let cjk = 0
  const latin = text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)
  for (const ch of text) if (isCjkChar(ch)) cjk++
  return cjk + (latin ? latin.length : 0)
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result))
    fr.onerror = () => reject(fr.error || new Error('读取图片失败'))
    fr.readAsDataURL(blob)
  })
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, b64] = dataUrl.split(',')
  const mime = /:(.*?);/.exec(head)?.[1] || 'application/octet-stream'
  const bin = atob(b64 || '')
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

export function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120)
}
