import { logger } from './logger.js'

/**
 * Ponto unico de captura de erros no backend.
 * Por padrao usa pino; permite plugar Sentry/Datadog via SENTRY_DSN no futuro
 * sem alterar controllers ou services.
 */
let externalReporter = null

export function registerErrorReporter(reporterFn) {
  externalReporter = typeof reporterFn === 'function' ? reporterFn : null
}

export function reportError(error, context = {}) {
  const payload = {
    err: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : error,
    ...context
  }
  logger.error(payload, 'Unhandled application error')

  if (externalReporter) {
    try {
      externalReporter(error, context)
    } catch (reporterError) {
      logger.warn({ err: reporterError }, 'External error reporter failed')
    }
  }
}
