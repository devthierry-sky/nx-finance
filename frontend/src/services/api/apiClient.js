const DEFAULT_API_URL =
  typeof window !== 'undefined' && window.location?.hostname === '127.0.0.1'
    ? 'http://127.0.0.1:3001/api'
    : 'http://localhost:3001/api'

const API_URL = (
  import.meta.env?.VITE_API_URL || DEFAULT_API_URL
).replace(/\/+$/, '')

const DEFAULT_TIMEOUT_MS = 30000
const UNAUTHORIZED_EVENT = 'nx-finance:unauthorized'

function notifyUnauthorized(endpoint, status, code) {
  if (typeof globalThis.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') {
    return
  }

  globalThis.dispatchEvent(
    new CustomEvent(UNAUTHORIZED_EVENT, {
      detail: { endpoint, status, code }
    })
  )
}

export class ApiError extends Error {
  constructor(message, { status = 0, details = null, field = null, code = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
    this.field = field
    this.code = code
  }
}

/**
 * Combina o cancelamento do chamador com um timeout, preservando a distinção
 * entre "usuário/navegação cancelou" e "servidor demorou demais".
 */
function createRequestSignal(signal, timeoutMs) {
  const controller = new AbortController()
  let timedOut = false
  let timer = null

  const abortFromCaller = () => controller.abort(signal?.reason)

  if (signal) {
    if (signal.aborted) abortFromCaller()
    else signal.addEventListener('abort', abortFromCaller, { once: true })
  }

  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
  }

  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    cleanup: () => {
      if (timer) clearTimeout(timer)
      signal?.removeEventListener('abort', abortFromCaller)
    }
  }
}

async function request(endpoint, options = {}) {
  const {
    method = 'GET',
    body,
    rawBody,
    headers = {},
    signal,
    timeoutMs = DEFAULT_TIMEOUT_MS
  } = options

  const normalizedMethod = String(method).toUpperCase()
  const isSafeMethod = ['GET', 'HEAD', 'OPTIONS'].includes(normalizedMethod)
  const requestSignal = createRequestSignal(signal, timeoutMs)
  let response

  try {
    response = await fetch(`${API_URL}${endpoint}`, {
      method: normalizedMethod,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(!isSafeMethod ? { 'X-NX-CSRF': '1' } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(rawBody !== undefined ? { 'Content-Type': 'application/octet-stream' } : {}),
        ...headers
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(rawBody !== undefined ? { body: rawBody } : {}),
      signal: requestSignal.signal
    })
  } catch (error) {
    if (error?.name === 'AbortError') {
      if (requestSignal.timedOut()) {
        throw new ApiError('A requisição demorou demais. Tente novamente.')
      }
      // Cancelamentos não são falhas de conexão: o chamador decide ignorá-los.
      throw error
    }

    throw new ApiError(
      'Não foi possível conectar ao servidor. Verifique se a API está funcionando.'
    )
  } finally {
    requestSignal.cleanup()
  }

  const contentType = response.headers.get('content-type')
  const isJson = contentType?.includes('application/json')
  const data = isJson ? await response.json() : null

  if (!response.ok) {
    const details = data?.details ?? (data?.errors ? { fieldErrors: data.errors } : null)
    const detailMessage = typeof details === 'object' && details
      ? details.fieldErrors
        ? Object.values(details.fieldErrors).flat().filter(Boolean)[0]
        : details.formErrors?.[0]
      : null

    const code = response.status === 401
      ? 'UNAUTHENTICATED'
      : (data?.code ?? null)

    if (response.status === 401) {
      notifyUnauthorized(endpoint, response.status, code)
    }

    throw new ApiError(
      detailMessage ||
        data?.message ||
        data?.error ||
        (response.status === 401
          ? 'Sua sessão expirou. Entre novamente para continuar.'
          : `Erro na requisição (${response.status}).`),
      {
        status: response.status,
        details,
        field: data?.field ?? null,
        code
      }
    )
  }

  return data
}

export const apiClient = {
  get: (endpoint, options = {}) =>
    request(endpoint, { ...options, method: 'GET' }),

  post: (endpoint, body, options = {}) =>
    request(endpoint, { ...options, method: 'POST', body }),

  put: (endpoint, body, options = {}) =>
    request(endpoint, { ...options, method: 'PUT', body }),

  patch: (endpoint, body, options = {}) =>
    request(endpoint, { ...options, method: 'PATCH', body }),

  delete: (endpoint, options = {}) =>
    request(endpoint, { ...options, method: 'DELETE' }),

  upload: (endpoint, bytes, filename, options = {}) =>
    request(endpoint, {
      ...options,
      method: 'POST',
      rawBody: bytes,
      headers: { 'X-File-Name': encodeURIComponent(filename), ...options.headers }
    }),

  getBlob: async (endpoint, options = {}) => {
    const response = await fetch(`${API_URL}${endpoint}`, {
      method: 'GET', credentials: 'include', headers: { Accept: '*/*', ...options.headers },
      signal: options.signal
    })
    if (!response.ok) {
      let message = `Erro na requisição (${response.status}).`
      try { const data = await response.json(); message = data?.error || data?.message || message } catch {}
      if (response.status === 401) notifyUnauthorized(endpoint, response.status, 'UNAUTHENTICATED')
      throw new ApiError(message, { status: response.status })
    }
    return response.blob()
  }
}

export { API_URL, UNAUTHORIZED_EVENT }
