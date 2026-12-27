// 书籍信息面板：替代原书籍详情页（评分、标签、状态、简介、编辑与移出书架都在这里）
import { useState } from 'react'
import { navigate, useDbData } from '../hooks'
import {
  deleteBook,
  getBook,
  updateBookMeta,
  updateBookStatus,
} from '../lib/db'
import { importBook } from '../lib/importer'
import { pickFiles } from '../lib/pick'
import { toast } from '../lib/toast'
import { formatCount, formatDate, formatDuration } from '../lib/util'
import {
  FORMAT_LABEL,
  STATUS_LABEL,
  STATUS_OPTIONS,
  estimateReadMinutes,
  percentOf,
} from '../lib/labels'
import type { BookRow, ReadingStatus } from '../types'
import { Cover } from './Cover'
import { Icon } from './Icons'
import { Confirm, Modal } from './Modal'
import { Sheet } from './reader/Sheets'

export interface BookInfoSheetProps {
  bookId: string
  onClose: () => void
}

export function BookInfoSheet({ bookId, onClose }: BookInfoSheetProps) {
  const { data: book } = useDbData(async () => await getBook(bookId), [bookId])
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!book) {
    return (
      <Sheet title="书籍信息" onClose={onClose}>
        <div className="bi-empty" data-testid="book-info">
          <p>这本书已经不在书架上了。</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            关闭
          </button>
        </div>
      </Sheet>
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
        onClose()
        navigate(`/read/${res.book.id}`)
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
      onClose()
      navigate('/shelf')
    } catch (err) {
      toast(err instanceof Error ? err.message : '删除失败', 'error')
      setBusy(false)
      setConfirmDelete(false)
    }
  }

  return (
    <Sheet title="书籍信息" subtitle="评分、标签、阅读状态与书籍操作" onClose={onClose} className="info-sheet">
      <div className="bi-wrap" data-testid="book-info">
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

        <div className="bi-head">
          <div className="bi-cover">
            <Cover title={book.title} author={book.author} cover={book.cover} />
            {book.source === 'sample' ? <span className="bi-cover-tag">示例读本</span> : null}
          </div>
          <div className="bi-info">
            <div className="bi-chips">
              <span className="pill pill-format">{FORMAT_LABEL[book.format] || book.format.toUpperCase()}</span>
              <span className={`pill pill-status pill-${book.status}`}>{STATUS_LABEL[book.status]}</span>
              {started && !pending ? <span className="pill pill-soft">已读 {pct}%</span> : null}
            </div>
            <h2 className="bi-title">{book.title}</h2>
            <p className="bi-meta">{metaParts.join(' · ')}</p>
            {book.description ? <p className="bi-desc">{book.description}</p> : null}
            <div className="bi-actions">
              {!pending ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  data-testid="info-read"
                  onClick={() => {
                    onClose()
                    navigate(`/read/${book.id}`)
                  }}
                >
                  <Icon name="bookOpen" size={17} />
                  {started ? '继续阅读' : '开始阅读'}
                </button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={handleReimport} disabled={busy}>
                  <Icon name="upload" size={17} />
                  {busy ? '正在导入…' : '重新导入这本书'}
                </button>
              )}
              {!pending ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    onClose()
                    navigate(`/memory/${book.id}`)
                  }}
                >
                  <Icon name="memory" size={17} />
                  问阅读记忆
                </button>
              ) : null}
              <button type="button" className="btn btn-ghost" data-testid="info-edit" onClick={() => setEditing(true)}>
                <Icon name="note" size={16} />
                编辑信息
              </button>
            </div>
          </div>
        </div>

        <div className="bi-stats">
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

        <section className="bi-section">
          <h3 className="bi-label">阅读状态</h3>
          <div className="status-seg" role="group" aria-label="阅读状态">
            {STATUS_OPTIONS.map((s) => (
              <button
                key={s}
                type="button"
                className={`status-seg-btn${book.status === s ? ' is-active' : ''}`}
                aria-pressed={book.status === s}
                onClick={() => {
                  if (book.status === s) return
                  void updateBookStatus(book.id, s as ReadingStatus)
                }}
              >
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
        </section>

        <section className="bi-section">
          <h3 className="bi-label">我的评分</h3>
          <div className="rating-row">
            <RatingStars value={book.rating || 0} onChange={(v) => void updateBookMeta(book.id, { rating: v })} />
            <span className="rating-value">{book.rating ? `${book.rating.toFixed(1)} 分` : '未评分'}</span>
            {book.rating ? (
              <button type="button" className="link-btn" onClick={() => void updateBookMeta(book.id, { rating: 0 })}>
                清除
              </button>
            ) : null}
          </div>
        </section>

        <section className="bi-section">
          <h3 className="bi-label">标签</h3>
          <TagEditor tags={book.tags || []} onChange={(tags) => void updateBookMeta(book.id, { tags })} />
        </section>

        {book.source === 'sample' ? (
          <p className="bi-note">这是随 readbook 附带的示例读本，正文为原创或公版内容，可以放心划线、批注与提问。</p>
        ) : null}

        <div className="bi-danger">
          <button
            type="button"
            className="btn btn-danger-ghost btn-sm"
            data-testid="info-delete"
            onClick={() => setConfirmDelete(true)}
          >
            <Icon name="trash" size={15} />
            移出书架
          </button>
          <span className="bi-danger-tip">会同时删除这本书的划线、笔记、书签、进度与阅读记忆。</span>
        </div>
      </div>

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
          <p>《{book.title}》的划线、批注、书签、阅读进度和阅读记忆会一起删除，无法恢复。</p>
          <p className="confirm-tip">原始文件不会被删除，之后还可以重新导入。</p>
        </Confirm>
      ) : null}
    </Sheet>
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
