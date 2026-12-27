export const LOCAL_PREFERENCE_KEYS = {
  settings: 'monevo_settings',
  hideValues: 'monevo_hide_values'
}

export function readPreferences() {
  try {
    const raw = localStorage.getItem(LOCAL_PREFERENCE_KEYS.settings)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function savePreferences(settings) {
  const current = readPreferences()
  localStorage.setItem(
    LOCAL_PREFERENCE_KEYS.settings,
    JSON.stringify({ ...current, ...settings })
  )
}

/**
 * Aplica preferências visuais no <html>. Densidade e tamanho de fonte são
 * preferências de interface (não dados financeiros).
 */
export function applyUiPreferences(settings = readPreferences()) {
  const root = document.documentElement
  root.dataset.theme = settings.theme === 'light' ? 'light' : 'dark'
  root.dataset.density = settings.density === 'compact' ? 'compact' : 'comfortable'
  root.dataset.fontSize = ['small', 'medium', 'large'].includes(settings.fontSize)
    ? settings.fontSize
    : 'medium'
}
