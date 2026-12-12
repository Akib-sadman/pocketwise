import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const migrationsDir = path.resolve(__dirname, '..', '..', 'supabase', 'migrations')

const TABLES = ['transaction_items', 'transactions', 'transaction_removals', 'receipts', 'notifications', 'budgets', 'profiles']

export async function startTestEnv() {
  process.env.JWT_SECRET = 'test_only_secret_do_not_use_in_real_env_1234567890'
  process.env.TOTP_ENCRYPTION_KEY = '10efe676f74b82be509d382d665ed73fcb3215c7aaea6fb674939bc723df9703'
  process.env.NODE_ENV = 'test'
  process.env.FRONTEND_ORIGIN = 'http://localhost:3000'
  process.env.USE_PGLITE = 'true'
  process.env.AUTH_RATE_LIMIT = '1000'
  process.env.RECEIPT_UPLOAD_RATE_LIMIT = '1000'
  process.env.AI_CHAT_RATE_LIMIT = '1000'
  process.env.EXPORT_RATE_LIMIT = '1000'
  process.env.GEMINI_API_KEY = ''

  const { createApp } = await import('../src/app.js')
  const { pool } = await import('../src/config/postgres.js')

  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
  for (const file of files) {
    await pool.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'))
  }

  return createApp()
}

export async function stopTestEnv() {
  const { pool } = await import('../src/config/postgres.js')
  await pool.end()
}

// Most household tests are about what happens after joining, so they verify the invitee first.
export async function verifyAllEmails() {
  const { pool } = await import('../src/config/postgres.js')
  await pool.query('update public.profiles set email_verified = true')
}

export async function clearCollections() {
  const { pool } = await import('../src/config/postgres.js')
  for (const table of TABLES) {
    await pool.query(`delete from public.${table}`)
  }
}
