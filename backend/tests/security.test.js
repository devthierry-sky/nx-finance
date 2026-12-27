import { test } from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/app.js'
import { requireMaintenanceAccess, securityHeaders } from '../src/middleware/security.js'
import cors from 'cors'
import { EventEmitter } from 'node:events'

function fakeRequest(address, headers = {}) {
  return { socket: { remoteAddress: address }, get: name => headers[name.toLowerCase()] }
}

function fakeResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this }
  }
}

function invoke(address, headers) {
  const response = fakeResponse()
  let nextCalled = false
  requireMaintenanceAccess(fakeRequest(address, headers), response, () => { nextCalled = true })
  return { response, nextCalled }
}

function withEnvironment(values, fn) {
  const previous = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]))
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  try { return fn() } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

const adminHeader = { 'x-monevo-admin': 'true' }

test('remote=true exige token também em loopback', () => {
  withEnvironment({ MAINTENANCE_ALLOW_REMOTE: 'true', MAINTENANCE_ADMIN_TOKEN: 'segredo-teste' }, () => {
    const { response, nextCalled } = invoke('127.0.0.1', adminHeader)
    assert.equal(response.statusCode, 403)
    assert.equal(nextCalled, false)
  })
})

test('remote=true aceita token correto em loopback', () => {
  withEnvironment({ MAINTENANCE_ALLOW_REMOTE: 'true', MAINTENANCE_ADMIN_TOKEN: 'segredo-teste' }, () => {
    const { response, nextCalled } = invoke('127.0.0.1', { ...adminHeader, 'x-monevo-admin-token': 'segredo-teste' })
    assert.equal(response.statusCode, 200)
    assert.equal(nextCalled, true)
  })
})

test('remote=true falha fechado se token do servidor estiver ausente', () => {
  withEnvironment({ MAINTENANCE_ALLOW_REMOTE: 'true', MAINTENANCE_ADMIN_TOKEN: undefined }, () => {
    const { response, nextCalled } = invoke('192.168.1.10', { ...adminHeader, 'x-monevo-admin-token': 'qualquer' })
    assert.equal(response.statusCode, 403)
    assert.equal(nextCalled, false)
  })
})

test('remote=true rejeita token ausente ou incorreto sem revelar valores', () => {
  withEnvironment({ MAINTENANCE_ALLOW_REMOTE: 'true', MAINTENANCE_ADMIN_TOKEN: 'segredo-teste' }, () => {
    for (const token of [undefined, 'errado']) {
      const headers = { ...adminHeader }
      if (token !== undefined) headers['x-monevo-admin-token'] = token
      const { response, nextCalled } = invoke('192.168.1.10', headers)
      assert.equal(response.statusCode, 403)
      assert.equal(nextCalled, false)
      assert.equal(JSON.stringify(response.body).includes('segredo-teste'), false)
    }
  })
})

test('remote=true aceita token correto de origem remota', () => {
  withEnvironment({ MAINTENANCE_ALLOW_REMOTE: 'true', MAINTENANCE_ADMIN_TOKEN: 'segredo-teste' }, () => {
    const { response, nextCalled } = invoke('192.168.1.10', { ...adminHeader, 'x-monevo-admin-token': 'segredo-teste' })
    assert.equal(response.statusCode, 200)
    assert.equal(nextCalled, true)
  })
})

test('remote=false preserva acesso local e bloqueia origem remota', () => {
  withEnvironment({ MAINTENANCE_ALLOW_REMOTE: 'false', MAINTENANCE_ADMIN_TOKEN: undefined }, () => {
    const local = invoke('127.0.0.1', adminHeader)
    const remote = invoke('192.168.1.10', adminHeader)
    assert.equal(local.nextCalled, true)
    assert.equal(remote.response.statusCode, 403)
    assert.equal(remote.nextCalled, false)
  })
})

test('limitação: proxy em loopback com cliente remoto é indistinguível de acesso local', () => {
  withEnvironment({ MAINTENANCE_ALLOW_REMOTE: 'false', MAINTENANCE_ADMIN_TOKEN: undefined }, () => {
    const directLocal = invoke('127.0.0.1', adminHeader)
    const viaProxy = invoke('127.0.0.1', {
      ...adminHeader,
      'x-forwarded-for': '198.51.100.25'
    })

    assert.equal(directLocal.nextCalled, true)
    assert.equal(viaProxy.nextCalled, true)
  })
})

test('securityHeaders define CSP restritiva e HSTS somente em produção', () => {
  const run = env => {
    const previous = process.env.NODE_ENV
    if (env === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = env
    try {
      const headers = {}
      const res = { setHeader(name, value) { headers[name] = value } }
      let nextCalled = false
      securityHeaders({}, res, () => { nextCalled = true })
      return { headers, nextCalled }
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV
      else process.env.NODE_ENV = previous
    }
  }

  const dev = run('development')
  assert.equal(dev.nextCalled, true)
  assert.match(dev.headers['Content-Security-Policy'], /default-src 'self'/)
  assert.match(dev.headers['Content-Security-Policy'], /frame-ancestors 'none'/)
  assert.equal(dev.headers['Strict-Transport-Security'], undefined)

  const prod = run('production')
  assert.match(prod.headers['Strict-Transport-Security'], /max-age=31536000/)
})

test('CORS preflight permite headers de sessão e CSRF sem conexão de rede', async () => {
  const req = new EventEmitter()
  req.method = 'OPTIONS'
  req.url = '/api/maintenance/export'
  req.headers = {
    origin: 'http://localhost:5173',
    'access-control-request-method': 'POST',
    'access-control-request-headers': 'x-nx-csrf',
    host: 'localhost'
  }
  req.get = name => req.headers[name.toLowerCase()]
  req.socket = { remoteAddress: '127.0.0.1' }
  const headers = {}
  const res = {
    statusCode: 200,
    setHeader(name, value) { headers[name.toLowerCase()] = value },
    getHeader(name) { return headers[name.toLowerCase()] },
    end() { this.ended = true },
    write() {},
    writeHead() {}
  }
  app(req, res, error => { if (error) throw error })
  assert.equal(res.statusCode, 204)
  assert.match(headers['access-control-allow-headers'].toLowerCase(), /x-nx-csrf/)
})
