/**
 * Filtros salvos ("Visoes favoritas") para a pagina de Movimentacoes.
 */

const STORAGE_KEY = 'nx_finance_saved_filters_v1'

function getStorage(customStorage) {
  if (customStorage) return customStorage
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
    return globalThis.localStorage
  }
  return null
}

export function listSavedFilterViews(storage) {
  const store = getStorage(storage)
  if (!store) return []
  try {
    const parsed = JSON.parse(store.getItem(STORAGE_KEY) || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveFilterView({ name, filters }, storage) {
  const store = getStorage(storage)
  const cleanName = String(name || '').trim()
  if (!cleanName) throw new Error('Informe um nome para a visão favorita.')
  const views = listSavedFilterViews(store)
  const entry = {
    id: `view_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    filters: { ...(filters || {}) },
    createdAt: new Date().toISOString()
  }
  views.push(entry)
  if (store) store.setItem(STORAGE_KEY, JSON.stringify(views))
  return entry
}

export function deleteFilterView(viewId, storage) {
  const store = getStorage(storage)
  const views = listSavedFilterViews(store).filter((v) => v.id !== viewId)
  if (store) store.setItem(STORAGE_KEY, JSON.stringify(views))
  return views
}
