// 伴读：范围选择、示例问题、本机摘录 / 流式 AI 回答、引用跳转、历史对话
import { useState } from 'react'
import { navigate, useDbData } from '../hooks'
import { clearChat, getAllAnnotations, getAnnotations, getBooks, getChunks } from '../lib/db'
import { toast } from '../lib/toast'
import { CompanionChat } from '../components/CompanionChat'
import { HomeTabs } from '../components/HomeTabs'
import { Icon } from '../components/Icons'
import { Confirm } from '../components/Modal'

export function MemoryPage({ bookId }: { bookId?: string }) {
  const { data } = useDbData(async () => {
    const books = await getBooks()
    const targetBook = bookId ? books.find((b) => b.id === bookId) : undefined
    const readable = books.filter((b) => b.hasContent && b.format !== 'cbz')
    const scope = targetBook?.id
    const [chunks, annotations] = await Promise.all([
      getChunks(scope ? [scope] : readable.map((b) => b.id)),
      scope ? getAnnotations(scope) : getAllAnnotations(),
    ])
    return { books, targetBook, readable, chunks, annotations }
  }, [bookId])

  const targetBook = data?.targetBook
  const readable = data?.readable || []
  const chunks = data?.chunks || []
  const annotations = data?.annotations || []
  const scopeKey = targetBook ? targetBook.id : 'library'
  const [chatCount, setChatCount] = useState(0)
  const [confirmClear, setConfirmClear] = useState(false)

  const memoryBits: string[] = []
  if (chunks.length > 0) memoryBits.push(`${chunks.length} 段正文`)
  if (annotations.length > 0) memoryBits.push(`${annotations.length} 条划线/笔记`)

  async function handleClear() {
    setConfirmClear(false)
    try {
      await clearChat(scopeKey)
      setChatCount(0)
      toast('这段对话已清空', 'ok')
    } catch (err) {
      toast(err instanceof Error ? err.message : '清空失败', 'error')
    }
  }

  return (
    <div className="page memory-page">
      <div className="subpage-tabs">
        <HomeTabs active="memory" />
      </div>
      <div className="memory-head">
        <div className="memory-head-row">
          <div>
            <p className="eyebrow">伴读</p>
            <h1 className="page-title">把读过的，再想一遍</h1>
            <p className="page-sub">
              {targetBook
                ? `正在翻《${targetBook.title}》：只依据这本书的原文和你的划线来回答。`
                : '只依据你书架上的原文与划线回答，不联网也能用；想更连贯，可以在设置里接上自己的 AI。'}
            </p>
          </div>
          {chatCount > 0 ? (
            <button type="button" className="btn btn-text memory-clear" onClick={() => setConfirmClear(true)}>
              <Icon name="trash" size={15} />
              清空对话
            </button>
          ) : null}
        </div>
        <div className="memory-scope-row">
          <div className="chips memory-scope-chips" role="group" aria-label="检索范围">
            <button
              type="button"
              className={`chip${!targetBook ? ' is-active' : ''}`}
              aria-pressed={!targetBook}
              onClick={() => navigate('/memory')}
            >
              <Icon name="shelf" size={14} />
              全部书架
            </button>
            {readable.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`chip${targetBook?.id === b.id ? ' is-active' : ''}`}
                aria-pressed={targetBook?.id === b.id}
                onClick={() => navigate(`/memory/${b.id}`)}
                title={b.title}
              >
                {b.title}
              </button>
            ))}
          </div>
          <span className="memory-index-note">
            {memoryBits.length > 0 ? `已记住 ${memoryBits.join(' · ')}` : '还没有可检索的记忆'}
          </span>
        </div>
      </div>

      <CompanionChat key={scopeKey} scopeBookId={targetBook?.id} onCountChange={setChatCount} />

      {confirmClear ? (
        <Confirm
          title="清空这段对话？"
          confirmLabel="清空"
          danger
          onCancel={() => setConfirmClear(false)}
          onConfirm={handleClear}
        >
          <p>对话记录会从本机删除，书里的划线、笔记和书签不受影响。</p>
        </Confirm>
      ) : null}
    </div>
  )
}
