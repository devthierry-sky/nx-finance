import { useId } from 'react'

/**
 * Logo oficial NX FINANCE.
 * Símbolo: quadrado azul (gradiente) arredondado com "NX" branco em negrito
 * itálico desenhado em vetor preenchido (independente de fonte, nítido em
 * qualquer tamanho — mesmo desenho de public/favicon.svg).
 * Wordmark: "NX" em negrito + "FINANCE" semibold leve, mesma altura de caixa.
 */
export function NxBrandMark({
  size = 32,
  className = '',
  monochrome = false,
  title = 'NX FINANCE'
}) {
  const gradientId = `nx-mark-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const letterFill = monochrome ? 'currentColor' : '#ffffff'

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
    >
      {!monochrome && (
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#3b8bff" />
            <stop offset="0.55" stopColor="#1f6feb" />
            <stop offset="1" stopColor="#1450c8" />
          </linearGradient>
        </defs>
      )}
      <rect
        x="0"
        y="0"
        width="64"
        height="64"
        rx="14"
        fill={monochrome ? 'currentColor' : `url(#${gradientId})`}
        fillOpacity={monochrome ? 0.14 : 1}
      />
      <g transform="translate(32 32) skewX(-7) scale(1.15) translate(-32 -32)" fill={letterFill}>
        <path d="M14 44V20h6l5 11V20h6v24h-6l-5-11v11z" />
        <path d="M34 20h5.5l3 7 3-7H51l-4.5 12L51 44h-5.5l-3-7-3 7H34l5-12z" />
      </g>
    </svg>
  )
}

export function NxBrandLogo({
  size = 32,
  showWordmark = true,
  showBadge = false,
  badgeText = '360°',
  monochrome = false,
  className = ''
}) {
  if (!showWordmark) {
    return <NxBrandMark size={size} monochrome={monochrome} className={className} />
  }

  const wordmarkSize = Math.round(size * 0.56)

  return (
    <span
      className={`nx-brand-logo ${className}`.trim()}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '12px',
        lineHeight: 1
      }}
    >
      <NxBrandMark size={size} monochrome={monochrome} title="" />
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'baseline',
          gap: '7px',
          fontFamily: 'var(--font-sans)'
        }}
      >
        <span
          style={{
            fontSize: `${wordmarkSize}px`,
            fontWeight: 800,
            letterSpacing: '-0.02em',
            color: monochrome ? 'currentColor' : 'var(--color-text-primary)'
          }}
        >
          NX
        </span>
        <span
          style={{
            fontSize: `${wordmarkSize}px`,
            fontWeight: 500,
            letterSpacing: '0.08em',
            color: monochrome ? 'currentColor' : 'var(--color-text-secondary)'
          }}
        >
          FINANCE
        </span>
        {showBadge && (
          <span
            style={{
              fontSize: '11px',
              fontWeight: 600,
              padding: '2px 6px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--color-brand-primary-subtle)',
              border: '1px solid var(--color-brand-primary-border)',
              color: 'var(--color-info)'
            }}
          >
            {badgeText}
          </span>
        )}
      </span>
    </span>
  )
}

export default NxBrandLogo
