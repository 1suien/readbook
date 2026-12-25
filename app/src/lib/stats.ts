// 阅读统计计算
import type { Annotation, BookRow, Bookmark, DailyStat } from '../types'
import { dayOffsetKey, todayKey } from './util'

export interface DayStat {
  date: string
  label: string
  seconds: number
  pages: number
  isToday: boolean
}

export interface TopBook {
  bookId: string
  title: string
  author: string
  cover: string | null
  seconds: number
}

export interface StatsSummary {
  totalSeconds: number
  totalPages: number
  todaySeconds: number
  todayPages: number
  streak: number
  longestStreak: number
  activeDays: number
  monthSeconds: number
  booksTotal: number
  booksFinished: number
  booksReading: number
  annotations: number
  bookmarks: number
  days: DayStat[] // 最近 14 天（含今天）
  topBooks: TopBook[]
  hasActivity: boolean
}

export function computeStats(books: BookRow[], daily: DailyStat[], annotations: Annotation[], bookmarks: Bookmark[]): StatsSummary {
  const map = new Map(daily.map((d) => [d.date, d]))
  const secOf = (key: string) => map.get(key)?.seconds || 0
  const totalSeconds = daily.reduce((s, d) => s + d.seconds, 0)
  const totalPages = daily.reduce((s, d) => s + d.pages, 0)
  const today = todayKey()
  const todaySeconds = secOf(today)
  const todayPages = map.get(today)?.pages || 0

  // 连续天数：从今天（或昨天）往前数
  let streak = 0
  for (let i = 0; i < 3660; i++) {
    const key = dayOffsetKey(-i)
    if (secOf(key) > 0) streak++
    else if (i === 0) continue // 今天还没读，先看昨天
    else break
  }
  // 最长连续天数
  const active = Array.from(map.values())
    .filter((d) => d.seconds > 0)
    .map((d) => d.date)
    .sort()
  let longest = 0
  let run = 0
  let prev: string | null = null
  for (const k of active) {
    if (prev) {
      const [y1, m1, d1] = prev.split('-').map(Number)
      const [y2, m2, d2] = k.split('-').map(Number)
      const diff = Math.round((new Date(y2, m2 - 1, d2).getTime() - new Date(y1, m1 - 1, d1).getTime()) / 86400000)
      run = diff === 1 ? run + 1 : 1
    } else {
      run = 1
    }
    prev = k
    if (run > longest) longest = run
  }

  // 最近 14 天
  const days: DayStat[] = []
  for (let i = 13; i >= 0; i--) {
    const key = dayOffsetKey(-i)
    days.push({
      date: key,
      label: String(Number(key.slice(8))),
      seconds: secOf(key),
      pages: map.get(key)?.pages || 0,
      isToday: i === 0,
    })
  }

  const monthPrefix = today.slice(0, 7)
  const monthSeconds = daily.filter((d) => d.date.startsWith(monthPrefix)).reduce((s, d) => s + d.seconds, 0)

  const topBooks: TopBook[] = books
    .filter((b) => (b.readSeconds || 0) > 0)
    .sort((a, b) => b.readSeconds - a.readSeconds)
    .slice(0, 4)
    .map((b) => ({ bookId: b.id, title: b.title, author: b.author, cover: b.cover, seconds: b.readSeconds }))

  return {
    totalSeconds,
    totalPages,
    todaySeconds,
    todayPages,
    streak,
    longestStreak: Math.max(longest, streak),
    activeDays: active.length,
    monthSeconds,
    booksTotal: books.length,
    booksFinished: books.filter((b) => b.status === 'finished').length,
    booksReading: books.filter((b) => b.status === 'reading').length,
    annotations: annotations.length,
    bookmarks: bookmarks.length,
    days,
    topBooks,
    hasActivity: totalSeconds > 0 || annotations.length > 0 || bookmarks.length > 0,
  }
}
