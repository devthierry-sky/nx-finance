/**
 * Fila de rascunhos offline (PWA) para registrar despesas/receitas sem internet
 * e sincronizar quando a conexao retornar.
 */

const STORAGE_KEY = 'nx_finance_offline_drafts_v1'

function getStorage(customStorage) {
  if (customStorage) return customStorage
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
    return globalThis.localStorage
  }
  return null
}

export function listOfflineDrafts(storage) {
  const store = getStorage(storage)
  if (!store) return []
  try {
    const raw = store.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveOfflineDrafts(drafts, storage) {
  const store = getStorage(storage)
  if (!store) return
  store.setItem(STORAGE_KEY, JSON.stringify(drafts))
}

export function enqueueOfflineDraft(payload, storage) {
  const drafts = listOfflineDrafts(storage)
  const draft = {
    id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    payload
  }
  drafts.push(draft)
  saveOfflineDrafts(drafts, storage)
  return draft
}

export function removeOfflineDraft(draftId, storage) {
  const drafts = listOfflineDrafts(storage).filter((d) => d.id !== draftId)
  saveOfflineDrafts(drafts, storage)
  return drafts
}

/**
 * Tenta enviar todos os rascunhos pendentes. Mantem na fila os que falharem.
 */
export async function flushOfflineDrafts(submitFn, storage) {
  const drafts = listOfflineDrafts(storage)
  const synced = []
  const failed = []

  for (const draft of drafts) {
    try {
      await submitFn(draft.payload)
      synced.push(draft.id)
    } catch (error) {
      failed.push({ id: draft.id, error: error?.message || 'Falha ao sincronizar rascunho.' })
    }
  }

  if (synced.length > 0) {
    const syncedSet = new Set(synced)
    saveOfflineDrafts(drafts.filter((d) => !syncedSet.has(d.id)), storage)
  }

  return { syncedCount: synced.length, failedCount: failed.length, failed }
}
