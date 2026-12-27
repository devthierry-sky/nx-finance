import { test } from 'node:test'
import assert from 'node:assert/strict'

const { apiClient, ApiError, UNAUTHORIZED_EVENT } = await import('../src/services/api/apiClient.js')

function withFetch(implementation, run) {
  const original = globalThis.fetch
  globalThis.fetch = implementation
  return Promise.resolve()
    .then(run)
    .finally(() => { globalThis.fetch = original })
}

test('cancelamento do chamador é propagado e não vira erro de conexão', async () => {
  await withFetch(
    (url, options) => new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        const error = new Error('aborted')
        error.name = 'AbortError'
        reject(error)
      })
    }),
    async () => {
      const controller = new AbortController()
      const promise = apiClient.get('/transactions', { signal: controller.signal })
      controller.abort()
      await assert.rejects(promise, error => error.name === 'AbortError')
    }
  )
})

test('timeout produz mensagem amigável', async () => {
  await withFetch(
    (url, options) => new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        const error = new Error('aborted')
        error.name = 'AbortError'
        reject(error)
      })
    }),
    async () => {
      await assert.rejects(
        apiClient.get('/transactions', { timeoutMs: 25 }),
        error => error instanceof ApiError && /demorou demais/.test(error.message)
      )
    }
  )
})

test('falha de rede produz mensagem de conexão', async () => {
  await withFetch(
    async () => { throw new TypeError('fetch failed') },
    async () => {
      await assert.rejects(
        apiClient.get('/transactions'),
        error => error instanceof ApiError && /conectar ao servidor/.test(error.message)
      )
    }
  )
})

test('envia credentials: include em chamadas fetch', async () => {
  let receivedOptions = null

  await withFetch(
    async (url, options) => {
      receivedOptions = options
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    },
    async () => {
      await apiClient.get('/health')
      assert.equal(receivedOptions?.credentials, 'include')
    }
  )
})

test('resposta 401 gera ApiError UNAUTHENTICATED e dispara evento estruturado', async () => {
  let capturedEvent = null
  const originalDispatchEvent = globalThis.dispatchEvent
  globalThis.dispatchEvent = (event) => {
    if (event.type === UNAUTHORIZED_EVENT) {
      capturedEvent = event
    }
    return true
  }

  try {
    await withFetch(
      async () => new Response(JSON.stringify({ error: 'Token expirado' }), {
        status: 401,
        headers: { 'content-type': 'application/json' }
      }),
      async () => {
        await assert.rejects(
          apiClient.get('/transactions'),
          error =>
            error instanceof ApiError &&
            error.status === 401 &&
            error.code === 'UNAUTHENTICATED'
        )
      }
    )

    assert.ok(capturedEvent)
    assert.deepEqual(capturedEvent.detail, {
      endpoint: '/transactions',
      status: 401,
      code: 'UNAUTHENTICATED'
    })
  } finally {
    if (originalDispatchEvent === undefined) {
      delete globalThis.dispatchEvent
    } else {
      globalThis.dispatchEvent = originalDispatchEvent
    }
  }
})
