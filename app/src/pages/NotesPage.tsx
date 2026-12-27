// 笔记：所有书里的划线、批注与书签，点一条回到原文
import { useMemo, useState } from 'react'
import { navigate, useDbData } from '../hooks'
import { getAllAnnotations, getAllBookmarks, getBooks, getContent } from '../lib/db'
import { formatDate } from '../lib/util'
import { HL_LABEL } from '../lib/labels'
import type { Annotation, Bookmark, BookRow } from '../types'
import { Cover } from '../components/Cover'
import { Icon } from '../components/Icons'
import { PageTopBar } from '../components/PageTopBar'

type NoteFilter = 'all' | 'highlights' | 'notes' | 'bookmarks'

const FILTERS: { value: NoteFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'highlights', label: '划线' },
  { value: 'notes', label: '笔记' },
  { value: 'bookmarks', label: '书签' },
]

type Item =
  | { kind: 'ann'; at: number; data: Annotation }
  | { kind: 'bm'; at: number; data: Bookmark }

interface Group {
  book: BookRow
  items: Item[]
  latest: number
}

function isPaged(book: BookRow): boolean {
  return book.format === 'pdf' || book.format === 'cbz'
}

function jumpUrl(book: BookRow, item: Item): string {
  if (item.kind === 'bm') {
    const bm = item.data
    if (isPaged(book)) return `/read/${book.id}?page=${bm.offset}`
    return `/read/${book.id}?c=${encodeURIComponent(bm.chapterId)}&at=${bm.offset}`
  }
  const a = item.data
  if (isPaged(book)) {
    const m = /^p(\d+)$/.exec(a.chapterId || '')
    return `/read/${book.id}?page=${m ? Math.max(0, Number(m[1]) - 1) : 0}`
  }
  return `/read/${book.id}?c=${encodeURIComponent(a.chapterId)}&at=${a.start}`
}

export function NotesPage() {
  const { data } = useDbData(async () => {
    const [books, annotations, bookmarks] = await Promise.all([getBooks(), getAllAnnotations(), getAllBookmarks()])
    const titles: Record<string, string> = {}
    const bookIds = new Set(annotations.map((a) => a.bookId))
    for (const book of books) {
      if (!book.hasContent || !bookIds.has(book.id) || isPaged(book)) continue
      try {
        const content = await getContent(book.id)
        if (content && content.kind === 'flow') {
          for (const ch of content.chapters) titles[`${book.id}:${ch.id}`] = ch.title
        }
      } catch {
        /* 正文缺失时退回通用章名 */
      }
    }
    return { books, annotations, bookmarks, titles }
  }, [])
  const [filter, setFilter] = useState<NoteFilter>('all')
  const [query, setQuery] = useState('')

  const books = data?.books || []
  const annotations = data?.annotations || []
  const bookmarks = data?.bookmarks || []
  const titles = data?.titles || {}

  const counts = useMemo(() => {
    const notes = annotations.filter((a) => a.note.trim().length > 0).length
    const highlights = annotations.length - notes
    return { all: annotations.length + bookmarks.length, highlights, notes, bookmarks: bookmarks.length }
  }, [annotations, bookmarks])

  const groups = useMemo<Group[]>(() => {
    const q = query.trim().toLowerCase()
    const byBook = new Map<string, Item[]>()
    const push = (bookId: string, item: Item) => {
      const list = byBook.get(bookId)
      if (list) list.push(item)
      else byBook.set(bookId, [item])
    }
    if (filter === 'all' || filter === 'highlights' || filter === 'notes') {
      for (const a of annotations) {
        if (filter === 'highlights' && a.note.trim().length > 0) continue
        if (filter === 'notes' && a.note.trim().length === 0) continue
        if (q && !`${a.text} ${a.note}`.toLowerCase().includes(q)) continue
        push(a.bookId, { kind: 'ann', at: a.updatedAt || a.createdAt, data: a })
      }
    }
    if (filter === 'all' || filter === 'bookmarks') {
      for (const bm of bookmarks) {
        if (q && !`${bm.excerpt} ${bm.label} ${bm.chapterTitle}`.toLowerCase().includes(q)) continue
        push(bm.bookId, { kind: 'bm', at: bm.createdAt, data: bm })
      }
    }
    const out: Group[] = []
    for (const book of books) {
      const items = byBook.get(book.id)
      if (!items || items.length === 0) continue
      items.sort((a, b) => b.at - a.at)
      out.push({ book, items, latest: items[0].at })
    }
    out.sort((a, b) => b.latest - a.latest)
    return out
  }, [books, annotations, bookmarks, filter, query])

  const totalShown = groups.reduce((n, g) => n + g.items.length, 0)

  return (
    <div className="page notes-page">
      <PageTopBar active="notes" />
      <header className="notes-head">
        <div className="notes-top">
          <p className="eyebrow">笔记</p>
          <span className="notes-total">共 {counts.all} 条痕迹</span>
        </div>
        <h1 className="page-title">划过的线，写下的字</h1>
        <p className="page-sub">所有书里的划线、批注与书签都在这里；点一条，就回到书里的那一页。</p>
        <div className="search-box notes-search">
          <Icon name="search" size={19} className="search-ico" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索划线、笔记或书名"
            aria-label="搜索笔记"
            data-testid="notes-search"
          />
          {query ? (
            <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="清除搜索">
              <Icon name="close" size={16} />
            </button>
          ) : null}
        </div>
        <div className="chips notes-filters" role="tablist" aria-label="按类型筛选">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="tab"
              aria-selected={filter === f.value}
              className={`chip${filter === f.value ? ' chip-active' : ''}`}
              onClick={() => setFilter(f.value)}
              data-testid={`notes-filter-${f.value}`}
            >
              {f.label}
              <span className="chip-count">{counts[f.value]}</span>
            </button>
          ))}
        </div>
      </header>

      {groups.length === 0 ? (
        <div className="empty-card">
          <div className="empty-seal" aria-hidden="true">
            记
          </div>
          {query || filter !== 'all' ? (
            <>
              <h3>这里还没有符合条件的痕迹</h3>
              <p>换个词，或者把筛选切回「全部」。</p>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setQuery('')
                  setFilter('all')
                }}
              >
                查看全部
              </button>
            </>
          ) : (
            <>
              <h3>还没有划线与笔记</h3>
              <p>翻开一本书，长按或拖选一段文字，就能留下第一笔；在阅读器里也可以随手加书签。</p>
              <div className="empty-actions">
                <button type="button" className="btn btn-primary" onClick={() => navigate('/shelf')}>
                  去书架挑一本
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          {query || filter !== 'all' ? <p className="notes-result">找到 {totalShown} 条</p> : null}
          <div className="notes-groups">
            {groups.map((g) => (
              <section className="notes-book" key={g.book.id} aria-label={`《${g.book.title}》的痕迹`}>
                <button
                  type="button"
                  className="notes-book-head"
                  onClick={() => navigate(`/read/${g.book.id}`)}
                  title={`打开《${g.book.title}》`}
                >
                  <span className="notes-book-cover" aria-hidden="true">
                    <Cover title={g.book.title} author={g.book.author} cover={g.book.cover} dense />
                  </span>
                  <span className="notes-book-meta">
                    <strong>{g.book.title}</strong>
                    <span>
                      {g.book.author || '佚名'} · {g.items.length} 条
                    </span>
                  </span>
                  <Icon name="chevronRight" size={16} className="notes-book-go" />
                </button>
                <div className="notes-list">
                  {g.items.map((item) => (
                    <NoteCard key={item.data.id} book={g.book} item={item} titles={titles} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function NoteCard({ book, item, titles }: { book: BookRow; item: Item; titles: Record<string, string> }) {
  const url = jumpUrl(book, item)
  if (item.kind === 'bm') {
    const bm = item.data
    return (
      <button
        type="button"
        className="note-card note-card-bm"
        onClick={() => navigate(url)}
        data-testid="note-item"
        title="回到书签所在页"
      >
        <span className="note-bar note-bar-bm" aria-hidden="true">
          <Icon name="bookmark" size={13} />
        </span>
        <span className="note-card-body">
          <span className="note-card-quote">{bm.excerpt || '这一页没有留下摘录'}</span>
          <span className="note-card-meta">
            {bm.label || bm.chapterTitle || '书签'} · {formatDate(bm.createdAt)}
          </span>
        </span>
        <Icon name="chevronRight" size={15} className="note-card-go" />
      </button>
    )
  }
  const a = item.data
  const chapterTitle = titles[`${book.id}:${a.chapterId}`] || (a.chapterId.startsWith('p') ? `第 ${a.chapterId.slice(1)} 页` : '')
  return (
    <button
      type="button"
      className="note-card"
      onClick={() => navigate(url)}
      data-testid="note-item"
      title="回到划线所在段落"
    >
      <span className={`note-bar hl-bg-${a.color}`} aria-hidden="true" />
      <span className="note-card-body">
        <span className="note-card-quote">{a.text}</span>
        {a.note.trim() ? (
          <span className="note-card-note">
            <Icon name="note" size={14} />
            <span>{a.note}</span>
          </span>
        ) : null}
        <span className="note-card-meta">
          {[chapterTitle, HL_LABEL[a.color], formatDate(a.updatedAt || a.createdAt)].filter(Boolean).join(' · ')}
        </span>
      </span>
      <Icon name="chevronRight" size={15} className="note-card-go" />
    </button>
  )
}
