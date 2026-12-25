// 书籍详情：元信息、状态、评分、标签、目录、批注、书签、删除与重新导入
import { useMemo, useState } from 'react'
import { navigate, useDbData } from '../hooks'
import {
  deleteBook,
  getAnnotations,
  getBook,
  getBookmarks,
  getContent,
  removeAnnotation,
  removeBookmark,
  updateBookMeta,
  updateBookStatus,
} from '../lib/db'
import { importBook } from '../lib/importer'
import { pickFiles } from '../lib/pick'
import { toast } from '../lib/toast'
import { formatBytes, formatCount, formatDate, formatDuration } from '../lib/util'
import {
  FORMAT_LABEL,
  HL_LABEL,
  STATUS_LABEL,
  STATUS_OPTIONS,
  bookmarkLabel,
  estimateReadMinutes,
  percentOf,
} from '../lib/labels'
import type { Annotation, BookRow, Bookmark, Chapter, HlColor, ReadingStatus } from '../types'
import { Cover } from '../components/Cover'
import { Icon } from '../components/Icons'
import { Confirm, Modal } from '../components/Modal'

function readerJumpUrl(book: BookRow, target: { chapterId: string; offset: number; page?: number }): string {
  if (book.format === 'pdf' || book.format === 'cbz') {
    const page = target.page ?? (target.offset || 0)
    return `/read/${book.id}?page=${Math.max(0, page)}`
  }
  return `/read/${book.id}?c=${encodeURIComponent(target.chapterId)}&at=${Math.max(0, target.offset || 0)}`
}

export function BookDetailPage({ id }: { id: string }) {
  const { data, loading } = useDbData(async () => {
    const book = await getBook(id)
    if (!book) return { book: undefined, annotations: [], bookmarks: [], chapters: [] as Chapter[] }
    const [annotations, bookmarks] = await Promise.all([getAnnotations(id), getBookmarks(id)])
    let chapters: Chapter[] = []
    if (book.format !== 'pdf' && book.format !== 'cbz' && book.hasContent) {
      const content = await getContent(id)
      if (content && content.kind === 'flow') chapters = content.chapters
    }
    return { book, annotations, bookmarks, chapters }
  }, [id])

  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tocExpanded, setTocExpanded] = useState(false)
  const [annExpanded, setAnnExpanded] = useState(false)

  const book = data?.book
  const annotations = data?.annotations || []
  const bookmarks = data?.bookmarks || []
  const chapters = data?.chapters || []

  const annByChapter = useMemo(() => {
    if (!chapters.length) return annotations
    const order = new Map(chapters.map((c, i) => [c.id, i]))
    return [...annotations].sort((a, b) => {
      const d = (order.get(a.chapterId) ?? 9999) - (order.get(b.chapterId) ?? 9999)
      return d !== 0 ? d : a.start - b.start
    })
  }, [annotations, chapters])

  const chapterTitle = (chapterId: string): string => {
    if (chapterId === 'page' || /^p\d+$/.test(chapterId)) return ''
    return chapters.find((c) => c.id === chapterId)?.title || ''
  }

  async function handleReimport() {
    if (!book || busy) return
    setBusy(true)
    try {
      const files = await pickFiles({ multiple: false })
      if (files.length === 0) return
      const file = files[0]
      const res = await importBook({ name: file.name, arrayBuffer: () => file.arrayBuffer() })
      if (res.book.id === book.id) {
        toast(res.reattached ? `《${res.book.title}》已重新接回正文、笔记与进度` : `《${res.book.title}》已重新导入`, 'ok')
      } else {
        toast('这个文件与备份里的不是同一本，已作为新书加入书架', 'info')
        navigate(`/book/${res.book.id}`)
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : '重新导入失败', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    if (!book) return
    setBusy(true)
    try {
      await deleteBook(book.id)
      toast(`《${book.title}》已移出书架`, 'ok')
      navigate('/shelf')
    } catch (err) {
      toast(err instanceof Error ? err.message : '删除失败', 'error')
      setBusy(false)
      setConfirmDelete(false)
    }
  }

  if (loading && !data) {
    return (
      <div className="page detail-page">
        <div className="detail-loading">
          <span className="spinner" aria-hidden="true" />
          <span>正在取下这本书…</span>
        </div>
      </div>
    )
  }
  if (!book) {
    return (
      <div className="page detail-page">
        <div className="empty-card">
          <div className="empty-seal" aria-hidden="true">
            读
          </div>
          <h3>书架上没有这本书</h3>
          <p>它可能已经被移出书架，或者来自一份还没恢复的备份。</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/shelf')}>
            回到书架
          </button>
        </div>
      </div>
    )
  }

  const pending = !book.hasContent
  const pct = percentOf(book)
  const started = pct > 0 || Boolean(book.progress)
  const pagesInfo =
    book.format === 'pdf' || book.format === 'cbz' ? `共 ${book.pages || 0} 页` : book.chapters ? `${book.chapters} 章` : ''
  const metaParts = [
    book.author || '佚名',
    FORMAT_LABEL[book.format] || book.format.toUpperCase(),
    pending ? '' : pagesInfo,
    book.wordCount ? `${formatCount(book.wordCount)} 字` : '',
  ].filter(Boolean)

  return (
    <div className="page detail-page">
      <div className="detail-topbar">
        <button type="button" className="icon-btn" onClick={() => navigate('/shelf')} aria-label="返回书架">
          <Icon name="back" size={22} />
        </button>
        <span className="detail-topbar-label">书籍详情</span>
        <button
          type="button"
          className="icon-btn icon-btn-danger"
          onClick={() => setConfirmDelete(true)}
          aria-label="移出书架"
          title="移出书架"
        >
          <Icon name="trash" size={19} />
        </button>
      </div>

      {pending ? (
        <div className="pending-banner" role="status">
          <div className="pending-icon" aria-hidden="true">
            <Icon name="info" size={20} />
          </div>
          <div className="pending-text">
            <strong>这本书的正文还没回到本机</strong>
            <span>
              它来自一份恢复的备份。重新导入同一个文件{book.fileName ? `（原文件名：${book.fileName}）` : ''}，就能接回划线、书签与进度。
            </span>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleReimport} disabled={busy}>
            {busy ? '正在导入…' : '重新导入'}
          </button>
        </div>
      ) : null}

      <section className="detail-hero">
        <div className="detail-cover">
          <Cover title={book.title} author={book.author} cover={book.cover} />
          {book.source === 'sample' ? <span className="detail-cover-tag">示例读本</span> : null}
        </div>
        <div className="detail-info">
          <div className="detail-chips">
            <span className="pill pill-format">{FORMAT_LABEL[book.format] || book.format.toUpperCase()}</span>
            <span className={`pill pill-status pill-${book.status}`}>{STATUS_LABEL[book.status]}</span>
            {started && !pending ? <span className="pill pill-soft">已读 {pct}%</span> : null}
          </div>
          <h1 className="detail-title">{book.title}</h1>
          <p className="detail-author">{metaParts.join(' · ')}</p>
          {book.description ? <p className="detail-desc">{book.description}</p> : null}

          <div className="detail-actions">
            {pending ? (
              <button type="button" className="btn btn-primary btn-lg" onClick={handleReimport} disabled={busy}>
                <Icon name="upload" size={18} />
                {busy ? '正在导入…' : '重新导入这本书'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => navigate(`/read/${book.id}`)}
                data-testid="start-reading"
              >
                <Icon name="bookOpen" size={18} />
                {started ? '继续阅读' : '开始阅读'}
              </button>
            )}
            {!pending ? (
              <button
                type="button"
                className="btn btn-ghost btn-lg"
                onClick={() => navigate(`/memory/${book.id}`)}
                data-testid="ask-memory"
              >
                <Icon name="memory" size={18} />
                问阅读记忆
              </button>
            ) : null}
            <button type="button" className="btn btn-text" onClick={() => setEditing(true)}>
              编辑信息
            </button>
          </div>

          <div className="detail-stats">
            <div className="stat-mini">
              <span className="stat-mini-value">{book.readSeconds > 0 ? formatDuration(book.readSeconds) : '—'}</span>
              <span className="stat-mini-label">阅读时长</span>
            </div>
            <div className="stat-mini">
              <span className="stat-mini-value">{book.wordCount ? formatCount(book.wordCount) : book.pages ? `${book.pages} 页` : '—'}</span>
              <span className="stat-mini-label">{book.wordCount ? '字数' : '页数'}</span>
            </div>
            <div className="stat-mini">
              <span className="stat-mini-value">{estimateReadMinutes(book) ? `约 ${estimateReadMinutes(book)} 分钟` : '—'}</span>
              <span className="stat-mini-label">预计读完</span>
            </div>
            <div className="stat-mini">
              <span className="stat-mini-value">{formatDate(book.addedAt)}</span>
              <span className="stat-mini-label">加入书架</span>
            </div>
          </div>
        </div>
      </section>

      <div className="detail-cols">
        <section className="panel-card">
          <h2 className="panel-title">阅读状态</h2>
          <div className="status-seg" role="group" aria-label="阅读状态">
            {STATUS_OPTIONS.map((s) => (
              <button
                key={s}
                type="button"
                className={`status-seg-btn${book.status === s ? ' is-active' : ''}`}
                aria-pressed={book.status === s}
                onClick={() => {
                  if (book.status === s) return
                  updateBookStatus(book.id, s)
                }}
              >
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
          <div className="rating-row">
            <span className="field-label">我的评分</span>
            <RatingStars value={book.rating || 0} onChange={(v) => updateBookMeta(book.id, { rating: v })} />
            <span className="rating-value">{book.rating ? `${book.rating.toFixed(1)} 分` : '未评分'}</span>
            {book.rating ? (
              <button type="button" className="link-btn" onClick={() => updateBookMeta(book.id, { rating: 0 })}>
                清除
              </button>
            ) : null}
          </div>
          <div className="tags-block">
            <span className="field-label">标签</span>
            <TagEditor tags={book.tags || []} onChange={(tags) => updateBookMeta(book.id, { tags })} />
          </div>
          {book.source === 'sample' ? (
            <p className="panel-note">这是随 readbook 附带的示例读本，正文为原创或公版内容，可以放心划线、批注与提问。</p>
          ) : null}
          {pending ? (
            <p className="panel-note">正文尚未回到本机；阅读、搜索与阅读记忆会在重新导入后恢复。</p>
          ) : null}
        </section>

        <section className="panel-card">
          <div className="panel-head">
            <h2 className="panel-title">目录</h2>
            <span className="panel-count">
              {book.format === 'pdf' || book.format === 'cbz' ? `${book.pages || 0} 页` : `${chapters.length || book.chapters || 0} 章`}
            </span>
          </div>
          {pending ? (
            <p className="panel-empty">重新导入后可以看到目录。</p>
          ) : book.format === 'pdf' || book.format === 'cbz' ? (
            <div className="page-grid">
              {Array.from({ length: Math.min(book.pages || 0, 40) }).map((_, i) => (
                <button
                  key={i}
                  type="button"
                  className="page-chip"
                  onClick={() => navigate(`/read/${book.id}?page=${i}`)}
                >
                  {i + 1}
                </button>
              ))}
              {(book.pages || 0) > 40 ? <span className="page-more">共 {book.pages} 页</span> : null}
            </div>
          ) : chapters.length === 0 ? (
            <p className="panel-empty">这本书还没有分章。</p>
          ) : (
            <ol className={`toc-list${tocExpanded ? ' expanded' : ''}`}>
              {(tocExpanded ? chapters : chapters.slice(0, 8)).map((ch, i) => (
                <li key={ch.id}>
                  <button
                    type="button"
                    className={`toc-item${book.progress?.chapterId === ch.id ? ' is-current' : ''}`}
                    onClick={() => navigate(`/read/${book.id}?c=${encodeURIComponent(ch.id)}&at=0`)}
                  >
                    <span className="toc-index">{String(i + 1).padStart(2, '0')}</span>
                    <span className="toc-title">{ch.title}</span>
                    {book.progress?.chapterId === ch.id ? <span className="toc-now">读到</span> : null}
                  </button>
                </li>
              ))}
            </ol>
          )}
          {chapters.length > 8 ? (
            <button type="button" className="link-btn toc-toggle" onClick={() => setTocExpanded((v) => !v)}>
              {tocExpanded ? '收起目录' : `展开全部 ${chapters.length} 章`}
              <Icon name={tocExpanded ? 'chevronLeft' : 'chevronRight'} size={14} />
            </button>
          ) : null}
        </section>
      </div>

      <section className="panel-card">
        <div className="panel-head">
          <h2 className="panel-title">划线、批注与书签</h2>
          <span className="panel-count">
            {annotations.length} 条划线 · {bookmarks.length} 个书签
          </span>
        </div>
        {annotations.length === 0 && bookmarks.length === 0 ? (
          <div className="marks-empty">
            <p>
              {book.format === 'pdf' || book.format === 'cbz'
                ? '版式书与绘本为整页阅读，可以添加书签，不能划线。'
                : '还没有留下痕迹。翻开书，长按或拖选一段文字试试。'}
            </p>
            {!pending ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate(`/read/${book.id}`)}>
                去读几页
              </button>
            ) : null}
          </div>
        ) : (
          <div className="marks-cols">
            <div className="marks-col">
              <h3 className="marks-subtitle">
                <Icon name="note" size={16} />
                划线 {annotations.length > 0 ? `· ${annotations.length}` : ''}
              </h3>
              {annotations.length === 0 ? (
                <p className="panel-empty">{book.format === 'pdf' || book.format === 'cbz' ? '版式书与绘本不支持划线。' : '还没有划线。'}</p>
              ) : (
                <ul className="mark-list">
                  {(annExpanded ? annByChapter : annByChapter.slice(0, 4)).map((a) => (
                    <AnnotationRow
                      key={a.id}
                      annotation={a}
                      chapterTitle={chapterTitle(a.chapterId)}
                      onOpen={() => navigate(readerJumpUrl(book, { chapterId: a.chapterId, offset: a.start }))}
                      onDelete={async () => {
                        await removeAnnotation(a.id)
                        toast('已删除这条划线', 'ok')
                      }}
                    />
                  ))}
                </ul>
              )}
              {annByChapter.length > 4 ? (
                <button type="button" className="link-btn" onClick={() => setAnnExpanded((v) => !v)}>
                  {annExpanded ? '收起' : `展开全部 ${annByChapter.length} 条`}
                  <Icon name={annExpanded ? 'chevronLeft' : 'chevronRight'} size={14} />
                </button>
              ) : null}
            </div>
            <div className="marks-col">
              <h3 className="marks-subtitle">
                <Icon name="bookmark" size={16} />
                书签 {bookmarks.length > 0 ? `· ${bookmarks.length}` : ''}
              </h3>
              {bookmarks.length === 0 ? (
                <p className="panel-empty">还没有书签。在阅读器底部可以给当前页加一个。</p>
              ) : (
                <ul className="mark-list">
                  {bookmarks.slice(0, 8).map((bm) => (
                    <BookmarkRow
                      key={bm.id}
                      bookmark={bm}
                      chapterTitle={chapterTitle(bm.chapterId)}
                      onOpen={() => navigate(readerJumpUrl(book, { chapterId: bm.chapterId, offset: bm.offset, page: bm.offset }))}
                      onDelete={async () => {
                        await removeBookmark(bm.id)
                        toast('已移除书签', 'ok')
                      }}
                    />
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>

      {editing ? (
        <EditMetaModal
          book={book}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            toast('书籍信息已更新', 'ok')
          }}
        />
      ) : null}

      {confirmDelete ? (
        <Confirm
          title="把这本书移出书架？"
          confirmLabel="移出书架"
          danger
          busy={busy}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={handleDelete}
        >
          <p>
            《{book.title}》的划线、批注、书签、阅读进度和阅读记忆会一起删除，无法恢复。
          </p>
          <p className="confirm-tip">原始文件不会被删除，之后还可以重新导入。</p>
        </Confirm>
      ) : null}
    </div>
  )
}

function RatingStars({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <span className="stars" role="group" aria-label="评分（0.5 至 5 分）">
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i))
        return (
          <button
            key={i}
            type="button"
            className="star-slot"
            aria-label={`评分 ${i + 0.5} 至 ${i + 1} 分`}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              const half = e.clientX - rect.left < rect.width / 2
              onChange(i + (half ? 0.5 : 1))
            }}
          >
            <Icon name="star" size={24} className="star-empty" />
            <span className="star-fill" style={{ width: `${fill * 100}%` }} aria-hidden="true">
              <Icon name="star" size={24} filled strokeWidth={1.2} className="star-filled" />
            </span>
          </button>
        )
      })}
    </span>
  )
}

function TagEditor({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [text, setText] = useState('')
  function add() {
    const v = text.trim().replace(/^#/, '').slice(0, 14)
    if (!v) return
    if (tags.includes(v)) {
      setText('')
      return
    }
    onChange([...tags, v])
    setText('')
  }
  return (
    <div className="tag-editor">
      <div className="tag-list">
        {tags.length === 0 ? <span className="tag-empty">还没有标签</span> : null}
        {tags.map((t) => (
          <span key={t} className="tag-chip">
            {t}
            <button type="button" onClick={() => onChange(tags.filter((x) => x !== t))} aria-label={`删除标签 ${t}`}>
              <Icon name="close" size={12} strokeWidth={2} />
            </button>
          </span>
        ))}
      </div>
      <div className="tag-add">
        <input
          type="text"
          value={text}
          maxLength={14}
          placeholder="加一个标签，例如：重读"
          aria-label="新标签"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
        />
        <button type="button" className="btn btn-ghost btn-sm" onClick={add} disabled={!text.trim()}>
          添加
        </button>
      </div>
    </div>
  )
}

function AnnotationRow({
  annotation,
  chapterTitle,
  onOpen,
  onDelete,
}: {
  annotation: Annotation
  chapterTitle: string
  onOpen: () => void
  onDelete: () => void
}) {
  const color = annotation.color as HlColor
  return (
    <li className="mark-item">
      <button type="button" className="mark-main" onClick={onOpen}>
        <span className={`mark-bar hl-bg-${color}`} aria-hidden="true" />
        <span className="mark-content">
          <span className="mark-quote">{annotation.text}</span>
          {annotation.note ? <span className="mark-note">
            <Icon name="note" size={13} />
            {annotation.note}
          </span> : null}
          <span className="mark-meta">
            {chapterTitle ? `${chapterTitle} · ` : ''}
            {HL_LABEL[color] || '划线'} · {formatDate(annotation.createdAt)}
          </span>
        </span>
      </button>
      <button type="button" className="mark-del" onClick={onDelete} aria-label="删除划线">
        <Icon name="close" size={15} />
      </button>
    </li>
  )
}

function BookmarkRow({
  bookmark,
  chapterTitle,
  onOpen,
  onDelete,
}: {
  bookmark: Bookmark
  chapterTitle: string
  onOpen: () => void
  onDelete: () => void
}) {
  return (
    <li className="mark-item">
      <button type="button" className="mark-main" onClick={onOpen}>
        <span className="mark-bar mark-bar-bookmark" aria-hidden="true" />
        <span className="mark-content">
          <span className="mark-quote mark-bm-title">{bookmarkLabel(bookmark)}</span>
          {bookmark.excerpt ? <span className="mark-excerpt">{bookmark.excerpt}</span> : null}
          <span className="mark-meta">
            {chapterTitle ? `${chapterTitle} · ` : ''}
            {formatDate(bookmark.createdAt)}
          </span>
        </span>
      </button>
      <button type="button" className="mark-del" onClick={onDelete} aria-label="删除书签">
        <Icon name="close" size={15} />
      </button>
    </li>
  )
}

function EditMetaModal({ book, onClose, onSaved }: { book: BookRow; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(book.title)
  const [author, setAuthor] = useState(book.author || '')
  const [description, setDescription] = useState(book.description || '')
  const [saving, setSaving] = useState(false)
  const canSave = title.trim().length > 0 && !saving
  async function save() {
    if (!canSave) return
    setSaving(true)
    try {
      await updateBookMeta(book.id, { title: title.trim(), author: author.trim(), description: description.trim() })
      onSaved()
    } catch (err) {
      toast(err instanceof Error ? err.message : '保存失败', 'error')
      setSaving(false)
    }
  }
  return (
    <Modal
      title="编辑书籍信息"
      onClose={saving ? () => undefined : onClose}
      locked={saving}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={!canSave}>
            {saving ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <label className="field">
          <span className="field-label">书名</span>
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="书名" autoFocus />
        </label>
        <label className="field">
          <span className="field-label">作者</span>
          <input type="text" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={60} placeholder="作者（可以留空）" />
        </label>
        <label className="field">
          <span className="field-label">简介</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            maxLength={500}
            placeholder="写几句介绍，或从书里摘一句喜欢的话"
          />
        </label>
      </div>
    </Modal>
  )
}
