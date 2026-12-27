import pino from 'pino'

const level = process.env.LOG_LEVEL
  || (process.env.NODE_ENV === 'test' ? 'silent' : 'info')

export const logger = pino({
  level,
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      'password', 'token', 'secret', 'authorization', 'cookie',
      '*.password', '*.token', '*.secret', '*.authorization', '*.cookie'
    ],
    censor: '[REDACTED]'
  }
})
