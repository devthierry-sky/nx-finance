import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prisma } from '../src/lib/prisma.js'
import { writeDailyBackup } from '../src/services/backupSchedulerService.js'

const directories = []

async function createDirectory() {
  const directory = await mkdtemp(join(tmpdir(), 'monevo-backup-'))
  directories.push(directory)
  return directory
}

after(async () => {
  for (const directory of directories) {
    await rm(directory, { recursive: true, force: true })
  }
  await prisma.$disconnect()
})

test('backup diário grava snapshot completo com nome por data', async () => {
  const directory = await createDirectory()
  const result = await writeDailyBackup({
    directory,
    now: new Date('2026-12-23T10:00:00.000Z')
  })

  assert.ok(result.file.endsWith('monevo-backup-2026-12-23.json'))

  const payload = JSON.parse(await readFile(result.file, 'utf8'))
  assert.equal(payload.kind, 'automatic')
  for (const key of ['categories', 'transactions', 'investmentTransactions', 'investmentIncomes']) {
    assert.ok(Array.isArray(payload[key]), `${key} deve estar no backup`)
  }
})

test('mesmo dia sobrescreve o arquivo e não duplica', async () => {
  const directory = await createDirectory()
  const now = new Date('2026-12-23T10:00:00.000Z')

  await writeDailyBackup({ directory, now })
  await writeDailyBackup({ directory, now: new Date('2026-12-23T18:00:00.000Z') })

  const files = (await readdir(directory)).filter(name => name.startsWith('monevo-backup-'))
  assert.deepEqual(files, ['monevo-backup-2026-12-23.json'])
})

test('retenção remove backups mais antigos que o limite', async () => {
  const directory = await createDirectory()
  await writeFile(join(directory, 'monevo-backup-2026-01-01.json'), '{}')
  await writeFile(join(directory, 'monevo-backup-2026-12-01.json'), '{}')
  await writeFile(join(directory, 'arquivo-alheio.txt'), 'keep')

  const result = await writeDailyBackup({
    directory,
    now: new Date('2026-12-23T10:00:00.000Z'),
    retentionDays: 30
  })

  assert.equal(result.pruned, 1)
  const files = (await readdir(directory)).sort()
  assert.ok(!files.includes('monevo-backup-2026-01-01.json'))
  assert.ok(files.includes('monevo-backup-2026-12-01.json'))
  assert.ok(files.includes('arquivo-alheio.txt'))
  assert.ok(files.includes('monevo-backup-2026-12-23.json'))
})
