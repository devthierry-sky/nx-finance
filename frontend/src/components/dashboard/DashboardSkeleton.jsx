import { Skeleton } from '../common'

function SkeletonPanel({ rows = 3 }) {
  return (
    <div className="skeleton-panel" aria-hidden="true">
      <div className="skeleton-panel-header">
        <Skeleton className="skeleton-line" style={{ width: '38%', height: '16px' }} />
        <Skeleton className="skeleton-line skeleton-line-sm" style={{ width: '20%' }} />
      </div>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="skeleton-list-row">
          <Skeleton className="skeleton-circle" />
          <div className="skeleton-list-copy">
            <Skeleton className="skeleton-line" style={{ width: index % 2 === 0 ? '68%' : '54%' }} />
            <Skeleton className="skeleton-line skeleton-line-sm" style={{ width: '42%' }} />
          </div>
          <Skeleton className="skeleton-line" style={{ width: '18%' }} />
        </div>
      ))}
    </div>
  )
}

function DashboardSkeleton() {
  const barHeights = ['55%', '78%', '46%', '88%', '62%', '72%']

  return (
    <div
      className="dashboard-skeleton"
      role="status"
      aria-live="polite"
      aria-label="Carregando dados do dashboard"
    >
      <span className="sr-only">Carregando dados do dashboard…</span>

      <div className="cards-container" aria-hidden="true">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className={`stat-card skeleton-stat-card ${index === 0 ? 'is-featured' : ''}`.trim()}
          >
            <div className="skeleton-stat-head">
              <Skeleton className="skeleton-circle" />
              <Skeleton className="skeleton-line skeleton-line-sm" style={{ width: '42%' }} />
            </div>
            <Skeleton className="skeleton-line skeleton-line-sm" style={{ width: '35%' }} />
            <Skeleton className="skeleton-line" style={{ width: '72%', height: '24px' }} />
            <Skeleton className="skeleton-line skeleton-line-sm" style={{ width: '58%' }} />
          </div>
        ))}
      </div>

      <div className="dashboard-main-grid" aria-hidden="true">
        <SkeletonPanel rows={2} />
        <SkeletonPanel rows={3} />
      </div>

      <div className="skeleton-panel skeleton-trend-panel" aria-hidden="true">
        <div className="skeleton-panel-header">
          <Skeleton className="skeleton-line" style={{ width: '28%', height: '16px' }} />
          <Skeleton className="skeleton-line skeleton-line-sm" style={{ width: '16%' }} />
        </div>
        <div className="skeleton-trend-bars">
          {barHeights.map((height, index) => (
            <div key={index} className="skeleton-trend-column" style={{ height }}>
              <Skeleton className="skeleton-trend-bar" />
            </div>
          ))}
        </div>
      </div>

      <div className="dashboard-secondary-grid" aria-hidden="true">
        <SkeletonPanel rows={2} />
        <SkeletonPanel rows={4} />
      </div>

      <div className="dashboard-widgets-grid" aria-hidden="true">
        <SkeletonPanel rows={3} />
        <SkeletonPanel rows={2} />
      </div>
    </div>
  )
}

export default DashboardSkeleton
