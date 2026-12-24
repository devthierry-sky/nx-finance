import { useEffect, useCallback, useRef } from 'react'
import { useValueVisibility } from '../context/ValueVisibilityContext'

function isEditableTarget(target) {
  if (!target) return false
  const tagName = target.tagName
  return (
    tagName === 'INPUT' ||
    tagName === 'TEXTAREA' ||
    tagName === 'SELECT' ||
    target.isContentEditable === true
  )
}

function hasOpenModal() {
  return Boolean(document.querySelector('[aria-modal="true"]'))
}

/**
 * Global keyboard shortcuts hook.
 * Mounted once in MainLayout so every page shares the same behavior.
 */
export function useKeyboardShortcuts({ onNewTransaction, onSearch, onToggleHelp } = {}) {
  const { toggleHideValues } = useValueVisibility()

  const onNewTransactionRef = useRef()
  const onSearchRef = useRef()
  const onToggleHelpRef = useRef()
  const toggleHideValuesRef = useRef()

  useEffect(() => {
    onNewTransactionRef.current = onNewTransaction
    onSearchRef.current = onSearch
    onToggleHelpRef.current = onToggleHelp
    toggleHideValuesRef.current = toggleHideValues
  }, [onNewTransaction, onSearch, onToggleHelp, toggleHideValues])

  const handleKeyDown = useCallback((event) => {
    if (event.defaultPrevented || event.isComposing) return

    const key = String(event.key || '').toLowerCase()

    // Ctrl/Cmd + K alterna a paleta de comandos, inclusive a partir de campos.
    if ((event.ctrlKey || event.metaKey) && !event.altKey && key === 'k') {
      const paletteOpen = Boolean(document.querySelector('.command-palette'))
      if (hasOpenModal() && !paletteOpen) return
      event.preventDefault()
      onSearchRef.current?.()
      return
    }

    if (isEditableTarget(event.target) || hasOpenModal()) return
    if (event.ctrlKey || event.metaKey || event.altKey) return

    // N: Nova movimentação
    if (key === 'n') {
      event.preventDefault()
      onNewTransactionRef.current?.()
      return
    }

    // H: Ocultar/Mostrar valores
    if (key === 'h') {
      event.preventDefault()
      toggleHideValuesRef.current?.()
      return
    }

    // ?: Exibir ajuda de atalhos
    if (event.key === '?') {
      event.preventDefault()
      onToggleHelpRef.current?.()
    }
  }, [])

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])
}

/**
 * Shortcut definitions for the help modal
 */
export const SHORTCUTS = [
  { keys: ['Ctrl', 'K'], description: 'Abrir busca global' },
  { keys: ['N'], description: 'Nova movimentação' },
  { keys: ['H'], description: 'Ocultar/Mostrar valores' },
  { keys: ['Shift', '?'], description: 'Exibir atalhos de teclado' },
  { keys: ['Esc'], description: 'Fechar modais e menus' },
]

/**
 * Format shortcut keys for display
 */
export function formatShortcut(keys) {
  const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0
  return keys.map(k => {
    if (k === 'Ctrl') return isMac ? '⌘' : 'Ctrl'
    if (k === 'Shift') return isMac ? '⇧' : 'Shift'
    if (k === 'Meta') return isMac ? '⌘' : 'Win'
    return k
  }).join(isMac ? '' : ' + ')
}
