// 我的：阅读偏好、AI 助手（BYOK）、数据与备份、关于
import { useRef, useState } from 'react'
import { PageTopBar } from '../components/PageTopBar'
import { navigate, useDbData } from '../hooks'
import { db, getAllAnnotations, getAllBookmarks, getBooks, clearReadingData } from '../lib/db'
import { resetAllPrefs, resetReaderPrefs, setAiPrefs, setReaderPrefs, usePrefs } from '../lib/prefs'
import { testAiConnection } from '../lib/ai'
import {
  backupHint,
  downloadBlob,
  exportBackupCode,
  parseBackupInput,
  prepareBackupFile,
  restoreBackup,
  type BackupData,
} from '../lib/backup'
import { ensureSeeded } from '../lib/seeds'
import { buildLayoutDiagnostics, copyText } from '../lib/diag'
import { pickFiles } from '../lib/pick'
import { toast } from '../lib/toast'
import { formatClock, formatDate, truncate } from '../lib/util'
import { FONT_OPTIONS, MARGIN_OPTIONS, THEME_OPTIONS } from '../lib/labels'
import type { ReaderFont, ReaderMargin, ReaderTheme } from '../types'
import { Icon } from '../components/Icons'
import { Confirm, Modal } from '../components/Modal'

const BACKUP_SEEN_KEY = 'readbook.backup.last'

function readLastBackup(): number | null {
  try {
    const raw = localStorage.getItem(BACKUP_SEEN_KEY)
    const n = raw ? Number(raw) : NaN
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

function markBackupDone(ts: number): void {
  try {
    localStorage.setItem(BACKUP_SEEN_KEY, String(ts))
  } catch {
    /* ignore */
  }
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 继续尝试降级方案 */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.top = '-9999px'
    ta.setAttribute('readonly', 'true')
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

export function SettingsPage() {
  return (
    <div className="page settings-page">
      <PageTopBar aux current="settings" />
      <div className="settings-head">
        <p className="eyebrow">我的</p>
        <h1 className="page-title">把阅读留在自己手里</h1>
        <p className="page-sub">偏好、AI 与备份都在这一页。书和笔记默认只保存在这台设备上。</p>
      </div>
      <div className="settings-stack">
        <ReaderPrefsCard />
        <AiCard />
        <BackupCard />
        <AboutCard />
      </div>
    </div>
  )
}

// ---------------- 阅读偏好 ----------------

function ReaderPrefsCard() {
  const { reader } = usePrefs()
  const previewStyle = {
    fontFamily:
      reader.font === 'serif'
        ? "'ReadBook Serif', 'Noto Serif CJK SC', 'Songti SC', serif"
        : reader.font === 'sans'
          ? "'Noto Sans CJK SC', 'PingFang SC', 'Microsoft YaHei', sans-serif"
          : 'system-ui, -apple-system, sans-serif',
    fontSize: `${Math.min(22, reader.fontSize)}px`,
    lineHeight: reader.lineHeight,
  }
  const themeLabel = THEME_OPTIONS.find((t) => t.value === reader.theme)?.label || ''
  return (
    <section className="panel-card settings-card">
      <div className="panel-head">
        <h2 className="panel-title">
          <Icon name="bookOpen" size={18} />
          阅读偏好
        </h2>
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            resetReaderPrefs()
            toast('已恢复默认阅读偏好', 'ok')
          }}
        >
          <Icon name="refresh" size={14} />
          恢复默认
        </button>
      </div>
      <p className="panel-note">这里和阅读器里的 Aa 共用同一份偏好，改完即生效并记住。</p>
      <div className="prefs-layout">
        <div className={`prefs-preview reader-theme-${reader.theme}`} aria-label="排版预览">
          <span className="prefs-preview-tag">
            {themeLabel} · {reader.font === 'serif' ? '宋体' : reader.font === 'sans' ? '黑体' : '系统默认'} · {reader.fontSize}
          </span>
          <p className="prefs-preview-title" style={previewStyle}>
            读进去，记得住。
          </p>
          <p className="prefs-preview-text" style={previewStyle}>
            阅读不是把文字搬进脑子，而是让文字在你身上发生。把一本书读慢，让句子有时间停留。
          </p>
        </div>
        <div className="prefs-controls">
          <div className="pref-row">
            <span className="field-label">主题</span>
            <div className="swatch-row" role="group" aria-label="阅读主题">
              {THEME_OPTIONS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  className={`swatch${reader.theme === t.value ? ' is-active' : ''}`}
                  style={{ background: t.bg, color: t.fg }}
                  aria-pressed={reader.theme === t.value}
                  onClick={() => setReaderPrefs({ theme: t.value as ReaderTheme })}
                >
                  <span className="swatch-dot" style={{ background: t.dot }} aria-hidden="true" />
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div className="pref-row">
            <span className="field-label">字体</span>
            <div className="seg" role="group" aria-label="阅读字体">
              {FONT_OPTIONS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  className={`seg-btn${reader.font === f.value ? ' is-active' : ''}`}
                  aria-pressed={reader.font === f.value}
                  onClick={() => setReaderPrefs({ font: f.value as ReaderFont })}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <div className="pref-row">
            <span className="field-label">
              字号 <span className="pref-value">{reader.fontSize}px</span>
            </span>
            <input
              type="range"
              min={15}
              max={24}
              step={1}
              value={reader.fontSize}
              aria-label="正文字号"
              onChange={(e) => setReaderPrefs({ fontSize: Number(e.target.value) })}
            />
          </div>
          <div className="pref-row">
            <span className="field-label">
              行距 <span className="pref-value">{reader.lineHeight.toFixed(2)}</span>
            </span>
            <input
              type="range"
              min={1.5}
              max={2.2}
              step={0.05}
              value={reader.lineHeight}
              aria-label="正文行距"
              onChange={(e) => setReaderPrefs({ lineHeight: Number(e.target.value) })}
            />
          </div>
          <div className="pref-row">
            <span className="field-label">页边距</span>
            <div className="seg" role="group" aria-label="页边距">
              {MARGIN_OPTIONS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  className={`seg-btn${reader.margin === m.value ? ' is-active' : ''}`}
                  aria-pressed={reader.margin === m.value}
                  onClick={() => setReaderPrefs({ margin: m.value as ReaderMargin })}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

// ---------------- AI 助手 ----------------

const AI_PRESETS = [
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { name: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { name: '本机 Ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' },
]

function AiCard() {
  const { ai } = usePrefs()
  const [showKey, setShowKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null)
  const ready = Boolean(ai.baseUrl.trim() && ai.apiKey.trim() && ai.model.trim())

  async function runTest() {
    if (testing) return
    setTesting(true)
    setTestResult(null)
    try {
      const reply = await testAiConnection(ai)
      setTestResult({ ok: true, text: `连接成功，模型回应：「${truncate(reply.replace(/\s+/g, ' '), 32)}」` })
      toast('AI 连接成功', 'ok')
    } catch (err) {
      const msg = err instanceof Error ? err.message : '连接失败'
      setTestResult({ ok: false, text: msg })
      toast(`AI 连接失败：${msg}`, 'error', 4200)
    } finally {
      setTesting(false)
    }
  }

  return (
    <section className="panel-card settings-card">
      <div className="panel-head">
        <h2 className="panel-title">
          <Icon name="spark" size={18} />
          AI 助手
        </h2>
        <span className={`pill ${ai.useAi ? 'pill-ai-on' : 'pill-soft'}`}>{ai.useAi ? 'AI 回答已开启' : '本机摘录'}</span>
      </div>
      <div className="ai-switch-row">
        <div className="ai-switch-text">
          <strong>用 AI 组织回答</strong>
          <p>
            开启后，阅读记忆会把检索到的片段交给下面的接口来组织语言，并要求标注出处；关闭时只用本机摘录。接口不可用时会自动退回本机摘录。
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={ai.useAi}
          aria-label="用 AI 组织回答"
          className={`switch${ai.useAi ? ' is-on' : ''}`}
          onClick={() => {
            setAiPrefs({ useAi: !ai.useAi })
            setTestResult(null)
            toast(!ai.useAi ? '已开启 AI 回答，记得填好接口与密钥' : '已切换为本机摘录模式', 'info')
          }}
          data-testid="ai-toggle"
        >
          <span className="switch-knob" />
        </button>
      </div>

      <div className="ai-presets">
        <span className="field-label">快速填入</span>
        <div className="chips">
          {AI_PRESETS.map((p) => (
            <button
              key={p.name}
              type="button"
              className={`chip chip-sm${ai.baseUrl === p.baseUrl && ai.model === p.model ? ' is-active' : ''}`}
              onClick={() => {
                setAiPrefs({ baseUrl: p.baseUrl, model: p.model })
                setTestResult(null)
              }}
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>

      <div className="form-grid ai-form">
        <label className="field">
          <span className="field-label">接口地址</span>
          <input
            type="url"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={ai.baseUrl}
            placeholder="https://api.openai.com/v1"
            onChange={(e) => {
              setAiPrefs({ baseUrl: e.target.value })
              setTestResult(null)
            }}
            data-testid="ai-base-url"
          />
          <span className="field-hint">兼容 OpenAI Chat Completions 的地址，填到 /v1 即可，程序会自动补全 /chat/completions。</span>
        </label>
        <label className="field">
          <span className="field-label">模型</span>
          <input
            type="text"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={ai.model}
            placeholder="gpt-4o-mini"
            onChange={(e) => {
              setAiPrefs({ model: e.target.value })
              setTestResult(null)
            }}
            data-testid="ai-model"
          />
        </label>
        <label className="field">
          <span className="field-label">API Key</span>
          <div className="key-row">
            <input
              type={showKey ? 'text' : 'password'}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              value={ai.apiKey}
              placeholder="sk-…"
              onChange={(e) => {
                setAiPrefs({ apiKey: e.target.value })
                setTestResult(null)
              }}
              data-testid="ai-key"
            />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowKey((v) => !v)}>
              <Icon name="eye" size={15} />
              {showKey ? '隐藏' : '显示'}
            </button>
          </div>
          <span className="field-hint">密钥只存在这台设备的浏览器里，不会写进备份，也不会随备份口令迁移。换设备时需要重新填写。</span>
        </label>
      </div>

      <div className="ai-actions">
        <button type="button" className="btn btn-ghost" onClick={runTest} disabled={!ready || testing} data-testid="ai-test">
          <Icon name="spark" size={16} />
          {testing ? '正在测试连接…' : '测试连接'}
        </button>
        <span className="ai-saved-note">
          <Icon name="check" size={14} />
          改动会自动保存到本机
        </span>
      </div>
      {testResult ? (
        <div className={`test-result${testResult.ok ? ' is-ok' : ' is-error'}`} role="status">
          <Icon name={testResult.ok ? 'check' : 'info'} size={16} />
          <span>{testResult.text}</span>
        </div>
      ) : null}
      <p className="panel-note ai-note">
        不想配置也没关系：阅读记忆的“本机摘录”完全离线，只从原文与划线里挑句子，不把任何内容发出去。
      </p>
    </section>
  )
}

// ---------------- 数据与备份 ----------------

function BackupCard() {
  const { data } = useDbData(async () => {
    const [books, annotations, bookmarks, chats] = await Promise.all([
      getBooks(),
      getAllAnnotations(),
      getAllBookmarks(),
      db.chat.count(),
    ])
    return {
      books: books.length,
      pending: books.filter((b) => !b.hasContent).length,
      annotations: annotations.length,
      bookmarks: bookmarks.length,
      chats,
    }
  }, [])
  const [lastBackup, setLastBackup] = useState<number | null>(() => readLastBackup())
  const [busy, setBusy] = useState<'' | 'file' | 'code'>('')
  const [codeModal, setCodeModal] = useState<string | null>(null)
  const [fileModal, setFileModal] = useState<{ json: string; name: string } | null>(null)
  const [fileCopied, setFileCopied] = useState(false)
  const [copied, setCopied] = useState(false)
  const codeRef = useRef<HTMLTextAreaElement | null>(null)

  const [restoreOpen, setRestoreOpen] = useState(false)
  const [restoreText, setRestoreText] = useState('')
  const [parsed, setParsed] = useState<BackupData | null>(null)
  const [parseError, setParseError] = useState('')
  const [restoring, setRestoring] = useState(false)
  const [replaceConfirm, setReplaceConfirm] = useState(false)
  const [clearConfirm, setClearConfirm] = useState(false)
  const [clearing, setClearing] = useState(false)

  async function handleExportFile() {
    if (busy) return
    setBusy('file')
    try {
      const { data, json, name } = await prepareBackupFile()
      markBackupDone(data.exportedAt)
      setLastBackup(data.exportedAt)
      setFileCopied(false)
      setFileModal({ json, name })
    } catch (err) {
      toast(err instanceof Error ? err.message : '导出备份失败', 'error')
    } finally {
      setBusy('')
    }
  }

  function handleDownloadJson() {
    if (!fileModal) return
    downloadBlob(new Blob([fileModal.json], { type: 'application/json' }), fileModal.name)
    toast(`已开始下载：${fileModal.name}`, 'ok', 3600)
  }

  async function handleCopyJson() {
    if (!fileModal) return
    const ok = await copyToClipboard(fileModal.json)
    if (ok) {
      setFileCopied(true)
      toast('备份文本已复制，可粘贴保存为 .readbook.json', 'ok', 3600)
    } else {
      toast('复制失败，请长按文本框全选复制', 'error')
    }
  }

  async function handleMakeCode() {
    if (busy) return
    setBusy('code')
    try {
      const { code, data } = await exportBackupCode()
      markBackupDone(data.exportedAt)
      setLastBackup(data.exportedAt)
      setCopied(false)
      setCodeModal(code)
    } catch (err) {
      toast(err instanceof Error ? err.message : '生成备份口令失败', 'error')
    } finally {
      setBusy('')
    }
  }

  async function handleCopyCode() {
    if (!codeModal) return
    const ok = await copyToClipboard(codeModal)
    if (ok) {
      setCopied(true)
      toast('备份口令已复制', 'ok')
    } else {
      try {
        codeRef.current?.focus()
        codeRef.current?.select()
      } catch {
        /* ignore */
      }
      toast('自动复制没有成功，请长按全选复制', 'error')
    }
  }

  function openRestore() {
    setRestoreOpen(true)
    setRestoreText('')
    setParsed(null)
    setParseError('')
    setReplaceConfirm(false)
  }

  function checkText(text: string) {
    setParseError('')
    setParsed(null)
    const raw = text.trim()
    if (!raw) {
      setParseError('先粘贴备份口令，或选择一份备份文件')
      return
    }
    try {
      const d = parseBackupInput(raw)
      setParsed(d)
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '备份内容无法识别')
    }
  }

  async function handlePickBackupFile() {
    try {
      const files = await pickFiles({ multiple: false, accept: '.json,.readbook.json,application/json,text/plain' })
      if (files.length === 0) return
      const text = await files[0].text()
      setRestoreText(text)
      checkText(text)
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '读取备份文件失败')
    }
  }

  async function doRestore(mode: 'merge' | 'replace') {
    if (!parsed || restoring) return
    setRestoring(true)
    try {
      const res = await restoreBackup(parsed, mode)
      const seeded = await ensureSeeded()
      setRestoreOpen(false)
      setReplaceConfirm(false)
      setRestoreText('')
      setParsed(null)
      const pendingLeft = Math.max(0, res.pending - seeded.imported)
      const parts = [`已恢复 ${res.books} 本书的痕迹`, `${res.annotations} 条划线`, `${res.bookmarks} 个书签`, `${res.chat} 条对话`]
      let tail = ''
      if (seeded.imported > 0) tail += `；示例读本已自动接回 ${seeded.imported} 本`
      if (pendingLeft > 0) tail += `；还有 ${pendingLeft} 本书需要重新导入原文件`
      toast(`${parts.join('、')}${tail}`, 'ok', 5200)
    } catch (err) {
      toast(err instanceof Error ? err.message : '恢复备份失败', 'error')
    } finally {
      setRestoring(false)
    }
  }

  async function handleClear() {
    if (clearing) return
    setClearing(true)
    try {
      await clearReadingData()
      resetAllPrefs()
      const seeded = await ensureSeeded(true)
      setClearConfirm(false)
      toast(`本机数据已清空${seeded.imported > 0 ? `，示例读本已重新放回 ${seeded.imported} 本` : ''}`, 'ok', 4200)
    } catch (err) {
      toast(err instanceof Error ? err.message : '清空失败', 'error')
    } finally {
      setClearing(false)
    }
  }

  const counts = data
  const backupBits: string[] = []
  if (counts) {
    backupBits.push(`${counts.books} 本书`)
    backupBits.push(`${counts.annotations} 条划线/笔记`)
    backupBits.push(`${counts.bookmarks} 个书签`)
    backupBits.push(`${counts.chats} 条对话`)
  }

  return (
    <section className="panel-card settings-card">
      <div className="panel-head">
        <h2 className="panel-title">
          <Icon name="download" size={18} />
          数据与备份
        </h2>
        <span className="panel-count">
          {counts ? `本机现有 ${backupBits.join(' · ')}` : '正在清点本机数据…'}
          {counts && counts.pending > 0 ? ` · ${counts.pending} 本待重新导入` : ''}
        </span>
      </div>
      <p className="panel-note">
        备份带走的是你的“痕迹”：书目信息、划线、笔记、书签、进度与对话。书籍正文和 PDF / CBZ 原始文件不在备份里；恢复后重新导入同一个文件，就会按内容自动接回全部痕迹。
      </p>

      <div className="backup-actions">
        <div className="backup-action">
          <div className="backup-action-text">
            <strong>导出完整备份文件</strong>
            <span>.readbook.json · 含封面、不含书籍正文与 AI 密钥</span>
          </div>
          <button type="button" className="btn btn-primary" onClick={handleExportFile} disabled={Boolean(busy)} data-testid="export-backup">
            <Icon name="download" size={16} />
            {busy === 'file' ? '正在打包…' : '导出文件'}
          </button>
        </div>
        <div className="backup-action">
          <div className="backup-action-text">
            <strong>生成备份口令</strong>
            <span>一段以 RB1: 开头的文本 · 不含封面 · 方便复制到别处保存</span>
          </div>
          <button type="button" className="btn btn-ghost" onClick={handleMakeCode} disabled={Boolean(busy)} data-testid="make-backup-code">
            <Icon name="copy" size={16} />
            {busy === 'code' ? '正在生成…' : '生成口令'}
          </button>
        </div>
        <div className="backup-action">
          <div className="backup-action-text">
            <strong>恢复备份</strong>
            <span>粘贴备份口令，或选择一份 .readbook.json 文件</span>
          </div>
          <button type="button" className="btn btn-ghost" onClick={openRestore} data-testid="open-restore">
            <Icon name="upload" size={16} />
            恢复备份
          </button>
        </div>
      </div>
      <p className="backup-hint">
        <Icon name="clock" size={14} />
        {backupHint(lastBackup)}
      </p>

      <div className="danger-zone">
        <div className="danger-zone-text">
          <strong>清空全部本机数据</strong>
          <span>书架、正文、划线、笔记、书签、进度、对话、阅读偏好与 AI 配置都会从这台设备删除，无法撤销。示例读本会被重新放回书架。</span>
        </div>
        <button type="button" className="btn btn-danger-ghost" onClick={() => setClearConfirm(true)} data-testid="clear-data">
          <Icon name="trash" size={16} />
          清空本机数据
        </button>
      </div>

      {fileModal ? (
        <Modal
          title="备份文件已生成"
          subtitle={`${fileModal.name} · 约 ${fileModal.json.length} 个字符`}
          onClose={() => setFileModal(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setFileModal(null)}>
                关闭
              </button>
              <button type="button" className="btn btn-ghost" onClick={handleCopyJson} data-testid="copy-backup-json">
                <Icon name={fileCopied ? 'check' : 'copy'} size={16} />
                {fileCopied ? '已复制文本' : '复制备份文本'}
              </button>
              <button type="button" className="btn btn-primary" onClick={handleDownloadJson} data-testid="download-json">
                <Icon name="download" size={16} />
                下载文件
              </button>
            </>
          }
        >
          <p className="code-hint">
            点“下载文件”保存 <code>{fileModal.name}</code>。如果手机上的阅读器不支持直接下载，可点“复制备份文本”，粘贴保存为同名文件；恢复备份时直接粘贴这段文本也能识别。
          </p>
          <textarea
            className="code-area"
            readOnly
            rows={6}
            value={fileModal.json}
            aria-label="备份文件内容"
            onFocus={(e) => e.currentTarget.select()}
            data-testid="backup-json"
          />
          <p className="code-meta">
            <Icon name="info" size={14} />
            文件含封面，所以比备份口令大；只是转移阅读痕迹时，用“生成备份口令”更轻。
          </p>
        </Modal>
      ) : null}

      {codeModal !== null ? (
        <Modal
          title="备份口令"
          subtitle={`生成于 ${formatDate(lastBackup || Date.now())} ${formatClock(lastBackup || Date.now())} · 约 ${codeModal.length} 个字符`}
          onClose={() => setCodeModal(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setCodeModal(null)}>
                关闭
              </button>
              <button type="button" className="btn btn-primary" onClick={handleCopyCode}>
                <Icon name={copied ? 'check' : 'copy'} size={16} />
                {copied ? '已复制' : '复制口令'}
              </button>
            </>
          }
        >
          <p className="code-hint">
            把整段口令复制走，妥善保存。换设备或重装应用后，在“恢复备份”里粘贴它就能找回痕迹；它不含封面、书籍正文、原始文件与 AI 密钥。
          </p>
          <textarea
            ref={codeRef}
            className="code-area"
            readOnly
            rows={7}
            value={codeModal}
            aria-label="备份口令"
            onFocus={(e) => e.currentTarget.select()}
            data-testid="backup-code"
          />
          <p className="code-meta">
            <Icon name="info" size={14} />
            口令只包含文字记录（含进度）；若想连同封面一起带走，请使用“导出完整备份文件”。
          </p>
        </Modal>
      ) : null}

      {restoreOpen ? (
        <Modal
          title="恢复备份"
          subtitle="选择要恢复的痕迹"
          onClose={restoring ? () => undefined : () => setRestoreOpen(false)}
          locked={restoring}
          footer={
            parsed && !replaceConfirm ? null : restoreFooter()
          }
        >
          {!parsed ? (
            <>
              <p className="restore-hint">
                粘贴之前保存的备份口令（以 <code>RB1:</code> 开头），或粘贴整段备份文件文本，也可以选择一份 <code>.readbook.json</code> 文件。
              </p>
              <textarea
                className="code-area"
                rows={5}
                placeholder="RB1:… 或 { … }"
                value={restoreText}
                aria-label="备份口令或备份 JSON"
                onChange={(e) => {
                  setRestoreText(e.target.value)
                  setParsed(null)
                  setParseError('')
                }}
                data-testid="restore-input"
              />
              <div className="restore-row">
                <button type="button" className="btn btn-ghost" onClick={handlePickBackupFile} disabled={restoring}>
                  <Icon name="upload" size={15} />
                  选择备份文件…
                </button>
                <button type="button" className="btn btn-primary" onClick={() => checkText(restoreText)} disabled={restoring} data-testid="check-restore">
                  <Icon name="check" size={15} />
                  检查备份
                </button>
              </div>
              {parseError ? (
                <p className="form-error" role="alert">
                  <Icon name="info" size={15} />
                  {parseError}
                </p>
              ) : null}
              <p className="panel-note">
                恢复有两种方式：“合并”只补进备份里有、本机没有的记录；“覆盖”会先清空本机现有书目与痕迹（仍能在本机接回正文的书除外）。恢复后请重新导入相应原文件；示例读本会自动接回。
              </p>
            </>
          ) : replaceConfirm ? (
            <>
              <div className="danger-banner" role="alert">
                <Icon name="info" size={18} />
                <div>
                  <strong>覆盖恢复会先清空本机的书目、划线、书签与对话</strong>
                  <p>本机现有、但备份里没有的阅读记录会丢失，且无法撤销。仍能接回正文的书会保留其正文。</p>
                </div>
              </div>
              <div className="restore-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setReplaceConfirm(false)} disabled={restoring}>
                  再想想
                </button>
                <button type="button" className="btn btn-danger" onClick={() => doRestore('replace')} disabled={restoring} data-testid="confirm-replace">
                  {restoring ? '正在恢复…' : '确认覆盖恢复'}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="restore-preview">
                <div className="restore-preview-head">
                  <Icon name="check" size={16} />
                  备份可以读取
                </div>
                <dl className="restore-dl">
                  <div>
                    <dt>备份时间</dt>
                    <dd>
                      {formatDate(parsed.exportedAt)} {formatClock(parsed.exportedAt)}
                    </dd>
                  </div>
                  <div>
                    <dt>书目</dt>
                    <dd>{parsed.books.length} 本</dd>
                  </div>
                  <div>
                    <dt>划线 / 笔记</dt>
                    <dd>{parsed.annotations.length} 条</dd>
                  </div>
                  <div>
                    <dt>书签</dt>
                    <dd>{parsed.bookmarks.length} 个</dd>
                  </div>
                  <div>
                    <dt>对话</dt>
                    <dd>{parsed.chat.length} 条</dd>
                  </div>
                  <div>
                    <dt>包含封面</dt>
                    <dd>{parsed.includesCovers ? '是' : '否（口令备份不含封面）'}</dd>
                  </div>
                </dl>
              </div>
              <div className="restore-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setParsed(null)} disabled={restoring}>
                  换一份
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setReplaceConfirm(true)} disabled={restoring} data-testid="replace-restore">
                  覆盖恢复…
                </button>
                <button type="button" className="btn btn-primary" onClick={() => doRestore('merge')} disabled={restoring} data-testid="merge-restore">
                  {restoring ? '正在恢复…' : '合并恢复'}
                </button>
              </div>
            </>
          )}
        </Modal>
      ) : null}

      {clearConfirm ? (
        <Confirm
          title="清空全部本机数据？"
          confirmLabel={clearing ? '正在清空…' : '确认清空'}
          danger
          busy={clearing}
          onCancel={() => setClearConfirm(false)}
          onConfirm={handleClear}
        >
          <p>书架、书籍正文、划线、笔记、书签、进度、对话、阅读偏好与 AI 配置都会从这台设备删除，无法撤销。</p>
          <p className="confirm-tip">清空后，随应用附带的示例读本会被重新放回书架；已导出的备份文件不受影响。</p>
        </Confirm>
      ) : null}
    </section>
  )

  function restoreFooter() {
    if (parsed || replaceConfirm) return null
    return (
      <button type="button" className="btn btn-ghost" onClick={() => setRestoreOpen(false)} disabled={restoring}>
        取消
      </button>
    )
  }
}

// ---------------- 关于 ----------------

function AboutCard() {
  const [restoring, setRestoring] = useState(false)
  const [diag, setDiag] = useState<string | null>(null)
  async function bringBackSamples() {
    if (restoring) return
    setRestoring(true)
    try {
      const res = await ensureSeeded(true)
      if (res.imported > 0) {
        toast(`已补回 ${res.imported} 本示例读本${res.skipped > 0 ? `，${res.skipped} 本已在书架上` : ''}`, 'ok', 3800)
      } else {
        toast(`示例读本都在书架上（${res.skipped} 本）`, 'info')
      }
      if (res.failed.length > 0) toast(`有 ${res.failed.length} 本示例读本没能导入，请稍后再试`, 'error')
    } catch (err) {
      toast(err instanceof Error ? err.message : '补回示例读本失败', 'error')
    } finally {
      setRestoring(false)
    }
  }
  return (
    <section className="panel-card settings-card about-card">
      <div className="about-brand">
        <span className="seal about-seal" aria-hidden="true">
          读
        </span>
        <div>
          <h2 className="about-name">readbook</h2>
          <p className="about-tagline">读进去，记得住。</p>
        </div>
        <span className="about-version">v0.4.2</span>
      </div>
      <p className="about-text">
        一个安静、本地优先的阅读器：九种格式、划线与批注、逐句聚焦，还有只属于你的阅读记忆。没有账号，没有广告，没有埋点；书和笔记默认只留在这台设备上。
      </p>
      <dl className="about-list">
        <div>
          <dt>数据存放</dt>
          <dd>本机 IndexedDB（离线可用）；备份由你主动导出</dd>
        </div>
        <div>
          <dt>AI</dt>
          <dd>默认关闭，使用“本机摘录”；开启后才会访问你填写的接口</dd>
        </div>
        <div>
          <dt>字体</dt>
          <dd>界面与正文使用思源宋体（Noto Serif CJK SC）子集，SIL OFL 1.1 许可</dd>
        </div>
        <div>
          <dt>示例读本</dt>
          <dd>
            《慢读记》《檐下》《二十四节气》《readbook 手册》为原创或设计示例；《古文三篇》与 <em>The Gift of the Magi</em>（O. Henry）为公版内容
          </dd>
        </div>
        <div>
          <dt>灵感来源</dt>
          <dd>
            功能参考了开源项目{' '}
            <a href="https://github.com/ahpxex/read-aware" target="_blank" rel="noreferrer noopener">
              ReadAware
            </a>
            （AGPL-3.0）；readbook 的代码、界面与文字均为独立实现，不包含其代码、素材或品牌标识
          </dd>
        </div>
      </dl>
      <div className="about-actions">
        <button type="button" className="btn btn-ghost" onClick={bringBackSamples} disabled={restoring}>
          <Icon name="refresh" size={15} />
          {restoring ? '正在补回…' : '补回示例读本'}
        </button>
        <button type="button" className="btn btn-ghost" data-testid="open-diag" onClick={() => setDiag(buildLayoutDiagnostics())}>
          <Icon name="info" size={15} />
          布局诊断
        </button>
        <button type="button" className="btn btn-text" onClick={() => navigate('/memory')}>
          去阅读记忆看看
          <Icon name="chevronRight" size={14} />
        </button>
      </div>

      {diag !== null ? (
        <Modal
          title="布局诊断"
          subtitle="如果首页仍然看不到书，把下面这段信息复制发给开发者"
          onClose={() => setDiag(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setDiag(null)}>
                关闭
              </button>
              <button
                type="button"
                className="btn btn-primary"
                data-testid="diag-copy"
                onClick={async () => {
                  const ok = await copyText(diag)
                  toast(ok ? '诊断信息已复制' : '复制失败，请长按文本手动复制', ok ? 'ok' : 'error')
                }}
              >
                复制诊断信息
              </button>
            </>
          }
        >
          <textarea className="code-area diag-text" readOnly value={diag} data-testid="diag-text" rows={12} aria-label="布局诊断信息" />
        </Modal>
      ) : null}
    </section>
  )
}

