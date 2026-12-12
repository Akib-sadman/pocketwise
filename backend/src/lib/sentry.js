import * as Sentry from '@sentry/node'
import { env } from '../config/env.js'

export function initSentry() {
  if (!env.SENTRY_DSN) return
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT || env.NODE_ENV,
    tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
  })
}

export { Sentry }
