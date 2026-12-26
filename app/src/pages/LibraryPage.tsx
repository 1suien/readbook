// 书架首页：文字标签（书架/笔记/伴读）+ 图标工具栏 + 纯封面墙
import { useEffect, useMemo, useRef, useState } from 'react'
import { navigate, useDbData } from '../hooks'
import { getAllAnnotations, getAllBookmarks, getBooks, getDaily } from '../lib/db'
import { computeStats } from '../lib/stats'
import { ensureSeeded, useSeeding } from '../lib/seeds'
import { importFileList, pickFiles, type ImportFailure } from '../lib/pick'
import { toast } from '../lib/toast'
import { formatDate, formatDuration } from '../lib/util'
import { STATUS_LABEL, STATUS_OPTIONS, percentOf } from '../lib/labels'
import type { BookRow, ReadingStatus } from '../types'
import { Cover } from '../components/Cover'
import { Icon } from '../components/Icons'
import { Modal } from '../components/Modal'
import { HomeTabs } from '../components/HomeTabs'

type Filter = 'all' | ReadingStatus
type SortKey = 'recent' | 'added' | 'title' | 'time'

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'recent', label: '最近阅读' },
  { value: 'added', label: '最近添加' },
  { value: 'title', label: '按书名' },
  { value: 'time', label: '按阅读时长' },
]

function sortBooks(books: BookRow[], sort: SortKey): BookRow[] {
  const arr = [...books]
  const byPending = (a: BookRow, b: BookRow) => Number(a.hasContent) - Number(b.hasContent)
  arr.sort((a, b) => {
    const pend = byPending(b, a)
    if (pend !== 0) return pend
    switch (sort) {
      case 'added':
        return b.addedAt - a.addedAt
      case 'title':
        return a.title.localeCompare(b.title, 'zh-Hans-CN')
      case 'time':
        return (b.readSeconds || 0) - (a.readSeconds || 0)
      default:
        return (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0) || b.addedAt - a.addedAt
    }
  })
  return arr
}

export function LibraryPage() {
  const seeding = useSeeding()
  const { data, loading } = useDbData(async () => {
    const [books, daily, annotations, bookmarks] = await Promise.all([getBooks(), getDaily(), getAllAnnotations(), getAllBookmarks()])
    return { books, daily, annotations, bookmarks }
  }, [])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<SortKey>('recent')
  const [showSearch, setShowSearch] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(null)
  const [failures, setFailures] = useState<ImportFailure[] | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const books = data?.books || []
  const stats = useMemo(
    () => (data ? computeStats(data.books, data.daily, data.annotations, data.bookmarks) : null),
    [data],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = books
    if (filter !== 'all') list = list.filter((b) => b.status === filter)
    if (q) {
      list = list.filter((b) => {
        const hay = `${b.title} ${b.author} ${(b.tags || []).join(' ')} ${b.description || ''}`.toLowerCase()
        return hay.includes(q)
      })
    }
    return sortBooks(list, sort)
  }, [books, filter, query, sort])

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: books.length, want: 0, reading: 0, finished: 0 }
    for (const b of books) c[b.status] = (c[b.status] || 0) + 1
    return c
  }, [books])

  const pendingCount = books.filter((b) => !b.hasContent).length
  const filterActive = filter !== 'all' || sort !== 'recent'

  useEffect(() => {
    if (showSearch) {
      const t = window.setTimeout(() => searchInputRef.current?.focus(), 60)
      return () => window.clearTimeout(t)
    }
    return undefined
  }, [showSearch])

  async function handleImport() {
    if (progress) return
    setMoreOpen(false)
    const files = await pickFiles({ multiple: true })
    if (files.length === 0) return
    setProgress({ done: 0, total: files.length, name: files[0].name })
    const result = await importFileList(files, (index, total, name) => {
      setProgress({ done: index, total, name })
    })
    setProgress(null)
    if (result.failed.length > 0) {
      setFailures(result.failed)
      if (result.ok.length > 0) {
        const n = result.ok.length
        toast(`已导入 ${n} 本，有 ${result.failed.length} 个文件没成功`, 'info')
      }
    } else if (result.ok.length > 0) {
      const single = result.ok.length === 1 ? result.ok[0] : null
      if (single && single.reattached) toast(`《${single.book.title}》已接回笔记与进度`, 'ok')
      else if (result.ok.every((o) => o.reattached)) toast(`已接回 ${result.ok.length} 本书的笔记与进度`, 'ok')
      else toast(`已把 ${result.ok.length} 本书放上书架`, 'ok')
    }
  }

  async function handleSeed() {
    setMoreOpen(false)
    const res = await ensureSeeded(true)
    if (res.imported > 0) toast(`已放回 ${res.imported} 本示例书`, 'ok')
    else if (res.failed.length > 0) toast('示例书加载失败，请稍后再试', 'error')
    else toast('示例书都在书架上', 'info')
  }

  const todayLine =
    stats && stats.todaySeconds > 0
      ? `今天读了 ${formatDuration(stats.todaySeconds)}${stats.streak > 0 ? ` · 连续 ${stats.streak} 天` : ''}`
      : stats && stats.streak > 0
        ? `连续阅读 ${stats.streak} 天`
        : '读进去，记得住。'

  if (loading && !data) {
    return (
      <div className="page shelf-page home-page">
        <ShelfSkeleton seeding />
      </div>
    )
  }
  if (books.length === 0 && seeding) {
    return (
      <div className="page shelf-page home-page">
        <ShelfSkeleton seeding />
      </div>
    )
  }

  return (
    <div className={`page shelf-page home-page${showSearch || showFilters ? ' drawers-open' : ''}`}>
      <header className="home-head">
        <div className="home-bar">
          <HomeTabs active="shelf" />
          <div className="home-actions" role="toolbar" aria-label="书架工具">
            <button
              type="button"
              className={`home-act${showSearch ? ' is-on' : ''}`}
              aria-label="搜索书架"
              aria-expanded={showSearch}
              title="搜索"
              data-testid="home-search"
              onClick={() => {
                setShowFilters(false)
                setShowSearch((v) => {
                  if (v) setQuery('')
                  return !v
                })
              }}
            >
              <Icon name="search" size={20} />
            </button>
            <button
              type="button"
              className="home-act home-act-import"
              aria-label="导入书籍"
              title="导入书籍"
              data-testid="import-button"
              onClick={handleImport}
              disabled={Boolean(progress)}
            >
              <Icon name="plus" size={22} />
            </button>
            <button
              type="button"
              className={`home-act${showFilters || filterActive ? ' is-on' : ''}`}
              aria-label="筛选与排序"
              aria-expanded={showFilters}
              title="筛选与排序"
              data-testid="home-filter"
              onClick={() => {
                setShowSearch(false)
                setShowFilters((v) => !v)
              }}
            >
              <Icon name="filter" size={19} />
              {filterActive && !showFilters ? <span className="home-act-dot" aria-hidden="true" /> : null}
            </button>
            <button
              type="button"
              className="home-act"
              aria-label="阅读统计"
              title="阅读统计"
              data-testid="home-stats"
              onClick={() => navigate('/stats')}
            >
              <Icon name="stats" size={20} />
            </button>
            <button
              type="button"
              className="home-act"
              aria-label="设置"
              title="设置"
              data-testid="home-settings"
              onClick={() => navigate('/settings')}
            >
              <Icon name="gear" size={20} />
            </button>
            <div className="home-more-wrap">
              <button
                type="button"
                className={`home-act${moreOpen ? ' is-on' : ''}`}
                aria-label="更多"
                aria-haspopup="menu"
                aria-expanded={moreOpen}
                title="更多"
                data-testid="home-more"
                onClick={() => setMoreOpen((v) => !v)}
              >
                <Icon name="more" size={20} />
              </button>
              {moreOpen ? (
                <>
                  <div className="home-more-backdrop" onClick={() => setMoreOpen(false)} aria-hidden="true" />
                  <div className="home-more" role="menu" aria-label="更多操作">
                    <button
                      type="button"
                      role="menuitem"
                      className="home-more-item"
                      onClick={() => {
                        setMoreOpen(false)
                        navigate('/settings')
                      }}
                    >
                      <Icon name="download" size={16} />
                      备份与恢复
                    </button>
                    <button type="button" role="menuitem" className="home-more-item" onClick={() => void handleSeed()}>
                      <Icon name="refresh" size={16} />
                      放回示例书
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="home-more-item"
                      onClick={() => {
                        setMoreOpen(false)
                        navigate('/settings')
                      }}
                    >
                      <Icon name="info" size={16} />
                      关于 readbook
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>

        {showSearch ? (
          <div className="home-drawer home-search-row">
            <div className="search-box">
              <Icon name="search" size={19} className="search-ico" />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索书名、作者或标签"
                aria-label="搜索书架"
                data-testid="shelf-search"
              />
              {query ? (
                <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="清除搜索">
                  <Icon name="close" size={16} />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {showFilters ? (
          <div className="home-drawer home-filter-row">
            <div className="shelf-filters">
              <div className="chips" role="tablist" aria-label="按阅读状态筛选">
                {(['all', ...STATUS_OPTIONS] as Filter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    role="tab"
                    aria-selected={filter === f}
                    className={`chip${filter === f ? ' chip-active' : ''}`}
                    onClick={() => setFilter(f)}
                  >
                    {f === 'all' ? '全部' : STATUS_LABEL[f]}
                    <span className="chip-count">{counts[f]}</span>
                  </button>
                ))}
              </div>
              <label className="sort-select">
                <span className="sr-only">排序方式</span>
                <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="排序方式">
                  {SORTS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <Icon name="chevronRight" size={14} className="sort-chev" />
              </label>
            </div>
          </div>
        ) : null}
      </header>

      <section className="shelf-section cover-wall" aria-label="我的书架">
        {filtered.length === 0 ? (
          <div className="empty-card">
            <div className="empty-seal" aria-hidden="true">
              读
            </div>
            {query || filter !== 'all' ? (
              <>
                <h3>{query ? `没有找到「${query}」` : `还没有${STATUS_LABEL[filter as ReadingStatus]}的书`}</h3>
                <p>换个词试试，或者把筛选切回「全部」。</p>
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
                <h3>书架还空着</h3>
                <p>点右上角的 ＋ 导入一本书，或者先把几本示例书放上来。</p>
                <div className="empty-actions">
                  <button type="button" className="btn btn-primary" onClick={handleImport}>
                    <Icon name="plus" size={17} />
                    导入书籍
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={handleSeed} disabled={seeding}>
                    {seeding ? '正在放回…' : '放回示例书'}
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="book-grid">
            {filtered.map((b) => (
              <BookCard key={b.id} book={b} />
            ))}
          </div>
        )}
      </section>

      <p className="shelf-foot">
        <span>{formatDate(Date.now())}</span>
        <span className="sub-dot">·</span>
        <span>{todayLine}</span>
        {pendingCount > 0 ? (
          <>
            <span className="sub-dot">·</span>
            <span>{pendingCount} 本等待重新导入</span>
          </>
        ) : null}
      </p>

      {progress ? (
        <div className="import-overlay" role="status" aria-live="assertive">
          <div className="import-card">
            <span className="spinner" aria-hidden="true" />
            <strong>正在把书放上书架…</strong>
            <span className="import-file">{progress.name || '…'}</span>
            <span className="import-count">
              {Math.min(progress.total, progress.done + 1)} / {progress.total}
            </span>
          </div>
        </div>
      ) : null}

      {failures ? (
        <Modal
          title={`有 ${failures.length} 个文件没能导入`}
          onClose={() => setFailures(null)}
          footer={
            <button type="button" className="btn btn-primary" onClick={() => setFailures(null)}>
              知道了
            </button>
          }
        >
          <ul className="fail-list">
            {failures.map((f, i) => {
              const prefix = `「${f.name}」`
              const message = f.message.startsWith(prefix) ? f.message.slice(prefix.length).replace(/^[：:]\s*/, '') : f.message
              return (
                <li key={i}>
                  <strong>{f.name}</strong>
                  <span>{message}</span>
                </li>
              )
            })}
          </ul>
          <p className="modal-tip">没有导入成功的文件不会影响书架上的其他书；换一个文件或格式再试试。</p>
        </Modal>
      ) : null}
    </div>
  )
}

function BookCard({ book }: { book: BookRow }) {
  const pending = !book.hasContent
  const pct = percentOf(book)
  const reading = book.hasContent && pct > 0 && pct < 100
  const tags = book.tags || []
  return (
    <button
      type="button"
      className={`book-card${pending ? ' book-pending' : ''}`}
      onClick={() => navigate(`/book/${book.id}`)}
      aria-label={`${book.title}${book.author ? `，${book.author}` : ''}`}
      title={`${book.title}${book.author ? ` · ${book.author}` : ''}`}
      data-testid="book-card"
    >
      <div className="book-cover-wrap">
        <Cover title={book.title} author={book.author} cover={book.cover} />
        {pending ? <span className="book-flag book-flag-warn">待导入</span> : null}
        {reading ? (
          <span className="book-progress" aria-hidden="true">
            <span style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} />
          </span>
        ) : null}
      </div>
      <span className="sr-only">
        <span>{book.title}</span>
        <span>{book.author || '佚名'}</span>
        <span>{STATUS_LABEL[book.status]}</span>
        {tags.map((t) => (
          <span key={t}>{t}</span>
        ))}
        {reading ? <span>已读 {pct}%</span> : null}
      </span>
    </button>
  )
}

function ShelfSkeleton({ seeding }: { seeding?: boolean }) {
  return (
    <div className="shelf-skeleton" aria-label={seeding ? '正在准备示例书' : '正在加载书架'} role="status">
      <div className="shelf-skeleton-head">
        <span className="sk-line sk-title" />
        <span className="sk-line sk-sub" />
      </div>
      <div className="sk-search" />
      <div className="book-grid">
        {Array.from({ length: 6 }).map((_, i) => (
          <div className="sk-book" key={i}>
            <div className="sk-cover" />
          </div>
        ))}
      </div>
    </div>
  )
}
