// 宽屏顶栏：居中标签（书架 / 笔记 / 伴读）+ 右侧「统计 / 我的」快捷入口；手机端只显示标签
import { HomeTabs, type HomeTab } from './HomeTabs'
import { Icon } from './Icons'
import { navigate } from '../hooks'

export function PageTopBar({
  active = null,
  aux = false,
  current = null,
}: {
  active?: HomeTab | null
  aux?: boolean
  current?: 'stats' | 'settings' | null
}) {
  return (
    <header className={`page-top${aux ? ' is-aux' : ''}`} data-testid="page-top">
      <HomeTabs active={active} />
      <div className="home-actions page-top-actions" role="toolbar" aria-label="快捷入口">
        <button
          type="button"
          className={`home-act${current === 'stats' ? ' is-on' : ''}`}
          aria-label="阅读统计"
          aria-current={current === 'stats' ? 'page' : undefined}
          data-testid="top-stats"
          onClick={() => navigate('/stats')}
        >
          <Icon name="stats" size={20} />
        </button>
        <button
          type="button"
          className={`home-act${current === 'settings' ? ' is-on' : ''}`}
          aria-label="我的"
          aria-current={current === 'settings' ? 'page' : undefined}
          data-testid="top-settings"
          onClick={() => navigate('/settings')}
        >
          <Icon name="user" size={20} />
        </button>
      </div>
    </header>
  )
}
