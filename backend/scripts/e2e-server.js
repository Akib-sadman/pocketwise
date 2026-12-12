import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const migrationsDir = path.resolve(__dirname, '..', '..', 'supabase', 'migrations')

process.env.JWT_SECRET = 'e2e_only_secret_do_not_use_in_real_env_1234567890'
process.env.TOTP_ENCRYPTION_KEY = '10efe676f74b82be509d382d665ed73fcb3215c7aaea6fb674939bc723df9703'
process.env.NODE_ENV = 'test'
process.env.FRONTEND_ORIGIN = process.env.E2E_FRONTEND_ORIGIN || 'http://localhost:3055'
process.env.USE_PGLITE = 'true'
process.env.GEMINI_API_KEY = ''
process.env.PORT = process.env.PORT || '5055'
process.env.AUTH_RATE_LIMIT = '1000'

const { env } = await import('../src/config/env.js')
const { createApp } = await import('../src/app.js')
const { pool } = await import('../src/config/postgres.js')

const files = fs
  .readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
for (const file of files) {
  await pool.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'))
}

const app = createApp()
app.listen(env.PORT, () => {
  console.log(`e2e backend listening on port ${env.PORT} (PGlite, migrations applied)`)
})
