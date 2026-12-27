// readbook · 数据类型

export type BookFormat = 'txt' | 'md' | 'html' | 'epub' | 'fb2' | 'docx' | 'odt' | 'pdf' | 'cbz'
export type ReadingStatus = 'want' | 'reading' | 'finished'
export type HlColor = 'amber' | 'moss' | 'sky' | 'rose'
export type BookSource = 'sample' | 'import' | 'backup'

export interface BookProgress {
  chapterId: string
  offset: number
  /** 当前章内的页码（从 0 开始）；PDF/CBZ 即页序号 */
  page?: number
  percent: number
  chapterTitle?: string
  updatedAt: number
}

export interface BookRow {
  id: string
  title: string
  author: string
  format: BookFormat
  description: string
  cover: string | null
  source: BookSource
  sampleId?: string
  hasContent: boolean
  addedAt: number
  updatedAt: number
  lastOpenedAt: number | null
  status: ReadingStatus
  rating: number
  tags: string[]
  progress: BookProgress | null
  wordCount: number
  lang: 'zh' | 'en'
  readSeconds: number
  chapters: number
  pages: number
  fileSize: number
  fileName?: string
}

export type BlockType = 'p' | 'h1' | 'h2' | 'h3' | 'quote' | 'li' | 'pre'

export interface Block {
  type: BlockType
  text: string
}

export interface Chapter {
  id: string
  title: string
  blocks: Block[]
}

export interface FlowContent {
  kind: 'flow'
  chapters: Chapter[]
}

export interface PdfOutlineItem {
  title: string
  /** 1 开始的页码；0 表示没有定位信息 */
  page: number
  depth: number
}

export interface PdfContent {
  kind: 'pdf'
  data: ArrayBuffer
  pageCount: number
  textPages?: string[]
  outline?: PdfOutlineItem[]
}

export interface CbzContent {
  kind: 'cbz'
  pages: Blob[]
}

export type BookContent = FlowContent | PdfContent | CbzContent

export interface ContentRow {
  bookId: string
  content: BookContent
}

export interface Annotation {
  id: string
  bookId: string
  chapterId: string
  start: number
  end: number
  text: string
  note: string
  color: HlColor
  createdAt: number
  updatedAt: number
}

export interface Bookmark {
  id: string
  bookId: string
  chapterId: string
  offset: number
  chapterTitle: string
  excerpt: string
  label: string
  createdAt: number
}

export interface Chunk {
  id?: number
  bookId: string
  chapterId: string
  chapterTitle: string
  ord: number
  text: string
  start: number
  end: number
}

export interface Citation {
  n: number
  bookId: string
  bookTitle: string
  chapterId: string
  chapterTitle: string
  offset: number
  text: string
}

export interface ChatMessage {
  id: string
  scope: string
  role: 'user' | 'assistant'
  content: string
  citations: Citation[]
  mode?: 'offline' | 'ai' | 'ai-fallback'
  createdAt: number
}

export interface DailyStat {
  date: string
  seconds: number
  pages: number
}

export interface AiConfig {
  baseUrl: string
  apiKey: string
  model: string
  /** 是否启用 AI 回答（关闭时使用本机摘录） */
  useAi: boolean
}

export type ReaderTheme = 'paper' | 'white' | 'green' | 'night'
export type ReaderFont = 'serif' | 'sans' | 'system'
export type ReaderMargin = 'narrow' | 'normal' | 'wide'
export type ReaderFlip = 'vertical' | 'horizontal'

export interface ReaderPrefs {
  theme: ReaderTheme
  font: ReaderFont
  fontSize: number
  lineHeight: number
  margin: ReaderMargin
  sentenceFocus: boolean
  /** 翻页方式：上下滑动（默认）或左右翻页 */
  flip: ReaderFlip
}

export interface Prefs {
  ai: AiConfig
  reader: ReaderPrefs
  seeded: boolean
}

export const FORMAT_LABEL: Record<BookFormat, string> = {
  txt: 'TXT',
  md: 'Markdown',
  html: 'HTML',
  epub: 'EPUB',
  fb2: 'FB2',
  docx: 'DOCX',
  odt: 'ODT',
  pdf: 'PDF',
  cbz: 'CBZ',
}

export const STATUS_LABEL: Record<ReadingStatus, string> = {
  want: '想读',
  reading: '在读',
  finished: '读完',
}

export const COLOR_LABEL: Record<HlColor, string> = {
  amber: '琥珀',
  moss: '苔绿',
  sky: '雾蓝',
  rose: '朱砂',
}

export const HL_COLORS: HlColor[] = ['amber', 'moss', 'sky', 'rose']
