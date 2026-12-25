// OpenAI 兼容的流式对话（BYOK：Key 只保存在本机 localStorage）
import type { AiConfig } from '../types'

export interface StreamOptions {
  onDelta?: (text: string) => void
  signal?: AbortSignal
  timeoutMs?: number
}

function endpointOf(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('还没有填写接口地址')
  if (/\/chat\/completions$/.test(base)) return base
  if (/\/v\d+$/.test(base)) return `${base}/chat/completions`
  return `${base}/chat/completions`
}

function describeHttpError(status: number, bodyText: string): string {
  let detail = ''
  try {
    const j = JSON.parse(bodyText)
    detail = j?.error?.message || j?.message || ''
  } catch {
    detail = (bodyText || '').slice(0, 200)
  }
  const map: Record<number, string> = {
    400: '请求参数不对（400）',
    401: 'API Key 无效或已过期（401）',
    403: '没有权限调用这个模型（403）',
    404: '接口地址或模型名不存在（404）',
    408: '请求超时（408）',
    413: '上下文太长（413）',
    429: '请求过于频繁或额度不足（429）',
    500: 'AI 服务内部错误（500）',
    502: 'AI 服务网关错误（502）',
    503: 'AI 服务暂时不可用（503）',
  }
  const head = map[status] || `请求失败（${status}）`
  return detail ? `${head}：${detail}` : head
}

export async function streamAiChat(ai: AiConfig, system: string, user: string, opts: StreamOptions = {}): Promise<string> {
  if (!ai.baseUrl.trim()) throw new Error('还没有填写接口地址（设置 → AI 助手）')
  if (!ai.apiKey.trim()) throw new Error('还没有填写 API Key（设置 → AI 助手）')
  if (!ai.model.trim()) throw new Error('还没有填写模型名（设置 → AI 助手）')
  const url = endpointOf(ai.baseUrl)
  const controller = new AbortController()
  const timeoutMs = opts.timeoutMs ?? 90000
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onOuterAbort = () => controller.abort()
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort()
    else opts.signal.addEventListener('abort', onOuterAbort, { once: true })
  }

  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ai.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: ai.model.trim(),
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        stream: true,
        temperature: 0.3,
      }),
      signal: controller.signal,
    })
  } catch (err) {
    clearTimeout(timer)
    if (opts.signal?.aborted) throw new Error('已取消')
    if ((err as Error)?.name === 'AbortError') throw new Error(`连接 AI 服务超时（${Math.round(timeoutMs / 1000)} 秒）`)
    throw new Error('无法连接 AI 服务：请检查网络、接口地址，或确认该服务允许跨域访问')
  }

  try {
    if (!res.ok) {
      const bodyText = await res.text().catch(() => '')
      throw new Error(describeHttpError(res.status, bodyText))
    }
    const ct = res.headers.get('content-type') || ''
    if (!res.body || !ct.includes('text/event-stream')) {
      // 有些兼容服务不支持流式，返回普通 JSON
      const text = await res.text()
      let content = ''
      try {
        const data = JSON.parse(text)
        content = data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text || ''
      } catch {
        throw new Error('AI 服务返回了无法解析的内容')
      }
      if (!content) throw new Error('AI 服务没有返回内容')
      opts.onDelta?.(content)
      return content
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''
    let full = ''
    let done = false
    while (!done) {
      const { value, done: rd } = await reader.read()
      if (rd) break
      buffer += decoder.decode(value, { stream: true })
      let nl: number
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).replace(/\r$/, '')
        buffer = buffer.slice(nl + 1)
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith(':')) continue
        if (!trimmed.startsWith('data:')) continue
        const payload = trimmed.slice(5).trim()
        if (payload === '[DONE]') {
          done = true
          break
        }
        try {
          const data = JSON.parse(payload)
          const delta = data?.choices?.[0]?.delta?.content ?? data?.choices?.[0]?.text ?? data?.choices?.[0]?.message?.content ?? ''
          if (typeof delta === 'string' && delta) {
            full += delta
            opts.onDelta?.(delta)
          }
        } catch {
          /* 忽略不完整或非 JSON 的 SSE 数据 */
        }
      }
    }
    if (!full.trim()) throw new Error('AI 服务没有返回内容（请检查模型名是否正确）')
    return full
  } catch (err) {
    if (opts.signal?.aborted) throw new Error('已取消')
    const e = err as Error
    if (e?.name === 'AbortError') throw new Error(`AI 服务响应超时（${Math.round(timeoutMs / 1000)} 秒）`)
    throw err
  } finally {
    clearTimeout(timer)
    if (opts.signal) opts.signal.removeEventListener('abort', onOuterAbort)
  }
}

/** 设置页的「测试连接」：发一条极短的请求 */
export async function testAiConnection(ai: AiConfig): Promise<string> {
  const reply = await streamAiChat(ai, '你是一个连接测试助手，只回复用户要求的内容，不要添加任何解释。', '请只回复四个字：连接成功', {
    timeoutMs: 30000,
  })
  return reply.trim()
}
