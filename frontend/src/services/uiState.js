const PREFIX = 'monevo_ui:'

/**
 * Estado efêmero de interface (filtros, mês selecionado, aba ativa).
 * Fica no sessionStorage: sobrevive à navegação/reload, mas não vira
 * persistência de dados financeiros.
 */
export function readSessionState(key, fallback) {
  const resolveFallback = () => (typeof fallback === 'function' ? fallback() : fallback)

  try {
    const raw = sessionStorage.getItem(PREFIX + key)
    if (raw === null) return resolveFallback()
    return JSON.parse(raw)
  } catch {
    return resolveFallback()
  }
}

export function writeSessionState(key, value) {
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // Sem storage disponível: a interface continua funcionando em memória.
  }
}
