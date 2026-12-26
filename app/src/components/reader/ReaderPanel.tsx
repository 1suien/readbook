// 阅读器侧栏：目录停靠左侧、伴读停靠右侧。宽屏时并排停靠在正文两边，窄屏是从对应方向滑出的抽屉。
import { CompanionChat } from '../CompanionChat'
import type { BookRow, Chapter, Citation } from '../../types'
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
  onClose,
  onSelectChapter,
  onSelectPage,
  onJumpCitation,
}: ReaderPanelProps) {
  const isToc = panel === 'toc'
  const label = isToc ? '目录' : '伴读'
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
            ) : (
              <div className="rp-pages">
                <p className="rp-hint">
                  {kind === 'pdf' ? '整页阅读' : '绘本'} · 共 {totalPages} 页，点页码跳转
                </p>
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
