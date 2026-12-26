// 线性图标集（手绘风格，统一 24 视口 / 1.7 描边）
import type { CSSProperties } from 'react'

export type IconName =
  | 'shelf'
  | 'memory'
  | 'stats'
  | 'user'
  | 'search'
  | 'plus'
  | 'close'
  | 'back'
  | 'toc'
  | 'note'
  | 'bookmark'
  | 'focus'
  | 'chevronRight'
  | 'chevronLeft'
  | 'star'
  | 'trash'
  | 'check'
  | 'download'
  | 'upload'
  | 'copy'
  | 'info'
  | 'refresh'
  | 'arrowRight'
  | 'clock'
  | 'bookOpen'
  | 'send'
  | 'eye'
  | 'spark'
  | 'filter'
  | 'gear'
  | 'more'

const PATHS: Record<IconName, JSX.Element> = {
  shelf: (
    <>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H9v16H5.5A1.5 1.5 0 0 1 4 18.5z" />
      <path d="M9 4h4.5A1.5 1.5 0 0 1 15 5.5v13a1.5 1.5 0 0 1-1.5 1.5H9z" />
      <path d="M15.4 5.4l3.2-.8a1.4 1.4 0 0 1 1.7 1l2.7 12.5a1.4 1.4 0 0 1-1 1.7l-2.5.5" />
    </>
  ),
  memory: (
    <>
      <path d="M12 3.2l1.7 4.8 4.8 1.7-4.8 1.7L12 16.2l-1.7-4.8L5.5 9.7l4.8-1.7z" />
      <path d="M18.6 15.4l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </>
  ),
  stats: (
    <>
      <path d="M5 20V11" />
      <path d="M12 20V4.5" />
      <path d="M19 20v-6.5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.6 20c.8-3.5 3.8-5.5 7.4-5.5s6.6 2 7.4 5.5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.2" />
      <path d="M15.6 15.6L20 20" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  close: (
    <>
      <path d="M6 6l12 12" />
      <path d="M18 6L6 18" />
    </>
  ),
  back: (
    <>
      <path d="M19 12H5" />
      <path d="M11 6l-6 6 6 6" />
    </>
  ),
  toc: (
    <>
      <path d="M9 6.5h11" />
      <path d="M9 12h11" />
      <path d="M9 17.5h11" />
      <path d="M4.2 6.5h.01" />
      <path d="M4.2 12h.01" />
      <path d="M4.2 17.5h.01" />
    </>
  ),
  note: (
    <>
      <path d="M4 20h4.2L19.5 8.7a1.5 1.5 0 0 0 0-2.1l-2.1-2.1a1.5 1.5 0 0 0-2.1 0L4 15.8z" />
      <path d="M13.6 6.2l4.2 4.2" />
    </>
  ),
  bookmark: <path d="M6.5 4h11a1 1 0 0 1 1 1v15l-6.5-4.2L5.5 20V5a1 1 0 0 1 1-1z" />,
  focus: (
    <>
      <path d="M2.8 12S6.3 5.8 12 5.8 21.2 12 21.2 12 17.7 18.2 12 18.2 2.8 12 2.8 12z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  chevronRight: <path d="M9 5.5l6.5 6.5L9 18.5" />,
  chevronLeft: <path d="M15 5.5L8.5 12 15 18.5" />,
  star: <path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z" />,
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9.2 7V4.8h5.6V7" />
      <path d="M6.4 7l.8 12.2h9.6L17.6 7" />
      <path d="M10 11v5" />
      <path d="M14 11v5" />
    </>
  ),
  check: <path d="M4.5 12.5l5 5 10-11" />,
  download: (
    <>
      <path d="M12 4v11" />
      <path d="M7.5 10.5L12 15l4.5-4.5" />
      <path d="M4.5 19.5h15" />
    </>
  ),
  upload: (
    <>
      <path d="M12 15V4" />
      <path d="M7.5 8.5L12 4l4.5 4.5" />
      <path d="M4.5 19.5h15" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="10.5" height="11" rx="2" />
      <path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M12 11v5.2" />
      <path d="M12 7.6h.01" />
    </>
  ),
  refresh: (
    <>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4.2h-4.2" />
    </>
  ),
  arrowRight: (
    <>
      <path d="M4 12h15" />
      <path d="M13 6l6 6-6 6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M12 7.5V12l3 1.8" />
    </>
  ),
  bookOpen: (
    <>
      <path d="M12 6.6C10 4.9 7 4.6 4 5.2v13c3-.5 6-.2 8 1.5 2-1.7 5-2 8-1.5v-13c-3-.6-6-.3-8 1.4z" />
      <path d="M12 6.6v13" />
    </>
  ),
  send: (
    <>
      <path d="M20 4L3.8 10.8l6.2 2.6 2.6 6.2z" />
      <path d="M10 13.4L20 4" />
    </>
  ),
  eye: (
    <>
      <path d="M2.8 12S6.3 5.8 12 5.8 21.2 12 21.2 12 17.7 18.2 12 18.2 2.8 12 2.8 12z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  spark: (
    <>
      <path d="M11 3.5l1.9 5.4 5.4 1.9-5.4 1.9L11 18.1l-1.9-5.4-5.4-1.9 5.4-1.9z" />
      <path d="M18.8 16l.6 1.7 1.7.6-1.7.6-.6 1.7-.6-1.7-1.7-.6 1.7-.6z" />
    </>
  ),
  filter: (
    <>
      <path d="M4 7h10" />
      <path d="M18 7h2" />
      <circle cx="16" cy="7" r="2" />
      <path d="M4 17h2" />
      <path d="M10 17h10" />
      <circle cx="8" cy="17" r="2" />
      <path d="M4 12h16" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M12 2.8v2.4" />
      <path d="M12 18.8v2.4" />
      <path d="M2.8 12h2.4" />
      <path d="M18.8 12h2.4" />
      <path d="M5.5 5.5l1.7 1.7" />
      <path d="M16.8 16.8l1.7 1.7" />
      <path d="M18.5 5.5l-1.7 1.7" />
      <path d="M7.2 16.8l-1.7 1.7" />
    </>
  ),
  more: (
    <>
      <circle cx="5.2" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="18.8" cy="12" r="1.15" fill="currentColor" stroke="none" />
    </>
  ),
}

export interface IconProps {
  name: IconName
  size?: number
  className?: string
  style?: CSSProperties
  strokeWidth?: number
  filled?: boolean
}

export function Icon({ name, size = 22, className, style, strokeWidth = 1.7, filled = false }: IconProps) {
  return (
    <svg
      className={className}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  )
}
