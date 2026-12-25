// 阅读记忆：分块、BM25 检索、离线摘录式回答、AI 上下文构造
import type { Annotation, Chapter, Chunk, Citation } from '../types'

export function chapterToText(chapter: Chapter): string {
  return chapter.blocks.map((b) => b.text).join('\n')
}

export interface ChapterSentence {
  /** 所属块（chapter.blocks 下标） */
  bi: number
  /** 块内局部起止 */
  start: number
  end: number
  /** 在 chapterToText 中的起止 */
  chapterStart: number
  chapterEnd: number
  text: string
}

/** 把一章切成句子，偏移同时给出块内局部与整章坐标（与 chapterToText 对齐），供逐句聚焦与阅读器使用 */
export function chapterSentences(chapter: Chapter): ChapterSentence[] {
  const out: ChapterSentence[] = []
  let base = 0
  chapter.blocks.forEach((b, bi) => {
    for (const s of splitSentences(b.text)) {
      out.push({ bi, start: s.start, end: s.end, chapterStart: base + s.start, chapterEnd: base + s.end, text: s.text })
    }
    base += b.text.length + 1
  })
  return out
}

/** 判断某本书的章节列表是否可作为可重排文字阅读（flow） */
export function chapterToTextWithHeadings(chapter: Chapter): string {
  return chapter.blocks
    .map((b) => {
      if (b.type === 'h1' || b.type === 'h2' || b.type === 'h3') return `## ${b.text}`
      if (b.type === 'li') return `- ${b.text}`
      if (b.type === 'quote') return `> ${b.text}`
      return b.text
    })
    .join('\n')
}

function splitSentences(text: string): { start: number; end: number; text: string }[] {
  const out: { start: number; end: number; text: string }[] = []
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const next = text[i + 1] || ''
    const isEnd =
      '。！？!?；;'.includes(ch) ||
      (ch === '.' && (next === '' || /\s/.test(next))) ||
      (ch === '.' && /["'”’)]/.test(next))
    if (!isEnd) continue
    let end = i + 1
    // 把连续的收尾标点和引号一起纳入
    while (end < text.length && /[。！？!?；;.”"’'」』）)]/.test(text[end])) end++
    const piece = text.slice(start, end).trim()
    if (piece) out.push({ start, end, text: piece })
    i = end - 1
    start = end
  }
  if (start < text.length) {
    const piece = text.slice(start).trim()
    if (piece) out.push({ start, end: text.length, text: piece })
  }
  // 过长的句子再按逗号/分号切开
  const refined: { start: number; end: number; text: string }[] = []
  for (const s of out) {
    if (s.text.length <= 220) {
      refined.push(s)
      continue
    }
    let segStart = 0
    for (let i = 0; i < s.text.length; i++) {
      if ('，,、：:'.includes(s.text[i]) && i - segStart >= 60) {
        const piece = s.text.slice(segStart, i + 1).trim()
        if (piece) refined.push({ start: s.start + segStart, end: s.start + i + 1, text: piece })
        segStart = i + 1
      }
    }
    const rest = s.text.slice(segStart).trim()
    if (rest) refined.push({ start: s.start + segStart, end: s.end, text: rest })
  }
  return refined
}

/** 把一章切成适合检索的小块（按句聚合，约 240 字一块），偏移对齐 chapterToText */
export function chunkChapter(chapter: Chapter): { start: number; end: number; text: string }[] {
  const flat = chapterToText(chapter)
  const flatLen = flat.length
  const blocks = chapter.blocks
  // 每块在 flat 中的起始偏移
  const offsets: number[] = []
  let pos = 0
  for (const b of blocks) {
    offsets.push(pos)
    pos += b.text.length + 1
  }
  const sentences: { start: number; end: number; text: string }[] = []
  blocks.forEach((b, bi) => {
    const base = offsets[bi]
    for (const s of splitSentences(b.text)) {
      sentences.push({ start: base + s.start, end: base + s.end, text: s.text })
    }
  })
  const chunks: { start: number; end: number; text: string }[] = []
  const TARGET = 240
  let curStart = -1
  let curEnd = -1
  let curText = ''
  const flush = () => {
    if (curText) {
      chunks.push({ start: curStart, end: Math.min(flatLen, curEnd), text: curText.trim() })
    }
    curStart = -1
    curEnd = -1
    curText = ''
  }
  for (const s of sentences) {
    if (curStart < 0) {
      curStart = s.start
      curEnd = s.end
      curText = s.text
    } else if (curText.length + s.text.length + 1 <= TARGET * 1.5 && curText.length < TARGET) {
      curText += (curText.endsWith(' ') ? '' : ' ') + s.text
      curEnd = s.end
    } else {
      flush()
      curStart = s.start
      curEnd = s.end
      curText = s.text
    }
    if (curText.length >= TARGET) flush()
  }
  flush()
  return chunks
}

export function buildFlowChunks(bookId: string, chapters: Chapter[]): Chunk[] {
  const out: Chunk[] = []
  let ord = 0
  for (const ch of chapters) {
    for (const c of chunkChapter(ch)) {
      out.push({
        bookId,
        chapterId: ch.id,
        chapterTitle: ch.title,
        ord: ord++,
        text: c.text,
        start: c.start,
        end: c.end,
      })
    }
  }
  return out
}

export function buildPdfChunks(bookId: string, textPages: string[]): Chunk[] {
  const out: Chunk[] = []
  let ord = 0
  textPages.forEach((text, i) => {
    const t = (text || '').trim()
    if (!t) return
    const pieces = t.length > 500 ? splitLongText(t) : [t]
    for (const piece of pieces) {
      out.push({
        bookId,
        chapterId: `p${i + 1}`,
        chapterTitle: `第 ${i + 1} 页`,
        ord: ord++,
        text: piece,
        start: 0,
        end: piece.length,
      })
    }
  })
  return out
}

function splitLongText(text: string): string[] {
  const pieces: string[] = []
  let cur = ''
  for (const s of splitSentences(text)) {
    if (cur && cur.length + s.text.length > 380) {
      pieces.push(cur.trim())
      cur = ''
    }
    cur += (cur && !/[\u4e00-\u9fff]/.test(s.text[0]) ? ' ' : '') + s.text
  }
  if (cur.trim()) pieces.push(cur.trim())
  return pieces
}

// ---------------- 检索 ----------------

const STOP = new Set(
  'the a an of and to in is was it that for on with as at by this be are from or but not you your i my we he she they his her their them so if then than there what which who how why when where about into over after before can could would should will do does did have has had me our us its'.split(
    ' ',
  ),
)

export function tokenize(text: string): string[] {
  const tokens: string[] = []
  const lower = (text || '').toLowerCase()
  // 英文/数字词
  const words = lower.match(/[a-z0-9]+(?:['’-][a-z0-9]+)*/g) || []
  for (const w of words) {
    if (w.length < 2 || STOP.has(w)) continue
    tokens.push(w)
  }
  // 中文：按连续汉字取二元组（单字则取单字）
  const cjkRuns = lower.match(/[\u3400-\u4dbf\u4e00-\u9fff]+/g) || []
  for (const run of cjkRuns) {
    const chars = Array.from(run)
    if (chars.length === 1) tokens.push(chars[0])
    else {
      for (let i = 0; i < chars.length - 1; i++) tokens.push(chars[i] + chars[i + 1])
    }
  }
  return tokens
}

export type ScoredChunk = { chunk: Chunk; bookTitle: string; score: number }

export interface BM25Doc {
  chunk: Chunk
  bookTitle: string
}

export function searchChunks(query: string, docs: BM25Doc[], topK = 6): ScoredChunk[] {
  const qTokens = Array.from(new Set(tokenize(query)))
  if (qTokens.length === 0 || docs.length === 0) return []
  const tokenized = docs.map((d) => {
    const toks = tokenize(d.chunk.text)
    const tf = new Map<string, number>()
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1)
    return { tf, dl: toks.length }
  })
  const N = docs.length
  const avgdl = tokenized.reduce((s, d) => s + d.dl, 0) / N || 1
  const df = new Map<string, number>()
  for (const d of tokenized) {
    for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1)
  }
  const k1 = 1.2
  const b = 0.75
  const scored: ScoredChunk[] = []
  docs.forEach((doc, i) => {
    const { tf, dl } = tokenized[i]
    let score = 0
    for (const q of qTokens) {
      const f = tf.get(q)
      if (!f) continue
      const dfi = df.get(q) || 0
      const idf = Math.log(1 + (N - dfi + 0.5) / (dfi + 0.5))
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * dl) / avgdl)))
    }
    if (score > 0) scored.push({ chunk: doc.chunk, bookTitle: doc.bookTitle, score })
  })
  scored.sort((a, b2) => b2.score - a.score)
  return scored.slice(0, topK)
}

// ---------------- 句子挑选与引用 ----------------

interface Quote {
  text: string
  bookId: string
  bookTitle: string
  chapterId: string
  chapterTitle: string
  offset: number
}

function makeCitation(n: number, q: Quote): Citation {
  return {
    n,
    bookId: q.bookId,
    bookTitle: q.bookTitle,
    chapterId: q.chapterId,
    chapterTitle: q.chapterTitle,
    offset: q.offset,
    text: q.text,
  }
}

function sentenceScore(sentence: string, qTokens: Set<string>): number {
  const toks = new Set(tokenize(sentence))
  let hit = 0
  for (const q of qTokens) if (toks.has(q)) hit++
  return hit
}

function isAnnotationIntent(q: string): boolean {
  return /(划线|笔记|批注|标记|划了|写了|摘录|摘抄|高亮|highlight|note|回顾|复习|忘了什么|记得什么|最近看|读过的书|读过什么)/.test(q)
}

function isSummaryIntent(q: string): boolean {
  return /(讲了什么|讲什么|讲的是|说了什么|内容|大意|主旨|总结|概括|简介|介绍|是什么书|这本书|这本书讲|回顾一下这本书|梳理)/.test(q)
}

export interface OfflineInput {
  query: string
  scopeBookId?: string
  scopeBookTitle?: string
  chunks: BM25Doc[]
  annotations: (Annotation & { bookTitle: string })[]
}

export interface OfflineResult {
  content: string
  citations: Citation[]
}

function annotationQuotes(annotations: (Annotation & { bookTitle: string })[], query: string, limit: number): Quote[] {
  const qTokens = new Set(tokenize(query))
  const scored = annotations.map((a) => {
    const hay = `${a.text} ${a.note}`
    const s = sentenceScore(hay, qTokens)
    return { a, s }
  })
  scored.sort((x, y) => {
    if (y.s !== x.s) return y.s - x.s
    return y.a.updatedAt - x.a.updatedAt
  })
  let picked = scored.filter((x) => x.s > 0).slice(0, limit)
  if (picked.length === 0) picked = scored.slice(0, limit)
  return picked.map(({ a }) => ({
    text: a.note ? `${a.text}（笔记：${a.note}）` : a.text,
    bookId: a.bookId,
    bookTitle: a.bookTitle,
    chapterId: a.chapterId,
    chapterTitle: '',
    offset: a.start,
  }))
}

/** 离线摘录式回答：从检索到的原文与划線里挑句子，带引用 */
export function offlineAnswer(input: OfflineInput): OfflineResult {
  const { query, chunks, annotations, scopeBookId, scopeBookTitle } = input
  const q = query.trim()
  const scopeLabel = scopeBookTitle ? `《${scopeBookTitle}》` : '你的书架'
  const qTokens = new Set(tokenize(q))
  const quotes: Quote[] = []

  if (isAnnotationIntent(q)) {
    const ann = annotationQuotes(annotations, q, 4)
    if (ann.length > 0) {
      quotes.push(...ann)
      const content = [
        `从${scopeLabel}的划线、笔记里，找到这几处（按相关度与最近时间）：`,
        '',
        ...quotes.map((x, i) => `${i + 1}. “${x.text}” [${i + 1}]`),
        '',
        '如果想补齐某一处的上下文，点引用就能跳回原文。',
      ].join('\n')
      return { content, citations: quotes.slice(0, 4).map((x, i) => makeCitation(i + 1, x)) }
    }
  }

  if (isSummaryIntent(q)) {
    if (chunks.length === 0) {
      const content = `《${scopeBookTitle || '这本书'}》目前没有可检索的文字内容（可能是图片型 PDF/CBZ，或还没导入）。`
      return { content, citations: [] }
    }
    // 取开头与中后部的代表性句子
    const picks: BM25Doc[] = []
    const n = chunks.length
    const idxs = n <= 2 ? [0] : [0, Math.floor(n / 3), Math.floor((n * 2) / 3)]
    for (const i of idxs) if (chunks[i] && picks.indexOf(chunks[i]) < 0) picks.push(chunks[i])
    for (const d of picks) {
      const sents = splitSentences(d.chunk.text)
      if (sents.length === 0) continue
      quotes.push({
        text: sents[0].text,
        bookId: d.chunk.bookId,
        bookTitle: d.bookTitle,
        chapterId: d.chunk.chapterId,
        chapterTitle: d.chunk.chapterTitle,
        offset: d.chunk.start + sents[0].start,
      })
    }
    if (quotes.length > 0) {
      const content = [
        `${scopeLabel}的要点，可以先从这几句原文拾起：`,
        '',
        ...quotes.map((x, i) => `${i + 1}. “${x.text}” [${i + 1}]`),
        '',
        '这是离线摘录模式：只重新排列书里已有的句子，不替书下结论。想要一段连贯的概括，可以在设置里配置 AI。',
      ].join('\n')
      return { content, citations: quotes.slice(0, 4).map((x, i) => makeCitation(i + 1, x)) }
    }
  }

  // 普通问题：检索 + 摘句
  const hits = searchChunks(q, chunks, 5)
  if (hits.length === 0) {
    // 也许问题指向划线
    const ann = annotationQuotes(annotations, q, 3)
    if (ann.length > 0 && annotations.length > 0) {
      const content = [
        `没有在${scopeLabel}的正文里找到与「${q}」直接相关的句子，不过你的划线与笔记里有一些相关记录：`,
        '',
        ...ann.map((x, i) => `${i + 1}. “${x.text}” [${i + 1}]`),
        '',
        '也可以换几个更具体的关键词再问问看。',
      ].join('\n')
      return { content, citations: ann.slice(0, 3).map((x, i) => makeCitation(i + 1, x)) }
    }
    return {
      content: `没有在${scopeLabel}里找到与「${q}」直接相关的内容。\n\n可以试试换几个关键词，或者先多读几章、多划几处线，再来问我。`,
      citations: [],
    }
  }

  // 在每条检索结果里挑得分最高的句子
  const picked: Quote[] = []
  for (const hit of hits) {
    const sents = splitSentences(hit.chunk.text)
    if (sents.length === 0) continue
    let best = -1
    let bestScore = -1
    sents.forEach((s, i) => {
      const sc = sentenceScore(s.text, qTokens) + (i === 0 ? 0.2 : 0)
      if (sc > bestScore) {
        bestScore = sc
        best = i
      }
    })
    if (best < 0) continue
    const s = sents[best]
    picked.push({
      text: s.text,
      bookId: hit.chunk.bookId,
      bookTitle: hit.bookTitle,
      chapterId: hit.chunk.chapterId,
      chapterTitle: hit.chunk.chapterTitle,
      offset: hit.chunk.start + s.start,
    })
    if (picked.length >= 3) break
  }
  if (picked.length === 0) {
    return { content: `找到了相关段落，但没能从中摘出合适的句子。可以换个问法再试试。`, citations: [] }
  }
  const content = [
    `在${scopeLabel}里，找到 ${picked.length} 处与「${q}」相关的原文：`,
    '',
    ...picked.map((x, i) => `${i + 1}. “${x.text}”${x.chapterTitle ? ` —— ${x.chapterTitle}` : ''} [${i + 1}]`),
    '',
    '以上是离线摘录：只取出书中已有的句子，不添加书里没有的内容。',
  ].join('\n')
  return { content, citations: picked.map((x, i) => makeCitation(i + 1, x)) }
}

// ---------------- AI 上下文 ----------------

export interface AiContextInput {
  query: string
  scopeBookId?: string
  scopeBookTitle?: string
  chunks: BM25Doc[]
  annotations: (Annotation & { bookTitle: string })[]
}

export interface AiRequest {
  system: string
  user: string
  citations: Citation[]
}

export function buildAiRequest(input: AiContextInput): AiRequest {
  const { query, chunks, annotations, scopeBookId, scopeBookTitle } = input
  const q = query.trim()
  const sources: Citation[] = []
  const parts: string[] = []

  const addSource = (c: Omit<Citation, 'n'>) => {
    const n = sources.length + 1
    sources.push({ ...c, n })
    parts.push(`[${n}] 《${c.bookTitle}》${c.chapterTitle ? ` · ${c.chapterTitle}` : ''}\n${c.text}`)
  }

  const annIntent = isAnnotationIntent(q)
  // 划线/笔记：先放与问题相关的划线
  const annScored = annotations
    .map((a) => ({ a, s: sentenceScore(`${a.text} ${a.note}`, new Set(tokenize(q))) }))
    .sort((x, y) => (y.s !== x.s ? y.s - x.s : y.a.updatedAt - x.a.updatedAt))
  const annPick = (annIntent ? annScored : annScored.filter((x) => x.s > 0)).slice(0, annIntent ? 4 : 3)
  if (annIntent) {
    for (const { a } of annPick) {
      addSource({
        bookId: a.bookId,
        bookTitle: a.bookTitle,
        chapterId: a.chapterId,
        chapterTitle: '',
        offset: a.start,
        text: a.note ? `${a.text}\n（我的笔记：${a.note}）` : a.text,
      })
    }
  }

  // 正文检索
  const hits = searchChunks(q, chunks, 6)
  if (!annIntent || hits.length > 0) {
    for (const h of hits) {
      if (parts.length >= 8) break
      addSource({
        bookId: h.chunk.bookId,
        bookTitle: h.bookTitle,
        chapterId: h.chunk.chapterId,
        chapterTitle: h.chunk.chapterTitle,
        offset: h.chunk.start,
        text: h.chunk.text,
      })
    }
  }
  if (!annIntent) {
    for (const { a } of annPick) {
      addSource({
        bookId: a.bookId,
        bookTitle: a.bookTitle,
        chapterId: a.chapterId,
        chapterTitle: '',
        offset: a.start,
        text: a.note ? `${a.text}\n（我的笔记：${a.note}）` : a.text,
      })
    }
  }
  // 汇总类问题：补上前后文块，便于概括
  if (isSummaryIntent(q) && chunks.length > 0) {
    const n = chunks.length
    const extra: BM25Doc[] = []
    for (const i of [0, Math.floor(n / 3), Math.floor((n * 2) / 3), n - 1]) {
      if (chunks[i] && !hits.some((h) => h.chunk === chunks[i].chunk) && !extra.some((e) => e.chunk === chunks[i].chunk)) extra.push(chunks[i])
    }
    for (const d of extra) {
      if (parts.length >= 8) break
      addSource({
        bookId: d.chunk.bookId,
        bookTitle: d.bookTitle,
        chapterId: d.chunk.chapterId,
        chapterTitle: d.chunk.chapterTitle,
        offset: d.chunk.start,
        text: d.chunk.text,
      })
    }
  }

  const scopeText = scopeBookTitle ? `《${scopeBookTitle}》` : '我的整个书架'
  const system = [
    '你是「readbook」里的阅读助手，帮助读者回忆、梳理和重读他们自己读过、划过线的内容。',
    '只能依据下方【阅读记忆】里给出的片段来回答；不要编造书里没有的内容，也不要用外部知识补齐情节。',
    '引用原文或笔记时，在对应句子后面用 [1]、[2] 这样的编号标注来源，编号必须是【阅读记忆】里出现过的编号。',
    '如果给出的片段不足以回答，就直说“在目前的阅读记忆里没有找到直接依据”，并建议读者多读几段或换个问法。',
    '回答使用简体中文（除非问题用其他语言），语气安静、克制，先给结论或梳理，再给必要的引文；一般不超过 260 字。',
    '不要输出与问题无关的客套话，不要复述本提示。',
  ].join('\n')
  const user = [
    `【问题】${q}`,
    '',
    `【检索范围】${scopeText}`,
    '',
    '【阅读记忆】',
    parts.length ? parts.join('\n\n') : '（没有检索到相关的正文或划线；请如实说明没有找到依据，不要编造。）',
  ].join('\n')

  return { system, user, citations: sources }
}

/** 从回答文本里解析 [n] 引用，返回对应的 citation 列表（保序去重） */
export function citationsFromContent(content: string, sources: Citation[]): Citation[] {
  const used: number[] = []
  const re = /\[(\d{1,2})\]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(content))) {
    const n = Number(m[1])
    if (n >= 1 && n <= sources.length && !used.includes(n)) used.push(n)
  }
  if (used.length === 0) return sources.slice(0, 3)
  return used.map((n) => sources[n - 1])
}

// ---------------- 全文查找（阅读器内搜索） ----------------

export interface Match {
  chapterId: string
  chapterIndex: number
  offset: number
  snippet: string
}

export function findInChapters(chapters: Chapter[], query: string, limit = 80): Match[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const out: Match[] = []
  chapters.forEach((ch, ci) => {
    const text = chapterToText(ch)
    const lower = text.toLowerCase()
    let from = 0
    while (out.length < limit) {
      const idx = lower.indexOf(q, from)
      if (idx < 0) break
      const start = Math.max(0, idx - 24)
      const end = Math.min(text.length, idx + q.length + 30)
      out.push({
        chapterId: ch.id,
        chapterIndex: ci,
        offset: idx,
        snippet: `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\n/g, ' ')}${end < text.length ? '…' : ''}`,
      })
      from = idx + Math.max(1, q.length)
    }
  })
  return out
}
