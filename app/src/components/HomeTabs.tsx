// 首页式文字标签：书架 / 笔记 / 伴读
import { Fragment } from 'react'
import { navigate } from '../hooks'

export type HomeTab = 'shelf' | 'notes' | 'memory'

const TABS: { id: HomeTab; label: string; to: string }[] = [
  { id: 'shelf', label: '书架', to: '/shelf' },
  { id: 'notes', label: '笔记', to: '/notes' },
  { id: 'memory', label: '伴读', to: '/memory' },
]

export function HomeTabs({ active }: { active?: HomeTab | null }) {
  return (
    <nav className="home-tabs" aria-label="阅读分区" data-testid="home-tabs">
      {TABS.map((t, i) => (
        <Fragment key={t.id}>
          {i > 0 ? (
            <span className="home-tab-sep" aria-hidden="true">
              /
            </span>
          ) : null}
          <button
            type="button"
            className={`home-tab${active === t.id ? ' is-active' : ''}`}
            aria-current={active === t.id ? 'page' : undefined}
            data-testid={`home-tab-${t.id}`}
            onClick={() => {
              if (active !== t.id) navigate(t.to)
            }}
          >
            {t.label}
          </button>
        </Fragment>
      ))}
    </nav>
  )
}
