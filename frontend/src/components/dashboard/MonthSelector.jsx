import { useEffect, useId, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { getCurrentMonthYear, getMonthName, getMonthShortName } from '../../utils/formatters'

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/

function parseMonth(month) {
  const match = MONTH_PATTERN.exec(String(month || ''))
  if (!match) {
    const [year, monthNumber] = getCurrentMonthYear().split('-')
    return { year: Number(year), monthIndex: Number(monthNumber) - 1 }
  }
  return { year: Number(match[1]), monthIndex: Number(match[2]) - 1 }
}

function MonthSelector({ month, onChange, min = '', max = '', ariaLabel, className = '' }) {
  const currentMonth = getCurrentMonthYear()
  const { year: selectedYear, monthIndex: selectedMonthIndex } = parseMonth(month)
  const [open, setOpen] = useState(false)
  const [visibleYear, setVisibleYear] = useState(selectedYear)
  const containerRef = useRef(null)
  const triggerRef = useRef(null)
  const monthRefs = useRef([])
  const dialogId = useId()
  const yearTitleId = useId()

  const triggerLabel = `${getMonthName(selectedMonthIndex + 1)} de ${selectedYear}`

  useEffect(() => {
    if (!open) return undefined

    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  useEffect(() => {
    if (!open) return
    monthRefs.current[selectedMonthIndex]?.focus()
  }, [open, selectedMonthIndex])

  const closeAndRestoreFocus = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  const handleTriggerClick = () => {
    if (!open) setVisibleYear(selectedYear)
    setOpen((current) => !current)
  }

  const handleSelectMonth = (index) => {
    const monthNumber = String(index + 1).padStart(2, '0')
    onChange?.(`${visibleYear}-${monthNumber}`)
    closeAndRestoreFocus()
  }

  const handleContainerKeyDown = (event) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      closeAndRestoreFocus()
    }
  }

  const handleMonthKeyDown = (event, index) => {
    let nextIndex = null
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % 12
    else if (event.key === 'ArrowLeft') nextIndex = (index + 11) % 12
    else if (event.key === 'ArrowDown') nextIndex = (index + 4) % 12
    else if (event.key === 'ArrowUp') nextIndex = (index + 8) % 12
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = 11

    if (nextIndex === null) return
    event.preventDefault()
    monthRefs.current[nextIndex]?.focus()
  }

  return (
    <div
      className={`month-selector ${className} ${open ? 'is-open' : ''}`.trim()}
      ref={containerRef}
      onKeyDown={handleContainerKeyDown}
    >
      <button
        type="button"
        ref={triggerRef}
        className="month-selector-button"
        onClick={handleTriggerClick}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        aria-label={ariaLabel || `Seletor de mês e ano. Período atual: ${triggerLabel}`}
      >
        <span>{triggerLabel}</span>
        <span className="month-chevron" aria-hidden="true"></span>
      </button>

      {open && (
        <div
          id={dialogId}
          className="month-dropdown month-selector-popover"
          role="dialog"
          aria-labelledby={yearTitleId}
        >
          <div className="month-dropdown-header">
            <button
              type="button"
              className="month-year-nav"
              onClick={() => setVisibleYear((year) => year - 1)}
              aria-label="Ano anterior"
            >
              <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
            </button>

            <h3 key={visibleYear} id={yearTitleId} className="year-animation">
              <span className="sr-only">Ano </span>
              {visibleYear}
            </h3>

            <button
              type="button"
              className="month-year-nav"
              onClick={() => setVisibleYear((year) => year + 1)}
              aria-label="Próximo ano"
            >
              <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          <div
            className="months-grid"
            role="group"
            aria-labelledby={yearTitleId}
          >
            {Array.from({ length: 12 }, (_, index) => {
              const value = `${visibleYear}-${String(index + 1).padStart(2, '0')}`
              const isSelected = value === month
              const isCurrent = value === currentMonth
              const isDisabled = Boolean((min && value < min) || (max && value > max))
              return (
                <button
                  key={value}
                  type="button"
                  disabled={isDisabled}
                  ref={(node) => { monthRefs.current[index] = node }}
                  className={isSelected ? 'selected' : ''}
                  aria-pressed={isSelected}
                  aria-label={`${getMonthName(index + 1)} de ${visibleYear}${isCurrent ? ' (mês atual)' : ''}`}
                  onClick={() => handleSelectMonth(index)}
                  onKeyDown={(event) => handleMonthKeyDown(event, index)}
                >
                  {getMonthShortName(index + 1)}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export default MonthSelector
