// 阅读统计：今日/连续/累计、14 天柱状图、书目排行与书架概览
import { navigate, useDbData } from '../hooks'
import { getAllAnnotations, getAllBookmarks, getBooks, getDaily } from '../lib/db'
import { computeStats } from '../lib/stats'
import { formatDuration } from '../lib/util'
import { Icon } from '../components/Icons'
import { Cover } from '../components/Cover'
import { PageTopBar } from '../components/PageTopBar'

function minutesLabel(sec: number): string {
  if (sec <= 0) return '0 分钟'
  const m = Math.round(sec / 60)
  if (m < 1) return '不到 1 分钟'
  if (m < 60) return `${m} 分钟`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest ? `${h} 小时 ${rest} 分` : `${h} 小时`
}

export function StatsPage() {
  const { data, loading } = useDbData(async () => {
    const [books, daily, annotations, bookmarks] = await Promise.all([
      getBooks(),
      getDaily(),
      getAllAnnotations(),
      getAllBookmarks(),
    ])
    return computeStats(books, daily, annotations, bookmarks)
  }, [])

  if (!data) {
    return (
      <div className="page stats-page">
        <div className="detail-loading">
          <span className="spinner" aria-hidden="true" />
          <span>{loading ? '正在数一数你的阅读…' : '统计暂时不可用'}</span>
        </div>
      </div>
    )
  }
  const s = data
  const maxSeconds = Math.max(...s.days.map((d) => d.seconds), 1)
  const topMax = Math.max(...s.topBooks.map((b) => b.seconds), 1)

  return (
    <div className="page stats-page">
      <PageTopBar aux current="stats" />
      <div className="stats-head">
        <p className="eyebrow">阅读统计</p>
        <h1 className="page-title">读过的每一页，都算数</h1>
        <p className="page-sub">这些数字只记在这台设备上，帮你看见自己的阅读节奏。</p>
      </div>

      <section className="stats-hero" aria-label="阅读概览">
        <div className="stats-hero-main">
          <span className="stats-hero-eyebrow">今日阅读</span>
          <span className="stats-hero-value">{s.todaySeconds > 0 ? minutesLabel(s.todaySeconds) : '还没翻开'}</span>
          <span className="stats-hero-note">
            {s.todaySeconds > 0
              ? s.todayPages > 0
                ? `今天翻了 ${s.todayPages} 页，继续保持。`
                : '今天已经读了一会儿，真好。'
              : '读一页也算开始，书架在等你。'}
          </span>
        </div>
        <div className="stats-hero-side">
          <div className="hero-metric">
            <span className="hero-metric-icon is-flame" aria-hidden="true">
              <Icon name="clock" size={18} />
            </span>
            <span className="hero-metric-body">
              <span className="hero-metric-value">
                {s.streak}
                <small> 天</small>
              </span>
              <span className="hero-metric-label">连续阅读{s.longestStreak > s.streak ? ` · 最长 ${s.longestStreak} 天` : ''}</span>
            </span>
          </div>
          <div className="hero-metrics-row">
            <div className="hero-metric">
              <span className="hero-metric-body">
                <span className="hero-metric-value">{minutesLabel(s.totalSeconds)}</span>
                <span className="hero-metric-label">累计时长</span>
              </span>
            </div>
            <div className="hero-metric">
              <span className="hero-metric-body">
                <span className="hero-metric-value">{s.totalPages}</span>
                <span className="hero-metric-label">累计翻页</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      {s.hasActivity ? (
        <>
          <section className="panel-card stats-chart-card">
            <div className="panel-head">
              <h2 className="panel-title">最近 14 天</h2>
              <span className="panel-count">本月已读 {minutesLabel(s.monthSeconds)}</span>
            </div>
            <div className="bars" role="img" aria-label={`最近 14 天阅读时长柱状图，今日 ${minutesLabel(s.todaySeconds)}`}>
              {s.days.map((d) => {
                const h = d.seconds > 0 ? Math.max(6, Math.round((d.seconds / maxSeconds) * 100)) : 0
                return (
                  <div key={d.date} className={`bar-col${d.isToday ? ' is-today' : ''}`} title={`${d.date} · ${minutesLabel(d.seconds)}${d.pages ? ` · ${d.pages} 页` : ''}`}>
                    <span className="bar-value">{d.seconds > 0 ? (d.seconds >= 3600 ? `${Math.round(d.seconds / 360) / 10}h` : `${Math.round(d.seconds / 60)}m`) : ''}</span>
                    <span className="bar-track">
                      <span className="bar-fill" style={{ height: `${h}%` }} />
                    </span>
                    <span className="bar-label">{d.isToday ? '今天' : d.label}</span>
                  </div>
                )
              })}
            </div>
            <p className="chart-foot">
              柱子的高度是当天读的时长。断了一天没关系，回来接着读就好。
            </p>
          </section>

          <div className="stats-cols">
            <section className="panel-card">
              <div className="panel-head">
                <h2 className="panel-title">读得最久的书</h2>
                <span className="panel-count">共 {s.booksTotal} 本在架</span>
              </div>
              {s.topBooks.length === 0 ? (
                <p className="panel-empty">还没有按书统计的时长。翻开书读一会儿，这里就会出现排行。</p>
              ) : (
                <ol className="rank-list">
                  {s.topBooks.map((b, i) => (
                    <li key={b.bookId} className="rank-item">
                      <button type="button" className="rank-main" onClick={() => navigate(`/book/${b.bookId}`)}>
                        <span className={`rank-no${i === 0 ? ' is-first' : ''}`}>{i + 1}</span>
                        <Cover title={b.title} author={b.author} cover={b.cover} dense className="rank-cover" />
                        <span className="rank-body">
                          <span className="rank-title">{b.title}</span>
                          <span className="rank-author">{b.author || '佚名'}</span>
                          <span className="rank-bar">
                            <span className="rank-bar-fill" style={{ width: `${Math.max(4, Math.round((b.seconds / topMax) * 100))}%` }} />
                          </span>
                        </span>
                        <span className="rank-time">{minutesLabel(b.seconds)}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="panel-card">
              <div className="panel-head">
                <h2 className="panel-title">书架与痕迹</h2>
              </div>
              <div className="overview-grid">
                <button type="button" className="overview-cell" onClick={() => navigate('/shelf')}>
                  <span className="overview-value">{s.booksReading}</span>
                  <span className="overview-label">在读书</span>
                </button>
                <button type="button" className="overview-cell" onClick={() => navigate('/shelf')}>
                  <span className="overview-value">{s.booksFinished}</span>
                  <span className="overview-label">读完的书</span>
                </button>
                <div className="overview-cell">
                  <span className="overview-value">{s.annotations}</span>
                  <span className="overview-label">划线 · 笔记</span>
                </div>
                <div className="overview-cell">
                  <span className="overview-value">{s.bookmarks}</span>
                  <span className="overview-label">书签</span>
                </div>
                <div className="overview-cell">
                  <span className="overview-value">{s.activeDays}</span>
                  <span className="overview-label">读过书的天数</span>
                </div>
                <div className="overview-cell">
                  <span className="overview-value">{s.longestStreak}</span>
                  <span className="overview-label">最长连续天数</span>
                </div>
              </div>
              <p className="panel-note">数据只保存在本机；在“我的 → 数据与备份”里可以把它们带走。</p>
            </section>
          </div>
        </>
      ) : (
        <section className="empty-card stats-empty">
          <div className="empty-seal" aria-hidden="true">
            读
          </div>
          <h3>还没有可统计的阅读</h3>
          <p>去书架上挑一本，读上几分钟。你翻过的页、留下的划线，都会被安静地记下来。</p>
          <div className="empty-actions">
            <button type="button" className="btn btn-primary" onClick={() => navigate('/shelf')}>
              去书架挑一本
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/memory')}>
              先去阅读记忆看看
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
