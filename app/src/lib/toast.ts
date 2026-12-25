// 轻提示：全局 toast 队列（useSyncExternalStore）
import { useSyncExternalStore } from 'react'

export type ToastKind = 'info' | 'ok' | 'error'

export interface ToastItem {
  id: number
  message: string
  kind: ToastKind
}

let items: ToastItem[] = []
let seq = 0
const listeners = new Set<() => void>()

function emit(): void {
  for (const fn of Array.from(listeners)) {
    try {
      fn()
    } catch {
      /* ignore */
    }
  }
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function dismissToast(id: number): void {
  items = items.filter((t) => t.id !== id)
  emit()
}

export function toast(message: string, kind: ToastKind = 'info', ms = 3200): number {
  const id = ++seq
  items = [...items.slice(-2), { id, message, kind }]
  emit()
  window.setTimeout(() => dismissToast(id), ms)
  return id
}

export function useToasts(): ToastItem[] {
  return useSyncExternalStore(
    subscribe,
    () => items,
    () => items,
  )
}
