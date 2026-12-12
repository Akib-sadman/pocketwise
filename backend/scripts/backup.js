import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import pg from 'pg'
import dotenv from 'dotenv'
import { dumpAllTables } from './lib/dataBackup.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env') })

const connectionString = process.env.SUPABASE_ADMIN_DB_URL || process.env.SUPABASE_DB_URL
if (!connectionString) {
  console.error('SUPABASE_ADMIN_DB_URL (or SUPABASE_DB_URL) is not set in .env')
  process.exit(1)
}

const supabaseCa = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'config', 'supabase-ca.pem'), 'utf8')

const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
const backupDir = path.resolve(__dirname, '..', '..', 'backups', timestamp)
fs.mkdirSync(backupDir, { recursive: true })

async function main() {
  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: true, ca: supabaseCa } })
  await client.connect()

  // A row-level-secured role (the app's own) connects fine and dumps 43 empty tables, so a "successful" backup
  // would hold nothing. Refuse rather than report success.
  const { rows } = await client.query('select rolsuper or rolbypassrls as can_read_all from pg_roles where rolname = current_user')
  if (!rows[0]?.can_read_all) {
    await client.end()
    throw new Error('This database role is row-level-secured and would back up zero rows - use SUPABASE_ADMIN_DB_URL')
  }

  console.log(`Backing up to ${backupDir}`)
  const manifest = await dumpAllTables(client, backupDir, fs, path)
  await client.end()

  const totalRows = Object.values(manifest.tables).reduce((a, b) => a + b, 0)
  console.log(`\nBackup complete: ${totalRows} rows across ${Object.keys(manifest.tables).length} tables.`)
  console.log(`  ${backupDir}\n`)
  console.log('Restore procedure: see DISASTER_RECOVERY.md')
  console.log('Verify this backup is actually restorable with: npm run restore:verify -- ' + timestamp)
}

main().catch((err) => {
  console.error('Backup failed:', err.message)
  process.exit(1)
})
