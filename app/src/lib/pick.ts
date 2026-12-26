// 选择文件与批量导入的小封装
import type { BookRow } from '../types'
import { ACCEPT_ATTR, importBook } from './importer'

export interface PickOptions {
  multiple?: boolean
  accept?: string
}

/** 调起系统文件选择器；取消时返回空数组 */
export function pickFiles(opts: PickOptions = {}): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = Boolean(opts.multiple)
    input.accept = opts.accept ?? ACCEPT_ATTR
    input.style.position = 'fixed'
    input.style.left = '-9999px'
    input.style.top = '0'
    input.setAttribute('aria-hidden', 'true')
    document.body.appendChild(input)
    let done = false
    const finish = (files: File[]) => {
      if (done) return
      done = true
      window.removeEventListener('focus', onFocus)
      try {
        input.remove()
      } catch {
        /* ignore */
      }
      resolve(files)
    }
    const onFocus = () => {
      // 窗口重新获得焦点后等一下：有文件则 change 会先触发，没有则是取消
      window.setTimeout(() => finish(Array.from(input.files || [])), 400)
    }
    input.addEventListener('change', () => finish(Array.from(input.files || [])))
    input.addEventListener('cancel', () => finish([]))
    window.addEventListener('focus', onFocus, { once: true })
    input.click()
  })
}

export interface ImportDetail {
  phase: 'text'
  page: number
  pages: number
}

export interface ImportOutcome {
  book: BookRow
  created: boolean
  reattached: boolean
}

export interface ImportFailure {
  name: string
  message: string
}

export interface ImportBatchResult {
  ok: ImportOutcome[]
  failed: ImportFailure[]
}

/** 依次导入多个文件；单个失败不影响其他文件 */
export async function importFileList(
  files: File[],
  onProgress?: (index: number, total: number, name: string, detail?: ImportDetail) => void,
): Promise<ImportBatchResult> {
  const ok: ImportOutcome[] = []
  const failed: ImportFailure[] = []
  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    onProgress?.(i, files.length, file.name)
    try {
      const res = await importBook({ name: file.name, arrayBuffer: () => file.arrayBuffer() }, {}, (detail) => {
        onProgress?.(i, files.length, file.name, detail)
      })
      ok.push(res)
    } catch (err) {
      failed.push({ name: file.name, message: err instanceof Error ? err.message : '导入失败' })
    }
  }
  onProgress?.(files.length, files.length, '')
  return { ok, failed }
}
