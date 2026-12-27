export function SuccessIcon({ size = 20, color = 'currentColor', className = '' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }}>
      <circle cx="20" cy="20" r="16" stroke={color} strokeWidth={2.2} />
      <path d="M12 20l6 6 10-12" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function MenuCloseIcon({ size = 20, color = 'currentColor', open = false, className = '' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }}>
      <line
        x1="10" x2="30"
        y1={open ? 20 : 12} y2={open ? 20 : 12}
        stroke={color} strokeWidth={2.5} strokeLinecap="round"
        style={{ transformOrigin: '20px 20px', transform: open ? 'rotate(45deg)' : 'none', transition: 'transform 250ms ease' }}
      />
      <line
        x1="10" y1="20" x2="30" y2="20"
        stroke={color} strokeWidth={2.5} strokeLinecap="round"
        style={{ opacity: open ? 0 : 1, transition: 'opacity 180ms ease' }}
      />
      <line
        x1="10" x2="30"
        y1={open ? 20 : 28} y2={open ? 20 : 28}
        stroke={color} strokeWidth={2.5} strokeLinecap="round"
        style={{ transformOrigin: '20px 20px', transform: open ? 'rotate(-45deg)' : 'none', transition: 'transform 250ms ease' }}
      />
    </svg>
  )
}

export function CopiedIcon({ size = 18, color = 'currentColor', copied = false, className = '' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }}>
      <rect x="12" y="10" width="18" height="22" rx="2" stroke={color} strokeWidth={2.2} />
      <path d="M10 14a2 2 0 00-2 2v18a2 2 0 002 2h14" stroke={color} strokeWidth={2.2} strokeLinecap="round" opacity={0.35} />
      {copied ? (
        <path d="M16 21l4 4 6-8" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <>
          <line x1="17" y1="18" x2="25" y2="18" stroke={color} strokeWidth={2} strokeLinecap="round" opacity={0.5} />
          <line x1="17" y1="23" x2="25" y2="23" stroke={color} strokeWidth={2} strokeLinecap="round" opacity={0.5} />
        </>
      )}
    </svg>
  )
}

export function DownloadDoneIcon({ size = 18, color = 'currentColor', done = false, className = '' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }}>
      <path d="M8 28v4a2 2 0 002 2h20a2 2 0 002-2v-4" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
      {done ? (
        <path d="M14 22l6 6 8-10" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <>
          <line x1="20" y1="6" x2="20" y2="24" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
          <polyline points="14,18 20,24 26,18" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  )
}

export function EyeToggleIcon({ size = 20, color = 'currentColor', hidden = false, className = '' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }}>
      <path
        d="M4 20s6-10 16-10 16 10 16 10-6 10-16 10S4 20 4 20z"
        stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"
        style={{ opacity: hidden ? 0.35 : 1, transition: 'opacity 200ms ease' }}
      />
      <circle
        cx="20" cy="20" r="5" stroke={color} strokeWidth={2.2}
        style={{ opacity: hidden ? 0.25 : 1, transition: 'opacity 200ms ease' }}
      />
      <line
        x1="6" y1="34" x2="34" y2="6" stroke={color} strokeWidth={2.5} strokeLinecap="round"
        style={{ opacity: hidden ? 1 : 0, transition: 'opacity 200ms ease' }}
      />
    </svg>
  )
}
