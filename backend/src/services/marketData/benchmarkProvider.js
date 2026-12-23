import { brapiProvider } from './brapiProvider.js'

const BCB_BASE_URL = 'https://api.bcb.gov.br/dados/serie/bcdata.sgs'
const REQUEST_TIMEOUT_MS = 15000

const formatBcbDate = value => {
  const date = new Date(value)
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`
}

const toDateOnly = value => new Date(value).toISOString().slice(0, 10)

async function fetchBcbSeries(series, startDate, endDate) {
  const url = `${BCB_BASE_URL}.${series}/dados?formato=json&dataInicial=${formatBcbDate(startDate)}&dataFinal=${formatBcbDate(endDate)}`

  const response = await fetch(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  })

  if (!response.ok) {
    throw new Error(`Banco Central respondeu ${response.status} para a série ${series}.`)
  }

  const data = await response.json()
  if (!Array.isArray(data)) return []

  return data
    .map(item => {
      const [day, month, year] = String(item.data).split('/')
      const date = `${year}-${month}-${day}`
      const rate = Number(String(item.valor).replace(',', '.'))
      return { date, rate }
    })
    .filter(item => /^\d{4}-\d{2}-\d{2}$/.test(item.date) && Number.isFinite(item.rate))
}

function buildIndex(points, initial = 1000) {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date))
  let value = initial
  const result = []

  for (const point of sorted) {
    value *= 1 + point.rate / 100
    result.push({ date: point.date, value: Math.round(value * 1e8) / 1e8 })
  }

  return result
}

export const BENCHMARKS = ['cdi', 'ipca', 'ibovespa', 'ifix']

export const benchmarkProvider = {
  async fetch(benchmark, { startDate, endDate }) {
    switch (benchmark) {
      case 'cdi': {
        const points = await fetchBcbSeries(12, startDate, endDate)
        return { benchmark, source: 'bcb-sgs-12', points: buildIndex(points) }
      }
      case 'ipca': {
        const points = await fetchBcbSeries(433, startDate, endDate)
        return { benchmark, source: 'bcb-sgs-433', points: buildIndex(points) }
      }
      case 'ibovespa': {
        if (!brapiProvider.isConfigured()) {
          return {
            benchmark,
            source: 'brapi',
            points: [],
            reason: 'BRAPI_TOKEN não configurado; Ibovespa indisponível.'
          }
        }
        const history = await brapiProvider.history('^BVSP', '3mo')
        return {
          benchmark,
          source: 'brapi',
          points: history.map(point => ({
            date: toDateOnly(point.date),
            value: point.close
          }))
        }
      }
      case 'ifix':
        return {
          benchmark,
          source: 'unavailable',
          points: [],
          reason: 'Sem provedor público configurado para o IFIX nesta versão.'
        }
      default:
        throw new Error(`Benchmark desconhecido: ${benchmark}.`)
    }
  }
}
