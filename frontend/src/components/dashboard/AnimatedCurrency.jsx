import { useEffect, useRef, useState } from 'react'
import { formatCurrency } from '../../utils/formatters'
import { maskValue, useValueVisibility } from '../../context/ValueVisibilityContext'

function shouldReduceMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function AnimatedCurrency({ value, duration = 450, className = '' }) {
  const { hideValues } = useValueVisibility()
  const target = Number(value) || 0
  const [displayValue, setDisplayValue] = useState(target)
  const displayRef = useRef(target)

  useEffect(() => {
    const from = displayRef.current
    const finish = () => {
      displayRef.current = target
      setDisplayValue(target)
    }

    if (hideValues || from === target || shouldReduceMotion() || !Number.isFinite(duration) || duration <= 0) {
      finish()
      return undefined
    }

    let frameId
    const startedAt = performance.now()

    const tick = (now) => {
      const progress = Math.min((now - startedAt) / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      const nextValue = from + (target - from) * eased
      displayRef.current = nextValue
      setDisplayValue(nextValue)
      if (progress < 1) {
        frameId = requestAnimationFrame(tick)
      } else {
        finish()
      }
    }

    frameId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frameId)
  }, [target, duration, hideValues])

  const formatted = formatCurrency(displayValue)

  return (
    <span className={`animated-currency ${className}`.trim()}>
      {maskValue(formatted, hideValues)}
    </span>
  )
}

export default AnimatedCurrency
