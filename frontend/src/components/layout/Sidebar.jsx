import { useEffect, useState } from 'react'
import {
  ArrowUpDown,
  BarChart3,
  CalendarClock,
  CreditCard,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Search,
  Settings,
  Tags,
  Target,
  TrendingUp,
  User,
  X
} from 'lucide-react'
import { Tooltip } from '../../components/common/Tooltip'
import { NxBrandLogo } from '../../components/common/NxBrandLogo'
import { useSession } from '../../context/sessionState.js'
import { AVATAR_UPDATED_EVENT, getProfileAvatar } from '../../utils/profileAvatar.js'
import '../../App.css'

const menuItems = [
  { id: 'dashboard', label: 'Dashboard', icon: 'LayoutDashboard' },
  { id: 'transactions', label: 'Movimentações', icon: 'ArrowUpDown' },
  { id: 'budgets', label: 'Orçamentos', icon: 'FileText' },
  { id: 'goals', label: 'Metas', icon: 'Target' },
  { id: 'investments', label: 'Investimentos', icon: 'TrendingUp' },
  { id: 'categories', label: 'Categorias', icon: 'Tags' },
  { id: 'recurring-bills', label: 'Contas recorrentes', icon: 'CalendarClock' },
  { id: 'future-bills', label: 'Contas futuras', icon: 'BarChart3' },
  { id: 'credit-card-invoices', label: 'Faturas', icon: 'CreditCard' },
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
  CreditCard,
  BarChart3,
  Settings,
}

export function Sidebar({ activePage, onNavigate, collapsed = false, mobileOpen = false, onMobileClose, onOpenSearch }) {
  const { session, logout } = useSession()
  const userId = session?.user?.id
  const [avatarUrl, setAvatarUrl] = useState(() => getProfileAvatar(userId))

  useEffect(() => {
    const syncAvatar = () => setAvatarUrl(getProfileAvatar(userId))
    globalThis.addEventListener(AVATAR_UPDATED_EVENT, syncAvatar)
    return () => globalThis.removeEventListener(AVATAR_UPDATED_EVENT, syncAvatar)
  }, [userId])
  useEffect(() => {
    if (mobileOpen) {
      document.querySelector('.sidebar.mobile-open button.sidebar-mobile-close')?.focus()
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
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [collapsed, mobileOpen, onMobileClose])

  return (
    <aside
      className={`sidebar ${collapsed ? 'sidebar-collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
      aria-label="Barra lateral"
      role={mobileOpen ? 'dialog' : undefined}
      aria-modal={mobileOpen ? 'true' : undefined}
      aria-labelledby={mobileOpen ? 'mobile-sidebar-title' : undefined}
    >
      {mobileOpen && (
        <button
          type="button"
          className="sidebar-mobile-close"
          onClick={onMobileClose}
          aria-label="Fechar menu"
        >
          <X size={20} aria-hidden="true" />
        </button>
      )}
      <div className="sidebar-header">
        <h2 className="sidebar-logo" id={mobileOpen ? 'mobile-sidebar-title' : undefined} aria-label="NX FINANCE">
          <NxBrandLogo size={28} showWordmark={!collapsed} className="sidebar-logo-mark" />
        </h2>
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

      <nav className="sidebar-nav" aria-label="Menu principal" data-tour="sidebar-menu">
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
        <Tooltip content="Tutorial interativo" position="right" disabled={!collapsed}>
          <button
            type="button"
            className="sidebar-tutorial-button"
            data-tour="tutorial-button"
            onClick={() => {
              onMobileClose?.()
              window.dispatchEvent(new CustomEvent('monevo:command', { detail: { id: 'open-tutorial' } }))
            }}
            aria-label="Abrir tutorial interativo do aplicativo"
          >
            <GraduationCap size={18} strokeWidth={2} aria-hidden="true" />
            {!collapsed && <span>Tutorial interativo</span>}
          </button>
        </Tooltip>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'space-between',
            gap: 8,
            paddingBottom: collapsed ? 0 : 12
          }}
        >
          {!collapsed && (
            <button
              type="button"
              onClick={() => {
                onNavigate?.('settings')
                onMobileClose?.()
              }}
              aria-label="Ir para Configurações"
              style={{
                width: 36,
                height: 36,
                borderRadius: '50%',
                border: '1px solid var(--color-border-subtle, rgba(255,255,255,0.12))',
                background: 'var(--color-bg-tertiary, rgba(255,255,255,0.06))',
                color: 'inherit',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                padding: 0,
                cursor: 'pointer',
                flexShrink: 0
              }}
            >
              {avatarUrl ? (
                <img src={avatarUrl} alt="Foto do perfil" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <User size={18} strokeWidth={2} />
              )}
            </button>
          )}
          <Tooltip content="Sair da conta" position="right">
            <button
              type="button"
              onClick={logout}
              aria-label="Sair da conta"
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                border: '1px solid var(--color-border-subtle, rgba(255,255,255,0.12))',
                background: 'transparent',
                color: 'inherit',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0
              }}
            >
              <LogOut size={18} strokeWidth={2} />
            </button>
          </Tooltip>
        </div>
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
