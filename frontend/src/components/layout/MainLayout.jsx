import { useEffect, useRef, useState } from 'react'
import { Menu } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { CommandPalette, HelpModal } from '../common'
import { useValueVisibility } from '../../context/valueVisibility'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import '../../App.css'

export function MainLayout({ children, activePage, onNavigate }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const mobileMenuButtonRef = useRef(null)
  const commandOpenerRef = useRef(null)
  const wasMobileSidebarOpenRef = useRef(false)
  const { hideValues, toggleHideValues } = useValueVisibility()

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
    if (wasMobileSidebarOpenRef.current && !mobileSidebarOpen) {
      mobileMenuButtonRef.current?.focus()
    }
    wasMobileSidebarOpenRef.current = mobileSidebarOpen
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

      <button
        ref={mobileMenuButtonRef}
        type="button"
        className="mobile-menu-toggle"
        inert={mobileSidebarOpen}
        onClick={() => {
          if (mobileSidebarOpen) mobileMenuButtonRef.current?.focus()
          setMobileSidebarOpen(open => !open)
        }}
        aria-label={mobileSidebarOpen ? 'Fechar menu' : 'Abrir menu'}
        aria-expanded={mobileSidebarOpen}
      >
        <Menu size={24} />
      </button>

      <div className={`main-wrapper ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`} inert={mobileSidebarOpen}>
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
    </div>
  )
}

export default MainLayout
