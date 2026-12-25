// 弹层：Modal（移动端底部弹出，桌面居中）、Confirm、Toasts
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useToasts, dismissToast } from '../lib/toast'
import { useEscape } from '../hooks'
import { Icon } from './Icons'

export interface ModalProps {
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  className?: string
  /** 禁止点击遮罩关闭（例如导入中） */
  locked?: boolean
}

export function Modal({ title, subtitle, onClose, children, footer, className, locked }: ModalProps) {
  useEscape(!locked, onClose)
  return createPortal(
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (!locked && e.target === e.currentTarget) onClose()
      }}
    >
      <div className={`modal-card${className ? ' ' + className : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div>
            <h3 className="modal-title">{title}</h3>
            {subtitle ? <p className="modal-sub">{subtitle}</p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <Icon name="close" size={20} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  )
}

export interface ConfirmProps {
  title: string
  children: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function Confirm({ title, children, confirmLabel = '确定', cancelLabel = '取消', danger, busy, onConfirm, onCancel }: ConfirmProps) {
  return (
    <Modal
      title={title}
      onClose={busy ? () => undefined : onCancel}
      locked={busy}
      className="modal-compact"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? '请稍候…' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="confirm-body">{children}</div>
    </Modal>
  )
}

export function Toasts() {
  const items = useToasts()
  if (items.length === 0) return null
  return createPortal(
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <button key={t.id} type="button" className={`toast toast-${t.kind}`} onClick={() => dismissToast(t.id)}>
          <span className="toast-dot" aria-hidden="true" />
          <span className="toast-msg">{t.message}</span>
        </button>
      ))}
    </div>,
    document.body,
  )
}
