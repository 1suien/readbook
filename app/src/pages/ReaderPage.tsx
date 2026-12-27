// 阅读器页面：把内容、批注、偏好、计时与浮动工具栏串起来
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { navigate, useDbData } from '../hooks'
import { usePrefs, setReaderPrefs, resetReaderPrefs } from '../lib/prefs'
import {
  addAnnotation,
  addBookmark,
  addReading,
  getAnnotations,
  getBook,
  getBookmarks,
  getContent,
  markOpened,
  removeAnnotation,
  removeBookmark,
  saveProgress,
  updateAnnotation,
} from '../lib/db'
import type { Annotation, BookContent, Bookmark, BookProgress, Citation, HlColor, PdfOutlineItem, ReaderFlip } from '../types'
import { FlowReader, type FlowReaderHandle } from '../components/reader/FlowReader'
import { PagedReader, type PagedReaderHandle } from '../components/reader/PagedReader'
import { ScrollPagedReader } from '../components/reader/ScrollPagedReader'
import { VerticalReader, type VerticalReaderHandle } from '../components/reader/VerticalReader'
import { NoteEditor, type NoteDraft } from '../components/reader/NoteEditor'
import { AaSheet, FlowSearchSheet, MarksSheet, PdfSearchSheet } from '../components/reader/Sheets'
import { ReaderPanel, type PanelKind } from '../components/reader/ReaderPanel'
import type { ReaderJump, ReaderState } from '../components/reader/types'
import { Icon } from '../components/Icons'
import { BookInfoSheet } from '../components/BookInfoSheet'
import { extractPdfOutline } from '../lib/pdf'
import { toast } from '../lib/toast'
import { clamp } from '../lib/util'

export interface ReaderPageProps {
  id: string
  query: URLSearchParams
}

type SheetKind = null | 'search' | 'aa' | 'marks'

interface NoteTarget {
  draft: NoteDraft
  chapterId: string
}

function emptyState(): ReaderState {
  return {
    kind: 'flow',
    chapterIndex: 0,
    chapterId: '',
    chapterTitle: '',
    page: 0,
    pageCount: 1,
    offset: 0,
    percent: 0,
    excerpt: '',
  }
}

export function ReaderPage({ id, query }: ReaderPageProps) {
  const queryRef = useRef(query)
  const allPrefs = usePrefs()
  const readerPrefs = allPrefs.reader
  const vertical = readerPrefs.flip === 'vertical'

  // ---- 轻量数据（书、批注、书签）：随 DB 变化刷新 ----
  const { data: meta } = useDbData(
    async () => {
      const book = await getBook(id)
      if (!book) return { book: undefined, annotations: [] as Annotation[], bookmarks: [] as Bookmark[] }
      const [annotations, bookmarks] = await Promise.all([getAnnotations(id), getBookmarks(id)])
      return { book, annotations, bookmarks }
    },
    [id],
  )
  const book = meta?.book
  const annotations = meta?.annotations || []
  const bookmarks = meta?.bookmarks || []
  const annsRef = useRef<Annotation[]>(annotations)
  annsRef.current = annotations
  const bmsRef = useRef<Bookmark[]>(bookmarks)
  bmsRef.current = bookmarks

  // ---- 正文单独加载一次，避免每次计时/进度写入都重读大文件 ----
  const [content, setContent] = useState<BookContent | null>(null)
  const [contentErr, setContentErr] = useState<string | null>(null)
  const [contentTick, setContentTick] = useState(0)
  const hasContent = Boolean(book?.hasContent)

  useEffect(() => {
    if (!hasContent) {
      setContent(null)
      return
    }
    let alive = true
    setContentErr(null)
    getContent(id)
      .then((c) => {
        if (!alive) return
        if (!c) {
          setContentErr('没有找到这本书的正文')
          return
        }
        setContent(c)
      })
      .catch((e) => {
        if (!alive) return
        setContentErr(e?.message ? `正文读取失败：${e.message}` : '正文读取失败')
      })
    return () => {
      alive = false
    }
  }, [id, hasContent, contentTick])

  useEffect(() => {
    void markOpened(id).catch(() => {
      /* 忽略：书可能已被删除 */
    })
  }, [id])

  // ---- 初始定位（只算一次） ----
  const [initial, setInitial] = useState<{ chapterId?: string; offset?: number; page?: number } | null>(null)
  useEffect(() => {
    if (initial !== null || !content || !book) return
    const q = queryRef.current
    if (content.kind === 'flow') {
      const chapters = content.chapters
      const qc = q.get('c')
      const qat = Number(q.get('at'))
      let chapterId: string | undefined
      let offset = 0
      if (qc && chapters.some((c) => c.id === qc)) {
        chapterId = qc
        offset = Number.isFinite(qat) ? Math.max(0, qat) : 0
      } else if (book.progress && chapters.some((c) => c.id === book.progress!.chapterId)) {
        chapterId = book.progress.chapterId
        offset = Math.max(0, book.progress.offset || 0)
      }
      setInitial({ chapterId: chapterId || chapters[0]?.id, offset })
    } else {
      const total = content.kind === 'pdf' ? content.pageCount : content.pages.length
      const qp = q.get('page')
      const qn = qp != null && qp !== '' ? Number(qp) : NaN
      const fromQuery = Number.isFinite(qn) ? qn : null
      const fromProgress = typeof book.progress?.page === 'number' ? book.progress.page : null
      const target = fromQuery != null ? fromQuery : fromProgress != null ? fromProgress : 0
      setInitial({ page: clamp(Math.round(target), 0, Math.max(0, total - 1)) })
    }
  }, [initial, content, book])

  // ---- 阅读状态 / 界面 chrome ----
  const flowRef = useRef<FlowReaderHandle | null>(null)
  const verticalRef = useRef<VerticalReaderHandle | null>(null)
  const pagedRef = useRef<PagedReaderHandle | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const stateRef = useRef<ReaderState | null>(null)
  const [viewState, setViewState] = useState<ReaderState | null>(null)
  const [chrome, setChrome] = useState(true)
  const [sheet, setSheet] = useState<SheetKind>(null)
  const [noteTarget, setNoteTarget] = useState<NoteTarget | null>(null)
  const [infoOpen, setInfoOpen] = useState(false)
  const [zoom, setZoom] = useState(1)
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const fontSizeRef = useRef(readerPrefs.fontSize)
  fontSizeRef.current = readerPrefs.fontSize
  const rootRef = useRef<HTMLDivElement | null>(null)
  const pinchRef = useRef<{ d0: number; z0: number; size0: number } | null>(null)
  const lastTapRef = useRef(0)
  const [jump, setJump] = useState<ReaderJump | null>(null)
  const jumpNonceRef = useRef(0)
  const [tocOpen, setTocOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [lastPanel, setLastPanel] = useState<PanelKind | null>(null)
  const [outline, setOutline] = useState<PdfOutlineItem[] | null>(null)
  const [outlineLoading, setOutlineLoading] = useState(false)
  const outlineTriedRef = useRef(false)
  const outlineTokenRef = useRef(0)
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const onChange = () => setWide(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  const overlayOpen = sheet !== null || noteTarget !== null || infoOpen || ((tocOpen || aiOpen) && !wide)

  // ---- PDF 目录标题：优先用导入时存下的；老书第一次打开目录时按需提取 ----
  useEffect(() => {
    outlineTokenRef.current += 1
    outlineTriedRef.current = false
    setOutlineLoading(false)
    if (content?.kind === 'pdf' && content.outline && content.outline.length > 0) {
      setOutline(content.outline)
      outlineTriedRef.current = true
    } else {
      setOutline(null)
    }
  }, [content])

  useEffect(() => {
    if (content?.kind !== 'pdf') return
    if (content.outline && content.outline.length > 0) return
    if (!tocOpen || outlineTriedRef.current) return
    outlineTriedRef.current = true
    const token = ++outlineTokenRef.current
    setOutlineLoading(true)
    extractPdfOutline(content.data)
      .then((items) => {
        if (outlineTokenRef.current !== token) return
        setOutline(items)
      })
      .catch(() => {
        if (outlineTokenRef.current !== token) return
        setOutline([])
      })
      .finally(() => {
        if (outlineTokenRef.current === token) setOutlineLoading(false)
      })
  }, [content, tocOpen])

  // ---- 进度保存 ----
  const saveTimerRef = useRef<number | null>(null)
  const lastSavedKeyRef = useRef('')
  const flushProgress = useCallback(() => {
    if (saveTimerRef.current != null) {
      window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
    const s = stateRef.current
    if (!s) return
    const key = `${s.chapterId}|${s.page}|${Math.round(s.offset)}|${s.percent.toFixed(4)}`
    if (key === lastSavedKeyRef.current) return
    lastSavedKeyRef.current = key
    const progress: BookProgress = {
      chapterId: s.chapterId,
      offset: s.offset,
      page: s.page,
      percent: s.percent,
      chapterTitle: s.chapterTitle,
      updatedAt: Date.now(),
    }
    void saveProgress(id, progress).catch(() => {
      lastSavedKeyRef.current = ''
    })
  }, [id])

  // ---- 阅读计时 ----
  const contentReadyRef = useRef(false)
  const lastTickRef = useRef(Date.now())
  const readingMsRef = useRef(0)
  const pagesTurnedRef = useRef(0)
  const lastPageKeyRef = useRef('')
  const flushReading = useCallback(async () => {
    const now = Date.now()
    const delta = now - lastTickRef.current
    lastTickRef.current = now
    if (delta > 0 && delta < 90000 && document.visibilityState === 'visible' && contentReadyRef.current) {
      readingMsRef.current += delta
    }
    const sec = Math.round(readingMsRef.current / 1000)
    const pages = pagesTurnedRef.current
    if (sec <= 0 && pages <= 0) return
    readingMsRef.current = Math.max(0, readingMsRef.current - sec * 1000)
    pagesTurnedRef.current = 0
    try {
      await addReading(id, sec, pages)
    } catch {
      /* 统计失败不影响阅读 */
    }
  }, [id])

  const handleState = useCallback(
    (s: ReaderState) => {
      stateRef.current = s
      setViewState(s)
      contentReadyRef.current = true
      const key = `${s.chapterId}:${s.page}`
      if (lastPageKeyRef.current === '') lastPageKeyRef.current = key
      else if (lastPageKeyRef.current !== key) {
        lastPageKeyRef.current = key
        pagesTurnedRef.current += 1
      }
      if (saveTimerRef.current != null) window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null
        flushProgress()
      }, 700)
    },
    [flushProgress],
  )

  useEffect(() => {
    lastTickRef.current = Date.now()
    const timer = window.setInterval(() => {
      void flushReading()
    }, 10000)
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        void flushReading()
        flushProgress()
      } else {
        lastTickRef.current = Date.now()
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
      void flushReading()
      flushProgress()
    }
  }, [id, flushReading, flushProgress])

  useEffect(() => {
    contentReadyRef.current = Boolean(content)
    if (content) lastTickRef.current = Date.now()
  }, [content])

  // ---- 翻页 / 跳转 / 开关 ----
  const doJump = useCallback(
    (target: { chapterId?: string; offset?: number; page?: number }) => {
      setJump({ ...target, nonce: ++jumpNonceRef.current })
      setSheet(null)
      if (!wide) {
        setTocOpen(false)
        setAiOpen(false)
        setLastPanel(null)
      }
    },
    [wide],
  )

  // 目录（左）/ 伴读（右）侧栏：宽屏停靠时先记住当前页，再让正文区域变窄；窄屏是左右抽屉，一次只开一个
  const closeToc = useCallback(() => {
    if (!tocOpen) return
    if (wide && content?.kind === 'flow' && !vertical) flowRef.current?.reanchor()
    setTocOpen(false)
    setLastPanel((cur) => (cur === 'ai' && aiOpen ? 'ai' : null))
  }, [tocOpen, aiOpen, wide, content, vertical])

  const closeAi = useCallback(() => {
    if (!aiOpen) return
    if (wide && content?.kind === 'flow' && !vertical) flowRef.current?.reanchor()
    setAiOpen(false)
    setLastPanel((cur) => (cur === 'toc' && tocOpen ? 'toc' : null))
  }, [aiOpen, tocOpen, wide, content, vertical])

  const closeLastPanel = useCallback(() => {
    if (lastPanel === 'ai' && aiOpen) {
      closeAi()
      return
    }
    if (lastPanel === 'toc' && tocOpen) {
      closeToc()
      return
    }
    if (aiOpen) closeAi()
    else if (tocOpen) closeToc()
  }, [lastPanel, aiOpen, tocOpen, closeAi, closeToc])

  const toggleToc = useCallback(() => {
    if (tocOpen) {
      closeToc()
      return
    }
    if (wide && content?.kind === 'flow' && !vertical) flowRef.current?.reanchor()
    if (!wide) setAiOpen(false)
    setTocOpen(true)
    setLastPanel('toc')
  }, [tocOpen, closeToc, wide, content, vertical])

  const toggleAi = useCallback(() => {
    if (aiOpen) {
      closeAi()
      return
    }
    if (wide && content?.kind === 'flow' && !vertical) flowRef.current?.reanchor()
    if (!wide) setTocOpen(false)
    setAiOpen(true)
    setLastPanel('ai')
  }, [aiOpen, closeAi, wide, content, vertical])

  // 切换翻页方式前，把当前阅读位置记为新组件的初始位置，避免跳回开头
  const prepareFlip = useCallback(
    (nextFlip: ReaderFlip) => {
      if (nextFlip === readerPrefs.flip) return
      setZoom(1)
      const s = stateRef.current
      if (!s) return
      if (content?.kind === 'flow') setInitial({ chapterId: s.chapterId || undefined, offset: s.offset || 0 })
      else setInitial({ page: s.page || 0 })
    },
    [content, readerPrefs.flip],
  )

  // 打开弹层前，手机上先收起抽屉，避免两层浮层叠在一起
  const openSheet = useCallback(
    (kind: SheetKind) => {
      if (!wide) {
        setTocOpen(false)
        setAiOpen(false)
        setLastPanel(null)
      }
      setSheet(kind)
    },
    [wide],
  )

  const jumpCitation = useCallback(
    (c: Citation) => {
      if (!content) return
      if (content.kind === 'pdf') {
        const m = /^p(\d+)$/.exec(c.chapterId)
        if (m) {
          doJump({ page: Math.max(0, Number(m[1]) - 1) })
          return
        }
      }
      if (c.chapterId) doJump({ chapterId: c.chapterId, offset: Math.max(0, c.offset || 0) })
    },
    [content, doJump],
  )

  const turn = useCallback(
    (dir: 'next' | 'prev') => {
      if (vertical) {
        if (content?.kind === 'flow') {
          verticalRef.current?.scrollPage(dir)
          return
        }
        if (pagedRef.current) {
          if (dir === 'next') pagedRef.current.next()
          else pagedRef.current.prev()
        }
        return
      }
      if (content?.kind === 'flow' && flowRef.current) {
        if (readerPrefs.sentenceFocus) {
          if (dir === 'next') flowRef.current.nextSentence()
          else flowRef.current.prevSentence()
        } else if (dir === 'next') flowRef.current.next()
        else flowRef.current.prev()
        return
      }
      if (pagedRef.current) {
        if (dir === 'next') pagedRef.current.next()
        else pagedRef.current.prev()
      }
    },
    [content, readerPrefs.sentenceFocus, vertical],
  )

  const goBack = useCallback(() => {
    if (saveTimerRef.current != null) {
      window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
    flushProgress()
    void flushReading()
    navigate('/shelf')
  }, [id, flushProgress, flushReading])

  // ---- 划线与笔记 ----
  const createHighlight = useCallback(
    async (input: { chapterId: string; start: number; end: number; text: string; color: HlColor }) => {
      try {
        const overlaps = annsRef.current.filter(
          (a) => a.chapterId === input.chapterId && a.start < input.end && a.end > input.start,
        )
        for (const a of overlaps) await removeAnnotation(a.id)
        await addAnnotation({
          bookId: id,
          chapterId: input.chapterId,
          start: input.start,
          end: input.end,
          text: input.text,
          note: '',
          color: input.color,
        })
        toast('已划线', 'ok')
      } catch (e: any) {
        toast(e?.message ? `划线失败：${e.message}` : '划线失败', 'error')
      }
    },
    [id],
  )

  const openAnnotation = useCallback((a: Annotation) => {
    setNoteTarget({
      draft: { start: a.start, end: a.end, text: a.text, color: a.color, note: a.note, annotationId: a.id },
      chapterId: a.chapterId,
    })
  }, [])

  const openNewNote = useCallback((draft: NoteDraft, chapterId?: string) => {
    const ch = chapterId || stateRef.current?.chapterId
    if (!ch) return
    setNoteTarget({ draft, chapterId: ch })
  }, [])

  const saveNote = useCallback(
    async (note: string, color: HlColor) => {
      if (!noteTarget) return
      const { draft, chapterId } = noteTarget
      try {
        if (draft.annotationId) {
          await updateAnnotation(draft.annotationId, { note, color })
          toast(note ? '笔记已保存' : '已保存', 'ok')
        } else {
          await addAnnotation({
            bookId: id,
            chapterId,
            start: draft.start,
            end: draft.end,
            text: draft.text,
            note,
            color,
          })
          toast(note ? '笔记已保存' : '已划线', 'ok')
        }
        setNoteTarget(null)
      } catch (e: any) {
        toast(e?.message ? `保存失败：${e.message}` : '保存失败', 'error')
      }
    },
    [id, noteTarget],
  )

  const deleteNoteAnnotation = useCallback(async () => {
    const annId = noteTarget?.draft.annotationId
    if (!annId) return
    try {
      await removeAnnotation(annId)
      toast('已删除划线', 'ok')
      setNoteTarget(null)
    } catch (e: any) {
      toast(e?.message ? `删除失败：${e.message}` : '删除失败', 'error')
    }
  }, [noteTarget])

  // ---- 书签 ----
  const addBookmarkHere = useCallback(async () => {
    const s = stateRef.current
    if (!s) return
    if (vertical && content?.kind === 'flow') {
      const near = bmsRef.current.some((b) => b.chapterId === s.chapterId && Math.abs((b.offset || 0) - s.offset) < 240)
      if (near) {
        toast('这一章已经有书签了', 'info')
        return
      }
      try {
        const label = s.chapterTitle || '书签'
        await addBookmark({
          bookId: id,
          chapterId: s.chapterId,
          offset: s.offset,
          chapterTitle: label,
          excerpt: s.excerpt,
          label,
        })
        toast('已添加书签', 'ok')
      } catch (e: any) {
        toast(e?.message ? `添加书签失败：${e.message}` : '添加书签失败', 'error')
      }
      return
    }
    const exists = bmsRef.current.some((b) => b.chapterId === s.chapterId && b.offset === s.offset)
    if (exists) {
      toast('这一页已经有书签了', 'info')
      return
    }
    try {
      const pageLabel = `第 ${s.page + 1} 页`
      await addBookmark({
        bookId: id,
        chapterId: s.chapterId,
        offset: s.offset,
        chapterTitle: s.chapterTitle || pageLabel,
        excerpt: s.excerpt,
        label: pageLabel,
      })
      toast('已添加书签', 'ok')
    } catch (e: any) {
      toast(e?.message ? `添加书签失败：${e.message}` : '添加书签失败', 'error')
    }
  }, [id, vertical, content])

  const deleteBookmark = useCallback((b: Bookmark) => {
    void removeBookmark(b.id)
      .then(() => toast('已删除书签', 'ok'))
      .catch((e: any) => toast(e?.message || '删除书签失败', 'error'))
  }, [])

  // ---- 点击 / 清扫 / 滚轮 / 键盘 ----
  const suppressClickRef = useRef(false)
  const pointerRef = useRef<{ x: number; y: number; t: number } | null>(null)
  const overlayOpenRef = useRef(false)
  overlayOpenRef.current = overlayOpen

  const onStagePointerDown = (e: React.PointerEvent) => {
    if (overlayOpenRef.current) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const target = e.target as HTMLElement | null
    if (target && target.closest('button, a, input, textarea, select, .focus-bar, .r-top, .r-bottom')) {
      pointerRef.current = null
      return
    }
    const selecting = content?.kind === 'flow' && !vertical && Boolean(flowRef.current?.isSelecting())
    suppressClickRef.current = selecting
    if (selecting) {
      flowRef.current?.clearSelection()
      pointerRef.current = null
      return
    }
    pointerRef.current = { x: e.clientX, y: e.clientY, t: Date.now() }
  }

  const onStagePointerUp = (e: React.PointerEvent) => {
    const p = pointerRef.current
    pointerRef.current = null
    if (!p || overlayOpenRef.current) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    const dt = Date.now() - p.t
    const selection = window.getSelection()
    if (selection && !selection.isCollapsed) {
      suppressClickRef.current = true
      return
    }
    if (content && content.kind !== 'flow' && dt < 260 && Math.abs(dx) < 14 && Math.abs(dy) < 14) {
      const now = Date.now()
      if (now - lastTapRef.current < 320) {
        lastTapRef.current = 0
        suppressClickRef.current = true
        setZoom((z) => (z > 1.05 ? 1 : 2))
        return
      }
      lastTapRef.current = now
    }
    if (vertical) return
    if (content && content.kind !== 'flow' && zoomRef.current > 1.001) return
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.5 && dt < 1000) {
      suppressClickRef.current = true
      turn(dx < 0 ? 'next' : 'prev')
      return
    }
    if (dy > 56 && Math.abs(dy) > Math.abs(dx) * 1.5 && dt < 1000) {
      suppressClickRef.current = true
      setChrome((c) => !c)
    }
  }

  const onStageClick = (e: React.MouseEvent) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    if (overlayOpen) return
    const target = e.target as HTMLElement | null
    if (!target) return
    if (target.closest('button, a, input, textarea, select, .focus-bar, .sel-toolbar')) return
    if (content?.kind === 'flow') {
      if (!vertical && flowRef.current?.isSelecting()) return
      const annEl = target.closest('[data-ann]') as HTMLElement | null
      if (annEl) {
        const ann = annsRef.current.find((a) => a.id === annEl.dataset.ann)
        if (ann) {
          openAnnotation(ann)
          return
        }
      }
    }
    if (vertical) {
      const sel = window.getSelection()
      if (sel && !sel.isCollapsed) return
      setChrome((c) => !c)
      return
    }
    if (vertical || zoomRef.current > 1.001) {
      setChrome((c) => !c)
      return
    }
    const stage = stageRef.current
    if (!stage) return
    const r = stage.getBoundingClientRect()
    const x = r.width > 0 ? (e.clientX - r.left) / r.width : 0.5
    if (x < 0.28) turn('prev')
    else if (x > 0.72) turn('next')
    else setChrome((c) => !c)
  }

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    let last = 0
    const onWheel = (e: WheelEvent) => {
      if (overlayOpenRef.current) return
      if (content && content.kind !== 'flow' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        const step = e.deltaY < 0 ? 0.1 : -0.1
        setZoom((z) => clamp(Math.round((z + step) * 100) / 100, 1, 3))
        return
      }
      if (vertical) return
      if (Math.abs(e.deltaY) < 12 || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return
      const now = Date.now()
      if (now - last < 420) return
      last = now
      if (e.deltaY > 0) turn('next')
      else turn('prev')
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [turn, content, initial, vertical])

  // ---- 双指捏合：整页 PDF / 画本缩放；文字书调字号 ----
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const isPaged = content != null && content.kind !== 'flow'
    const isFlow = content?.kind === 'flow'
    const dist = (t: TouchList) => {
      const dx = t[0].clientX - t[1].clientX
      const dy = t[0].clientY - t[1].clientY
      return Math.hypot(dx, dy) || 1
    }
    const onStart = (e: TouchEvent) => {
      if ((!isPaged && !isFlow) || overlayOpenRef.current) return
      const t = e.target as HTMLElement | null
      if (t && t.closest('.r-panel, .sheet-backdrop, .modal-backdrop, input, textarea, select, .sel-toolbar')) return
      if (e.touches.length === 2) pinchRef.current = { d0: dist(e.touches), z0: zoomRef.current, size0: fontSizeRef.current }
      else pinchRef.current = null
    }
    const onMove = (e: TouchEvent) => {
      const p = pinchRef.current
      if (!p || e.touches.length !== 2 || (!isPaged && !isFlow) || overlayOpenRef.current) return
      e.preventDefault()
      const ratio = dist(e.touches) / p.d0
      if (isPaged) {
        const next = clamp(Math.round(p.z0 * ratio * 100) / 100, 1, 3)
        setZoom((prev) => (Math.abs(prev - next) < 0.01 ? prev : next))
      } else {
        const next = clamp(Math.round(p.size0 * ratio), 14, 30)
        if (next !== fontSizeRef.current) setReaderPrefs({ fontSize: next })
      }
    }
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinchRef.current = null
    }
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd, { passive: true })
    el.addEventListener('touchcancel', onEnd, { passive: true })
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [content, initial])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') {
        // 弹层与笔记编辑由它们自己的 Esc 处理
        if (sheet !== null || noteTarget !== null) return
        if (tocOpen || aiOpen) {
          e.preventDefault()
          closeLastPanel()
          return
        }
        if (!chrome) {
          e.preventDefault()
          setChrome(true)
        }
        return
      }
      if (overlayOpenRef.current) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        if (e.key === ' ' && t && t.closest('button, a')) return
        e.preventDefault()
        turn('next')
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        turn('prev')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [turn, chrome, tocOpen, aiOpen, wide, lastPanel, sheet, noteTarget, closeLastPanel])

  // ---- 顶部 / 底部按钮 ----
  const openSearch = () => {
    if (!content) return
    if (content.kind === 'flow' || (content.kind === 'pdf' && content.textPages && content.textPages.length > 0)) {
      openSheet('search')
    } else {
      toast('这本书没有可检索的文字', 'info')
    }
  }

  const toggleFocus = () => {
    setReaderPrefs({ sentenceFocus: !readerPrefs.sentenceFocus })
  }

  // ---- 加载 / 空状态 ----
  const totalPages = content ? (content.kind === 'flow' ? (viewState?.pageCount || 1) : content.kind === 'pdf' ? content.pageCount : content.pages.length) : 1
  const pageNow = viewState ? viewState.page : 0

  if (!meta) {
    return (
      <div className="reader-page theme-paper font-serif is-plain" data-testid="reader-page">
        <div className="reader-loader">
          <span className="reader-loader-dot" />
          <p>正在翻开这本书…</p>
        </div>
      </div>
    )
  }

  if (!book) {
    return (
      <div className="reader-page theme-paper font-serif is-plain" data-testid="reader-page">
        <div className="reader-empty">
          <h1 className="reader-empty-title">书架上没有这本书</h1>
          <p className="reader-empty-text">它可能已经被移除了。回书架看看别的书吧。</p>
          <div className="reader-empty-actions">
            <button type="button" className="btn btn-primary" onClick={() => navigate('/shelf')}>
              返回书架
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!book.hasContent) {
    return (
      <div className="reader-page theme-paper font-serif is-plain" data-testid="reader-page">
        <div className="reader-empty">
          <h1 className="reader-empty-title">等待重新导入</h1>
          <p className="reader-empty-text">
            《{book.title}》的正文还没有回到这台设备上。重新导入同一个文件，批注与进度会自动接回。
          </p>
          <div className="reader-empty-actions">
            <button type="button" className="btn btn-primary" onClick={() => navigate('/shelf')}>
              去书架导入
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setInfoOpen(true)}>
              书籍信息
            </button>
          </div>
        </div>
        {infoOpen ? <BookInfoSheet bookId={id} onClose={() => setInfoOpen(false)} /> : null}
      </div>
    )
  }

  if (!content || initial === null) {
    return (
      <div className="reader-page theme-paper font-serif is-plain" data-testid="reader-page">
        <div className="reader-loader">
          {contentErr ? (
            <>
              <p className="reader-loader-err">{contentErr}</p>
              <div className="reader-empty-actions">
                <button type="button" className="btn btn-primary" onClick={() => setContentTick((t) => t + 1)}>
                  再试一次
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => navigate('/shelf')}>
                  返回书架
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="reader-loader-dot" />
              <p>正在翻开这本书…</p>
              <button type="button" className="reader-back-link" onClick={() => navigate('/shelf')}>
                返回书架
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  const chapters = content.kind === 'flow' ? content.chapters : []
  const chapterTitles: Record<string, string> = {}
  for (const ch of chapters) chapterTitles[ch.id] = ch.title
  const isFlow = content.kind === 'flow'
  const annotationChapterTitles: Record<string, string> | undefined = isFlow
    ? chapterTitles
    : content.kind === 'pdf'
      ? Object.fromEntries(Array.from({ length: totalPages }, (_, i) => [`p${i + 1}`, `第 ${i + 1} 页`]))
      : undefined
  const verticalFlow = isFlow && vertical
  const verticalPaged = !isFlow && vertical
  const canSearch = isFlow || (content.kind === 'pdf' && (content.textPages?.length || 0) > 0)
  const percent = viewState ? Math.round(viewState.percent * 100) : 0
  const headingSub = verticalFlow
    ? `${viewState?.chapterTitle || ''}${viewState ? ` · ${percent}%` : ''}`
    : isFlow
      ? `${viewState?.chapterTitle || ''}${viewState ? ` · 第 ${viewState.page + 1} / ${viewState.pageCount} 页` : ''}`
      : `第 ${pageNow + 1} / ${totalPages} 页 · ${content.kind === 'pdf' ? 'PDF' : '画本'}`
  const indicatorText = verticalFlow ? `第 ${(viewState?.chapterIndex ?? 0) + 1} / ${chapters.length} 章` : `第 ${pageNow + 1} / ${totalPages} 页`
  const tocDocked = tocOpen && wide
  const aiDocked = aiOpen && wide

  return (
    <div
      ref={rootRef}
      className={`reader-page theme-${readerPrefs.theme} font-${readerPrefs.font} kind-${content.kind}${
        chrome ? '' : ' chrome-hidden'
      }${book.lang === 'en' ? ' lang-en' : ''} flip-${readerPrefs.flip}${tocDocked ? ' toc-docked' : ''}${
        aiDocked ? ' ai-docked' : ''
      }${tocOpen || aiOpen ? ' panel-open' : ''}`}
      data-testid="reader-page"
      data-kind={content.kind}
      data-flip={readerPrefs.flip}
    >
      <div
        className="r-stage"
        ref={stageRef}
        onPointerDown={onStagePointerDown}
        onPointerUp={onStagePointerUp}
        onClick={onStageClick}
      >
        {isFlow ? (
          verticalFlow ? (
            <VerticalReader
              ref={verticalRef}
              chapters={chapters}
              annotations={annotations}
              prefs={readerPrefs}
              initial={initial}
              jump={jump}
              enabled={!overlayOpen}
              onState={handleState}
              onCreateAnnotation={createHighlight}
              onOpenAnnotation={openAnnotation}
              onWriteNote={openNewNote}
            />
          ) : (
            <FlowReader
              ref={flowRef}
              chapters={chapters}
              annotations={annotations}
              prefs={readerPrefs}
              initial={initial}
              jump={jump}
              enabled={!overlayOpen}
              onState={handleState}
              onCreateAnnotation={createHighlight}
              onOpenAnnotation={openAnnotation}
              onWriteNote={openNewNote}
            />
          )
        ) : verticalPaged ? (
          <ScrollPagedReader
            ref={pagedRef}
            content={content}
            initialPage={initial.page || 0}
            jump={jump}
            onState={handleState}
            zoom={zoom}
            annotations={annotations}
            enabled={!overlayOpen}
            onCreateAnnotation={createHighlight}
            onOpenAnnotation={openAnnotation}
            onWriteNote={openNewNote}
          />
        ) : (
          <PagedReader
            ref={pagedRef}
            content={content}
            initialPage={initial.page || 0}
            jump={jump}
            onState={handleState}
            zoom={zoom}
            annotations={annotations}
            enabled={!overlayOpen}
            onCreateAnnotation={createHighlight}
            onOpenAnnotation={openAnnotation}
            onWriteNote={openNewNote}
          />
        )}
      </div>

      <header className="r-top" aria-hidden={!chrome}>
        <div className="r-top-left">
          <button
            type="button"
            className="r-icon-btn r-back"
            aria-label="返回书架"
            title="返回书架"
            onClick={goBack}
          >
            <Icon name="back" size={22} />
          </button>
          <button
            type="button"
            className={`r-icon-btn${tocOpen ? ' is-on' : ''}`}
            aria-label="目录"
            title="目录"
            aria-expanded={tocOpen}
            onClick={toggleToc}
            data-testid="reader-toc-button"
          >
            <Icon name="toc" size={21} />
          </button>
        </div>
        <button
          type="button"
          className="r-heading r-heading-btn"
          aria-label="书籍信息"
          title="书籍信息"
          data-testid="reader-info"
          onClick={() => setInfoOpen(true)}
        >
          <span className="r-book-title">{book.title}</span>
          <span className="r-sub">{headingSub || 'readbook 阅读'}</span>
        </button>
        <div className="r-actions">
          <button
            type="button"
            className={`r-icon-btn${aiOpen ? ' is-on' : ''}`}
            aria-label="伴读"
            title="伴读 · 和这本书聊聊"
            aria-expanded={aiOpen}
            onClick={toggleAi}
            data-testid="reader-ai-button"
          >
            <Icon name="memory" size={21} />
          </button>
          {canSearch ? (
            <button type="button" className="r-icon-btn" aria-label="全文搜索" title="全文搜索" onClick={openSearch}>
              <Icon name="search" size={21} />
            </button>
          ) : null}
          <button
            type="button"
            className="r-icon-btn r-aa-btn"
            aria-label="阅读设置"
            title="阅读设置"
            onClick={() => openSheet('aa')}
          >
            Aa
          </button>
        </div>
        <div className="r-progress" aria-hidden="true">
          <span style={{ width: `${percent}%` }} />
        </div>
      </header>

      {content.kind !== 'flow' ? (
        <div className={`zoom-chip${chrome ? '' : ' is-hidden'}`} role="group" aria-label="页面缩放" data-testid="zoom-chip">
          <button
            type="button"
            className="zoom-btn"
            aria-label="缩小"
            data-testid="zoom-out"
            disabled={zoom <= 1.001}
            onClick={() => setZoom((z) => clamp(Math.round((z - 0.25) * 100) / 100, 1, 3))}
          >
            −
          </button>
          <span className="zoom-val" data-testid="zoom-value">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="zoom-btn"
            aria-label="放大"
            data-testid="zoom-in"
            disabled={zoom >= 2.999}
            onClick={() => setZoom((z) => clamp(Math.round((z + 0.25) * 100) / 100, 1, 3))}
          >
            ＋
          </button>
          <button
            type="button"
            className="zoom-reset"
            aria-label="还原缩放"
            data-testid="zoom-reset"
            disabled={zoom <= 1.001}
            onClick={() => setZoom(1)}
          >
            1:1
          </button>
        </div>
      ) : null}

      <footer className="r-bottom" aria-hidden={!chrome}>
        <button
          type="button"
          className="r-bar-btn"
          aria-label="批注与书签"
          title="批注与书签"
          onClick={() => openSheet('marks')}
        >
          <Icon name="bookmark" size={19} />
          <span>{isFlow || content.kind === 'pdf' ? '批注与书签' : '书签'}</span>
        </button>
        <div className="r-page-indicator" aria-live="polite" data-testid="page-indicator">
          {indicatorText}
        </div>
        {isFlow && !verticalFlow ? (
          <button
            type="button"
            className={`r-bar-btn${readerPrefs.sentenceFocus ? ' is-on' : ''}`}
            aria-label="逐句聚焦"
            aria-pressed={readerPrefs.sentenceFocus}
            title="逐句聚焦"
            onClick={toggleFocus}
          >
            <Icon name="focus" size={19} />
            <span>逐句聚焦</span>
          </button>
        ) : (
          <span className="r-bar-spacer" aria-hidden="true" />
        )}
      </footer>

      {tocOpen ? (
        <ReaderPanel
          book={book}
          kind={content.kind}
          chapters={chapters}
          totalPages={totalPages}
          currentChapterId={viewState?.chapterId}
          currentPage={pageNow}
          outline={content.kind === 'pdf' ? outline : null}
          outlineLoading={content.kind === 'pdf' ? outlineLoading : false}
          panel="toc"
          side="left"
          docked={tocDocked}
          onClose={closeToc}
          onSelectChapter={(i) => {
            const ch = chapters[i]
            if (ch) doJump({ chapterId: ch.id, offset: 0 })
          }}
          onSelectPage={(p) => doJump({ page: p })}
          onJumpCitation={jumpCitation}
        />
      ) : null}

      {aiOpen ? (
        <ReaderPanel
          book={book}
          kind={content.kind}
          chapters={chapters}
          totalPages={totalPages}
          currentChapterId={viewState?.chapterId}
          currentPage={pageNow}
          outline={content.kind === 'pdf' ? outline : null}
          outlineLoading={content.kind === 'pdf' ? outlineLoading : false}
          panel="ai"
          side="right"
          docked={aiDocked}
          onClose={closeAi}
          onSelectChapter={(i) => {
            const ch = chapters[i]
            if (ch) doJump({ chapterId: ch.id, offset: 0 })
          }}
          onSelectPage={(p) => doJump({ page: p })}
          onJumpCitation={jumpCitation}
        />
      ) : null}

      {sheet === 'search' && isFlow ? (
        <FlowSearchSheet
          chapters={chapters}
          onJump={(chapterIndex, offset) => {
            const ch = chapters[chapterIndex]
            if (ch) doJump({ chapterId: ch.id, offset })
            else setSheet(null)
          }}
          onClose={() => setSheet(null)}
        />
      ) : null}

      {sheet === 'search' && content.kind === 'pdf' && content.textPages && content.textPages.length > 0 ? (
        <PdfSearchSheet
          textPages={content.textPages}
          onJump={(pageIndex) => doJump({ page: pageIndex })}
          onClose={() => setSheet(null)}
        />
      ) : null}

      {sheet === 'aa' ? (
        <AaSheet
          prefs={readerPrefs}
          kind={content.kind}
          focusSupported={!vertical}
          onUpdate={(patch) => {
            if (patch.flip) prepareFlip(patch.flip)
            setReaderPrefs(patch)
          }}
          onReset={() => {
            prepareFlip('vertical')
            resetReaderPrefs()
          }}
          onClose={() => setSheet(null)}
        />
      ) : null}

      {sheet === 'marks' ? (
        <MarksSheet
          allowAnnotations={isFlow || content.kind === 'pdf'}
          annotations={annotations}
          bookmarks={bookmarks}
          chapterTitles={annotationChapterTitles}
          onAddBookmark={addBookmarkHere}
          onJumpAnnotation={(a) => {
            if (isFlow) {
              doJump({ chapterId: a.chapterId, offset: a.start })
              return
            }
            const m = /^p(\d+)$/.exec(a.chapterId || '')
            doJump({ page: clamp(m ? Number(m[1]) - 1 : 0, 0, Math.max(0, totalPages - 1)) })
          }}
          onEditAnnotation={openAnnotation}
          onDeleteAnnotation={(a) => {
            void removeAnnotation(a.id)
              .then(() => toast('已删除划线', 'ok'))
              .catch((e: any) => toast(e?.message || '删除划线失败', 'error'))
          }}
          onJumpBookmark={(b) => {
            if (isFlow) doJump({ chapterId: b.chapterId, offset: b.offset })
            else doJump({ page: clamp(b.offset, 0, Math.max(0, totalPages - 1)) })
          }}
          onDeleteBookmark={deleteBookmark}
          onClose={() => setSheet(null)}
        />
      ) : null}

      {noteTarget ? (
        <NoteEditor
          draft={noteTarget.draft}
          onSave={saveNote}
          onDelete={noteTarget.draft.annotationId ? deleteNoteAnnotation : undefined}
          onClose={() => setNoteTarget(null)}
        />
      ) : null}

      {infoOpen ? <BookInfoSheet bookId={id} onClose={() => setInfoOpen(false)} /> : null}
    </div>
  )
}
