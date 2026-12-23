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
    if (!isOpen) return
    setQuery('')
    setActiveIndex(0)
    const timer = setTimeout(() => inputRef.current?.focus(), 0)
    return () => clearTimeout(timer)
  }, [isOpen])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  useEffect(() => {
    const active = listRef.current?.querySelector('.command-item.active')
    active?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  if (!isOpen) return null

  const run = (command) => {
    onClose()
    command.run()
  }

  const handleKeyDown = (event) => {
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
        onClick={event => event.stopPropagation()}
      >
        <div className="command-input-row">
          <Search size={18} strokeWidth={2} aria-hidden="true" />
          <input
            ref={inputRef}
            className="command-input"
            placeholder="Buscar páginas ou ações…"
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            aria-label="Buscar comandos"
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
                  <button
                    type="button"
                    id={command.id}
                    role="option"
                    aria-selected={index === activeIndex}
                    className={`command-item ${index === activeIndex ? 'active' : ''}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => run(command)}
                  >
                    <Icon size={16} strokeWidth={2} aria-hidden="true" />
                    <span>{command.label}</span>
                    {index === activeIndex && <ArrowRight size={14} className="command-arrow" aria-hidden="true" />}
                  </button>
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
