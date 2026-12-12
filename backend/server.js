import { env } from './src/config/env.js'
import { logger } from './src/lib/logger.js'
import { initSentry, Sentry } from './src/lib/sentry.js'
import { createApp } from './src/app.js'
import { connectToDatabase, pool } from './src/config/postgres.js'
import { runProactiveCheckForAllUsers } from './src/services/proactiveAgentService.js'
import { runProactiveCheckForAllHouseholds } from './src/services/householdProactiveAgentService.js'
import { releaseAllLeases } from './src/lib/jobLease.js'

initSentry()

const app = createApp()
let server
let proactiveAgentInterval

async function start() {
  await connectToDatabase()
  server = app.listen(env.PORT, () => logger.info('server_started', { port: env.PORT }))

  if (!env.RUN_BACKGROUND_JOBS) {
    logger.info('background_jobs_disabled', {})
    return
  }
  const intervalMs = env.PROACTIVE_AGENT_INTERVAL_MINUTES * 60_000
  proactiveAgentInterval = setInterval(() => {
    runProactiveCheckForAllUsers().catch((err) => {
      logger.error('proactive_check_run_crashed', { message: err.message, stack: err.stack })
      Sentry.captureException(err)
    })
    runProactiveCheckForAllHouseholds().catch((err) => {
      logger.error('household_proactive_check_run_crashed', { message: err.message, stack: err.stack })
      Sentry.captureException(err)
    })
  }, intervalMs)
}

function shutdown(signal) {
  logger.info('shutdown_started', { signal })
  clearInterval(proactiveAgentInterval)
  if (!server) {
    process.exit(0)
    return
  }
  server.close(async (closeErr) => {
    if (closeErr) logger.error('server_close_failed', { message: closeErr.message, stack: closeErr.stack })
    try {
      await releaseAllLeases()
      await pool.end()
      logger.info('shutdown_complete', {})
    } catch (err) {
      logger.error('postgres_close_failed', { message: err.message, stack: err.stack })
    } finally {
      process.exit(0)
    }
  })
  setTimeout(() => process.exit(1), 10_000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('unhandledRejection', (reason) => {
  logger.error('unhandled_rejection', { message: reason?.message || String(reason), stack: reason?.stack })
  Sentry.captureException(reason)
})
process.on('uncaughtException', (err) => {
  logger.error('uncaught_exception', { message: err.message, stack: err.stack })
  Sentry.captureException(err)
  Sentry.flush(2000).finally(() => process.exit(1))
})

start().catch((err) => {
  logger.error('startup_failed', { message: err.message, stack: err.stack })
  process.exit(1)
})
