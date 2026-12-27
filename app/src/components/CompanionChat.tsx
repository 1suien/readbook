// 伴读对话：本机摘录 / AI 流式回答、引用出处；供「伴读」页与阅读器侧栏复用
import { useEffect, useMemo, useRef, useState } from 'react'
import { navigate, useDbData } from '../hooks'
import { appendChat, clearChat, getAllAnnotations, getAnnotations, getBooks, getChat, getChunks } from '../lib/db'
import { aiConfigured, usePrefs } from '../lib/prefs'
import { streamAiChat } from '../lib/ai'
import { buildAiRequest, citationsFromContent, offlineAnswer, type BM25Doc } from '../lib/memory'
import { toast } from '../lib/toast'
import type { BookRow, ChatMessage, Citation } from '../types'
import { Icon } from './Icons'
import { Confirm } from './Modal'

export const MANUAL_QUESTIONS = ['慢读记里说“慢”是什么？', '记忆为什么不是仓库？', '重读有什么礼物？']
export const BOOK_QUESTIONS = ['这本书讲了什么？', '有哪些句子值得重读？', '我的划线和笔记里记下了什么？']

export function citationUrl(c: Citation): string {
  const m = /^p(\d+)$/.exec(c.chapterId)
  if (m) return `/read/${c.bookId}?page=${Math.max(0, Number(m[1]) - 1)}`
  return `/read/${c.bookId}?c=${encodeURIComponent(c.chapterId)}&at=${Math.max(0, c.offset || 0)}`
}

function renderContent(text: string) {
  const parts = text.split(/(\[\d{1,2}\])/g)
  return parts.map((p, i) => {
    if (/^\[\d{1,2}\]$/.test(p)) {
      return (
        <span key={i} className="cite-ref">
          {p}
        </span>
      )
    }
    return <span key={i}>{p}</span>
  })
}

function modeLabel(mode: ChatMessage['mode']): string {
  if (mode === 'ai') return 'AI 回答'
  if (mode === 'ai-fallback') return 'AI 未接通 · 本机摘录'
  return '本机摘录'
}

export interface CompanionChatProps {
  /** 限定在某一本书；不传则检索整个书架 */
  scopeBookId?: string
  /** 阅读器侧栏：紧凑布局，隐藏长说明、范围切换与回书架按钮 */
  compact?: boolean
  /** 自定义出处跳转（阅读器侧栏用）；不传则直接路由跳转 */
  onJumpCitation?: (c: Citation) => void
  /** 对话条数变化（页面用来显示/隐藏页头清空按钮） */
  onCountChange?: (n: number) => void
  className?: string
}

export function CompanionChat({ scopeBookId, compact = false, onJumpCitation, onCountChange, className }: CompanionChatProps) {
  const ai = usePrefs().ai
  const online = aiConfigured(ai) && ai.useAi
  const { data } = useDbData(async () => {
    const books = await getBooks()
    const targetBook = scopeBookId ? books.find((b) => b.id === scopeBookId) : undefined
    const readable = books.filter((b) => b.hasContent && b.format !== 'cbz')
    const scopeKey = targetBook ? targetBook.id : 'library'
    const scope = targetBook?.id
    const [chunks, annotations, chat] = await Promise.all([
      getChunks(scope ? [scope] : readable.map((b) => b.id)),
      scope ? getAnnotations(scope) : getAllAnnotations(),
      getChat(scopeKey),
    ])
    return { books, targetBook, readable, scopeKey, chunks, annotations, chat }
  }, [scopeBookId])

  const books = data?.books || []
  const targetBook = data?.targetBook
  const chunks = data?.chunks || []
  const annotations = data?.annotations || []
  const chat = data?.chat || []
  const scopeKey = data?.scopeKey || 'library'

  const docs: BM25Doc[] = useMemo(() => {
    const titleOf = new Map(books.map((b) => [b.id, b.title]))
    return chunks.map((c) => ({ chunk: c, bookTitle: titleOf.get(c.bookId) || '未知书籍' }))
  }, [chunks, books])

  const annsWithTitle = useMemo(() => {
    const titleOf = new Map(books.map((b) => [b.id, b.title]))
    return annotations.map((a) => ({ ...a, bookTitle: titleOf.get(a.bookId) || '未知书籍' }))
  }, [annotations, books])

  const [input, setInput] = useState('')
  const [asking, setAsking] = useState<{ question: string; mode: 'ai' | 'offline' } | null>(null)
  const [streamText, setStreamText] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const streamRef = useRef('')
  const threadRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)

  const questions = targetBook ? BOOK_QUESTIONS : MANUAL_QUESTIONS
  const busy = Boolean(asking)

  useEffect(() => {
    onCountChange?.(chat.length)
  }, [chat.length, onCountChange])

  useEffect(() => {
    const el = threadRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [chat.length, asking?.question, streamText])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  // 切换范围时中止正在进行的回答
  useEffect(() => {
    abortRef.current?.abort()
  }, [scopeBookId])

  async function ask(raw: string) {
    const question = raw.trim().slice(0, 300)
    if (!question || busy) return
    setInput('')
    setStreamText('')
    streamRef.current = ''
    await appendChat({ scope: scopeKey, role: 'user', content: question })
    setAsking({ question, mode: online ? 'ai' : 'offline' })
    const controller = new AbortController()
    abortRef.current = controller
    const ctx = {
      query: question,
      scopeBookId: targetBook?.id,
      scopeBookTitle: targetBook?.title,
      chunks: docs,
      annotations: annsWithTitle,
    }
    try {
      if (online) {
        const req = buildAiRequest(ctx)
        try {
          const text = (
            await streamAiChat(ai, req.system, req.user, {
              signal: controller.signal,
              onDelta: (d) => {
                streamRef.current += d
                setStreamText(streamRef.current)
              },
            })
          ).trim()
          const citations = citationsFromContent(text, req.citations)
          await appendChat({ scope: scopeKey, role: 'assistant', content: text, citations, mode: 'ai' })
          setStreamText('')
        } catch (err) {
          if (controller.signal.aborted) {
            const partial = streamRef.current.trim()
            if (partial) {
              const citations = citationsFromContent(partial, req.citations)
              await appendChat({
                scope: scopeKey,
                role: 'assistant',
                content: `${partial}\n\n（已停止生成）`,
                citations,
                mode: 'ai',
              })
            } else {
              toast('已停止回答', 'info')
            }
            setStreamText('')
          } else {
            const reason = err instanceof Error ? err.message : '未知错误'
            const off = offlineAnswer(ctx)
            await appendChat({
              scope: scopeKey,
              role: 'assistant',
              content: `AI 这次没接上：${reason}。\n先给你本机摘录——\n\n${off.content}`,
              citations: off.citations,
              mode: 'ai-fallback',
            })
          }
        }
      } else {
        const off = offlineAnswer(ctx)
        await appendChat({ scope: scopeKey, role: 'assistant', content: off.content, citations: off.citations, mode: 'offline' })
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : '回答失败，请再试一次', 'error')
    } finally {
      abortRef.current = null
      setAsking(null)
    }
  }

  function stop() {
    abortRef.current?.abort()
  }

  async function handleClear() {
    setConfirmClear(false)
    try {
      await clearChat(scopeKey)
      toast(compact ? '对话已清空' : '这段对话已清空', 'ok')
    } catch (err) {
      toast(err instanceof Error ? err.message : '清空失败', 'error')
    }
  }

  const scopeUnavailable = Boolean(targetBook && !targetBook.hasContent)
  const scopeNoText = Boolean(targetBook && targetBook.format === 'cbz')
  const noMemory = docs.length === 0 && annsWithTitle.length === 0

  return (
    <div className={`companion${compact ? ' companion-compact' : ''}${className ? ` ${className}` : ''}`} data-testid="companion-chat">
      <div className="memory-thread" ref={threadRef} aria-live="polite">
        {chat.length === 0 && !asking ? (
          <div className="memory-welcome">
            {!compact ? (
              <div className="memory-welcome-art" aria-hidden="true">
                <span className="seal">读</span>
              </div>
            ) : null}
            <h2 className="memory-welcome-title">
              {compact ? `问《${targetBook?.title || '这本书'}》` : targetBook ? `从《${targetBook.title}》里找答案` : '你读过的，都在这里了'}
            </h2>
            <p className="memory-welcome-text">
              {noMemory
                ? scopeUnavailable
                  ? '这本书的正文还没回到本机。重新导入原文件之后，就能接着问它。'
                  : scopeNoText
                    ? compact
                      ? '绘本是纯图片，没有可以检索的文字。'
                      : '绘本是纯图片，暂时没有可以检索的文字；去读别的书，或者回书架换一本。'
                    : '书架上的书还没有可检索的正文。导入几本书，或者先在书里划几处线，再来问。'
                : online
                  ? compact
                    ? '取回这本书里相关的段落和划线，交给 AI 组织回答，并标出出处。'
                    : '你的 AI 已开启：我会先取回书里相关的段落和划线，再交给它组织回答，并要求它标出出处。'
                  : compact
                    ? '只从原文和划线里挑句子，不编造；答案附出处，点一下回到那一页。'
                    : '现在是“本机摘录”模式：只从原文和划线里挑句子，不编造书里没有的东西。答案下面会附上出处，点一下就能翻回那一页。'}
            </p>
            {!noMemory ? (
              <div className="memory-questions">
                {!compact ? <span className="memory-questions-label">可以这样问</span> : null}
                {questions.map((q) => (
                  <button key={q} type="button" className="question-chip" onClick={() => ask(q)}>
                    <span>{q}</span>
                    <Icon name="arrowRight" size={15} />
                  </button>
                ))}
              </div>
            ) : compact ? null : (
              <div className="memory-welcome-actions">
                <button type="button" className="btn btn-primary" onClick={() => navigate('/shelf')}>
                  回书架看看
                </button>
                {targetBook ? (
                  <button type="button" className="btn btn-ghost" onClick={() => navigate(`/read/${targetBook.id}`)}>
                    开始阅读
                  </button>
                ) : null}
              </div>
            )}
          </div>
        ) : null}

        {chat.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="msg msg-user">
              <div className="msg-user-bubble">{m.content}</div>
            </div>
          ) : (
            <AssistantMessage key={m.id} message={m} books={books} onJump={onJumpCitation} />
          ),
        )}

        {asking ? (
          <div className="msg msg-assistant">
            <div className="msg-assistant-card is-pending">
              <div className="msg-meta">
                <span className="msg-mode">
                  <Icon name="memory" size={13} />
                  {asking.mode === 'ai' ? 'AI 正在翻书' : '正在翻书'}
                </span>
              </div>
              <div className="msg-question-echo">「{asking.question}」</div>
              {streamText ? (
                <div className="msg-content">{renderContent(streamText)}</div>
              ) : (
                <div className="msg-typing" aria-label="正在思考">
                  <span />
                  <span />
                  <span />
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div className="memory-composer">
        {scopeUnavailable ? (
          <p className="composer-note composer-note-warn">
            <Icon name="info" size={14} />
            {compact ? (
              '这本书的正文还没回到本机，重新导入后记忆才会补齐。'
            ) : (
              <>
                《{targetBook?.title}》的正文还没回到本机，回答可能不完整；重新导入后记忆才会补齐。
                <button type="button" className="link-btn" onClick={() => navigate(targetBook ? `/read/${targetBook.id}` : '/shelf')}>
                  去处理
                </button>
              </>
            )}
          </p>
        ) : null}
        {scopeNoText ? (
          <p className="composer-note">
            <Icon name="info" size={14} />
            绘本没有可检索的文字，所以只能聊个空白；换一本书再问吧。
          </p>
        ) : null}
        <form
          className="composer-box"
          onSubmit={(e) => {
            e.preventDefault()
            ask(input)
          }}
        >
          <textarea
            ref={inputRef}
            value={input}
            rows={1}
            maxLength={300}
            placeholder={targetBook ? `问问《${targetBook.title}》…` : '问问你读过的书，比如：重读有什么礼物？'}
            aria-label="向阅读记忆提问"
            data-testid={compact ? 'panel-composer-input' : undefined}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                ask(input)
              }
            }}
          />
          {busy ? (
            <button type="button" className="composer-send composer-stop" onClick={stop} aria-label="停止回答" title="停止回答">
              <span className="stop-square" aria-hidden="true" />
            </button>
          ) : (
            <button type="submit" className="composer-send" disabled={!input.trim()} aria-label="发送问题" data-testid="memory-send">
              <Icon name="send" size={18} />
            </button>
          )}
        </form>
        <div className="composer-meta">
          <span className="composer-mode">
            <span className={`mode-dot${online ? ' is-online' : ''}`} aria-hidden="true" />
            {online ? (
              compact ? (
                <span>
                  AI · <code>{ai.model}</code>
                </span>
              ) : (
                <span>
                  AI 回答已开启 · 模型 <code>{ai.model}</code>
                </span>
              )
            ) : ai.useAi ? (
              <span>{compact ? '缺接口或密钥 · 用本机摘录' : 'AI 回答已开启，但还缺接口地址或密钥，先用本机摘录'}</span>
            ) : (
              <span>{compact ? '本机摘录 · 离线' : '本机摘录模式 · 不联网、不调用任何 AI'}</span>
            )}
          </span>
          {compact && chat.length > 0 ? (
            <button
              type="button"
              className="link-btn rp-clear-btn"
              onClick={() => setConfirmClear(true)}
              disabled={busy}
              aria-label="清空对话"
            >
              <Icon name="trash" size={13} />
              清空
            </button>
          ) : null}
          <button type="button" className="link-btn" onClick={() => navigate('/settings')}>
            {online || ai.useAi ? 'AI 设置' : compact ? '启用 AI' : '启用 AI 回答'}
            <Icon name="chevronRight" size={13} />
          </button>
        </div>
      </div>

      {compact && confirmClear ? (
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

function AssistantMessage({
  message,
  books,
  onJump,
}: {
  message: ChatMessage
  books: BookRow[]
  onJump?: (c: Citation) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const citations = message.citations || []
  const isOfflineLike = message.mode !== 'ai'
  return (
    <div className="msg msg-assistant">
      <div className="msg-assistant-card">
        <div className="msg-meta">
          <span className="msg-mode">
            <Icon name="memory" size={13} />
            {modeLabel(message.mode)}
          </span>
          {isOfflineLike ? <span className="msg-mode-hint">只摘录书中原句，不替书下结论</span> : null}
        </div>
        <div className="msg-content">{renderContent(message.content)}</div>
        {citations.length > 0 ? (
          <div className="msg-sources">
            <div className="msg-sources-label">
              <Icon name="bookOpen" size={13} />
              出处 · 点击跳回原文
            </div>
            <div className="source-list">
              {(expanded ? citations : citations.slice(0, 3)).map((c) => {
                const book = books.find((b) => b.id === c.bookId)
                return (
                  <button
                    key={`${c.n}-${c.bookId}-${c.chapterId}-${c.offset}`}
                    type="button"
                    className="source-card"
                    onClick={() => (onJump ? onJump(c) : navigate(citationUrl(c)))}
                    title={book?.title ? `《${book.title}》` : c.bookTitle}
                  >
                    <span className="source-n">{c.n}</span>
                    <span className="source-body">
                      <span className="source-head">
                        《{c.bookTitle}》{c.chapterTitle ? ` · ${c.chapterTitle}` : ''}
                      </span>
                      <span className="source-text">{c.text.length > 96 ? `${c.text.slice(0, 96)}…` : c.text}</span>
                    </span>
                    <Icon name="arrowRight" size={15} className="source-arrow" />
                  </button>
                )
              })}
            </div>
            {citations.length > 3 ? (
              <button type="button" className="link-btn source-more" onClick={() => setExpanded((v) => !v)}>
                {expanded ? '收起出处' : `还有 ${citations.length - 3} 处出处`}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
