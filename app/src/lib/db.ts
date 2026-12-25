// IndexedDB（Dexie）数据层：表结构与所有写入操作
import Dexie, { type Table } from 'dexie'
import type {
  Annotation,
  BookContent,
  BookRow,
  Bookmark,
  ChatMessage,
  Chunk,
  ContentRow,
  DailyStat,
  ReadingStatus,
} from '../types'
import { notifyDb } from './events'
import { todayKey, uid } from './util'

export class ReadBookDB extends Dexie {
  books!: Table<BookRow, string>
  contents!: Table<ContentRow, string>
  annotations!: Table<Annotation, string>
  bookmarks!: Table<Bookmark, string>
  chunks!: Table<Chunk, number>
  chat!: Table<ChatMessage, string>
  daily!: Table<DailyStat, string>

  constructor() {
    super('readbook-db-v1')
    this.version(1).stores({
      books: 'id, addedAt, lastOpenedAt, status, format',
      contents: 'bookId',
      annotations: 'id, bookId, chapterId, createdAt',
      bookmarks: 'id, bookId, chapterId, createdAt',
      chunks: '++id, bookId, chapterId',
      chat: 'id, scope, createdAt',
      daily: 'date',
    })
  }
}

export const db = new ReadBookDB()

// ---------------- 查询 ----------------

export async function getBooks(): Promise<BookRow[]> {
  return db.books.toArray()
}

export async function getBook(id: string): Promise<BookRow | undefined> {
  return db.books.get(id)
}

export async function getContent(bookId: string): Promise<BookContent | undefined> {
  const row = await db.contents.get(bookId)
  return row?.content
}

export async function getAnnotations(bookId: string): Promise<Annotation[]> {
  const rows = await db.annotations.where('bookId').equals(bookId).toArray()
  return rows.sort((a, b) => a.start - b.start)
}

export async function getBookmarks(bookId: string): Promise<Bookmark[]> {
  const rows = await db.bookmarks.where('bookId').equals(bookId).toArray()
  return rows.sort((a, b) => b.createdAt - a.createdAt)
}

export async function getChunks(bookIds: string[]): Promise<Chunk[]> {
  if (bookIds.length === 0) return []
  const all: Chunk[] = []
  for (const id of bookIds) {
    const rows = await db.chunks.where('bookId').equals(id).toArray()
    all.push(...rows)
  }
  all.sort((a, b) => a.ord - b.ord)
  return all
}

export async function getChat(scope: string): Promise<ChatMessage[]> {
  const rows = await db.chat.where('scope').equals(scope).toArray()
  return rows.sort((a, b) => a.createdAt - b.createdAt)
}

export async function getDaily(): Promise<DailyStat[]> {
  const rows = await db.daily.toArray()
  return rows.sort((a, b) => a.date.localeCompare(b.date))
}

export async function getAllAnnotations(): Promise<Annotation[]> {
  return db.annotations.toArray()
}

export async function getAllBookmarks(): Promise<Bookmark[]> {
  return db.bookmarks.toArray()
}

// ---------------- 书籍 ----------------

export async function markOpened(bookId: string): Promise<void> {
  const book = await db.books.get(bookId)
  if (!book) return
  const patch: Partial<BookRow> = { lastOpenedAt: Date.now() }
  if (book.status === 'want') patch.status = 'reading'
  await db.books.update(bookId, patch)
  notifyDb()
}

export async function saveProgress(bookId: string, progress: NonNullable<BookRow['progress']>): Promise<void> {
  const book = await db.books.get(bookId)
  if (!book) return
  const patch: Partial<BookRow> = { progress }
  if (progress.percent >= 0.999 && book.status !== 'finished') patch.status = 'finished'
  await db.books.update(bookId, patch)
  notifyDb()
}

export async function updateBookMeta(
  bookId: string,
  patch: Partial<Pick<BookRow, 'title' | 'author' | 'description' | 'status' | 'rating' | 'tags'>>,
): Promise<void> {
  await db.books.update(bookId, { ...patch, updatedAt: Date.now() })
  notifyDb()
}

export async function updateBookStatus(bookId: string, status: ReadingStatus): Promise<void> {
  await db.books.update(bookId, { status, updatedAt: Date.now() })
  notifyDb()
}

export async function deleteBook(bookId: string): Promise<void> {
  await db.transaction('rw', [db.books, db.contents, db.annotations, db.bookmarks, db.chunks, db.chat], async () => {
    await db.books.delete(bookId)
    await db.contents.delete(bookId)
    await db.annotations.where('bookId').equals(bookId).delete()
    await db.bookmarks.where('bookId').equals(bookId).delete()
    await db.chunks.where('bookId').equals(bookId).delete()
    await db.chat.where('scope').equals(bookId).delete()
  })
  notifyDb()
}

/** 导入完成后写入：若已存在同 ID 书籍（例如备份里的占位记录或重复导入），保留批注与阅读数据并接回内容。 */
export async function persistBook(book: BookRow, content: BookContent, chunks: Chunk[]): Promise<{ created: boolean; reattached: boolean }> {
  const existing = await db.books.get(book.id)
  let created = false
  let reattached = false
  await db.transaction('rw', [db.books, db.contents, db.chunks], async () => {
    if (existing) {
      const merged: BookRow = {
        ...existing,
        title: existing.title || book.title,
        author: existing.author || book.author,
        format: book.format,
        description: existing.description || book.description,
        cover: book.cover || existing.cover,
        hasContent: true,
        wordCount: book.wordCount,
        lang: book.lang,
        chapters: book.chapters,
        pages: book.pages,
        fileSize: book.fileSize,
        fileName: book.fileName,
        updatedAt: Date.now(),
      }
      await db.books.put(merged)
      reattached = existing.hasContent === false
      await db.contents.put({ bookId: book.id, content })
      await db.chunks.where('bookId').equals(book.id).delete()
      if (chunks.length) await db.chunks.bulkAdd(chunks)
    } else {
      await db.books.put(book)
      await db.contents.put({ bookId: book.id, content })
      if (chunks.length) await db.chunks.bulkAdd(chunks)
      created = true
    }
  })
  notifyDb()
  return { created, reattached }
}

// ---------------- 划线 / 书签 ----------------

export async function addAnnotation(input: Omit<Annotation, 'id' | 'createdAt' | 'updatedAt'>): Promise<Annotation> {
  const now = Date.now()
  const row: Annotation = { ...input, id: uid('a'), createdAt: now, updatedAt: now }
  await db.annotations.put(row)
  notifyDb()
  return row
}

export async function updateAnnotation(id: string, patch: Partial<Pick<Annotation, 'note' | 'color' | 'text' | 'start' | 'end'>>): Promise<void> {
  await db.annotations.update(id, { ...patch, updatedAt: Date.now() })
  notifyDb()
}

export async function removeAnnotation(id: string): Promise<void> {
  await db.annotations.delete(id)
  notifyDb()
}

export async function addBookmark(input: Omit<Bookmark, 'id' | 'createdAt'>): Promise<Bookmark> {
  const row: Bookmark = { ...input, id: uid('b'), createdAt: Date.now() }
  await db.bookmarks.put(row)
  notifyDb()
  return row
}

export async function removeBookmark(id: string): Promise<void> {
  await db.bookmarks.delete(id)
  notifyDb()
}

// ---------------- 对话 ----------------

export async function appendChat(input: { scope: string; role: 'user' | 'assistant'; content: string; citations?: ChatMessage['citations']; mode?: ChatMessage['mode'] }): Promise<ChatMessage> {
  const row: ChatMessage = {
    id: uid('m'),
    scope: input.scope,
    role: input.role,
    content: input.content,
    citations: input.citations || [],
    mode: input.mode,
    createdAt: Date.now(),
  }
  await db.chat.put(row)
  notifyDb()
  return row
}

export async function clearChat(scope: string): Promise<void> {
  await db.chat.where('scope').equals(scope).delete()
  notifyDb()
}

// ---------------- 阅读统计 ----------------

export async function addReading(bookId: string, seconds: number, pages: number): Promise<void> {
  const sec = Math.max(0, Math.round(seconds))
  const pg = Math.max(0, Math.round(pages))
  if (sec === 0 && pg === 0) return
  const key = todayKey()
  await db.transaction('rw', [db.daily, db.books], async () => {
    const stat = await db.daily.get(key)
    if (stat) {
      await db.daily.put({ date: key, seconds: stat.seconds + sec, pages: stat.pages + pg })
    } else {
      await db.daily.put({ date: key, seconds: sec, pages: pg })
    }
    const book = await db.books.get(bookId)
    if (book) await db.books.update(bookId, { readSeconds: (book.readSeconds || 0) + sec })
  })
  notifyDb()
}

export async function clearReadingData(): Promise<void> {
  await db.transaction('rw', [db.books, db.contents, db.annotations, db.bookmarks, db.chunks, db.chat, db.daily], async () => {
    await db.books.clear()
    await db.contents.clear()
    await db.annotations.clear()
    await db.bookmarks.clear()
    await db.chunks.clear()
    await db.chat.clear()
    await db.daily.clear()
  })
  notifyDb()
}
