// 示例书：首次启动自动导入；备份恢复后自动补齐“占位”的示例书
import { useSyncExternalStore } from 'react'
import { getBooks } from './db'
import { notifyDb } from './events'
import { imageBlobToDataUrl } from './covers'
import { importBook } from './importer'
import { getPrefs, setPrefs } from './prefs'
import { assetUrl } from './util'

interface SampleEntry {
  id: string
  file: string
  title: string
  author: string
  format: string
  cover?: string
  description?: string
  size?: number
}

interface SampleManifest {
  books: SampleEntry[]
}

export interface SeedResult {
  imported: number
  skipped: number
  failed: string[]
}

let syncing = false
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

function setSyncing(v: boolean): void {
  syncing = v
  emit()
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function isSeeding(): boolean {
  return syncing
}

export function useSeeding(): boolean {
  return useSyncExternalStore(subscribe, isSeeding, isSeeding)
}

async function loadManifest(): Promise<SampleManifest> {
  const res = await fetch(assetUrl('samples/manifest.json'), { cache: 'no-cache' })
  if (!res.ok) throw new Error(`示例书清单读取失败（${res.status}）`)
  const data = (await res.json()) as SampleManifest
  if (!data || !Array.isArray(data.books)) throw new Error('示例书清单格式不对')
  return data
}

async function fetchCover(path: string | undefined): Promise<string | undefined> {
  if (!path) return undefined
  try {
    const res = await fetch(assetUrl('samples/' + path))
    if (!res.ok) return undefined
    const blob = await res.blob()
    const url = await imageBlobToDataUrl(blob, 760, 0.86)
    return url || undefined
  } catch {
    return undefined
  }
}

/**
 * 同步示例书：
 * - 首次启动（seeded=false）：导入全部示例书；
 * - 之后启动或恢复备份后：只补齐“有记录但没有正文”的示例书（重新导入同一份示例文件即可接回笔记与进度）；
 * - 用户主动删除的示例书不会被重新塞回来。
 */
export async function syncSamples(force = false): Promise<SeedResult> {
  const result: SeedResult = { imported: 0, skipped: 0, failed: [] }
  let manifest: SampleManifest
  try {
    manifest = await loadManifest()
  } catch (err) {
    console.warn('[samples]', err)
    result.failed.push('示例书清单')
    return result
  }
  const firstRun = !getPrefs().seeded
  const books = await getBooks()
  for (const sample of manifest.books) {
    const existing = books.filter((b) => b.sampleId === sample.id)
    const hasContent = existing.some((b) => b.hasContent)
    const hasRecord = existing.length > 0
    const shouldImport = hasContent ? false : hasRecord || firstRun || force
    if (!shouldImport) {
      result.skipped++
      continue
    }
    try {
      const res = await fetch(assetUrl('samples/' + sample.file))
      if (!res.ok) throw new Error(`文件读取失败（${res.status}）`)
      const buf = await res.arrayBuffer()
      const cover = await fetchCover(sample.cover)
      await importBook(
        { name: sample.file, arrayBuffer: async () => buf },
        {
          title: sample.title,
          author: sample.author,
          description: sample.description || undefined,
          cover,
          sampleId: sample.id,
          source: 'sample',
        },
      )
      result.imported++
    } catch (err) {
      console.warn('[samples] 导入失败', sample.id, err)
      result.failed.push(sample.title)
    }
  }
  if ((firstRun || force) && result.failed.length === 0) setPrefs({ seeded: true })
  notifyDb()
  return result
}

/** 入口：并发的调用会共享同一个任务；失败不清空 seeded，以便下次重试 */
let running: Promise<SeedResult> | null = null

export function ensureSeeded(force = false): Promise<SeedResult> {
  if (running) return running
  setSyncing(true)
  running = syncSamples(force)
    .catch((err) => {
      console.warn('[samples]', err)
      return { imported: 0, skipped: 0, failed: ['示例书'] } as SeedResult
    })
    .finally(() => {
      running = null
      setSyncing(false)
    })
  return running
}
