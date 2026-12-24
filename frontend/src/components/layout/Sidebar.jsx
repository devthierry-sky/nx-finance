import { useEffect } from 'react'
import {
  ArrowUpDown,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  FileText,
  LayoutDashboard,
  Search,
  Settings,
  Tags,
  Target,
  TrendingUp
} from 'lucide-react'
import { Tooltip } from '../../components/common/Tooltip'
import { NxBrandLogo } from '../../components/common/NxBrandLogo'
import '../../App.css'

const menuItems = [
  { id: 'dashboard', label: 'Dashboard', icon: 'LayoutDashboard' },
  { id: 'transactions', label: 'Movimentações', icon: 'ArrowUpDown' },
  { id: 'budgets', label: 'Orçamentos', icon: 'FileText' },
  { id: 'goals', label: 'Metas', icon: 'Target' },
  { id: 'investments', label: 'Investimentos', icon: 'TrendingUp' },
  { id: 'categories', label: 'Categorias', icon: 'Tags' },
  { id: 'recurring-bills', label: 'Contas recorrentes', icon: 'CalendarClock' },
  { id: 'settings', label: 'Configurações', icon: 'Settings' }
]

const iconComponents = {
  LayoutDashboard,
  ArrowUpDown,
  FileText,
  Target,
  TrendingUp,
  Tags,
  CalendarClock,
  Settings,
  ChevronLeft,
  ChevronRight,
  Wallet
}

export function Sidebar({ activePage, onNavigate, collapsed = false, onToggleCollapse, mobileOpen = false, onMobileClose, onOpenSearch }) {
  useEffect(() => {
    if (mobileOpen) {
      document.querySelector('.sidebar.mobile-open button.sidebar-search')?.focus()
    }
    const handleKeyDown = (event) => {
      if (mobileOpen && event.key === 'Tab') {
        const sidebar = document.querySelector('.sidebar.mobile-open')
        const focusable = [...(sidebar?.querySelectorAll('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])') ?? [])]
        if (!focusable.length) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && (document.activeElement === first || !sidebar?.contains(document.activeElement))) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && (document.activeElement === last || !sidebar?.contains(document.activeElement))) {
          event.preventDefault()
          first.focus()
        }
        return
      }
      if (event.key !== 'Escape') return

      if (mobileOpen) {
        onMobileClose?.()
        return
      }

      // Só recolhe quando o foco está dentro da sidebar.
      if (event.target?.closest?.('.sidebar') && !collapsed) {
        onToggleCollapse?.(true)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [collapsed, onToggleCollapse, mobileOpen, onMobileClose])

  return (
    <aside
      className={`sidebar ${collapsed ? 'sidebar-collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
      aria-label="Barra lateral"
      role={mobileOpen ? 'dialog' : undefined}
      aria-modal={mobileOpen ? 'true' : undefined}
      aria-labelledby={mobileOpen ? 'mobile-sidebar-title' : undefined}
    >
      <div className="sidebar-header">
        <h2 className="sidebar-logo" id={mobileOpen ? 'mobile-sidebar-title' : undefined} aria-label="NX FINANCE">
          <NxBrandLogo size={28} showBadge={false} className="sidebar-logo-mark" />
          {!collapsed && <span className="sidebar-logo-text">NX FINANCE</span>}
        </h2>
        <Tooltip
          content={collapsed ? 'Expandir menu' : 'Recolher menu'}
          position="right"
          disabled={!collapsed}
        >
          <button
            className="sidebar-toggle"
            onClick={() => onToggleCollapse?.(!collapsed)}
            aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
            aria-expanded={!collapsed}
          >
            {collapsed
              ? <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
              : <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />}
          </button>
        </Tooltip>
      </div>

      <button
        type="button"
        className="sidebar-search"
        onClick={onOpenSearch}
        aria-label="Buscar comandos (Ctrl+K)"
      >
        <Search size={16} strokeWidth={2} aria-hidden="true" />
        {!collapsed && (
          <>
            <span className="sidebar-search-label">Buscar…</span>
            <kbd className="sidebar-search-kbd">Ctrl K</kbd>
          </>
        )}
      </button>

      <nav className="sidebar-nav" aria-label="Menu principal">
        <ul>
          {menuItems.map((item) => {
            const IconComponent = iconComponents[item.icon]
            const isActive = activePage === item.id
            return (
              <li key={item.id}>
                <Tooltip
                  content={item.label}
                  position="right"
                  disabled={!collapsed}
                >
                  <button
                    type="button"
                    className={`sidebar-item ${isActive ? 'active' : ''}`}
                    onClick={() => onNavigate(item.id)}
                    aria-label={item.label}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <span className="sidebar-item-icon" aria-hidden="true">
                      <IconComponent size={20} strokeWidth={2} />
                    </span>
                    {!collapsed && <span className="sidebar-item-label">{item.label}</span>}
                  </button>
                </Tooltip>
              </li>
            )
          })}
        </ul>
      </nav>

      <div className="sidebar-footer">
        {!collapsed && (
          <div className="sidebar-version">
            <span>v1.0.0</span>
          </div>
        )}
      </div>
    </aside>
  )
}

export default Sidebar
