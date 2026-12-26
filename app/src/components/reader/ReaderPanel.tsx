// 阅读器侧栏：目录与伴读。宽屏停靠在右侧，窄屏是一张抽屉。
import { CompanionChat } from '../CompanionChat'
import type { BookRow, Chapter, Citation } from '../../types'
import { Icon } from '../Icons'

export type PanelTab = 'toc' | 'ai'

export interface ReaderPanelProps {
  book: BookRow
  kind: 'flow' | 'pdf' | 'cbz'
  chapters: Chapter[]
  totalPages: number
  currentChapterId?: string
  currentPage: number
  tab: PanelTab
  docked: boolean
  onTab: (tab: PanelTab) => void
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
  tab,
  docked,
  onTab,
  onClose,
  onSelectChapter,
  onSelectPage,
  onJumpCitation,
}: ReaderPanelProps) {
  return (
    <>
      {!docked ? <div className="r-panel-backdrop" aria-hidden="true" onClick={onClose} /> : null}
      <aside
        className={`r-panel${docked ? ' is-docked' : ''}`}
        role="complementary"
        aria-label="目录与伴读"
        data-testid="reader-panel"
      >
        <div className="rp-head">
          <div className="rp-tabs" role="tablist" aria-label="侧栏内容">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'toc'}
              className={`rp-tab${tab === 'toc' ? ' is-on' : ''}`}
              onClick={() => onTab('toc')}
              data-testid="panel-tab-toc"
            >
              <Icon name="toc" size={16} />
              目录
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'ai'}
              className={`rp-tab${tab === 'ai' ? ' is-on' : ''}`}
              onClick={() => onTab('ai')}
              data-testid="panel-tab-ai"
            >
              <Icon name="memory" size={16} />
              伴读
            </button>
          </div>
          <button
            type="button"
            className="icon-btn rp-close"
            aria-label="关闭侧栏"
            title="收起侧栏"
            onClick={onClose}
            data-testid="panel-close"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="rp-body">
          {tab === 'toc' ? (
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
