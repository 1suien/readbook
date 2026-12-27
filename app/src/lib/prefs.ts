// 阅读偏好与 AI 配置：保存在 localStorage（不进入备份）
import { useSyncExternalStore } from 'react'
import type { Prefs, ReaderPrefs } from '../types'

const KEY = 'readbook.prefs.v1'

const defaultReader: ReaderPrefs = {
  theme: 'paper',
  font: 'serif',
  fontSize: 18,
  lineHeight: 1.85,
  margin: 'normal',
  sentenceFocus: false,
  flip: 'vertical',
}

const defaultPrefs: Prefs = {
  ai: { baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini', useAi: false },
  reader: defaultReader,
  seeded: false,
}

function cloneDefaults(): Prefs {
  return JSON.parse(JSON.stringify(defaultPrefs)) as Prefs
}

function load(): Prefs {
  const base = cloneDefaults()
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return base
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') {
      if (parsed.ai && typeof parsed.ai === 'object') base.ai = { ...base.ai, ...parsed.ai }
      if (parsed.reader && typeof parsed.reader === 'object') base.reader = { ...base.reader, ...parsed.reader }
      base.seeded = Boolean(parsed.seeded)
    }
  } catch {
    /* 忽略损坏的本地偏好 */
  }
  return base
}

let state: Prefs = load()
const listeners = new Set<() => void>()

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* 存储失败时仍保持内存状态 */
  }
}

function emit() {
  for (const fn of listeners) fn()
}

export function getPrefs(): Prefs {
  return state
}

export function setPrefs(patch: Partial<Prefs> | ((p: Prefs) => Prefs)): void {
  if (typeof patch === 'function') {
    state = patch(state)
  } else {
    state = {
      ...state,
      ...patch,
      ai: patch.ai ? { ...state.ai, ...patch.ai } : state.ai,
      reader: patch.reader ? { ...state.reader, ...patch.reader } : state.reader,
    }
  }
  persist()
  emit()
}

export function setReaderPrefs(patch: Partial<ReaderPrefs>): void {
  setPrefs((p) => ({ ...p, reader: { ...p.reader, ...patch } }))
}

export function setAiPrefs(patch: Partial<Prefs['ai']>): void {
  setPrefs((p) => ({ ...p, ai: { ...p.ai, ...patch } }))
}

export function resetReaderPrefs(): void {
  setPrefs((p) => ({ ...p, reader: { ...defaultReader } }))
}

/** 清空全部本机数据时一并重置本地偏好（含 AI 密钥） */
export function resetAllPrefs(): void {
  state = cloneDefaults()
  persist()
  emit()
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, getPrefs)
}

export function aiConfigured(ai: Prefs['ai']): boolean {
  return Boolean(ai.baseUrl.trim() && ai.apiKey.trim() && ai.model.trim())
}
