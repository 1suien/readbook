// 书架首页：文字标签（书架/笔记/伴读）+ 图标工具栏 + 纯封面墙
import { useEffect, useMemo, useRef, useState } from 'react'
import { navigate, useDbData } from '../hooks'
import { getAllAnnotations, getAllBookmarks, getBooks, getDaily } from '../lib/db'
import { computeStats } from '../lib/stats'
import { ensureSeeded, useSeeding } from '../lib/seeds'
import { importFileList, pickFiles, type ImportFailure } from '../lib/pick'
import { toast } from '../lib/toast'
import { formatDate, formatDuration } from '../lib/util'
import { STATUS_LABEL, percentOf } from '../lib/labels'
import type { BookRow } from '../types'
import { Cover } from '../components/Cover'
import { Icon } from '../components/Icons'
import { Modal } from '../components/Modal'
import { HomeTabs } from '../components/HomeTabs'

/** 首页固定按最近阅读展示：在读优先，其余按加入时间倒序 */
function sortRecent(books: BookRow[]): BookRow[] {
  return [...books].sort(
    (a, b) => Number(a.hasContent) - Number(b.hasContent) || (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0) || b.addedAt - a.addedAt,
  )
}

interface ImportProgressState {
  done: number
  total: number
  name: string
  detail?: { phase: 'text'; page: number; pages: number } | null
}

export function LibraryPage() {
  const seeding = useSeeding()
  const { data, loading } = useDbData(async () => {
    const [books, daily, annotations, bookmarks] = await Promise.all([getBooks(), getDaily(), getAllAnnotations(), getAllBookmarks()])
    return { books, daily, annotations, bookmarks }
  }, [])
  const [query, setQuery] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [progress, setProgress] = useState<ImportProgressState | null>(null)
  const [failures, setFailures] = useState<ImportFailure[] | null>(null)
  const [diag, setDiag] = useState<string | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  const books = data?.books || []
  const stats = useMemo(
    () => (data ? computeStats(data.books, data.daily, data.annotations, data.bookmarks) : null),
    [data],
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = books
    if (q) {
      list = list.filter((b) => {
        const hay = `${b.title} ${b.author} ${(b.tags || []).join(' ')} ${b.description || ''}`.toLowerCase()
        return hay.includes(q)
      })
    }
    return sortRecent(list)
  }, [books, query])

  const pendingCount = books.filter((b) => !b.hasContent).length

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
    setProgress({ done: 0, total: files.length, name: files[0].name, detail: null })
    let result
    try {
      result = await importFileList(files, (index, total, name, detail) => {
        setProgress({ done: index, total, name, detail: detail || null })
      })
    } finally {
      setProgress(null)
    }
    // 导入完成后清空搜索，避免新书被当前搜索条件隐藏
    setQuery('')
    setShowSearch(false)
    if (result.failed.length > 0) {
      setFailures(result.failed)
      if (result.ok.length > 0) {
        const n = result.ok.length
        toast(`已导入 ${n} 本，有 ${result.failed.length} 个文件没成功`, 'info')
      }
    } else if (result.ok.length > 0) {
      const single = result.ok.length === 1 ? result.ok[0] : null
      if (single) {
        if (single.reattached) toast(`《${single.book.title}》已接回笔记与进度`, 'ok')
        else if (!single.created) toast(`《${single.book.title}》已经在书架上了，笔记与进度都还在`, 'ok')
        else toast(`已把《${single.book.title}》放上书架`, 'ok')
      } else {
        const added = result.ok.filter((o) => o.created).length
        const reattached = result.ok.filter((o) => o.reattached).length
        const kept = result.ok.length - added - reattached
        const parts: string[] = []
        if (added > 0) parts.push(`已把 ${added} 本书放上书架`)
        if (reattached > 0) parts.push(`接回 ${reattached} 本`)
        if (kept > 0) parts.push(`${kept} 本已在书架`)
        toast(parts.join('，'), 'ok')
      }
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
    <div className={`page shelf-page home-page${showSearch ? ' drawers-open' : ''}`}>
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
                      data-testid="home-diag"
                      onClick={() => {
                        setMoreOpen(false)
                        setDiag(buildLayoutDiagnostics())
                      }}
                    >
                      <Icon name="info" size={16} />
                      布局诊断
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

      </header>

      <section className="shelf-section cover-wall" aria-label="我的书架">
        {visible.length === 0 ? (
          <div className="empty-card">
            <div className="empty-seal" aria-hidden="true">
              读
            </div>
            {query ? (
              <>
                <h3>没有找到「{query}」</h3>
                <p>换个词试试，或者清空搜索看看全部书。</p>
                <button type="button" className="btn btn-ghost" onClick={() => setQuery('')}>
                  清空搜索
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
            {visible.map((b) => (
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
            {progress.detail && progress.detail.pages > 1 ? (
              <>
                <strong>正在整理正文…</strong>
                <span className="import-file">{progress.name || '…'}</span>
                <span className="import-count" data-testid="import-page-progress">
                  第 {Math.min(progress.detail.pages, progress.detail.page)} / {progress.detail.pages} 页
                </span>
              </>
            ) : (
              <>
                <strong>正在把书放上书架…</strong>
                <span className="import-file">{progress.name || '…'}</span>
                <span className="import-count">
                  {Math.min(progress.total, progress.done + 1)} / {progress.total}
                </span>
              </>
            )}
          </div>
        </div>
      ) : null}

      {diag !== null ? (
        <Modal
          title="布局诊断"
          subtitle="如果首页仍然看不到书，把下面这段信息复制发给开发者"
          onClose={() => setDiag(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setDiag(null)}>
                关闭
              </button>
              <button
                type="button"
                className="btn btn-primary"
                data-testid="diag-copy"
                onClick={async () => {
                  const ok = await copyText(diag)
                  toast(ok ? '诊断信息已复制' : '复制失败，请长按文本手动复制', ok ? 'ok' : 'error')
                }}
              >
                复制诊断信息
              </button>
            </>
          }
        >
          <textarea className="code-area diag-text" readOnly value={diag} data-testid="diag-text" rows={12} aria-label="布局诊断信息" />
        </Modal>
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

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 继续走兜底 */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

/** 首页布局诊断：出问题时让用户复制这段信息，方便远程判断内核支持与卡片尺寸 */
function buildLayoutDiagnostics(): string {
  const rect = (sel: string) => {
    const el = document.querySelector(sel) as HTMLElement | null
    if (!el) return 'null'
    const r = el.getBoundingClientRect()
    return `${Math.round(r.width)}x${Math.round(r.height)}@(${Math.round(r.x)},${Math.round(r.y)})`
  }
  const cs = (sel: string, prop: string) => {
    const el = document.querySelector(sel) as HTMLElement | null
    if (!el) return '-'
    return getComputedStyle(el).getPropertyValue(prop) || '-'
  }
  const supports = (p: string, v: string) => {
    try {
      return String(CSS.supports(p, v))
    } catch {
      return 'n/a'
    }
  }
  return [
    'readbook 布局诊断',
    `时间: ${new Date().toISOString()}`,
    `viewport: ${window.innerWidth}x${window.innerHeight} dpr=${window.devicePixelRatio}`,
    `UA: ${navigator.userAgent}`,
    `CSS: grid=${supports('display', 'grid')} gap=${supports('gap', '1px')} aspect-ratio=${supports('aspect-ratio', '1/1')} inset=${supports('inset', '0')} dvh=${supports('height', '100dvh')} clamp=${supports('width', 'clamp(1px,2px,3px)')}`,
    `books=${document.querySelectorAll('.book-card').length} pending=${document.querySelectorAll('.book-pending').length}`,
    `rect page=${rect('.page')} head=${rect('.home-head')} wall=${rect('.cover-wall')} grid=${rect('.book-grid')} foot=${rect('.shelf-foot')}`,
    `rect card=${rect('.book-card')} wrap=${rect('.book-cover-wrap')} cover=${rect('.cover')} img=${rect('.cover img')}`,
    `grid: display=${cs('.book-grid', 'display')} cols=${cs('.book-grid', 'grid-template-columns')} gap=${cs('.book-grid', 'gap')} justify-items=${cs('.book-grid', 'justify-items')}`,
    `card: width=${cs('.book-card', 'width')} justify-self=${cs('.book-card', 'justify-self')} display=${cs('.book-card', 'display')}`,
    `wrap: width=${cs('.book-cover-wrap', 'width')} display=${cs('.book-cover-wrap', 'display')}`,
    `cover: width=${cs('.cover', 'width')} height=${cs('.cover', 'height')} padding-top=${cs('.cover', 'padding-top')} display=${cs('.cover', 'display')}`,
  ].join('\n')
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
