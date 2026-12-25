// 划线笔记编辑弹窗：新建笔记 / 修改已有划线
import { useState } from 'react'
import type { HlColor } from '../../types'
import { HL_OPTIONS } from '../../lib/labels'
import { Icon } from '../Icons'
import { Modal } from '../Modal'

export interface NoteDraft {
  start: number
  end: number
  text: string
  color: HlColor
  note: string
  annotationId?: string
}

export interface NoteEditorProps {
  draft: NoteDraft
  onSave: (note: string, color: HlColor) => void | Promise<void>
  onDelete?: () => void | Promise<void>
  onClose: () => void
}

function quote(text: string, max = 72): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max)}…` : flat
}

export function NoteEditor({ draft, onSave, onDelete, onClose }: NoteEditorProps) {
  const [note, setNote] = useState(draft.note)
  const [color, setColor] = useState<HlColor>(draft.color)
  const [busy, setBusy] = useState(false)

  const run = async (fn: () => void | Promise<void>) => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={draft.annotationId ? '笔记' : '写笔记'}
      subtitle={`「${quote(draft.text)}」`}
      onClose={onClose}
      locked={busy}
      className="note-modal"
      footer={
        <>
          {draft.annotationId && onDelete ? (
            <button
              type="button"
              className="btn btn-ghost btn-danger-text note-delete"
              disabled={busy}
              onClick={() => run(onDelete)}
            >
              <Icon name="trash" size={16} />
              删除划线
            </button>
          ) : (
            <span />
          )}
          <div className="note-foot-right">
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => run(() => onSave(note.trim(), color))}
            >
              {busy ? '保存中…' : '保存'}
            </button>
          </div>
        </>
      }
    >
      <div className="note-body">
        <div className="note-colors" role="radiogroup" aria-label="划线颜色">
          {HL_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={color === o.value}
              aria-label={`颜色：${o.label}`}
              title={o.label}
              className={`hl-dot hl-${o.value}${color === o.value ? ' is-on' : ''}`}
              onClick={() => setColor(o.value)}
            >
              {color === o.value ? <Icon name="check" size={14} /> : null}
            </button>
          ))}
        </div>
        <textarea
          className="note-input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="写下你的想法……（可留空，只保留划线）"
          rows={5}
          autoFocus
          aria-label="笔记内容"
        />
        <p className="note-tip">颜色可以随时更换；笔记只保存在这台设备上。</p>
      </div>
    </Modal>
  )
}
