/**
 * Extrator inteligente de campos a partir do texto OCR/PDF de um comprovante ou cupom fiscal.
 */

function parseBrAmount(raw) {
  const cleaned = String(raw || '').replace(/[R$\s]/gi, '')
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned
  const value = Number(normalized)
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null
}

/**
 * Extrai valor total, data e possivel estabelecimento de um texto de recibo.
 * @param {string} rawText
 */
export function extractReceiptFields(rawText) {
  const text = String(rawText || '').trim()
  if (!text) return { amount: null, date: null, merchant: null }

  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)

  // 1. Data (dd/mm/yyyy ou yyyy-mm-dd)
  let date = null
  const brDateMatch = /\b(\d{2})\/(\d{2})\/(\d{4})\b/.exec(text)
  if (brDateMatch) {
    date = `${brDateMatch[3]}-${brDateMatch[2]}-${brDateMatch[1]}`
  } else {
    const isoMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text)
    if (isoMatch) date = isoMatch[1]
  }
  if (date) {
    const parsedDate = new Date(`${date}T00:00:00.000Z`)
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) date = null
  }

  // 2. Valor total: prioriza linhas com "total" / "valor pago"
  let amount = null
  const totalRegex = /(?:total(?:\s+a\s+pagar)?|valor\s+pago|valor\s+total)[^\d]{0,12}(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+[.,]\d{2})/i
  const totalMatch = totalRegex.exec(text)
  if (totalMatch) {
    amount = parseBrAmount(totalMatch[1])
  } else {
    const allAmounts = [...text.matchAll(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/gi)]
      .map((m) => parseBrAmount(m[1]))
      .filter((v) => v !== null)
    if (allAmounts.length > 0) {
      amount = Math.max(...allAmounts)
    }
  }

  // 3. Estabelecimento: primeira linha alfabetica relevante (ignora CNPJ/CPF/data)
  const merchant = lines.find((line) => (
    line.length >= 3 &&
    !/cnpj|cpf|cupom|nota fiscal|extrato|comprovante/i.test(line) &&
    /[a-zA-ZÀ-ÿ]{3,}/.test(line)
  )) || null

  return { amount, date, merchant }
}
