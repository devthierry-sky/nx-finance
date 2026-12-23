export function Skeleton({ className = '', style }) {
  return <span className={`skeleton ${className}`.trim()} style={style} aria-hidden="true" />
}

export function TableSkeleton({ rows = 5, columns = 4 }) {
  return (
    <div className="skeleton-table" role="status" aria-label="Carregando dados">
      <div className="skeleton-table-row skeleton-table-head">
        {Array.from({ length: columns }).map((_, index) => (
          <Skeleton key={index} className="skeleton-line skeleton-line-sm" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, row) => (
        <div className="skeleton-table-row" key={row}>
          {Array.from({ length: columns }).map((_, column) => (
            <Skeleton
              key={column}
              className="skeleton-line"
              style={{ width: column === 0 ? '55%' : column === columns - 1 ? '30%' : '80%' }}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

export function CardsSkeleton({ count = 6 }) {
  return (
    <div className="skeleton-cards" role="status" aria-label="Carregando conteúdo">
      {Array.from({ length: count }).map((_, index) => (
        <div className="skeleton-card" key={index}>
          <Skeleton className="skeleton-circle" />
          <div className="skeleton-card-body">
            <Skeleton className="skeleton-line skeleton-line-sm" style={{ width: '45%' }} />
            <Skeleton className="skeleton-line" style={{ width: '75%' }} />
            <Skeleton className="skeleton-line" style={{ width: '55%' }} />
          </div>
        </div>
      ))}
    </div>
  )
}
