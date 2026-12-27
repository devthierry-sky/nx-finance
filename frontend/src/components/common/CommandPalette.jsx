import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowRight,
  ArrowUpDown,
  CalendarClock,
  Eye,
  EyeOff,
  FileText,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Tags,
  Target,
  TrendingUp
} from 'lucide-react'

function buildCommands({ onNavigate, onAction, hideValues }) {
  const navigation = [
    { id: 'page:dashboard', label: 'Ir para Dashboard', keywords: 'inicio home visao geral', icon: LayoutDashboard, run: () => onNavigate('dashboard') },
    { id: 'page:transactions', label: 'Ir para Movimentações', keywords: 'extrato receitas despesas', icon: ArrowUpDown, run: () => onNavigate('transactions') },
    { id: 'page:budgets', label: 'Ir para Orçamentos', keywords: 'limites categorias mes', icon: FileText, run: () => onNavigate('budgets') },
    { id: 'page:goals', label: 'Ir para Metas', keywords: 'objetivos progresso', icon: Target, run: () => onNavigate('goals') },
    { id: 'page:investments', label: 'Ir para Investimentos', keywords: 'carteira ativos aportes', icon: TrendingUp, run: () => onNavigate('investments') },
    { id: 'page:categories', label: 'Ir para Categorias', keywords: 'tipos classificacao', icon: Tags, run: () => onNavigate('categories') },
    { id: 'page:recurring', label: 'Ir para Contas recorrentes', keywords: 'fixas vencimentos', icon: CalendarClock, run: () => onNavigate('recurring-bills') },
    { id: 'page:settings', label: 'Ir para Configurações', keywords: 'preferencias backup', icon: Settings, run: () => onNavigate('settings') }
  ]

  const actions = [
    { id: 'action:new-transaction', label: 'Nova movimentação', keywords: 'criar receita despesa', icon: Plus, run: () => onAction('new-transaction') },
    { id: 'action:refresh-quotes', label: 'Atualizar cotações', keywords: 'brapi mercado precos', icon: RefreshCw, run: () => onAction('refresh-quotes') },
    {
      id: 'action:toggle-values',
      label: hideValues ? 'Mostrar valores' : 'Ocultar valores',
      keywords: 'privacidade mascara',
      icon: hideValues ? Eye : EyeOff,
      run: () => onAction('toggle-values')
    }
  ]

  return [...actions, ...navigation]
}

export function CommandPalette({ isOpen, onClose, onNavigate, onAction, hideValues }) {
  if (!isOpen) return null
  return (
    <CommandPaletteDialog
      onClose={onClose}
      onNavigate={onNavigate}
      onAction={onAction}
      hideValues={hideValues}
    />
  )
}

function CommandPaletteDialog({ onClose, onNavigate, onAction, hideValues }) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  const commands = useMemo(
    () => buildCommands({ onNavigate, onAction, hideValues }),
    [onNavigate, onAction, hideValues]
  )

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('pt-BR')
    if (!term) return commands
    return commands.filter(command =>
      `${command.label} ${command.keywords || ''}`.toLocaleLowerCase('pt-BR').includes(term)
    )
  }, [commands, query])

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 0)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  useEffect(() => {
    const active = listRef.current?.querySelector('.command-item.active')
    active?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  const run = (command) => {
    onClose()
    command.run()
  }

  const handleKeyDown = (event) => {
    if (event.key === 'Tab') {
      const dialog = inputRef.current?.closest('[role="dialog"]')
      const focusable = [...(dialog?.querySelectorAll('button:not([disabled]), input:not([disabled])') ?? [])]
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex(index => Math.min(index + 1, filtered.length - 1))
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex(index => Math.max(index - 1, 0))
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (filtered[activeIndex]) run(filtered[activeIndex])
    }
  }

  return createPortal(
    <div className="command-overlay" onClick={onClose} role="presentation">
      <div
        className="command-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Paleta de comandos"
        onKeyDown={handleKeyDown}
        onClick={event => event.stopPropagation()}
      >
        <div className="command-input-row">
          <Search size={18} strokeWidth={2} aria-hidden="true" />
          <input
            ref={inputRef}
            className="command-input"
            placeholder="Buscar páginas ou ações…"
            value={query}
            onChange={event => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            role="combobox"
            aria-label="Buscar comandos"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-haspopup="listbox"
            aria-controls="command-list"
            aria-activedescendant={filtered[activeIndex]?.id}
          />
          <kbd className="command-kbd">Esc</kbd>
        </div>

        <ul className="command-list" id="command-list" role="listbox" aria-label="Comandos" ref={listRef}>
          {filtered.length === 0 ? (
            <li className="command-empty">Nenhum comando encontrado.</li>
          ) : (
            filtered.map((command, index) => {
              const Icon = command.icon
              return (
                <li key={command.id}>
                  <div
                    id={command.id}
                    role="option"
                    tabIndex={-1}
                    aria-selected={index === activeIndex}
                    className={`command-item ${index === activeIndex ? 'active' : ''}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => run(command)}
                  >
                    <Icon size={16} strokeWidth={2} aria-hidden="true" />
                    <span>{command.label}</span>
                    {index === activeIndex && <ArrowRight size={14} className="command-arrow" aria-hidden="true" />}
                  </div>
                </li>
              )
            })
          )}
        </ul>

        <div className="command-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> navegar</span>
          <span><kbd>Enter</kbd> executar</span>
          <span><kbd>Esc</kbd> fechar</span>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default CommandPalette
