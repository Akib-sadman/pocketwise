import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { AsyncLocalStorage } from 'node:async_hooks'
import { env } from './env.js'
import { logger } from '../lib/logger.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const supabaseCa = fs.readFileSync(path.join(__dirname, 'supabase-ca.pem'), 'utf8')

function poolMax(name, fallback) {
  const value = Number(process.env[name])
  return Number.isInteger(value) && value > 0 ? value : fallback
}

// Postgres kills any single statement that runs longer than this, so one runaway query cannot hold a pooled
// connection for minutes. Set per transaction (not as a connection setting) because the Supabase pooler runs in
// transaction mode and does not keep session settings.
const STATEMENT_TIMEOUT_MS = poolMax('DB_STATEMENT_TIMEOUT_MS', 30_000)

async function createPool() {
  if (process.env.USE_PGLITE === 'true') {
    const { PGlite } = await import('@electric-sql/pglite')
    const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto')
    // PGLITE_DATA_DIR keeps the local database on disk between runs; without it the database lives in memory only.
    const dataDir = process.env.PGLITE_DATA_DIR
    const db = dataDir ? new PGlite(dataDir, { extensions: { pgcrypto } }) : new PGlite({ extensions: { pgcrypto } })
    return {
      query: (text, params) => db.query(text, params),
      connect: async () => ({
        query: (text, params) => db.query(text, params),
        release: () => {},
      }),
      end: async () => db.close(),
      on: () => {},
      exec: (sql) => db.exec(sql),
    }
  }

  const pg = await import('pg')
  const pool = new pg.default.Pool({
    connectionString: env.SUPABASE_DB_URL,
    ssl: { rejectUnauthorized: true, ca: supabaseCa },
    max: poolMax('DB_POOL_MAX', 10),
    // Without this a request waits forever for a free connection, so ten slow uploads could hang every other request.
    connectionTimeoutMillis: 10_000,
  })
  pool.on('error', (err) => {
    logger.error('postgres_pool_error', { message: err.message, stack: err.stack })
  })
  return pool
}

export const pool = await createPool()

export async function connectToDatabase() {
  await pool.query('select 1')
  logger.info('postgres_connected', {})
}

// Render's health check gives up after a few seconds, so the probe has to answer inside that time even when the
// database is slow or every pooled connection is busy. It also uses the separate system pool, so a request pool full
// of slow requests does not make a working server look dead and get it restarted.
const HEALTH_PROBE_TIMEOUT_MS = 2000

export function probeWithTimeout(run, timeoutMs = HEALTH_PROBE_TIMEOUT_MS) {
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs)
  })
  const attempt = Promise.resolve()
    .then(run)
    .then(
      () => true,
      () => false
    )
  return Promise.race([attempt, timeout]).finally(() => clearTimeout(timer))
}

// Concurrent health checks share one probe, so a hanging database never piles up more than one waiting query.
let inflightProbe = null

export function isDatabaseHealthy() {
  if (!inflightProbe) {
    inflightProbe = probeWithTimeout(() => systemPool.query('select 1')).finally(() => {
      inflightProbe = null
    })
  }
  return inflightProbe
}

export const dbContext = new AsyncLocalStorage()

let savepointCounter = 0

function wrapPoolForRequestContext(targetPool) {
  const rawQuery = targetPool.query.bind(targetPool)
  const rawConnect = targetPool.connect.bind(targetPool)

  targetPool.query = (...args) => {
    const client = dbContext.getStore()
    if (client) return client.query(...args)
    return rawQuery(...args)
  }

  targetPool.connect = async (...args) => {
    const outerClient = dbContext.getStore()
    if (!outerClient) return rawConnect(...args)

    const savepoint = `sp_${++savepointCounter}`
    return {
      query: (text, params) => {
        const normalized = typeof text === 'string' ? text.trim().replace(/;$/, '').toUpperCase() : ''
        if (normalized === 'BEGIN') return outerClient.query(`SAVEPOINT ${savepoint}`)
        if (normalized === 'COMMIT') return outerClient.query(`RELEASE SAVEPOINT ${savepoint}`)
        if (normalized === 'ROLLBACK') return outerClient.query(`ROLLBACK TO SAVEPOINT ${savepoint}`)
        return outerClient.query(text, params)
      },
      release: () => {},
    }
  }
}
wrapPoolForRequestContext(pool)

export async function withUserDbContext(userId, fn) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { rows } = await client.query("SELECT current_setting('app.current_user_id', true) as v")
    const previousUserId = rows[0]?.v || null
    await client.query('SELECT set_config($1, $2, true)', ['app.current_user_id', String(userId)])
    await client.query('SELECT set_config($1, $2, true)', ['statement_timeout', String(STATEMENT_TIMEOUT_MS)])
    const result = await dbContext.run(client, fn)
    await client.query('SELECT set_config($1, $2, true)', ['app.current_user_id', previousUserId ?? ''])
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

export async function withDetachedUserDbContext(userId, fn) {
  return dbContext.run(undefined, () => withUserDbContext(userId, fn))
}

export async function beginRequestDbContext(userId) {
  const client = await pool.connect()
  await client.query('BEGIN')
  await client.query('SELECT set_config($1, $2, true)', ['app.current_user_id', String(userId)])
  await client.query('SELECT set_config($1, $2, true)', ['statement_timeout', String(STATEMENT_TIMEOUT_MS)])
  return client
}

async function createSystemPool() {
  if (process.env.USE_PGLITE === 'true') {
    return pool
  }
  const pg = await import('pg')
  const systemPool = new pg.default.Pool({
    connectionString: env.SUPABASE_SYSTEM_DB_URL,
    ssl: { rejectUnauthorized: true, ca: supabaseCa },
    max: poolMax('DB_SYSTEM_POOL_MAX', 3),
    // Login, registration and token lookups all go through this pool: fail fast rather than hang when it is busy.
    connectionTimeoutMillis: 10_000,
  })
  systemPool.on('error', (err) => {
    logger.error('postgres_system_pool_error', { message: err.message, stack: err.stack })
  })
  return systemPool
}

export const systemPool = await createSystemPool()

