const encoder = new TextEncoder()
const WINDOWS_1252_SPECIAL = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85],
  [0x2020, 0x86], [0x2021, 0x87], [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a],
  [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92],
  [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b], [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f]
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

function drawText(text, x, y, size) {
  return `BT /F1 ${size} Tf 1 0 0 1 ${x} ${y} Tm <${pdfHex(text)}> Tj ET\n`
}

function buildPageContent(title, subtitle, lines, pageNumber, pageCount) {
  let content = '0.12 0.17 0.23 rg\n'
  content += drawText(title, 42, 800, 16)
  content += '0.35 0.39 0.45 rg\n'
  content += drawText(subtitle, 42, 780, 9)
  content += '0.12 0.17 0.23 rg\n'
  let y = 752
  for (const line of lines) {
    content += drawText(line, 42, y, 9)
    y -= 16
  }
  content += '0.40 0.43 0.48 rg\n'
  content += drawText(`Monevo · ${pageNumber}/${pageCount}`, 42, 26, 8)
  return content
}

export function buildPdfBytes({ title, subtitle = '', lines = [] }) {
  const wrapped = lines.flatMap(line => wrapLine(line))
  const linesPerPage = 43
  const pages = []
  for (let start = 0; start < wrapped.length || start === 0; start += linesPerPage) {
    pages.push(wrapped.slice(start, start + linesPerPage))
    if (start + linesPerPage >= wrapped.length) break
  }

  const objects = []
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objects[2] = `<< /Type /Pages /Kids [${pages.map((_, index) => `${4 + index * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  pages.forEach((pageLines, index) => {
    const pageId = 4 + index * 2
    const contentId = pageId + 1
    const content = buildPageContent(title, subtitle, pageLines, index + 1, pages.length)
    const contentLength = encoder.encode(content).length
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`
    objects[contentId] = `<< /Length ${contentLength} >>\nstream\n${content}endstream`
  })

  let pdf = '%PDF-1.4\n%Monevo\n'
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

export function downloadPdfReport({ title, subtitle = '', lines = [], filename = 'relatorio-monevo.pdf' }) {
  const bytes = buildPdfBytes({ title, subtitle, lines })
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
