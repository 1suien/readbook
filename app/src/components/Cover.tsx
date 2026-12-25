// 书籍封面：有图用图，没有图就生成一张安静的排版封面
import { assetUrl, hashString } from '../lib/util'

const PALETTES: { bg: string; ink: string; accent: string }[] = [
  { bg: '#e9dfca', ink: '#3a3226', accent: '#b0462c' },
  { bg: '#dde5dc', ink: '#2e3a31', accent: '#6f8a5f' },
  { bg: '#e5dce8', ink: '#33303a', accent: '#7b6485' },
  { bg: '#e1e4ec', ink: '#2b3342', accent: '#4e6585' },
  { bg: '#efe3d6', ink: '#42352b', accent: '#b06a3a' },
  { bg: '#dce6e8', ink: '#26383c', accent: '#3f7c85' },
]

function resolveCover(cover: string): string {
  if (cover.startsWith('data:') || cover.startsWith('blob:') || /^https?:/.test(cover)) return cover
  return assetUrl(cover)
}

export interface CoverProps {
  title: string
  author?: string
  cover?: string | null
  className?: string
  /** 小尺寸只显示标题，不显示作者 */
  dense?: boolean
}

export function Cover({ title, author, cover, className, dense }: CoverProps) {
  const cls = `cover${className ? ' ' + className : ''}`
  if (cover) {
    return (
      <div className={cls}>
        <img src={resolveCover(cover)} alt={`《${title}》封面`} draggable={false} />
        <span className="cover-sheen" aria-hidden="true" />
      </div>
    )
  }
  const palette = PALETTES[hashString(title || '未命名') % PALETTES.length]
  const isCjk = /[\u3400-\u9fff]/.test(title)
  const chars = Array.from(title || '未命名')
  const shown = chars.slice(0, 12)
  return (
    <div className={`${cls} cover-generic`} style={{ background: palette.bg, color: palette.ink }} aria-label={`《${title}》封面`}>
      <div className="cover-generic-frame" style={{ borderColor: palette.ink }}>
        <span className="cover-generic-rule" style={{ background: palette.accent }} />
        {isCjk ? (
          <span className="cover-generic-title vertical" style={{ color: palette.ink }}>
            {shown.map((ch, i) => (
              <span key={i}>{ch}</span>
            ))}
          </span>
        ) : (
          <span className="cover-generic-title">{shown.join('')}</span>
        )}
        {!dense && author ? <span className="cover-generic-author">{author}</span> : null}
        <span className="cover-generic-seal" style={{ background: palette.accent }}>
          读
        </span>
      </div>
      <span className="cover-sheen" aria-hidden="true" />
    </div>
  )
}
