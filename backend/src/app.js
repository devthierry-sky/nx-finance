import { logger } from './lib/logger.js'
import express from 'express'
import cors from 'cors'
import { prisma } from './lib/prisma.js'
import categoryRoutes from './routes/categoryRoutes.js'
import transactionRoutes from './routes/transactionRoutes.js'
import recurringBillRoutes from './routes/recurringBillRoutes.js'
import budgetRoutes from './routes/budgetRoutes.js'
import goalRoutes from './routes/goalRoutes.js'
import investmentRoutes from './routes/investmentRoutes.js'
import investmentIncomeRoutes from './routes/investmentIncomeRoutes.js'
import investmentAllocationRoutes from './routes/investmentAllocationRoutes.js'
import marketDataRoutes from './routes/marketDataRoutes.js'
import maintenanceRoutes from './routes/maintenanceRoutes.js'
import authRoutes from './routes/authRoutes.js'
import waitlistRoutes from './routes/waitlistRoutes.js'
import billingRoutes from './routes/billingRoutes.js'
import { webhookHandler } from './controllers/billingController.js'
import { requireAuth } from './middleware/auth.js'
import {
  createRateLimiter,
  securityHeaders
} from './middleware/security.js'

const app = express()

app.disable('x-powered-by')

const extraOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean)

function isAllowedOrigin(origin) {
  if (!origin) return true
  if (extraOrigins.includes(origin)) return true

  try {
    const url = new URL(origin)
    return (process.env.NODE_ENV !== 'production' &&
      ['localhost', '127.0.0.1', '[::1]', '::1'].includes(url.hostname) &&
      ['http:', 'https:'].includes(url.protocol)
    )
  } catch {
    return false
  }
}

app.use(securityHeaders)
app.use(cors({
  origin(origin, callback) {
    callback(null, isAllowedOrigin(origin))
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  credentials: true,
  allowedHeaders: ['Content-Type', 'Accept', 'X-NX-CSRF']
}))
// Explicit preflight response for authenticated application requests.
app.options(/.*/, cors({
  origin(origin, callback) { callback(null, isAllowedOrigin(origin)) },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  credentials: true,
  allowedHeaders: ['Content-Type', 'Accept', 'X-NX-CSRF']
}))

const apiLimiter = createRateLimiter({ windowMs: 60_000, max: 300 })
const maintenanceLimiter = createRateLimiter({ windowMs: 60_000, max: 20 })

// Stripe exige o corpo HTTP original para validar a assinatura do webhook.
app.post(
  '/api/billing/webhook/:provider',
  express.raw({ type: 'application/json', limit: '1mb' }),
  apiLimiter,
  webhookHandler
)

// Manutenção usa limite de corpo maior e exige sessão autenticada.
// Precisa ser montada antes do parser global (limite menor).
app.use(
  '/api/maintenance',
  express.json({ limit: '10mb' }),
  maintenanceLimiter,
  requireAuth,
  maintenanceRoutes
)

app.use(express.json({ limit: '1mb' }))
app.use('/api', apiLimiter)
app.use('/api/auth', authRoutes)
app.use('/api/waitlist', waitlistRoutes)
app.use('/api/billing', billingRoutes)

app.use('/api/categories', requireAuth, categoryRoutes)
app.use('/api/transactions', requireAuth, transactionRoutes)
app.use('/api/recurring-bills', requireAuth, recurringBillRoutes)
app.use('/api/budgets', requireAuth, budgetRoutes)
app.use('/api/goals', requireAuth, goalRoutes)
app.use('/api/investments', requireAuth, investmentRoutes)
app.use('/api/investment-incomes', requireAuth, investmentIncomeRoutes)
app.use('/api/investment-allocation-targets', requireAuth, investmentAllocationRoutes)
// market-data: cotações e benchmarks públicos de referência permanecem sem auth;
// operações de carteira/refresh são protegidas dentro dos respectivos controllers.
app.use('/api/market-data', marketDataRoutes)

app.get('/api/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`

    res.status(200).json({
      status: 'ok',
      message: 'NX FINANCE API is running',
      database: 'connected',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    logger.error({ err: error }, 'Health check error')

    res.status(503).json({
      status: 'error',
      message: 'Database connection failed',
      database: 'disconnected'
    })
  }
})

app.get('/api/live', (req, res) => res.status(200).json({
  status: 'ok',
  uptimeSeconds: Math.floor(process.uptime()),
  timestamp: new Date().toISOString()
}))

app.use((req, res) => {
  res.status(404).json({ error: 'Rota não encontrada.' })
})

// Handler final: evita HTML com stack trace (JSON malformado, corpo grande etc.).
app.use((error, req, res, next) => {
  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON inválido.' })
  }

  if (error?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Payload muito grande.' })
  }

  logger.error({ err: error })
  return res.status(500).json({ error: 'Erro interno do servidor.' })
})

export default app
