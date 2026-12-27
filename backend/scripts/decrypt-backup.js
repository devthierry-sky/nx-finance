import 'dotenv/config'
import { resolve } from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'
import { decryptBackupPayload } from '../src/services/backupSchedulerService.js'

const [inputArgument, outputArgument] = process.argv.slice(2)
if (!inputArgument || !outputArgument || process.argv.length !== 4) {
  console.error('Uso: npm run backup:decrypt -- <backup.json.enc> <restore.json>')
  process.exit(2)
}

const inputPath = resolve(inputArgument)
const outputPath = resolve(outputArgument)
if (!inputPath.endsWith('.json.enc') || !outputPath.endsWith('.json')) {
  console.error('O arquivo de entrada deve terminar em .json.enc e o destino em .json.')
  process.exit(2)
}

try {
  const plaintext = decryptBackupPayload(await readFile(inputPath))
  JSON.parse(plaintext)
  await writeFile(outputPath, plaintext, { flag: 'wx', mode: 0o600 })
  console.log(`Backup decifrado para ${outputPath}. Importe-o em Configurações e remova o JSON temporário depois.`)
} catch (error) {
  console.error(`Não foi possível decifrar o backup: ${error.message}`)
  process.exitCode = 1
}
