import { z } from 'zod'

// Validação fail-fast do ambiente no boot: erro claro aqui vale mais que
// erro obscuro no meio de uma requisição. Chaves de teste (ALLOW_TEST_DB_*)
// não são lidas em runtime e ficam de fora de propósito.
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  HOST: z.string().min(1).optional(),
  TRUST_PROXY: z.string().optional(),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL é obrigatória'),
  AUTH_MODE: z.enum(['required', 'legacy_local']).default('required'),
  LEGACY_LOCAL_USER_ID: z.string().optional(),
  REQUIRE_VERIFIED_EMAIL: z.enum(['true', 'false']).default('false'),
  APP_ORIGIN: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().optional(),
  OIDC_ISSUER: z.string().optional(),
  OIDC_CLIENT_ID: z.string().optional(),
  OIDC_CLIENT_SECRET: z.string().optional(),
  TOTP_ENCRYPTION_KEY: z.string().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  BRAPI_TOKEN: z.string().optional(),
  MARKET_AUTO_REFRESH_ENABLED: z.enum(['true', 'false']).optional(),
  MARKET_REFRESH_INTERVAL_MS: z.optional(z.coerce.number().int().positive()),
  CORS_ORIGINS: z.string().optional(),
  MAINTENANCE_ALLOW_REMOTE: z.enum(['true', 'false']).optional(),
  MAINTENANCE_ADMIN_TOKEN: z.string().optional(),
  BACKUP_SCHEDULER_ENABLED: z.enum(['true', 'false']).optional(),
  BACKUP_ENCRYPTION_KEY: z.string().optional(),
  BACKUP_INTERVAL_MS: z.optional(z.coerce.number().int().positive()),
  BACKUP_RETENTION_DAYS: z.optional(z.coerce.number().int().positive()),
  BACKUP_S3_BUCKET: z.string().optional(),
  BACKUP_S3_REGION: z.string().optional(),
  BACKUP_S3_ENDPOINT: z.string().optional(),
  BACKUP_S3_ACCESS_KEY_ID: z.string().optional(),
  BACKUP_S3_SECRET_ACCESS_KEY: z.string().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional()
})

export function parseEnv(source = process.env) {
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    const details = parsed.error.issues
      .map(issue => `${issue.path.join('.') || '(raiz)'}: ${issue.message}`)
      .join('; ')
    throw new Error(`Configuração de ambiente inválida: ${details}`)
  }
  return parsed.data
}
