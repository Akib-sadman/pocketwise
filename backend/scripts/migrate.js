import pg from 'pg'
import dotenv from 'dotenv'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

const connectionString = process.env.SUPABASE_ADMIN_DB_URL || process.env.SUPABASE_DB_URL
if (!connectionString) {
  console.error('SUPABASE_ADMIN_DB_URL (or SUPABASE_DB_URL) is not set in .env')
  process.exit(1)
}

const migrationsDir = path.resolve(__dirname, '..', '..', 'supabase', 'migrations')

const supabaseCa = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'config', 'supabase-ca.pem'), 'utf8')

async function main() {
  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: true, ca: supabaseCa } })
  await client.connect()

  await client.query(`
    create table if not exists public.schema_migrations (
      filename text primary key,
      applied_at timestamptz not null default now()
    )
  `)

  const applied = new Set(
    (await client.query('select filename from public.schema_migrations')).rows.map((r) => r.filename)
  )

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort()

  let ranAny = false
  for (const file of files) {
    if (applied.has(file)) {
      console.log(`skip (already applied): ${file}`)
      continue
    }
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8')
    console.log(`applying: ${file}`)
    try {
      await client.query('begin')
      await client.query(sql)
      await client.query('insert into public.schema_migrations (filename) values ($1)', [file])
      await client.query('commit')
      console.log(`  ok`)
      ranAny = true
    } catch (err) {
      await client.query('rollback')
      console.error(`  FAILED: ${err.message}`)
      await client.end()
      process.exit(1)
    }
  }

  if (!ranAny) console.log('Nothing to apply - already up to date.')
  await client.end()
}

main().catch((err) => {
  console.error('Migration run failed:', err.message)
  process.exit(1)
})
