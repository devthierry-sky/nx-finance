export function SuccessIcon({ size = 20, color = 'currentColor', className = '' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }}>
      <circle cx="20" cy="20" r="16" stroke={color} strokeWidth={2.2} />
      <path d="M12 20l6 6 10-12" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function LoadingSuccessIcon({ size = 20, color = 'currentColor', loading = true, className = '' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }} aria-hidden="true">
      <circle cx="20" cy="20" r="16" stroke={color} strokeWidth={2.2} opacity={loading ? 0.35 : 1} />
      {loading ? (
        <circle cx="20" cy="20" r="16" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeDasharray="25 75" className="state-icon-spinner" />
      ) : (
        <path d="M12 20l6 6 10-12" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="state-icon-check" />
      )}
    </svg>
  )
}

export function PlayPauseIcon({ size = 20, color = 'currentColor', playing = false, className = '' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }} aria-hidden="true">
      {playing ? <><rect x="12" y="10" width="5" height="20" rx="1.5" fill={color} /><rect x="23" y="10" width="5" height="20" rx="1.5" fill={color} /></> : <polygon points="14,10 30,20 14,30" fill={color} />}
    </svg>
  )
}

export function LockUnlockIcon({ size = 20, color = 'currentColor', unlocked = false, className = '' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }} aria-hidden="true">
      <rect x="9" y="18" width="22" height="16" rx="3" stroke={color} strokeWidth="2" />
      <path d={unlocked ? 'M14 18V13a6 6 0 0112 0v2' : 'M14 18V13a6 6 0 0112 0v5'} stroke={color} strokeWidth="2" strokeLinecap="round" />
      <circle cx="20" cy="26" r="2" fill={color} />
    </svg>
  )
}

export function NotificationIcon({ size = 20, color = 'currentColor', active = false, className = '' }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }} aria-hidden="true">
      <path d="M28 16a8 8 0 00-16 0c0 8-4 10-4 10h24s-4-2-4-10" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17.5 30a3 3 0 005 0" stroke={color} strokeWidth="2" strokeLinecap="round" />
      {active && <circle cx="28" cy="10" r="4" fill="#EF4444" />}
    </svg>
  )
}

export function HeartIcon({ size = 20, color = 'currentColor', filled = false, className = '' }) {
  return <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }} aria-hidden="true"><path d="M20 34s-12-7.5-12-16a7.5 7.5 0 0112-6 7.5 7.5 0 0112 6c0 8.5-12 16-12 16z" stroke={filled ? '#EF4444' : color} strokeWidth="2" fill={filled ? '#EF4444' : 'none'} /></svg>
}

export function SendIcon({ size = 20, color = 'currentColor', sent = false, className = '' }) {
  return <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size, opacity: sent ? 0.55 : 1, transform: sent ? 'translate(3px, -3px)' : 'none', transition: 'transform 250ms ease, opacity 250ms ease' }} aria-hidden="true"><path d="M34 6L16 20l-6-2L34 6z" stroke={color} strokeWidth="2" strokeLinejoin="round" /><path d="M34 6L22 34l-6-14" stroke={color} strokeWidth="2" strokeLinejoin="round" /><line x1="16" y1="20" x2="22" y2="34" stroke={color} strokeWidth="2" /></svg>
}

export function ToggleIcon({ size = 20, color = 'currentColor', on = false, className = '' }) {
  return <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }} aria-hidden="true"><rect x="5" y="13" width="30" height="14" rx="7" fill={color} opacity={on ? 0.2 : 0.08} stroke={color} strokeWidth="2" /><circle cx={on ? 28 : 12} cy="20" r="5" fill={color} style={{ transition: 'cx 200ms ease' }} /></svg>
}

export function VolumeIcon({ size = 20, color = 'currentColor', muted = false, className = '' }) {
  return <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }} aria-hidden="true"><path d="M8 16h5l7-6v20l-7-6H8a1 1 0 01-1-1V17a1 1 0 011-1z" stroke={color} strokeWidth="2" strokeLinejoin="round" /><path d="M26 14a8 8 0 010 12M30 10a14 14 0 010 20" stroke={color} strokeWidth="2" strokeLinecap="round" opacity={muted ? 0.2 : 0.8} />{muted && <path d="M26 16l8 8m0-8l-8 8" stroke={color} strokeWidth="2.5" strokeLinecap="round" />}</svg>
}

export function CopyStateIcon({ size = 18, color = 'currentColor', copied = false, className = '' }) {
  return <svg viewBox="0 0 40 40" fill="none" className={className} style={{ width: size, height: size }} aria-hidden="true"><rect x="12" y="10" width="18" height="22" rx="2" stroke={color} strokeWidth="2" /><path d="M10 14a2 2 0 00-2 2v18a2 2 0 002 2h14" stroke={color} strokeWidth="2" opacity=".35" />{copied ? <path d="M16 21l4 4 6-8" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /> : <path d="M17 18h8m-8 5h8" stroke={color} strokeWidth="2" strokeLinecap="round" opacity=".55" />}</svg>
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
