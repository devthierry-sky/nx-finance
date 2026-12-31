const encoder = new TextEncoder()
const WINDOWS_1252_SPECIAL = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85],
  [0x2020, 0x86], [0x2021, 0x87], [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a],
  [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92],
  [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b], [0x0153, 0x9c],
  [0x017e, 0x9e], [0x0178, 0x9f]
])

function pdfHex(text) {
  return [...String(text)].map(char => {
    const point = char.codePointAt(0)
    const byte = point <= 0xff && !(point >= 0x80 && point <= 0x9f)
      ? point
      : WINDOWS_1252_SPECIAL.get(point) ?? 0x3f
    return byte.toString(16).padStart(2, '0')
  }).join('').toUpperCase()
}

function wrapLine(text, width = 92) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean)
  if (!words.length) return ['']
  const lines = []
  let line = ''
  for (const word of words) {
    if (line && `${line} ${word}`.length > width) {
      lines.push(line)
      line = word
    } else line = line ? `${line} ${word}` : word
  }
  lines.push(line)
  return lines
}

const PAGE_WIDTH = 595
const PAGE_HEIGHT = 842
const MARGIN = 42
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2
const BAND_HEIGHT = 92
const BODY_TOP = PAGE_HEIGHT - BAND_HEIGHT - 28
const BOTTOM = 58

const COLORS = {
  navy: [0.05, 0.09, 0.16],
  blue: [0.12, 0.44, 0.92],
  ink: [0.09, 0.12, 0.18],
  muted: [0.40, 0.46, 0.56],
  line: [0.86, 0.89, 0.93],
  zebra: [0.96, 0.97, 0.99],
  cardBg: [0.97, 0.98, 1.00],
  white: [1, 1, 1],
  positive: [0.12, 0.55, 0.30],
  negative: [0.85, 0.26, 0.22],
  investment: [0.35, 0.25, 0.85]
}

function fillCmd(color) {
  return `${color[0]} ${color[1]} ${color[2]} rg\n`
}

function strokeCmd(color) {
  return `${color[0]} ${color[1]} ${color[2]} RG\n`
}

function rectCmd(x, y, width, height, fill, stroke) {
  let out = ''
  if (fill) out += fillCmd(fill)
  out += `${x} ${y} ${width} ${height} re f\n`
  if (stroke) out += `${strokeCmd(stroke)}1 w ${x} ${y} ${width} ${height} re S\n`
  return out
}

function hLineCmd(x1, x2, y, color) {
  return `${strokeCmd(color)}0.7 w ${x1} ${y} m ${x2} ${y} l S\n`
}

function textWidth(text, size, bold) {
  return String(text).length * size * (bold ? 0.56 : 0.52)
}

function truncateToWidth(text, maxWidth, size, bold) {
  const value = String(text ?? '')
  const maxChars = Math.max(4, Math.floor(maxWidth / (size * (bold ? 0.56 : 0.52))))
  return value.length > maxChars ? `${value.slice(0, maxChars - 1)}…` : value
}

function drawText(text, x, y, size, { bold = false, color = COLORS.ink } = {}) {
  const font = bold ? 'F2' : 'F1'
  return `${fillCmd(color)}BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm <${pdfHex(text)}> Tj ET\n`
}

function alignedX(text, columnX, columnWidth, align, size, bold, padding = 8) {
  const width = textWidth(text, size, bold)
  if (align === 'right') return columnX + columnWidth - padding - width
  if (align === 'center') return columnX + (columnWidth - width) / 2
  return columnX + padding
}

function headerBand(title, subtitle) {
  let out = rectCmd(0, PAGE_HEIGHT - BAND_HEIGHT, PAGE_WIDTH, BAND_HEIGHT, COLORS.navy)
  out += rectCmd(0, PAGE_HEIGHT - BAND_HEIGHT, PAGE_WIDTH, 3, COLORS.blue)
  out += drawText(title, MARGIN, PAGE_HEIGHT - 44, 17, { bold: true, color: COLORS.white })
  if (subtitle) out += drawText(subtitle, MARGIN, PAGE_HEIGHT - 66, 9.5, { color: [0.66, 0.73, 0.85] })
  return out
}

function footer(pageNumber, pageCount) {
  let out = hLineCmd(MARGIN, PAGE_WIDTH - MARGIN, 44, COLORS.line)
  out += drawText('NX Finance', MARGIN, 30, 8, { color: COLORS.muted })
  const pageLabel = `Página ${pageNumber} de ${pageCount}`
  out += drawText(pageLabel, PAGE_WIDTH - MARGIN - textWidth(pageLabel, 8, false), 30, 8, { color: COLORS.muted })
  return out
}

function toneColor(tone) {
  return COLORS[tone] || COLORS.ink
}

function normalizeCell(cell) {
  if (cell && typeof cell === 'object') return cell
  return { text: cell ?? '' }
}

function buildPages({ title, subtitle = '', lines = [], summary = null, table = null }) {
  const pages = []
  let parts = null
  let cursorY = BODY_TOP

  function newPage() {
    parts = [headerBand(title, subtitle)]
    pages.push(parts)
    cursorY = BODY_TOP
  }

  function ensureSpace(needed) {
    if (cursorY - needed < BOTTOM) newPage()
  }

  newPage()

  if (Array.isArray(summary) && summary.length) {
    const perRow = 4
    for (let start = 0; start < summary.length; start += perRow) {
      const rowItems = summary.slice(start, start + perRow)
      const gap = 10
      const cardWidth = (CONTENT_WIDTH - gap * (rowItems.length - 1)) / rowItems.length
      const cardHeight = 56
      ensureSpace(cardHeight + 18)
      rowItems.forEach((item, index) => {
        const x = MARGIN + index * (cardWidth + gap)
        const top = cursorY
        const tone = toneColor(item.tone)
        parts.push(rectCmd(x, top - cardHeight, cardWidth, cardHeight, COLORS.cardBg, COLORS.line))
        parts.push(rectCmd(x, top - 4, cardWidth, 4, tone))
        parts.push(drawText(String(item.label || '').toUpperCase(), x + 10, top - 22, 8, { bold: true, color: COLORS.muted }))
        parts.push(drawText(String(item.value ?? ''), x + 10, top - 42, 13, { bold: true, color: tone }))
      })
      cursorY -= cardHeight + 18
    }
  }

  if (table && Array.isArray(table.headers) && table.headers.length) {
    const headers = table.headers
    const rows = Array.isArray(table.rows) ? table.rows : []
    const rawWidths = headers.map(header => Number(header.width) || 0)
    const missing = rawWidths.filter(width => !width).length
    const knownTotal = rawWidths.reduce((sum, width) => sum + width, 0)
    const widths = rawWidths.map(width => width || (CONTENT_WIDTH - knownTotal) / Math.max(missing, 1))
    const totalRaw = widths.reduce((sum, width) => sum + width, 0) || CONTENT_WIDTH
    const scale = CONTENT_WIDTH / totalRaw
    const boundaries = [MARGIN]
    widths.forEach(width => boundaries.push(boundaries.at(-1) + width * scale))
    boundaries[boundaries.length - 1] = MARGIN + CONTENT_WIDTH

    const headerHeight = 22
    const rowHeight = 19

    function drawTableHeader() {
      parts.push(rectCmd(MARGIN, cursorY - headerHeight, CONTENT_WIDTH, headerHeight, COLORS.navy))
      headers.forEach((header, index) => {
        const columnX = boundaries[index]
        const columnWidth = boundaries[index + 1] - columnX
        const label = truncateToWidth(String(header.label || '').toUpperCase(), columnWidth - 16, 8.5, true)
        const x = alignedX(label, columnX, columnWidth, header.align, 8.5, true)
        parts.push(drawText(label, x, cursorY - 15, 8.5, { bold: true, color: COLORS.white }))
      })
      cursorY -= headerHeight
    }

    ensureSpace(headerHeight + rowHeight)
    drawTableHeader()

    if (!rows.length) {
      ensureSpace(rowHeight)
      parts.push(drawText('Nenhum lançamento no período.', MARGIN + 8, cursorY - 13, 9, { color: COLORS.muted }))
      parts.push(hLineCmd(MARGIN, MARGIN + CONTENT_WIDTH, cursorY - rowHeight, COLORS.line))
      cursorY -= rowHeight
    }

    rows.forEach((row, rowIndex) => {
      ensureSpace(rowHeight)
      if (rowIndex % 2 === 1) {
        parts.push(rectCmd(MARGIN, cursorY - rowHeight, CONTENT_WIDTH, rowHeight, COLORS.zebra))
      }
      headers.forEach((header, index) => {
        const cell = normalizeCell(row[index])
        const columnX = boundaries[index]
        const columnWidth = boundaries[index + 1] - columnX
        const size = 9
        const bold = Boolean(cell.bold)
        const text = truncateToWidth(cell.text ?? '', columnWidth - 16, size, bold)
        const align = cell.align || header.align || 'left'
        const x = alignedX(text, columnX, columnWidth, align, size, bold)
        parts.push(drawText(text, x, cursorY - 13, size, { bold, color: toneColor(cell.tone) }))
      })
      parts.push(hLineCmd(MARGIN, MARGIN + CONTENT_WIDTH, cursorY - rowHeight, COLORS.line))
      cursorY -= rowHeight
    })
  }

  if (Array.isArray(lines) && lines.length) {
    const wrapped = lines.flatMap(line => wrapLine(line))
    for (const line of wrapped) {
      ensureSpace(16)
      if (line) parts.push(drawText(line, MARGIN, cursorY - 11, 9))
      cursorY -= 16
    }
  }

  return pages.map((pageParts, index) => `${pageParts.join('')}${footer(index + 1, pages.length)}`)
}

export function buildPdfBytes({ title, subtitle = '', lines = [], summary = null, table = null }) {
  const pageContents = buildPages({ title, subtitle, lines, summary, table })

  const objects = []
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objects[2] = `<< /Type /Pages /Kids [${pageContents.map((_, index) => `${5 + index * 2} 0 R`).join(' ')}] /Count ${pageContents.length} >>`
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  pageContents.forEach((content, index) => {
    const pageId = 5 + index * 2
    const contentId = pageId + 1
    const contentLength = encoder.encode(content).length
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`
    objects[contentId] = `<< /Length ${contentLength} >>\nstream\n${content}endstream`
  })

  let pdf = '%PDF-1.4\n%NX Finance\n'
  const offsets = [0]
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = encoder.encode(pdf).length
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`
  }
  const xrefOffset = encoder.encode(pdf).length
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`
  for (let id = 1; id < objects.length; id += 1) pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return encoder.encode(pdf)
}

export function downloadPdfReport({ title, subtitle = '', lines = [], summary = null, table = null, filename = 'relatorio-nx-finance.pdf' }) {
  const bytes = buildPdfBytes({ title, subtitle, lines, summary, table })
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
