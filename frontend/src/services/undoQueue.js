/**
 * Gerenciador de acao "Desfazer" temporaria (toast com janela de 5-10s antes do commit).
 */

export function createUndoController({ delayMs = 6000 } = {}) {
  const pending = new Map()

  function schedule(id, { onCommit, onUndo } = {}) {
    if (pending.has(id)) {
      clearTimeout(pending.get(id).timer)
    }
    const timer = setTimeout(() => {
      const entry = pending.get(id)
      if (!entry) return
      pending.delete(id)
      if (typeof entry.onCommit === 'function') entry.onCommit()
    }, delayMs)

    pending.set(id, { timer, onCommit, onUndo })
    return id
  }

  function undo(id) {
    const entry = pending.get(id)
    if (!entry) return false
    clearTimeout(entry.timer)
    pending.delete(id)
    if (typeof entry.onUndo === 'function') entry.onUndo()
    return true
  }

  function flushAll() {
    for (const [id, entry] of pending.entries()) {
      clearTimeout(entry.timer)
      pending.delete(id)
      if (typeof entry.onCommit === 'function') entry.onCommit()
    }
  }

  function getPendingCount() {
    return pending.size
  }

  return { schedule, undo, flushAll, getPendingCount }
}
