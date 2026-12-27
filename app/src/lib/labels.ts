// 界面用到的中文标签与展示小工具
import type { BookRow, Bookmark, HlColor, ReaderFlip, ReaderFont, ReaderMargin, ReadingStatus, ReaderTheme } from '../types'

export const STATUS_LABEL: Record<ReadingStatus, string> = {
  want: '想读',
  reading: '在读',
  finished: '读完',
}

export const STATUS_OPTIONS: ReadingStatus[] = ['want', 'reading', 'finished']

export const FORMAT_LABEL: Record<string, string> = {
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

/** 手册的顺序：纸白、护眼、夜墨、羊皮 */
export const THEME_OPTIONS: { value: ReaderTheme; label: string; dot: string; bg: string; fg: string }[] = [
  { value: 'white', label: '纸白', dot: '#fbfaf6', bg: '#fbfaf6', fg: '#2b2a26' },
  { value: 'green', label: '护眼', dot: '#dde7d5', bg: '#dde7d5', fg: '#2c352c' },
  { value: 'night', label: '夜墨', dot: '#1f2126', bg: '#1f2126', fg: '#cfccc4' },
  { value: 'paper', label: '羊皮', dot: '#f3e8d2', bg: '#f3e8d2', fg: '#332e24' },
]

export const FLIP_OPTIONS: { value: ReaderFlip; label: string }[] = [
  { value: 'vertical', label: '上下滑动' },
  { value: 'horizontal', label: '左右翻页' },
]

export const FONT_OPTIONS: { value: ReaderFont; label: string }[] = [
  { value: 'serif', label: '宋体' },
  { value: 'sans', label: '黑体' },
  { value: 'system', label: '系统默认' },
]

export const MARGIN_OPTIONS: { value: ReaderMargin; label: string }[] = [
  { value: 'narrow', label: '窄' },
  { value: 'normal', label: '适中' },
  { value: 'wide', label: '宽' },
]

export const HL_OPTIONS: { value: HlColor; label: string }[] = [
  { value: 'amber', label: '琥珀' },
  { value: 'moss', label: '苔绿' },
  { value: 'sky', label: '湖蓝' },
  { value: 'rose', label: '胭脂' },
]

export const HL_LABEL: Record<HlColor, string> = {
  amber: '琥珀',
  moss: '苔绿',
  sky: '湖蓝',
  rose: '胭脂',
}

/** 粗估阅读时长（中文约 380 字/分钟，英文约 200 词/分钟） */
export function estimateReadMinutes(book: BookRow): number {
  if (!book.wordCount) return 0
  const perMin = book.lang === 'en' ? 200 : 380
  return Math.max(1, Math.round(book.wordCount / perMin))
}

export function percentOf(book: BookRow): number {
  const p = book.progress?.percent || 0
  return Math.max(0, Math.min(100, Math.round(p * 100)))
}

export function progressSummary(book: BookRow): string {
  if (!book.hasContent) return '等待重新导入'
  const pct = percentOf(book)
  if (pct >= 100) return '已读完'
  if (pct > 0) return `已读 ${pct}%`
  return '尚未开始'
}

export function bookmarkLabel(bm: Bookmark): string {
  if (bm.label) return bm.label
  return bm.chapterTitle || '书签'
}
