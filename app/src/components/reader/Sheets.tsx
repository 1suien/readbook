// 阅读器底部抽屉：目录 / 页码 / 全文搜索 / 阅读设置 / 批注与书签
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useEscape } from '../../hooks'
import { findInChapters } from '../../lib/memory'
import { FLIP_OPTIONS, FONT_OPTIONS, HL_LABEL, MARGIN_OPTIONS, THEME_OPTIONS } from '../../lib/labels'
import type { Annotation, Bookmark, Chapter, HlColor, ReaderPrefs } from '../../types'
import { Icon } from '../Icons'

export function Sheet({
  title,
  subtitle,
  onClose,
  children,
  className,
}: {
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  className?: string
}) {
  useEscape(true, onClose)
  return createPortal(
    <div
      className="sheet-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section className={`sheet${className ? ' ' + className : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="sheet-head">
          <div className="sheet-head-text">
            <h3 className="sheet-title">{title}</h3>
            {subtitle ? <p className="sheet-sub">{subtitle}</p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <Icon name="close" size={20} />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
      </section>
    </div>,
    document.body,
  )
}

function highlightSnippet(text: string, query: string): ReactNode {
  const q = query.trim()
  if (!q) return text
  const idx = text.toLowerCase().indexOf(q.toLowerCase())
  if (idx < 0) return text
  return (
    <>
      {text.slice(0, idx)}
      <mark>{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  )
}

// ---------------- 目录（重排书：章节） ----------------

export function TocSheet({
  chapters,
  currentChapterId,
  onSelect,
  onClose,
}: {
  chapters: Chapter[]
  currentChapterId?: string
  onSelect: (index: number) => void
  onClose: () => void
}) {
  return (
    <Sheet title="目录" subtitle={`共 ${chapters.length} 章`} onClose={onClose} className="sheet-tall">
      <ol className="toc-list">
        {chapters.map((ch, i) => {
          const current = ch.id === currentChapterId
          return (
            <li key={ch.id}>
              <button
                type="button"
                className={`toc-item${current ? ' is-current' : ''}`}
                onClick={() => onSelect(i)}
                aria-current={current ? 'true' : undefined}
              >
                <span className="toc-num">{String(i + 1).padStart(2, '0')}</span>
                <span className="toc-name">{ch.title}</span>
                {current ? <span className="toc-now">在读</span> : null}
              </button>
            </li>
          )
        })}
      </ol>
    </Sheet>
  )
}

// ---------------- 页码（PDF / CBZ） ----------------

export function PageGridSheet({
  pageCount,
  current,
  onSelect,
  onClose,
  title = '页码',
}: {
  pageCount: number
  current: number
  onSelect: (pageIndex: number) => void
  onClose: () => void
  title?: string
}) {
  return (
    <Sheet title={title} subtitle={`共 ${pageCount} 页`} onClose={onClose} className="sheet-tall">
      <div className="page-grid">
        {Array.from({ length: pageCount }, (_, i) => (
          <button
            key={i}
            type="button"
            className={`page-cell${i === current ? ' is-current' : ''}`}
            onClick={() => onSelect(i)}
          >
            {i + 1}
          </button>
        ))}
      </div>
    </Sheet>
  )
}

// ---------------- 全文搜索（重排书） ----------------

export function FlowSearchSheet({
  chapters,
  onJump,
  onClose,
}: {
  chapters: Chapter[]
  onJump: (chapterIndex: number, offset: number) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const results = useMemo(() => findInChapters(chapters, query, 80), [chapters, query])
  const q = query.trim()
  return (
    <Sheet title="全文搜索" subtitle={q ? `找到 ${results.length} 处` : '在当前书中查找'} onClose={onClose} className="sheet-tall">
      <div className="sheet-search">
        <Icon name="search" size={18} />
        <input
          className="sheet-search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="输入关键词，在当前书中查找"
          aria-label="搜索书中文字"
          autoFocus
        />
        {query ? (
          <button type="button" className="icon-btn icon-btn-sm" onClick={() => setQuery('')} aria-label="清空搜索">
            <Icon name="close" size={16} />
          </button>
        ) : null}
      </div>
      {!q ? (
        <p className="sheet-empty">输入关键词开始搜索。搜到的每一处都会带上章节名，点击就能跳过去。</p>
      ) : results.length === 0 ? (
        <p className="sheet-empty">没有找到“{q}”。</p>
      ) : (
        <ul className="search-list">
          {results.map((m, i) => (
            <li key={`${m.chapterId}-${m.offset}-${i}`}>
              <button
                type="button"
                className="search-item"
                onClick={() => onJump(m.chapterIndex, m.offset)}
              >
                <span className="search-chapter">{chapters[m.chapterIndex]?.title || '正文'}</span>
                <span className="search-snippet">{highlightSnippet(m.snippet, q)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

// ---------------- 全文搜索（PDF 页文本） ----------------

export interface PdfSearchHit {
  page: number
  snippet: string
}

export function searchPdfPages(textPages: string[], query: string, limit = 80): PdfSearchHit[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const out: PdfSearchHit[] = []
  for (let i = 0; i < textPages.length && out.length < limit; i++) {
    const text = (textPages[i] || '').replace(/\s+/g, ' ')
    const lower = text.toLowerCase()
    let from = 0
    while (out.length < limit) {
      const idx = lower.indexOf(q, from)
      if (idx < 0) break
      const start = Math.max(0, idx - 22)
      const end = Math.min(text.length, idx + q.length + 28)
      out.push({
        page: i,
        snippet: `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`,
      })
      from = idx + Math.max(1, q.length)
    }
  }
  return out
}

export function PdfSearchSheet({
  textPages,
  onJump,
  onClose,
}: {
  textPages: string[]
  onJump: (pageIndex: number) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const results = useMemo(() => searchPdfPages(textPages, query, 80), [textPages, query])
  const q = query.trim()
  return (
    <Sheet title="全文搜索" subtitle={q ? `找到 ${results.length} 处` : '在 PDF 的每页文字中查找'} onClose={onClose} className="sheet-tall">
      <div className="sheet-search">
        <Icon name="search" size={18} />
        <input
          className="sheet-search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="输入关键词，查找页码"
          aria-label="搜索书中文字"
          autoFocus
        />
        {query ? (
          <button type="button" className="icon-btn icon-btn-sm" onClick={() => setQuery('')} aria-label="清空搜索">
            <Icon name="close" size={16} />
          </button>
        ) : null}
      </div>
      {!q ? (
        <p className="sheet-empty">PDF 会提取每页的文字用于搜索；点击结果可直接翻到那一页。</p>
      ) : results.length === 0 ? (
        <p className="sheet-empty">没有找到“{q}”。</p>
      ) : (
        <ul className="search-list">
          {results.map((m, i) => (
            <li key={`${m.page}-${i}`}>
              <button type="button" className="search-item" onClick={() => onJump(m.page)}>
                <span className="search-chapter">第 {m.page + 1} 页</span>
                <span className="search-snippet">{highlightSnippet(m.snippet, q)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

// ---------------- 阅读设置 Aa ----------------

const LINE_HEIGHTS = [1.65, 1.85, 2.1]
const LINE_LABELS = ['紧凑', '适中', '宽松']

export function AaSheet({
  prefs,
  kind,
  focusSupported = true,
  onUpdate,
  onReset,
  onClose,
}: {
  prefs: ReaderPrefs
  kind: 'flow' | 'pdf' | 'cbz'
  focusSupported?: boolean
  onUpdate: (patch: Partial<ReaderPrefs>) => void
  onReset: () => void
  onClose: () => void
}) {
  const isFlow = kind === 'flow'
  return (
    <Sheet title="阅读设置" subtitle="偏好会保存在这台设备上" onClose={onClose}>
      <div className="aa-body">
        <section className="aa-section">
          <h4 className="aa-label">主题</h4>
          <div className="aa-themes" role="group" aria-label="阅读主题">
            {THEME_OPTIONS.map((t) => (
              <button
                key={t.value}
                type="button"
                className={`aa-theme${prefs.theme === t.value ? ' is-on' : ''}`}
                aria-pressed={prefs.theme === t.value}
                onClick={() => onUpdate({ theme: t.value })}
              >
                <span className="aa-theme-dot" style={{ background: t.bg, color: t.fg, borderColor: t.fg }}>
                  Aa
                </span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="aa-section">
          <h4 className="aa-label">翻页方式</h4>
          <div className="seg-group" role="group" aria-label="翻页方式">
            {FLIP_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                className={`seg-btn${prefs.flip === o.value ? ' is-on' : ''}`}
                aria-pressed={prefs.flip === o.value}
                data-testid={`flip-${o.value}`}
                onClick={() => onUpdate({ flip: o.value })}
              >
                {o.label}
              </button>
            ))}
          </div>
        </section>

        {isFlow ? (
        <>
        <section className="aa-section">
          <h4 className="aa-label">字体</h4>
          <div className="seg-group" role="group" aria-label="字体">
            {FONT_OPTIONS.map((f) => (
              <button
                key={f.value}
                type="button"
                className={`seg-btn${prefs.font === f.value ? ' is-on' : ''}`}
                aria-pressed={prefs.font === f.value}
                onClick={() => onUpdate({ font: f.value })}
              >
                {f.label}
              </button>
            ))}
          </div>
        </section>

        <section className="aa-section">
          <h4 className="aa-label">字号</h4>
          <div className="aa-size">
            <button
              type="button"
              className="aa-size-btn"
              aria-label="减小字号"
              onClick={() => onUpdate({ fontSize: Math.max(15, prefs.fontSize - 1) })}
            >
              A−
            </button>
            <span className="aa-size-value" aria-live="polite">
              {prefs.fontSize} 号
            </span>
            <button
              type="button"
              className="aa-size-btn"
              aria-label="增大字号"
              onClick={() => onUpdate({ fontSize: Math.min(27, prefs.fontSize + 1) })}
            >
              A+
            </button>
          </div>
        </section>

        <section className="aa-section">
          <h4 className="aa-label">行距</h4>
          <div className="seg-group" role="group" aria-label="行距">
            {LINE_HEIGHTS.map((lh, i) => (
              <button
                key={lh}
                type="button"
                className={`seg-btn${Math.abs(prefs.lineHeight - lh) < 0.03 ? ' is-on' : ''}`}
                aria-pressed={Math.abs(prefs.lineHeight - lh) < 0.03}
                onClick={() => onUpdate({ lineHeight: lh })}
              >
                {LINE_LABELS[i]}
              </button>
            ))}
          </div>
        </section>

        <section className="aa-section">
          <h4 className="aa-label">页边距</h4>
          <div className="seg-group" role="group" aria-label="页边距">
            {MARGIN_OPTIONS.map((m) => (
              <button
                key={m.value}
                type="button"
                className={`seg-btn${prefs.margin === m.value ? ' is-on' : ''}`}
                aria-pressed={prefs.margin === m.value}
                onClick={() => onUpdate({ margin: m.value })}
              >
                {m.label}
              </button>
            ))}
          </div>
        </section>
        </>
        ) : null}

        <div className="aa-foot">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onReset}>
            <Icon name="refresh" size={15} />
            恢复默认
          </button>
          <span className="aa-tip">
            {isFlow
              ? focusSupported
                ? '逐句聚焦在阅读器底部开关。'
                : '上下滑动时用滚动阅读；切到左右翻页可用逐句聚焦。'
              : '整页阅读同样支持上下滑动与左右翻页。'}
          </span>
        </div>
      </div>
    </Sheet>
  )
}

// ---------------- 批注与书签 ----------------

export function MarksSheet({
  allowAnnotations,
  annotations,
  bookmarks,
  chapterTitles,
  initialTab,
  onAddBookmark,
  onJumpAnnotation,
  onEditAnnotation,
  onDeleteAnnotation,
  onJumpBookmark,
  onDeleteBookmark,
  onClose,
}: {
  allowAnnotations: boolean
  annotations: Annotation[]
  bookmarks: Bookmark[]
  chapterTitles?: Record<string, string>
  initialTab?: 'annotations' | 'bookmarks'
  onAddBookmark: () => void
  onJumpAnnotation?: (a: Annotation) => void
  onEditAnnotation?: (a: Annotation) => void
  onDeleteAnnotation?: (a: Annotation) => void
  onJumpBookmark: (b: Bookmark) => void
  onDeleteBookmark: (b: Bookmark) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<'annotations' | 'bookmarks'>(
    allowAnnotations ? initialTab || 'annotations' : 'bookmarks',
  )
  const title = allowAnnotations ? '批注与书签' : '书签'
  const anns = useMemo(() => [...annotations].sort((a, b) => a.createdAt - b.createdAt), [annotations])
  const bms = useMemo(() => [...bookmarks].sort((a, b) => a.createdAt - b.createdAt), [bookmarks])
  // 刚加完书签时自动切到“书签”页，让用户看到新添的那一条。
  const prevBmCount = useRef(bms.length)
  useEffect(() => {
    if (bms.length > prevBmCount.current && allowAnnotations) setTab('bookmarks')
    prevBmCount.current = bms.length
  }, [bms.length, allowAnnotations])

  return (
    <Sheet title={title} onClose={onClose} className="sheet-tall">
      <div className="marks-top">
        {allowAnnotations ? (
          <div className="marks-tabs" role="tablist" aria-label="批注与书签">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'annotations'}
              className={`marks-tab${tab === 'annotations' ? ' is-on' : ''}`}
              onClick={() => setTab('annotations')}
            >
              批注 <span className="marks-num">{anns.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'bookmarks'}
              className={`marks-tab${tab === 'bookmarks' ? ' is-on' : ''}`}
              onClick={() => setTab('bookmarks')}
            >
              书签 <span className="marks-num">{bms.length}</span>
            </button>
          </div>
        ) : (
          <span className="marks-top-label">书签列表</span>
        )}
        <button type="button" className="btn btn-ghost btn-sm marks-add" onClick={onAddBookmark}>
          <Icon name="bookmark" size={15} />
          给当前页加书签
        </button>
      </div>

      {allowAnnotations && tab === 'annotations' ? (
        anns.length === 0 ? (
          <p className="sheet-empty">还没有划线。长按或拖选一段文字，就能留下第一笔。</p>
        ) : (
          <ul className="mark-list">
            {anns.map((a) => (
              <li key={a.id} className="mark-item">
                <button type="button" className="mark-main" onClick={() => onJumpAnnotation?.(a)}>
                  <span className={`mark-bar hl-bg-${a.color}`} aria-hidden="true" />
                  <span className="mark-content">
                    <span className="mark-meta">
                      <span className="mark-chapter">{chapterTitles?.[a.chapterId] || '正文'}</span>
                    </span>
                    <span className="mark-text">{a.text.replace(/\s+/g, ' ')}</span>
                    {a.note ? <span className="mark-note">{a.note}</span> : null}
                  </span>
                </button>
                <div className="mark-actions">
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    aria-label="编辑笔记"
                    title="编辑笔记"
                    onClick={() => onEditAnnotation?.(a)}
                  >
                    <Icon name="note" size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    aria-label="删除划线"
                    title="删除划线"
                    onClick={() => onDeleteAnnotation?.(a)}
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : bms.length === 0 ? (
        <p className="sheet-empty">还没有书签。点上面的“给当前页加书签”，把这一页留住。</p>
      ) : (
        <ul className="mark-list">
          {bms.map((b) => (
            <li key={b.id} className="mark-item">
              <button type="button" className="mark-main" onClick={() => onJumpBookmark(b)}>
                <span className="mark-bar mark-bar-bookmark" aria-hidden="true" />
                <span className="mark-content">
                  <span className="mark-meta">
                    <span className="mark-chapter">{b.label || b.chapterTitle || '书签'}</span>
                    {b.chapterTitle && b.label && b.chapterTitle !== b.label ? (
                      <span className="mark-chapter-sub">{b.chapterTitle}</span>
                    ) : null}
                  </span>
                  {b.excerpt ? <span className="mark-text">{b.excerpt}</span> : null}
                </span>
              </button>
              <div className="mark-actions">
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  aria-label="删除书签"
                  title="删除书签"
                  onClick={() => onDeleteBookmark(b)}
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

export type { HlColor }
