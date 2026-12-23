export const ASSET_CLASSES = [
  'Ações',
  'FIIs',
  'Renda fixa',
  'ETFs',
  'Criptomoedas',
  'Outros'
]

const ETF_TICKERS = new Set([
  'BOVA11',
  'SMAL11',
  'IVVB11',
  'FIXA11',
  'IMAB11',
  'XINA11',
  'HASH11'
])

/**
 * Classifica um ativo em uma classe de alocação a partir do ticker e do tipo
 * já cadastrado. Não inventa dados: quando não reconhece, retorna 'Outros'.
 */
export function resolveAssetClass({ ticker, type } = {}) {
  const normalizedTicker = String(ticker || '').toUpperCase().replace('.SA', '')
  const normalizedType = String(type || '').toLowerCase()

  if (ETF_TICKERS.has(normalizedTicker)) return 'ETFs'
  if (normalizedType.includes('cripto')) return 'Criptomoedas'
  if (normalizedType.includes('renda fixa')) return 'Renda fixa'
  if (normalizedType.includes('fundo')) return 'Outros'
  if (normalizedType.includes('variável') || normalizedType.includes('variavel')) {
    if (normalizedTicker.endsWith('11')) return 'FIIs'
    if (/^[A-Z]{4}\d{1,2}$/.test(normalizedTicker)) return 'Ações'
    return 'Ações'
  }

  if (normalizedTicker.endsWith('11')) return 'FIIs'
  if (/^[A-Z]{4}\d{1,2}$/.test(normalizedTicker)) return 'Ações'

  return 'Outros'
}
