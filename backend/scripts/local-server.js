// Runs the whole backend on this computer with no outside services: the database is an embedded PostgreSQL
// (PGlite) kept in backend/.local-data, so nothing has to be installed or signed up for.
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const migrationsDir = path.resolve(__dirname, '..', '..', 'supabase', 'migrations')
const dataDir = path.resolve(__dirname, '..', '.local-data', 'db')
fs.mkdirSync(path.dirname(dataDir), { recursive: true })

process.env.USE_PGLITE = 'true'
process.env.PGLITE_DATA_DIR = dataDir
process.env.NODE_ENV = process.env.NODE_ENV || 'development'
process.env.PORT = process.env.PORT || '5000'
process.env.FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || 'http://localhost:3000'
// Local-only keys. They protect nothing real, so they are fine to have in the source.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'pocketwise_local_only_secret_change_me_0123456789'
process.env.TOTP_ENCRYPTION_KEY =
  process.env.TOTP_ENCRYPTION_KEY || '10efe676f74b82be509d382d665ed73fcb3215c7aaea6fb674939bc723df9703'
process.env.AUTH_RATE_LIMIT = process.env.AUTH_RATE_LIMIT || '1000'

const { pool } = await import('../src/config/postgres.js')
const { databaseIsEmpty, ensureSampleUser, SAMPLE_EMAIL, SAMPLE_PASSWORD } = await import('./lib/sample-user.js')

if (await databaseIsEmpty()) {
  console.log('First run: creating the database tables...')
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
  for (const file of files) await pool.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'))
}

if (process.env.SKIP_SAMPLE_DATA !== 'true') {
  const { created } = await ensureSampleUser()
  if (created) console.log(`Created a starter account with sample data: ${SAMPLE_EMAIL} / ${SAMPLE_PASSWORD}`)
}

await import('../server.js')
