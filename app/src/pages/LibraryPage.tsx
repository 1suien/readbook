// 书架：继续阅读、搜索与筛选、封面墙、导入
import { useMemo, useState } from 'react'
import { navigate, useDbData } from '../hooks'
import { getAllAnnotations, getAllBookmarks, getBooks, getDaily } from '../lib/db'
import { computeStats } from '../lib/stats'
import { ensureSeeded, useSeeding } from '../lib/seeds'
import { importFileList, pickFiles, type ImportFailure } from '../lib/pick'
import { toast } from '../lib/toast'
import { formatDate, formatDuration, greeting } from '../lib/util'
import { STATUS_LABEL, STATUS_OPTIONS, percentOf, progressSummary } from '../lib/labels'
import type { BookRow, ReadingStatus } from '../types'
import { Cover } from '../components/Cover'
import { Icon } from '../components/Icons'
import { Modal } from '../components/Modal'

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
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(null)
  const [failures, setFailures] = useState<ImportFailure[] | null>(null)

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

  const continueBook = useMemo(() => {
    const readables = books.filter((b) => b.hasContent)
    if (readables.length === 0) return null
    const sorted = [...readables].sort((a, b) => {
      const ap = a.lastOpenedAt || 0
      const bp = b.lastOpenedAt || 0
      if (ap !== bp) return bp - ap
      return b.addedAt - a.addedAt
    })
    return sorted[0]
  }, [books])

  const pendingCount = books.filter((b) => !b.hasContent).length

  async function handleImport() {
    if (progress) return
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
      <div className="page shelf-page">
        <ShelfSkeleton seeding />
      </div>
    )
  }
  if (books.length === 0 && seeding) {
    return (
      <div className="page shelf-page">
        <ShelfSkeleton seeding />
      </div>
    )
  }

  return (
    <div className="page shelf-page">
      <header className="shelf-head">
        <div className="shelf-top">
          <div className="shelf-brand">
            <span className="seal seal-sm" aria-hidden="true">
              读
            </span>
            <span className="shelf-brand-sub">读进去，记得住。</span>
          </div>
          <button
            type="button"
            className="import-btn"
            onClick={handleImport}
            aria-label="导入书籍"
            title="导入书籍"
            data-testid="import-button"
            disabled={Boolean(progress)}
          >
            <Icon name="plus" size={22} />
            <span className="import-btn-text">导入</span>
          </button>
        </div>
        <h1 className="shelf-hello">
          {greeting()}
          <span className="hello-dot">。</span>
        </h1>
        <p className="shelf-sub">
          <span>{formatDate(Date.now())}</span>
          <span className="sub-dot">·</span>
          <span>{todayLine}</span>
        </p>
        <div className="search-box">
          <Icon name="search" size={19} className="search-ico" />
          <input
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
      </header>

      {continueBook && !query && filter === 'all' ? (
        <section className="continue-wrap" aria-label="继续阅读">
          <button
            type="button"
            className="continue-card"
            onClick={() => navigate(`/read/${continueBook.id}`)}
            data-testid="continue-reading"
          >
            <div className="continue-text">
              <span className="continue-eyebrow">
                <Icon name="bookOpen" size={15} />
                {continueBook.progress && continueBook.progress.percent > 0 ? '继续阅读' : '从这本开始'}
              </span>
              <span className="continue-title">{continueBook.title}</span>
              <span className="continue-desc">
                {continueBook.progress?.chapterTitle
                  ? `${continueBook.progress.chapterTitle} · 已读 ${percentOf(continueBook)}%`
                  : `${continueBook.author || '佚名'} · ${progressSummary(continueBook)}`}
              </span>
              <span className="continue-cta">
                翻开书页
                <Icon name="arrowRight" size={17} />
              </span>
            </div>
            <div className="continue-cover" aria-hidden="true">
              <Cover title={continueBook.title} author={continueBook.author} cover={continueBook.cover} dense />
            </div>
            <span className="continue-glow" aria-hidden="true" />
            <span className="continue-progress" aria-hidden="true">
              <span style={{ width: `${Math.max(0, percentOf(continueBook))}%` }} />
            </span>
          </button>
        </section>
      ) : null}

      <section className="shelf-section" aria-label="我的书架">
        <div className="section-head">
          <h2 className="section-title">
            我的书架
            <span className="section-count">{filtered.length}</span>
          </h2>
          {pendingCount > 0 ? (
            <span className="section-hint">
              {pendingCount} 本等待重新导入
            </span>
          ) : null}
        </div>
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
  return (
    <button
      type="button"
      className={`book-card${pending ? ' book-pending' : ''}`}
      onClick={() => navigate(`/book/${book.id}`)}
      aria-label={`${book.title}${book.author ? `，${book.author}` : ''}`}
      data-testid="book-card"
    >
      <div className="book-cover-wrap">
        <Cover title={book.title} author={book.author} cover={book.cover} />
        {book.source === 'sample' && !pending ? <span className="book-flag">示例</span> : null}
        {pending ? <span className="book-flag book-flag-warn">待导入</span> : null}
        {book.status === 'finished' && book.hasContent ? (
          <span className="book-done">
            <Icon name="check" size={12} strokeWidth={2.2} />
            读完
          </span>
        ) : null}
        {reading ? (
          <span className="book-progress" aria-hidden="true">
            <span style={{ width: `${pct}%` }} />
          </span>
        ) : null}
      </div>
      <div className="book-meta">
        <span className="book-title">{book.title}</span>
        <span className="book-author">{book.author || '佚名'}</span>
        <span className={`book-sub${pending ? ' book-sub-warn' : ''}`}>
          {pending ? '等待重新导入' : book.status === 'finished' ? '已读完' : pct > 0 ? `已读 ${pct}%` : book.status === 'reading' ? '在读' : '想读'}
        </span>
      </div>
    </button>
  )
}

function ShelfSkeleton({ seeding }: { seeding?: boolean }) {
  return (
    <div className="shelf-skeleton">
      <div className="shelf-skeleton-head">
        <span className="seal seal-sm" aria-hidden="true">
          读
        </span>
        <span className="shelf-brand-sub">{seeding ? '正在把示例书摆上书架…' : '正在翻开书页…'}</span>
      </div>
      <div className="sk-line sk-title" />
      <div className="sk-line sk-sub" />
      <div className="sk-search" />
      <div className="book-grid">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="sk-book">
            <div className="sk-cover" />
            <div className="sk-line sk-bt" />
            <div className="sk-line sk-ba" />
          </div>
        ))}
      </div>
    </div>
  )
}
