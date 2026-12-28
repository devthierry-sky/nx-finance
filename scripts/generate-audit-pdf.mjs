import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { buildPdfBytes } from '../frontend/src/services/pdfExport.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const sourcePath = path.join(root, 'docs/auditoria-projeto.md')
const outputPath = path.join(root, 'docs/auditoria-projeto.pdf')
const markdown = await readFile(sourcePath, 'utf8')
const lines = markdown.split(/\r?\n/).flatMap(line => {
  const trimmed = line.trim()
  if (!trimmed || /^\|\s*[-:| ]+\|?$/.test(trimmed)) return []
  if (trimmed.startsWith('#')) return [trimmed.replace(/^#+\s*/, '').toLocaleUpperCase('pt-BR')]
  if (trimmed.startsWith('|')) return [trimmed.split('|').map(cell => cell.trim()).filter(Boolean).join(' | ')]
  return [trimmed.replace(/^- /, '* ').replace(/\*\*/g, '').replace(/`/g, '')]
})

const pdf = buildPdfBytes({
  title: 'Auditoria técnica do Monevo',
  subtitle: 'Revisão do projeto e itens pendentes · 27/12/2026',
  lines
})
const pdfText = Buffer.from(pdf).toString('latin1')
if (!pdfText.startsWith('%PDF-1.4') || !pdfText.includes('startxref') || !pdfText.includes('%%EOF')) {
  throw new Error('O arquivo gerado não passou na validação estrutural de PDF.')
}
await writeFile(outputPath, pdf)
const pageCount = [...pdfText.matchAll(/\/Type \/Page\b/g)].length
console.log(`PDF gerado e validado: ${outputPath} (${pdf.length} bytes, ${pageCount} páginas)`)
