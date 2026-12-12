import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import swaggerUi from 'swagger-ui-express'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import YAML from 'yaml'

import { env } from './config/env.js'
import { isDatabaseHealthy } from './config/postgres.js'
import { requestContext } from './middleware/requestContext.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'
import { logger } from './lib/logger.js'
import { Sentry } from './lib/sentry.js'
import authRouter from './routes/auth.js'
import usersRouter from './routes/users.js'
import spendingRouter from './routes/spendingOpen.js'
import budgetsRouter from './routes/budgets.js'
import analyticsRouter from './routes/analytics.js'
import insightsRouter from './routes/insights.js'
import notificationsRouter from './routes/notifications.js'
import householdsRouter from './routes/households.js'
import accountsRouter from './routes/accounts.js'
import dashboardRouter from './routes/dashboard.js'
import receiptsRouter from './routes/receipts.js'
import billsRouter from './routes/bills.js'
import goalsRouter from './routes/goals.js'
import subscriptionsRouter from './routes/subscriptions.js'
import debtsRouter from './routes/debts.js'
import groupsRouter from './routes/groups.js'
import splitlyShareRouter from './routes/splitlyShare.js'
import aiRouter from './routes/ai.js'
import proactiveAlertsRouter from './routes/proactiveAlerts.js'
import reportsRouter from './routes/reports.js'
import exportRouter from './routes/export.js'
import importRouter from './routes/import.js'
import pushTokensRouter from './routes/pushTokens.js'
import syncEventsRouter from './routes/syncEvents.js'
import syncRouter from './routes/sync.js'
import exchangeRatesRouter from './routes/exchangeRates.js'
import { rejectForeignOrigin } from './middleware/originCheck.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function loadOpenApiDocument() {
  try {
    const openapiPath = path.resolve(__dirname, '..', 'openapi.yaml')
    return YAML.parse(fs.readFileSync(openapiPath, 'utf8'))
  } catch (err) {
    logger.error('openapi_spec_load_failed', { message: err.message })
    return null
  }
}

export function createApp() {
  const app = express()

  app.set('trust proxy', 1)

  app.use(helmet({ contentSecurityPolicy: false }))

  const defaultOrigins = ['http://localhost:3000', 'http://127.0.0.1:3000']
  const allowedOrigins = env.ALLOWED_ORIGINS.length ? env.ALLOWED_ORIGINS : defaultOrigins

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true)
        if (allowedOrigins.includes(origin)) return callback(null, true)
        return callback(null, false)
      },
      credentials: true,
    })
  )
  app.use(requestContext)
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())
  const appOrigin = URL.canParse(env.APP_URL) ? [new URL(env.APP_URL).origin] : []
  app.use(rejectForeignOrigin([...allowedOrigins, ...appOrigin]))

  app.get('/', async (_req, res) => {
    const dbConnected = await isDatabaseHealthy()
    res.json({ ok: true, service: 'nice-backend', dbConnected })
  })

  app.get('/api/health', async (_req, res) => {
    const dbConnected = await isDatabaseHealthy()
    res.status(dbConnected ? 200 : 503).json({ ok: dbConnected, dbConnected })
  })

  const v1 = express.Router()
  v1.use('/auth', authRouter)
  v1.use('/users', usersRouter)
  v1.use('/spending-open', spendingRouter)
  v1.use('/budgets', budgetsRouter)
  v1.use('/analytics', analyticsRouter)
  v1.use('/insights', insightsRouter)
  v1.use('/notifications', notificationsRouter)
  v1.use('/households', householdsRouter)
  v1.use('/accounts', accountsRouter)
  v1.use('/dashboard', dashboardRouter)
  v1.use('/receipts', receiptsRouter)
  v1.use('/bills', billsRouter)
  v1.use('/goals', goalsRouter)
  v1.use('/subscriptions', subscriptionsRouter)
  v1.use('/debts', debtsRouter)
  v1.use('/groups', groupsRouter)
  v1.use('/public/splitly', splitlyShareRouter)
  v1.use('/ai', aiRouter)
  v1.use('/proactive-alerts', proactiveAlertsRouter)
  v1.use('/exchange-rates', exchangeRatesRouter)
  v1.use('/reports', reportsRouter)
  v1.use('/export', exportRouter)
  v1.use('/import', importRouter)
  v1.use('/push-tokens', pushTokensRouter)
  v1.use('/sync-events', syncEventsRouter)
  v1.use('/sync', syncRouter)
  app.use('/api/v1', v1)

  const openapiDocument = loadOpenApiDocument()
  if (openapiDocument) {
    app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(openapiDocument))
  }

  app.use(notFoundHandler)
  if (env.SENTRY_DSN) Sentry.setupExpressErrorHandler(app)
  app.use(errorHandler)

  return app
}
