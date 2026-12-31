import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  benchmarksRefreshLimiter,
  priceHistoryRefreshLimiter,
  quoteRefreshLimiter
} from '../src/routes/marketDataRoutes.js'
import marketDataRoutes from '../src/routes/marketDataRoutes.js'
import { requireAuth } from '../src/middleware/auth.js'

function response() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    set(key, value) { this.headers[key] = value; return this },
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this }
  }
}

for (const [name, limiter] of [
  ['cotações', quoteRefreshLimiter],
  ['histórico de preços', priceHistoryRefreshLimiter],
  ['benchmarks', benchmarksRefreshLimiter]
]) {
  test(`refresh de ${name} permite cinco chamadas e depois retorna 429 com Retry-After`, () => {
    const req = { socket: { remoteAddress: `test-${name}` } }
    const responses = Array.from({ length: 6 }, response)
    let passed = 0

    for (const res of responses) limiter(req, res, () => { passed += 1 })

    assert.equal(passed, 5)
    assert.ok(responses.slice(0, 5).every(res => res.statusCode === 200))
    assert.equal(responses[5].statusCode, 429)
    assert.match(responses[5].body.error, /Muitas requisições/)
    assert.equal(responses[5].headers['Retry-After'], '60')
  })
}

test('limites ficam somente nas rotas POST de atualização; GETs seguem sem limiter específico', () => {
  const routes = marketDataRoutes.stack
    .filter(layer => layer.route)
    .map(layer => ({
      path: layer.route.path,
      method: Object.keys(layer.route.methods)[0],
      handlers: layer.route.stack.map(handler => handler.handle)
    }))

  for (const [path, limiter] of [
    ['/quotes/refresh', quoteRefreshLimiter],
    ['/investments/:id/price-history/refresh', priceHistoryRefreshLimiter],
    ['/benchmarks/refresh', benchmarksRefreshLimiter]
  ]) {
    const route = routes.find(item => item.path === path && item.method === 'post')
    assert.ok(route)
    assert.equal(route.handlers[0], limiter)
  }

  for (const path of ['/status', '/quotes/:ticker', '/investments/:id/price-history', '/benchmarks']) {
    const route = routes.find(item => item.path === path && item.method === 'get')
    assert.ok(route)
    if (path === '/investments/:id/price-history') {
      assert.equal(route.handlers[0], requireAuth)
      assert.equal(route.handlers.length, 2)
    } else {
      assert.equal(route.handlers.length, 1)
    }
  }
})
