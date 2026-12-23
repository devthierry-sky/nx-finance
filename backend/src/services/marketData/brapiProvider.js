const BRAPI_BASE_URL = 'https://brapi.dev/api'
const REQUEST_TIMEOUT_MS = 15000

export class MarketDataError extends Error {
  constructor(message, { code = 'MARKET_DATA_ERROR', status = 502 } = {}) {
    super(message)
    this.name = 'MarketDataError'
    this.code = code
    this.status = status
  }
}

function getToken() {
  return process.env.BRAPI_TOKEN || ''
}

export function isBrapiConfigured() {
  return Boolean(getToken())
}

async function request(path) {
  const token = getToken()

  if (!token) {
    throw new MarketDataError(
      'BRAPI_TOKEN não configurado no backend. Configure o token para atualizar cotações.',
      { code: 'PROVIDER_NOT_CONFIGURED', status: 503 }
    )
  }

  let response
  try {
    response = await fetch(`${BRAPI_BASE_URL}${path}`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new MarketDataError('A brapi não respondeu a tempo.', {
        code: 'PROVIDER_TIMEOUT',
        status: 504
      })
    }
    throw new MarketDataError('Não foi possível conectar à brapi.', {
      code: 'PROVIDER_UNAVAILABLE',
      status: 502
    })
  }

  if (response.status === 401 || response.status === 403) {
    throw new MarketDataError(
      'A brapi recusou a requisição: verifique BRAPI_TOKEN e o plano contratado.',
      { code: 'PROVIDER_AUTH', status: 502 }
    )
  }
  if (response.status === 429) {
    throw new MarketDataError('Limite de requisições da brapi atingido. Tente mais tarde.', {
      code: 'PROVIDER_RATE_LIMIT',
      status: 429
    })
  }
  if (!response.ok) {
    throw new MarketDataError(`A brapi respondeu com status ${response.status}.`, {
      code: 'PROVIDER_ERROR',
      status: 502
    })
  }

  return response.json()
}

function mapQuote(quote) {
  if (!quote) return null
  const marketTime = quote.regularMarketTime
    ? new Date(quote.regularMarketTime)
    : new Date()

  return {
    ticker: quote.symbol,
    price: Number(quote.regularMarketPrice),
    change: quote.regularMarketChange === undefined ? null : Number(quote.regularMarketChange),
    changePercent: quote.regularMarketChangePercent === undefined
      ? null
      : Number(quote.regularMarketChangePercent),
    volume: quote.regularMarketVolume === undefined ? null : Number(quote.regularMarketVolume),
    open: quote.regularMarketOpen === undefined ? null : Number(quote.regularMarketOpen),
    close: quote.regularMarketPreviousClose === undefined
      ? Number(quote.regularMarketPrice)
      : Number(quote.regularMarketPreviousClose),
    marketTime: Number.isNaN(marketTime.getTime()) ? new Date() : marketTime,
    shortName: quote.shortName ?? null,
    longName: quote.longName ?? null,
    currency: quote.currency ?? 'BRL'
  }
}

export const brapiProvider = {
  name: 'brapi',
  isConfigured: isBrapiConfigured,

  async quote(ticker) {
    const data = await request(
      `/quote/${encodeURIComponent(ticker)}?range=1d&interval=1d`
    )
    return mapQuote(data?.results?.[0])
  },

  async history(ticker, range = '3mo') {
    const data = await request(
      `/quote/${encodeURIComponent(ticker)}?range=${encodeURIComponent(range)}&interval=1d`
    )
    const result = data?.results?.[0]
    const points = result?.historicalDataPrice

    if (!Array.isArray(points)) return []

    return points
      .map(point => ({
        date: new Date(Number(point.date) * 1000),
        open: point.open === undefined ? null : Number(point.open),
        close: Number(point.close),
        change: point.change === undefined ? null : Number(point.change),
        volume: point.volume === undefined ? null : Number(point.volume)
      }))
      .filter(point => Number.isFinite(point.close) && point.close > 0)
  },

  async dividends(ticker) {
    const data = await request(
      `/quote/${encodeURIComponent(ticker)}?range=1d&interval=1d&dividends=true`
    )
    const dividends = data?.results?.[0]?.dividends

    if (!Array.isArray(dividends)) {
      return { available: false, items: [], reason: 'A brapi não retornou proventos para este ativo/plano.' }
    }

    return {
      available: true,
      items: dividends.map(item => ({
        type: item.type ?? 'dividend',
        exDate: item.exDate ? new Date(item.exDate) : null,
        paymentDate: item.paymentDate ? new Date(item.paymentDate) : null,
        amount: Number(item.amount ?? item.value ?? 0),
        externalId: item.id
          ? `brapi:${ticker}:${item.id}`
          : `brapi:${ticker}:${item.exDate ?? ''}:${item.paymentDate ?? ''}:${item.amount ?? item.value ?? 0}`
      })).filter(item => item.amount > 0)
    }
  }
}
