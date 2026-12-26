// 应用外壳：路由分发、底部导航（桌面为左侧栏）、Toast、示例书引导
import { useEffect } from 'react'
import { Capacitor } from '@capacitor/core'
import { App as CapacitorApp } from '@capacitor/app'
import { navigate, parseHash, useRoute } from './hooks'
import { ensureSeeded } from './lib/seeds'
import { Toasts } from './components/Modal'
import { Icon, type IconName } from './components/Icons'
import { LibraryPage } from './pages/LibraryPage'
import { BookDetailPage } from './pages/BookDetailPage'
import { ReaderPage } from './pages/ReaderPage'
import { NotesPage } from './pages/NotesPage'
import { MemoryPage } from './pages/MemoryPage'
import { StatsPage } from './pages/StatsPage'
import { SettingsPage } from './pages/SettingsPage'

interface NavItem {
  page: 'library' | 'notes' | 'memory' | 'stats' | 'settings'
  to: string
  label: string
  icon: IconName
}

const NAV: NavItem[] = [
  { page: 'library', to: '/shelf', label: '书架', icon: 'shelf' },
  { page: 'notes', to: '/notes', label: '笔记', icon: 'note' },
  { page: 'memory', to: '/memory', label: '伴读', icon: 'memory' },
  { page: 'stats', to: '/stats', label: '统计', icon: 'stats' },
  { page: 'settings', to: '/settings', label: '我的', icon: 'user' },
]

function NotFound() {
  return (
    <div className="page notfound-page">
      <p className="notfound-mark">404</p>
      <h1 className="page-title">这一页不在书里</h1>
      <p className="page-sub">地址可能写错了，或者这一页已经被移走。</p>
      <button type="button" className="btn btn-primary" onClick={() => navigate('/shelf')}>
        回书架
      </button>
    </div>
  )
}

export default function App() {
  const route = useRoute()

  useEffect(() => {
    void ensureSeeded().catch((err) => {
      console.warn('[readbook] 示例书初始化失败', err)
    })
  }, [])

  // Android 实体返回键：先关弹层/清选区，再按页面层级返回；在书架时退到后台而不是直接杀掉应用。
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let handle: { remove: () => Promise<void> } | undefined
    let disposed = false
    void CapacitorApp.addListener('backButton', () => {
      const overlay = document.querySelector('.modal-backdrop, .sheet-backdrop, .r-panel-backdrop')
      if (overlay) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        return
      }
      const sel = window.getSelection()
      if (sel && !sel.isCollapsed) {
        sel.removeAllRanges()
        return
      }
      const route = parseHash(window.location.hash)
      if (route.page === 'read' && route.id) {
        navigate(`/book/${route.id}`)
        return
      }
      if (route.page === 'memory' && route.id) {
        navigate('/memory')
        return
      }
      if (route.page === 'book') {
        navigate('/shelf')
        return
      }
      if (route.page === 'notes' || route.page === 'memory' || route.page === 'stats' || route.page === 'settings' || route.page === 'unknown') {
        navigate('/shelf')
        return
      }
      void CapacitorApp.minimizeApp()
    }).then((h) => {
      if (disposed) void h.remove()
      else handle = h
    })
    return () => {
      disposed = true
      if (handle) void handle.remove()
    }
  }, [])

  if (route.page === 'read' && route.id) {
    return (
      <>
        <ReaderPage key={`${route.id}:${route.raw}`} id={route.id} query={route.query} />
        <Toasts />
      </>
    )
  }

  const active: NavItem['page'] | null =
    route.page === 'book' ? 'library' : route.page === 'unknown' ? null : (route.page as NavItem['page'])

  let page: JSX.Element
  switch (route.page) {
    case 'library':
      page = <LibraryPage />
      break
    case 'book':
      page = route.id ? <BookDetailPage id={route.id} /> : <NotFound />
      break
    case 'notes':
      page = <NotesPage />
      break
    case 'memory':
      page = <MemoryPage bookId={route.id} />
      break
    case 'stats':
      page = <StatsPage />
      break
    case 'settings':
      page = <SettingsPage />
      break
    default:
      page = <NotFound />
  }

  return (
    <div className={`app-shell${route.page === 'library' ? ' home-shell' : ''}`}>
      <nav className="app-nav" aria-label="主导航">
        <div className="app-nav-brand" aria-hidden="true">
          <span className="brand-seal">读</span>
          <span className="brand-text">
            <span className="brand-name">readbook</span>
            <span className="brand-tag">读进去，记得住。</span>
          </span>
        </div>
        <div className="app-nav-items">
          {NAV.map((item) => (
            <a
              key={item.page}
              className={`nav-item${active === item.page ? ' is-active' : ''}`}
              href={`#${item.to}`}
              aria-current={active === item.page ? 'page' : undefined}
            >
              <Icon name={item.icon} size={22} />
              <span className="nav-label">{item.label}</span>
            </a>
          ))}
        </div>
        <div className="app-nav-foot" aria-hidden="true">
          <span>本机阅读</span>
          <span className="app-nav-dot" />
          <span>本机记忆</span>
        </div>
      </nav>
      <main className="app-main">{page}</main>
      <Toasts />
    </div>
  )
}
