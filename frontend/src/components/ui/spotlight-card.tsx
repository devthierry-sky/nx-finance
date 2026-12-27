import React, { useEffect, useRef, ReactNode } from 'react';

interface GlowCardProps {
  children: ReactNode;
  className?: string;
  glowColor?: 'nx' | 'blue' | 'purple' | 'green' | 'red' | 'orange';
  size?: 'sm' | 'md' | 'lg';
  width?: string | number;
  height?: string | number;
  customSize?: boolean; // When true, ignores size prop and uses width/height or className
}

const glowColorMap = {
  nx: { base: 214, spread: 16, saturation: 90, lightness: 60 },
  blue: { base: 216, spread: 18, saturation: 92, lightness: 58 },
  purple: { base: 255, spread: 20, saturation: 85, lightness: 65 },
  green: { base: 128, spread: 14, saturation: 65, lightness: 52 },
  red: { base: 3, spread: 14, saturation: 90, lightness: 62 },
  orange: { base: 32, spread: 16, saturation: 85, lightness: 58 },
};

const sizeMap = {
  sm: 'w-48 h-64',
  md: 'w-64 h-80',
  lg: 'w-80 h-96',
};

const SPOTLIGHT_STYLE_ID = 'nx-spotlight-card-styles';

const spotlightStyles = `
  [data-glow] {
    --radius: 16;
    --border: 1.5;
    --size: 260;
    --border-size: calc(var(--border, 1.5) * 1px);
    --spotlight-size: calc(var(--size, 260) * 1px);
    --hue: calc(var(--base, 214) + (var(--xp, 0.5) * var(--spread, 16)));
    position: relative;
    border-radius: calc(var(--radius) * 1px);
  }

  [data-glow]::before,
  [data-glow]::after {
    pointer-events: none;
    content: "";
    position: absolute;
    inset: calc(var(--border-size) * -1);
    border: var(--border-size) solid transparent;
    border-radius: calc(var(--radius) * 1px);
    background-repeat: no-repeat;
    -webkit-mask: linear-gradient(transparent, transparent), linear-gradient(#fff, #fff);
    -webkit-mask-clip: padding-box, border-box;
    -webkit-mask-composite: source-in;
    mask: linear-gradient(transparent, transparent), linear-gradient(#fff, #fff);
    mask-clip: padding-box, border-box;
    mask-composite: intersect;
    opacity: var(--glow-opacity, 0);
    transition: opacity 250ms ease;
  }

  [data-glow]::before {
    background-image: radial-gradient(
      calc(var(--spotlight-size) * 0.85) calc(var(--spotlight-size) * 0.85) at
      var(--x, -999px)
      var(--y, -999px),
      hsl(var(--hue, 214) calc(var(--saturation, 90) * 1%) calc(var(--lightness, 60) * 1%) / var(--border-spot-opacity, 0.95)),
      transparent 75%
    );
    filter: brightness(1.35);
  }

  [data-glow]::after {
    background-image: radial-gradient(
      calc(var(--spotlight-size) * 0.45) calc(var(--spotlight-size) * 0.45) at
      var(--x, -999px)
      var(--y, -999px),
      hsl(212 100% 85% / var(--border-light-opacity, 0.55)),
      transparent 75%
    );
  }
`;

function ensureSpotlightStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(SPOTLIGHT_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = SPOTLIGHT_STYLE_ID;
  style.textContent = spotlightStyles;
  document.head.appendChild(style);
}

const GlowCard: React.FC<GlowCardProps> = ({
  children,
  className = '',
  glowColor = 'nx',
  size = 'md',
  width,
  height,
  customSize = false,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ensureSpotlightStyles();

    let rafId: number | null = null;
    let lastX = -999;
    let lastY = -999;

    const updateCardGlow = () => {
      rafId = null;
      const el = cardRef.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      const localX = lastX - rect.left;
      const localY = lastY - rect.top;

      el.style.setProperty('--x', `${localX.toFixed(1)}px`);
      el.style.setProperty('--y', `${localY.toFixed(1)}px`);
      el.style.setProperty(
        '--xp',
        Math.min(1, Math.max(0, lastX / (window.innerWidth || 1))).toFixed(3)
      );
      el.style.setProperty('--glow-opacity', '1');
    };

    const syncPointer = (e: PointerEvent) => {
      lastX = e.clientX;
      lastY = e.clientY;
      if (rafId === null) {
        rafId = requestAnimationFrame(updateCardGlow);
      }
    };

    const handlePointerLeaveWindow = (e: MouseEvent) => {
      if (e.relatedTarget === null && cardRef.current) {
        cardRef.current.style.setProperty('--glow-opacity', '0');
      }
    };

    window.addEventListener('pointermove', syncPointer, { passive: true });
    document.addEventListener('mouseout', handlePointerLeaveWindow);

    return () => {
      window.removeEventListener('pointermove', syncPointer);
      document.removeEventListener('mouseout', handlePointerLeaveWindow);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, []);

  const { base, spread, saturation, lightness } = glowColorMap[glowColor] || glowColorMap.nx;

  const getSizeClasses = () => {
    if (customSize) return '';
    return sizeMap[size];
  };

  const getInlineStyles = (): React.CSSProperties => {
    const baseStyles: React.CSSProperties & Record<string, string | number> = {
      '--base': base,
      '--spread': spread,
      '--saturation': saturation,
      '--lightness': lightness,
      '--radius': 16,
      '--border': 1.5,
      '--size': 260,
      backgroundImage: `radial-gradient(
        var(--spotlight-size) var(--spotlight-size) at
        var(--x, -999px)
        var(--y, -999px),
        hsl(var(--hue, ${base}) ${saturation}% ${lightness}% / 0.11),
        transparent 75%
      )`,
      backgroundColor: 'var(--color-bg-tertiary, #0b0c10)',
      border: '1px solid var(--color-border-primary, rgba(255, 255, 255, 0.10))',
    };

    if (width !== undefined) {
      baseStyles.width = typeof width === 'number' ? `${width}px` : width;
    }
    if (height !== undefined) {
      baseStyles.height = typeof height === 'number' ? `${height}px` : height;
    }

    return baseStyles;
  };

  return (
    <div
      ref={cardRef}
      data-glow
      style={getInlineStyles()}
      className={`${getSizeClasses()} ${!customSize ? 'aspect-[3/4]' : ''} ${className}`.trim()}
    >
      {children}
    </div>
  );
};

export { GlowCard };
