// 阅读器侧栏：目录停靠左侧、伴读停靠右侧。宽屏时并排停靠在正文两边，窄屏是从对应方向滑出的抽屉。
import { useEffect, useMemo, useRef, useState } from 'react'
import { CompanionChat } from '../CompanionChat'
import type { BookRow, Chapter, Citation, PdfOutlineItem } from '../../types'
import { Icon } from '../Icons'

export type PanelKind = 'toc' | 'ai'

export interface ReaderPanelProps {
  book: BookRow
  kind: 'flow' | 'pdf' | 'cbz'
  chapters: Chapter[]
  totalPages: number
  currentChapterId?: string
  currentPage: number
  panel: PanelKind
  side: 'left' | 'right'
  docked: boolean
  /** PDF 的目录标题（按需提取；未就绪时为空） */
  outline?: PdfOutlineItem[] | null
  outlineLoading?: boolean
  onClose: () => void
  onSelectChapter: (index: number) => void
  onSelectPage: (page: number) => void
  onJumpCitation: (c: Citation) => void
}

export function ReaderPanel({
  book,
  kind,
  chapters,
  totalPages,
  currentChapterId,
  currentPage,
  panel,
  side,
  docked,
  outline,
  outlineLoading,
  onClose,
  onSelectChapter,
  onSelectPage,
  onJumpCitation,
}: ReaderPanelProps) {
  const isToc = panel === 'toc'
  const label = isToc ? '目录' : '伴读'
  const outlineItems = outline || []
  const hasOutline = kind === 'pdf' && outlineItems.length > 0
  const [mode, setMode] = useState<'outline' | 'pages'>(hasOutline ? 'outline' : 'pages')
  const userPickedRef = useRef(false)
  const activeRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (hasOutline && !userPickedRef.current) setMode('outline')
    if (!hasOutline && mode === 'outline') setMode('pages')
  }, [hasOutline, mode])

  // 当前在读的标题：最后一个起始页不大于当前页的条目
  const activeOutline = useMemo(() => {
    if (!hasOutline) return -1
    let idx = -1
    for (let i = 0; i < outlineItems.length; i++) {
      if (outlineItems[i].page > 0 && outlineItems[i].page - 1 <= currentPage) idx = i
    }
    return idx
  }, [hasOutline, outlineItems, currentPage])

  useEffect(() => {
    if (isToc && mode === 'outline' && activeRef.current) {
      try {
        activeRef.current.scrollIntoView({ block: 'nearest' })
      } catch {
        /* 老 WebView 可能不支持 options */
      }
    }
    // 只在切换 / 打开时定位一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isToc, mode, hasOutline])

  return (
    <>
      {!docked ? <div className="r-panel-backdrop" aria-hidden="true" onClick={onClose} /> : null}
      <aside
        className={`r-panel r-panel-${panel} is-${side}${docked ? ' is-docked' : ''}`}
        role="complementary"
        aria-label={label}
        data-testid="reader-panel"
        data-panel={panel}
      >
        <div className="rp-head">
          <div className="rp-title">
            <Icon name={isToc ? 'toc' : 'memory'} size={16} />
            <span>{label}</span>
          </div>
          <button
            type="button"
            className="icon-btn rp-close"
            aria-label={`关闭${label}`}
            title={`收起${label}`}
            onClick={onClose}
            data-testid={`panel-close-${panel}`}
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="rp-body">
          {isToc ? (
            kind === 'flow' ? (
              <div className="rp-toc">
                <p className="rp-hint">共 {chapters.length} 章 · 点标题跳转</p>
                <ol className="toc-list rp-toc-list">
                  {chapters.map((ch, i) => {
                    const current = ch.id === currentChapterId
                    return (
                      <li key={ch.id}>
                        <button
                          type="button"
                          className={`toc-item${current ? ' is-current' : ''}`}
                          aria-current={current ? 'true' : undefined}
                          onClick={() => onSelectChapter(i)}
                          data-testid="panel-toc-item"
                        >
                          <span className="toc-num">{String(i + 1).padStart(2, '0')}</span>
                          <span className="toc-name">{ch.title}</span>
                          {current ? <span className="toc-now">在读</span> : null}
                        </button>
                      </li>
                    )
                  })}
                </ol>
              </div>
            ) : hasOutline && mode === 'outline' ? (
              <div className="rp-toc rp-outline">
                <div className="rp-hint-row">
                  <p className="rp-hint">共 {outlineItems.length} 节 · 点标题跳转</p>
                  <button
                    type="button"
                    className="rp-mode-btn"
                    onClick={() => {
                      userPickedRef.current = true
                      setMode('pages')
                    }}
                    data-testid="toc-mode-pages"
                  >
                    按页码
                  </button>
                </div>
                <ol className="toc-list rp-toc-list rp-outline-list">
                  {outlineItems.map((it, i) => {
                    const current = i === activeOutline
                    return (
                      <li key={`${i}-${it.page}`}>
                        <button
                          type="button"
                          ref={current ? activeRef : undefined}
                          className={`toc-item rp-outline-item depth-${Math.min(it.depth, 3)}${
                            current ? ' is-current' : ''
                          }`}
                          aria-current={current ? 'true' : undefined}
                          onClick={() => onSelectPage(Math.max(0, it.page - 1))}
                          data-testid="panel-outline-item"
                          data-page={it.page}
                        >
                          <span className="toc-name">{it.title}</span>
                          {it.page > 0 ? <span className="toc-page">P{it.page}</span> : null}
                          {current ? <span className="toc-now">在读</span> : null}
                        </button>
                      </li>
                    )
                  })}
                </ol>
              </div>
            ) : kind === 'pdf' && outlineLoading && !hasOutline ? (
              <div className="rp-toc rp-outline-loading" data-testid="toc-outline-loading">
                <p className="rp-hint">正在读取目录…</p>
                <div className="rp-skeleton" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            ) : (
              <div className="rp-pages">
                <div className="rp-hint-row">
                  <p className="rp-hint">
                    {kind === 'pdf' ? '整页阅读' : '绘本'} · 共 {totalPages} 页，点页码跳转
                  </p>
                  {hasOutline ? (
                    <button
                      type="button"
                      className="rp-mode-btn"
                      onClick={() => {
                        userPickedRef.current = true
                        setMode('outline')
                      }}
                      data-testid="toc-mode-outline"
                    >
                      按标题
                    </button>
                  ) : null}
                </div>
                <div className="page-grid rp-page-grid">
                  {Array.from({ length: totalPages }, (_, i) => (
                    <button
                      key={i}
                      type="button"
                      className={`page-cell${i === currentPage ? ' is-current' : ''}`}
                      aria-current={i === currentPage ? 'true' : undefined}
                      aria-label={`第 ${i + 1} 页`}
                      onClick={() => onSelectPage(i)}
                      data-testid="panel-page-cell"
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
              </div>
            )
          ) : (
            <div className="rp-chat">
              <CompanionChat scopeBookId={book.id} compact onJumpCitation={onJumpCitation} />
            </div>
          )}
        </div>
      </aside>
    </>
  )
}
