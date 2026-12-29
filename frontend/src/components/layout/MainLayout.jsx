import { useEffect, useRef, useState } from 'react'
import { Bell, X, Download } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { GuidedTour } from '../tour/GuidedTour'
import { Button, CommandPalette, HelpModal, MenuCloseIcon } from '../common'
import { useValueVisibility } from '../../context/valueVisibility'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import '../../App.css'

const PAGE_LABELS = {
  dashboard: 'Visão geral',
  transactions: 'Movimentações',
  budgets: 'Orçamentos',
  goals: 'Metas',
  investments: 'Investimentos',
  categories: 'Categorias',
  'recurring-bills': 'Contas recorrentes',
  'future-bills': 'Contas futuras',
  'credit-card-invoices': 'Faturas',
  settings: 'Configurações'
}

export function MainLayout({ children, activePage, onNavigate }) {
  const [isOnline, setIsOnline] = useState(() => navigator.onLine)
  const [installPrompt, setInstallPrompt] = useState(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [alertsOpen, setAlertsOpen] = useState(false)
  const [alerts, setAlerts] = useState([])
  const mobileMenuButtonRef = useRef(null)
  const commandOpenerRef = useRef(null)
  const wasMobileSidebarOpenRef = useRef(false)
  const { hideValues, toggleHideValues } = useValueVisibility()

  useEffect(() => {
    const updateNetwork = () => setIsOnline(navigator.onLine)
    window.addEventListener('online', updateNetwork)
    window.addEventListener('offline', updateNetwork)
    return () => {
      window.removeEventListener('online', updateNetwork)
      window.removeEventListener('offline', updateNetwork)
    }
  }, [])

  useEffect(() => {
    const captureInstall = event => { event.preventDefault(); setInstallPrompt(event) }
    const installed = () => setInstallPrompt(null)
    window.addEventListener('beforeinstallprompt', captureInstall)
    window.addEventListener('appinstalled', installed)
    return () => {
      window.removeEventListener('beforeinstallprompt', captureInstall)
      window.removeEventListener('appinstalled', installed)
    }
  }, [])

  const installApp = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    setInstallPrompt(null)
  }

  // Close mobile sidebar on resize to desktop
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setMobileSidebarOpen(false)
      }
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  useEffect(() => {
    const handleAlerts = event => setAlerts(Array.isArray(event.detail?.insights) ? event.detail.insights : [])
    window.addEventListener('monevo:alerts-updated', handleAlerts)
    return () => window.removeEventListener('monevo:alerts-updated', handleAlerts)
  }, [])

  useEffect(() => {
    if (wasMobileSidebarOpenRef.current && !mobileSidebarOpen) {
      mobileMenuButtonRef.current?.focus()
    }
    wasMobileSidebarOpenRef.current = mobileSidebarOpen
  }, [mobileSidebarOpen])

  useEffect(() => {
    if (!mobileSidebarOpen) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [mobileSidebarOpen])

  const runAction = (action) => {
    if (action === 'toggle-values') {
      toggleHideValues()
      return
    }

    if (action === 'new-transaction') {
      onNavigate('transactions')
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('monevo:command', { detail: { id: 'new-transaction' } }))
      }, 150)
      return
    }

    if (action === 'refresh-quotes') {
      onNavigate('investments')
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('monevo:command', { detail: { id: 'refresh-quotes' } }))
      }, 150)
    }
  }

  useKeyboardShortcuts({
    onSearch: () => {
      if (!commandOpen) commandOpenerRef.current = document.activeElement
      setCommandOpen(open => !open)
    },
    onNewTransaction: () => runAction('new-transaction'),
    onToggleHelp: () => setHelpOpen(true)
  })

  // Permite que páginas (ex.: botão de ajuda do Dashboard) abram a ajuda global.
  useEffect(() => {
    const handleCommand = (event) => {
      if (event.detail?.id === 'open-help') setHelpOpen(true)
    }
    window.addEventListener('monevo:command', handleCommand)
    return () => window.removeEventListener('monevo:command', handleCommand)
  }, [])

  return (
    <div className="app-layout">
      <a href="#main-content" className="skip-link">Pular para o conteúdo</a>
      <Sidebar
        activePage={activePage}
        onNavigate={(page) => {
          onNavigate(page)
          setMobileSidebarOpen(false)
        }}
        collapsed={sidebarCollapsed}
        onToggleCollapse={setSidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        onMobileClose={() => setMobileSidebarOpen(false)}
        onOpenSearch={() => {
          commandOpenerRef.current = document.activeElement
          setCommandOpen(true)
        }}
      />

      {!mobileSidebarOpen && (
        <button
          ref={mobileMenuButtonRef}
          type="button"
          className="mobile-menu-toggle"
          onClick={() => setMobileSidebarOpen(true)}
          aria-label="Abrir menu"
          aria-expanded={false}
        >
          <MenuCloseIcon size={24} open={false} />
        </button>
      )}

      <div className={`main-wrapper ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`} inert={mobileSidebarOpen}>
        <header className="app-toolbar">
          <nav className="app-breadcrumb" aria-label="Localização">
            <span>NX Finance</span>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{PAGE_LABELS[activePage] || 'Área pessoal'}</span>
          </nav>
          <div className="app-toolbar-actions">
            <div className="app-alerts-wrap">
              <button
                type="button"
                className="app-alerts-trigger"
                onClick={() => setAlertsOpen(open => !open)}
                aria-expanded={alertsOpen}
                aria-controls="app-alerts"
                aria-label={`Alertas${alerts.length ? `, ${alerts.length} itens` : ''}`}
              >
                <Bell size={18} aria-hidden="true" />
                <span>Alertas</span>
                {alerts.length > 0 && <span className="app-alerts-count" aria-hidden="true">{alerts.length}</span>}
              </button>
              {alertsOpen && (
                <section id="app-alerts" className="app-alerts-panel" aria-label="Central de alertas">
                  <div className="app-alerts-heading">
                    <div>
                      <p className="app-alerts-eyebrow">Acompanhe sua conta</p>
                      <h2>Alertas e insights</h2>
                    </div>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAlertsOpen(false)} aria-label="Fechar alertas"><X size={16} /></button>
                  </div>
                  {alerts.length ? (
                    <ul className="app-alerts-list">
                      {alerts.map(alert => (
                        <li key={alert.id}>
                          <strong>{alert.title}</strong>
                          <p>{alert.detail}</p>
                          {alert.action && <button type="button" className="insight-action" onClick={() => { setAlertsOpen(false); onNavigate(alert.action.page) }}>Ver detalhes</button>}
                        </li>
                      ))}
                    </ul>
                  ) : <p className="app-alerts-empty" role="status">Nenhum alerta para o período selecionado.</p>}
                </section>
              )}
            </div>
          </div>
        </header>
        {!isOnline && <div className="offline-status" role="status" aria-live="polite">Sem conexão. Os dados financeiros precisam de internet e não foram guardados offline.</div>}
        {installPrompt && <div className="pwa-install-status"><span>Instale o NX FINANCE para abrir o app pela tela inicial.</span><Button variant="secondary" size="sm" onClick={installApp}><Download size={15} aria-hidden="true" /> Instalar</Button></div>}
        <main className="main-content" id="main-content" tabIndex="-1">
          {children}
        </main>
      </div>

      {mobileSidebarOpen && (
        <div
          className="sidebar-overlay"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <CommandPalette
        isOpen={commandOpen}
        onClose={() => {
          setCommandOpen(false)
          window.setTimeout(() => commandOpenerRef.current?.focus?.(), 0)
        }}
        onNavigate={(page) => {
          onNavigate(page)
          setMobileSidebarOpen(false)
        }}
        onAction={runAction}
        hideValues={hideValues}
      />

      <HelpModal
        isOpen={helpOpen}
        onClose={() => setHelpOpen(false)}
      />

      <GuidedTour
        activePage={activePage}
        onNavigate={(page) => {
          onNavigate(page)
          setMobileSidebarOpen(false)
        }}
      />
    </div>
  )
}

export default MainLayout
