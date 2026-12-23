import { useEffect, useState } from 'react'
import { Menu } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { CommandPalette } from '../common/CommandPalette'
import { useValueVisibility } from '../../context/ValueVisibilityContext'
import '../../App.css'

export function MainLayout({ children, activePage, onNavigate }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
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

  // Atalho global da paleta de comandos.
  useEffect(() => {
    const handleKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCommandOpen(open => !open)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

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
        onOpenSearch={() => setCommandOpen(true)}
      />

      <button
        className="mobile-menu-toggle"
        onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
        aria-label={mobileSidebarOpen ? 'Fechar menu' : 'Abrir menu'}
        aria-expanded={mobileSidebarOpen}
      >
        <Menu size={24} />
      </button>

      <div className={`main-wrapper ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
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
        onClose={() => setCommandOpen(false)}
        onNavigate={(page) => {
          onNavigate(page)
          setMobileSidebarOpen(false)
        }}
        onAction={runAction}
        hideValues={hideValues}
      />
    </div>
  )
}

export default MainLayout
