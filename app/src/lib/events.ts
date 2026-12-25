// 极简事件总线：数据写入后通知页面重新读取
type Listener = () => void

const listeners = new Set<Listener>()

export function subscribeDb(fn: Listener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function notifyDb(): void {
  for (const fn of Array.from(listeners)) {
    try {
      fn()
    } catch {
      /* 忽略单个订阅者的异常 */
    }
  }
}
