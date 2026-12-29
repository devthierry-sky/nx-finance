import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { prisma } from '../src/lib/prisma.js'
import { writeDailyBackup, runDailyBackupsForAllUsers, runAutomaticBackup, getAutomaticBackupStatus, uploadBackupToS3 } from '../src/services/backupSchedulerService.js'
import { createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { testActor } from './helpers.js'
import { transactionAttachmentInternals } from '../src/services/transactionAttachmentService.js'

const originalBackupEncryptionKey = process.env.BACKUP_ENCRYPTION_KEY
if (!/^[a-f\d]{64}$/i.test(process.env.BACKUP_ENCRYPTION_KEY || '')) {
  process.env.BACKUP_ENCRYPTION_KEY = randomBytes(32).toString('hex')
}

const directories = []

function makeSnapshotClient() {
  const empty = { async findMany() { return [] } }
  return {
    category: empty,
    investment: empty,
    recurringBill: empty,
    creditCard: empty,
    creditCardInvoice: empty,
    recurringBillOccurrence: empty,
    transaction: empty,
    transactionAttachment: empty,
    budget: empty,
    goal: empty,
    investmentTransaction: empty,
    investmentIncome: empty,
    investmentPriceHistory: empty,
    investmentAllocationTarget: empty
  }
}

async function createDirectory() {
  const directory = await mkdtemp(join(tmpdir(), 'monevo-backup-'))
  directories.push(directory)
  return directory
}

test('encrypted backup includes compressed receipt sidecar with original bytes', async () => {
  const directory = await createDirectory()
  const storageKey = 'backup-fixture.pdf'
  const bytes = Buffer.from('%PDF-1.7\\nreceipt test')
  const source = transactionAttachmentInternals.storagePath(testActor.userId, storageKey)
  await mkdir(dirname(source), { recursive: true })
  await writeFile(source, bytes)
  const client = makeSnapshotClient()
  client.transactionAttachment = {
    findMany: async () => [{
      id: 'attachment-1', userId: testActor.userId, transactionId: 'transaction-1', storageKey,
      originalName: 'fixture.pdf', mimeType: 'application/pdf', byteSize: bytes.length,
      createdAt: new Date('2026-12-23T10:00:00.000Z')
    }]
  }
  try {
    const result = await writeDailyBackup({ actor: testActor, directory, client, now: new Date('2026-12-23T10:00:00.000Z') })
    assert.ok(result.attachmentsFile.endsWith('monevo-attachments-2026-12-23.json.gz.enc'))
    const packed = decryptBackup(await readFile(result.attachmentsFile))
    const payload = JSON.parse(gunzipSync(Buffer.from(packed, 'base64')).toString('utf8'))
    assert.equal(payload.version, 1)
    assert.deepEqual(Buffer.from(payload.attachments[0].data, 'base64'), bytes)
    assert.equal(payload.attachments[0].storageKey, storageKey)
  } finally {
    await unlink(source).catch(() => {})
  }
})

function decryptBackup(payload) {
  assert.ok(Buffer.isBuffer(payload))
  assert.equal(payload.subarray(0, 4).toString(), 'NXB1')
  const key = Buffer.from(process.env.BACKUP_ENCRYPTION_KEY, 'hex')
  const decipher = createDecipheriv('aes-256-gcm', key, payload.subarray(4, 16))
  decipher.setAuthTag(payload.subarray(16, 32))
  return Buffer.concat([decipher.update(payload.subarray(32)), decipher.final()]).toString('utf8')
}

after(async () => {
  if (originalBackupEncryptionKey === undefined) {
    delete process.env.BACKUP_ENCRYPTION_KEY
  } else {
    process.env.BACKUP_ENCRYPTION_KEY = originalBackupEncryptionKey
  }
  for (const directory of directories) {
    await rm(directory, { recursive: true, force: true })
  }
  await prisma.$disconnect()
})

test('backup diário grava snapshot completo com nome por data', async () => {
  const directory = await createDirectory()
  const result = await writeDailyBackup({
    actor: testActor,
    directory,
    client: makeSnapshotClient(),
    now: new Date('2026-12-23T10:00:00.000Z')
  })

  assert.ok(result.file.endsWith('monevo-backup-2026-12-23.json.enc'))

  const payload = JSON.parse(decryptBackup(await readFile(result.file)))
  assert.equal(payload.kind, 'automatic')
  for (const key of ['categories', 'transactions', 'investmentTransactions', 'investmentIncomes']) {
    assert.ok(Array.isArray(payload[key]), `${key} deve estar no backup`)
  }
})

test('backup de todos os usuários grava um snapshot por usuário', async () => {
  const directory = await createDirectory()
  const client = {
    ...makeSnapshotClient(),
    user: {
      async findMany() { return [{ id: 'user-a' }, { id: 'user-b' }] }
    }
  }

  const results = await runDailyBackupsForAllUsers({
    client,
    options: { directory, now: new Date('2026-12-23T10:00:00.000Z') }
  })

  assert.deepEqual(results.map(result => result.userId), ['user-a', 'user-b'])
  for (const userId of ['user-a', 'user-b']) {
    const files = await readdir(join(directory, userId))
    assert.deepEqual(files, [
      'monevo-attachments-2026-12-23.json.gz.enc',
      'monevo-backup-2026-12-23.json.enc'
    ])
  }
})

test('backup parcial falho aparece no estado de saúde como falha', async () => {
  const directory = await createDirectory()
  const client = {
    ...makeSnapshotClient(),
    user: { async findMany() { return [{ id: 'user-ok' }, { id: 'user-fail' }] } },
    category: {
      async findMany(args) {
        if (args.where.userId === 'user-fail') throw new Error('simulated backup failure')
        return []
      }
    }
  }
  const result = await runAutomaticBackup({
    runAll: true,
    options: { client, directory, now: new Date('2026-12-23T10:00:00.000Z') }
  })
  const health = getAutomaticBackupStatus()
  assert.equal(result.filter(item => item.error).length, 1)
  assert.equal(Boolean(health.lastError), true)
})

test('espelhamento S3 assina o PUT (SigV4) e envia o arquivo', async () => {
  const directory = await createDirectory()
  const file = join(directory, 'monevo-backup-2026-12-23.json.enc')
  const content = '{"captured":true}'
  await writeFile(file, content)

  let captured = null
  const result = await uploadBackupToS3(file, {
    userId: 'user-a',
    dateKey: '2026-12-23',
    now: new Date('2026-12-23T10:00:00.000Z'),
    env: {
      BACKUP_S3_BUCKET: 'nx-backups',
      BACKUP_S3_REGION: 'sa-east-1',
      BACKUP_S3_ACCESS_KEY_ID: 'AKIDTEST',
      BACKUP_S3_SECRET_ACCESS_KEY: 'segredo-teste'
    },
    fetchImpl: async (url, init) => {
      captured = { url, init }
      return { ok: true, status: 200 }
    }
  })

  assert.equal(result.uploaded, true)
  assert.equal(result.key, 'user-a/monevo-backup-2026-12-23.json.enc')
  assert.match(captured.url, /\/nx-backups\/user-a\/monevo-backup-2026-12-23\.json\.enc$/)
  assert.equal(captured.init.method, 'PUT')
  assert.match(captured.init.headers.Authorization, /^AWS4-HMAC-SHA256 Credential=AKIDTEST\/20261223\/sa-east-1\/s3\/aws4_request/)
  assert.equal(
    captured.init.headers['x-amz-content-sha256'],
    createHash('sha256').update(content).digest('hex')
  )
})

test('mesmo dia sobrescreve o arquivo e não duplica', async () => {
  const directory = await createDirectory()
  const now = new Date('2026-12-23T10:00:00.000Z')

  await writeDailyBackup({ actor: testActor, directory, client: makeSnapshotClient(), now })
  await writeDailyBackup({ actor: testActor, directory, client: makeSnapshotClient(), now: new Date('2026-12-23T18:00:00.000Z') })

  const files = (await readdir(join(directory, testActor.userId))).filter(name => name.startsWith('monevo-backup-'))
  assert.deepEqual(files, ['monevo-backup-2026-12-23.json.enc'])
})

test('retenção remove backups mais antigos que o limite', async () => {
  const directory = await createDirectory()
  const userDirectory = join(directory, testActor.userId)
  await mkdir(userDirectory, { recursive: true })
  await writeFile(join(userDirectory, 'monevo-backup-2026-01-01.json'), '{}')
  await writeFile(join(userDirectory, 'monevo-attachments-2026-01-01.json.gz.enc'), 'encrypted-old-media')
  await writeFile(join(userDirectory, 'monevo-backup-2026-12-01.json'), '{}')
  await writeFile(join(userDirectory, 'arquivo-alheio.txt'), 'keep')

  const result = await writeDailyBackup({
    actor: testActor,
    directory,
    client: makeSnapshotClient(),
    now: new Date('2026-12-23T10:00:00.000Z'),
    retentionDays: 30
  })

  assert.equal(result.pruned, 2)
  const files = (await readdir(join(directory, testActor.userId))).sort()
  assert.ok(!files.includes('monevo-backup-2026-01-01.json'))
  assert.ok(!files.includes('monevo-attachments-2026-01-01.json.gz.enc'))
  assert.ok(files.includes('monevo-backup-2026-12-01.json'))
  assert.ok(files.includes('arquivo-alheio.txt'))
  assert.ok(files.includes('monevo-backup-2026-12-23.json.enc'))
})
