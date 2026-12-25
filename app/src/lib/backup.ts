// 备份与恢复：文件（含封面）或短备份码（不含封面）；只含阅读数据，不含书籍文件与 AI Key
import type { Annotation, BookRow, Bookmark, ChatMessage, DailyStat } from '../types'
import { db, getBooks, getDaily, getAllAnnotations, getAllBookmarks } from './db'
import { notifyDb } from './events'
import { todayKey } from './util'

export const BACKUP_APP = 'readbook'
export const BACKUP_VERSION = 1
export const BACKUP_CODE_PREFIX = 'RB1:'
export const BACKUP_EXT = '.readbook.json'

export interface BackupData {
  app: 'readbook'
  version: number
  exportedAt: number
  includesCovers: boolean
  note?: string
  books: BookRow[]
  annotations: Annotation[]
  bookmarks: Bookmark[]
  chat: ChatMessage[]
  daily: DailyStat[]
}

export interface RestoreResult {
  books: number
  annotations: number
  bookmarks: number
  chat: number
  daily: number
  pending: number
}

async function getAllChat(): Promise<ChatMessage[]> {
  return db.chat.toArray()
}

export async function buildBackup(opts: { includeCovers: boolean }): Promise<BackupData> {
  const [books, annotations, bookmarks, chat, daily] = await Promise.all([
    getBooks(),
    getAllAnnotations(),
    getAllBookmarks(),
    getAllChat(),
    getDaily(),
  ])
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: Date.now(),
    includesCovers: opts.includeCovers,
    note: 'readbook 备份：只包含书目信息、划线、书签、对话与阅读统计；书籍正文文件不在备份里，恢复后重新导入同一个文件即可接回全部痕迹。API Key 不在备份里。',
    books: books.map((b) => ({ ...b, cover: opts.includeCovers ? b.cover : null, hasContent: false })),
    annotations,
    bookmarks,
    chat,
    daily,
  }
}

export function backupToJson(data: BackupData): string {
  return JSON.stringify(data)
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as number[])
  }
  return btoa(bin)
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function encodeBackupCode(data: BackupData): string {
  const bytes = new TextEncoder().encode(backupToJson(data))
  return BACKUP_CODE_PREFIX + bytesToBase64(bytes)
}

export function decodeBackupCode(code: string): BackupData {
  const trimmed = code.trim()
  if (!trimmed.startsWith(BACKUP_CODE_PREFIX)) throw new Error('这不是 readbook 的备份口令（应以 RB1: 开头）')
  try {
    const bytes = base64ToBytes(trimmed.slice(BACKUP_CODE_PREFIX.length).replace(/\s+/g, ''))
    return parseBackupJson(new TextDecoder('utf-8').decode(bytes))
  } catch (err) {
    if (err instanceof Error && err.message.includes('备份')) throw err
    throw new Error('备份口令不完整或已损坏，请确认整段复制')
  }
}

function asArray<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : []
}

function normalizeBook(raw: any): BookRow | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null
  const status = ['want', 'reading', 'finished'].includes(raw.status) ? raw.status : 'want'
  const format = ['txt', 'md', 'html', 'epub', 'fb2', 'docx', 'odt', 'pdf', 'cbz'].includes(raw.format) ? raw.format : 'txt'
  const prog = raw.progress && typeof raw.progress === 'object' && typeof raw.progress.chapterId === 'string'
    ? {
        chapterId: String(raw.progress.chapterId),
        offset: Number(raw.progress.offset) || 0,
        page: raw.progress.page !== undefined && raw.progress.page !== null ? Math.max(0, Math.floor(Number(raw.progress.page) || 0)) : undefined,
        percent: Math.max(0, Math.min(1, Number(raw.progress.percent) || 0)),
        chapterTitle: raw.progress.chapterTitle ? String(raw.progress.chapterTitle) : undefined,
        updatedAt: Number(raw.progress.updatedAt) || Date.now(),
      }
    : null
  return {
    id: raw.id,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title : '未命名',
    author: typeof raw.author === 'string' ? raw.author : '',
    format,
    description: typeof raw.description === 'string' ? raw.description : '',
    cover: typeof raw.cover === 'string' && raw.cover ? raw.cover : null,
    source: ['sample', 'import', 'backup'].includes(raw.source) ? raw.source : 'backup',
    sampleId: typeof raw.sampleId === 'string' ? raw.sampleId : undefined,
    hasContent: false,
    addedAt: Number(raw.addedAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Date.now(),
    lastOpenedAt: raw.lastOpenedAt ? Number(raw.lastOpenedAt) : null,
    status,
    rating: Math.max(0, Math.min(5, Number(raw.rating) || 0)),
    tags: asArray<string>(raw.tags).filter((t) => typeof t === 'string'),
    progress: prog,
    wordCount: Number(raw.wordCount) || 0,
    lang: raw.lang === 'en' ? 'en' : 'zh',
    readSeconds: Number(raw.readSeconds) || 0,
    chapters: Number(raw.chapters) || 0,
    pages: Number(raw.pages) || 0,
    fileSize: Number(raw.fileSize) || 0,
    fileName: typeof raw.fileName === 'string' ? raw.fileName : undefined,
  }
}

function normalizeAnnotation(raw: any): Annotation | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.bookId !== 'string') return null
  if (typeof raw.chapterId !== 'string' || typeof raw.text !== 'string') return null
  return {
    id: raw.id,
    bookId: raw.bookId,
    chapterId: raw.chapterId,
    start: Math.max(0, Math.floor(Number(raw.start) || 0)),
    end: Math.max(0, Math.floor(Number(raw.end) || 0)),
    text: raw.text,
    note: typeof raw.note === 'string' ? raw.note : '',
    color: ['amber', 'moss', 'sky', 'rose'].includes(raw.color) ? raw.color : 'amber',
    createdAt: Number(raw.createdAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Date.now(),
  }
}

function normalizeBookmark(raw: any): Bookmark | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.bookId !== 'string') return null
  if (typeof raw.chapterId !== 'string') return null
  return {
    id: raw.id,
    bookId: raw.bookId,
    chapterId: raw.chapterId,
    offset: Math.max(0, Math.floor(Number(raw.offset) || 0)),
    chapterTitle: typeof raw.chapterTitle === 'string' ? raw.chapterTitle : '',
    excerpt: typeof raw.excerpt === 'string' ? raw.excerpt : '',
    label: typeof raw.label === 'string' ? raw.label : '',
    createdAt: Number(raw.createdAt) || Date.now(),
  }
}

function normalizeChat(raw: any): ChatMessage | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.scope !== 'string') return null
  if (raw.role !== 'user' && raw.role !== 'assistant') return null
  if (typeof raw.content !== 'string') return null
  return {
    id: raw.id,
    scope: raw.scope,
    role: raw.role,
    content: raw.content,
    citations: asArray<any>(raw.citations)
      .filter((c) => c && typeof c === 'object')
      .map((c, i) => ({
        n: Number(c.n) || i + 1,
        bookId: String(c.bookId || ''),
        bookTitle: String(c.bookTitle || ''),
        chapterId: String(c.chapterId || ''),
        chapterTitle: String(c.chapterTitle || ''),
        offset: Number(c.offset) || 0,
        text: String(c.text || ''),
      })),
    mode: ['offline', 'ai', 'ai-fallback'].includes(raw.mode) ? raw.mode : undefined,
    createdAt: Number(raw.createdAt) || Date.now(),
  }
}

function normalizeDaily(raw: any): DailyStat | null {
  if (!raw || typeof raw !== 'object' || typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)) return null
  return {
    date: raw.date,
    seconds: Math.max(0, Number(raw.seconds) || 0),
    pages: Math.max(0, Number(raw.pages) || 0),
  }
}

export function parseBackupJson(text: string): BackupData {
  let obj: any
  try {
    obj = JSON.parse(text)
  } catch {
    throw new Error('备份文件不是有效的 JSON，可能不完整或已损坏')
  }
  if (!obj || typeof obj !== 'object') throw new Error('备份内容为空')
  if (obj.app !== BACKUP_APP) throw new Error('这不是 readbook 的备份（缺少 app: "readbook" 标记）')
  if (Number(obj.version) > BACKUP_VERSION) throw new Error(`备份来自更新版本的 readbook（v${obj.version}），当前版本无法读取`)
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: Number(obj.exportedAt) || Date.now(),
    includesCovers: Boolean(obj.includesCovers),
    note: typeof obj.note === 'string' ? obj.note : undefined,
    books: asArray<any>(obj.books).map(normalizeBook).filter(Boolean) as BookRow[],
    annotations: asArray<any>(obj.annotations).map(normalizeAnnotation).filter(Boolean) as Annotation[],
    bookmarks: asArray<any>(obj.bookmarks).map(normalizeBookmark).filter(Boolean) as Bookmark[],
    chat: asArray<any>(obj.chat).map(normalizeChat).filter(Boolean) as ChatMessage[],
    daily: asArray<any>(obj.daily).map(normalizeDaily).filter(Boolean) as DailyStat[],
  }
}

export function parseBackupInput(input: string): BackupData {
  const t = input.trim()
  if (!t) throw new Error('请先粘贴备份口令或备份文件内容')
  if (t.startsWith(BACKUP_CODE_PREFIX)) return decodeBackupCode(t)
  if (t.startsWith('{') || t.startsWith('[')) return parseBackupJson(t)
  throw new Error('无法识别的备份内容：请粘贴 RB1: 开头的备份口令，或完整的 .readbook.json 文本')
}

export async function restoreBackup(data: BackupData, mode: 'merge' | 'replace'): Promise<RestoreResult> {
  const contentIds = new Set<string>()
  for (const row of await db.contents.toArray()) contentIds.add(row.bookId)
  const backupIds = new Set(data.books.map((b) => b.id))
  let pending = 0

  await db.transaction('rw', [db.books, db.contents, db.chunks, db.annotations, db.bookmarks, db.chat, db.daily], async () => {
    if (mode === 'replace') {
      await db.books.clear()
      await db.annotations.clear()
      await db.bookmarks.clear()
      await db.chat.clear()
      await db.daily.clear()
      // 保留仍能在本机接回正文的书的内容与检索块
      for (const id of contentIds) {
        if (backupIds.has(id)) continue
        contentIds.delete(id)
        await db.contents.delete(id)
        await db.chunks.where('bookId').equals(id).delete()
      }
    }

    // 书目
    for (const b of data.books) {
      const cur = await db.books.get(b.id)
      const has = contentIds.has(b.id) || Boolean(cur?.hasContent && mode === 'merge')
      const row: BookRow = {
        ...b,
        hasContent: has,
        cover: cur?.cover || b.cover || null,
        source: cur?.source || b.source || (b.sampleId ? 'sample' : 'backup'),
        sampleId: b.sampleId || cur?.sampleId,
        fileSize: cur?.fileSize || b.fileSize,
        fileName: b.fileName || cur?.fileName,
        // 合并时保留本机已产生的阅读时长，同时采用备份里的阅读状态
      }
      if (mode === 'merge' && cur) row.readSeconds = Math.max(cur.readSeconds || 0, b.readSeconds || 0)
      await db.books.put(row)
      if (!has) pending++
    }

    // 阅读痕迹：按 id 覆盖写入
    if (data.annotations.length) await db.annotations.bulkPut(data.annotations)
    if (data.bookmarks.length) await db.bookmarks.bulkPut(data.bookmarks)
    if (data.chat.length) await db.chat.bulkPut(data.chat)

    // 统计
    if (mode === 'replace') {
      if (data.daily.length) await db.daily.bulkPut(data.daily)
    } else {
      for (const d of data.daily) {
        const cur = await db.daily.get(d.date)
        if (!cur) await db.daily.put(d)
        else await db.daily.put({ date: d.date, seconds: Math.max(cur.seconds, d.seconds), pages: Math.max(cur.pages, d.pages) })
      }
    }
  })

  notifyDb()
  return {
    books: data.books.length,
    annotations: data.annotations.length,
    bookmarks: data.bookmarks.length,
    chat: data.chat.length,
    daily: data.daily.length,
    pending,
  }
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  setTimeout(() => {
    try {
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      /* ignore */
    }
  }, 4000)
}

export function backupFileName(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `readbook-backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.readbook.json`
}

export async function prepareBackupFile(): Promise<{ data: BackupData; json: string; name: string }> {
  const data = await buildBackup({ includeCovers: true })
  return { data, json: backupToJson(data), name: backupFileName() }
}

export async function downloadBackupFile(): Promise<BackupData> {
  const { data, json, name } = await prepareBackupFile()
  downloadBlob(new Blob([json], { type: 'application/json' }), name)
  return data
}

export async function exportBackupCode(): Promise<{ code: string; data: BackupData }> {
  const data = await buildBackup({ includeCovers: false })
  const code = encodeBackupCode(data)
  return { code, data }
}

/** 供设置页展示：今天是否已经备份过 */
export function backupHint(exportedAt: number | null): string {
  if (!exportedAt) return '还没有备份过'
  const diff = Date.now() - exportedAt
  const day = 86400000
  if (diff < 3600000) return '刚刚备份过'
  if (diff < day) return Math.round(diff / 3600000) + ' 小时前备份过'
  return Math.round(diff / day) + ' 天前备份过'
}

export function todayStr(): string {
  return todayKey()
}
