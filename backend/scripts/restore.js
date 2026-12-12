import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import pg from 'pg'
import { BACKUP_TABLES, loadAllTables } from './lib/dataBackup.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backupsRoot = path.resolve(__dirname, '..', '..', 'backups')

const [, , backupTimestamp, targetConnectionString] = process.argv
if (!backupTimestamp || !targetConnectionString) {
  console.error('Usage: node backend/scripts/restore.js <backup-timestamp> "<target-connection-string>"')
  console.error('Example: node backend/scripts/restore.js 2026-09-20T11-36-36-406Z "postgresql://..."')
  process.exit(1)
}

const backupDir = path.join(backupsRoot, backupTimestamp)
if (!fs.existsSync(path.join(backupDir, 'manifest.json'))) {
  console.error(`No backup found at ${backupDir}`)
  process.exit(1)
}

const supabaseCa = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'config', 'supabase-ca.pem'), 'utf8')

async function main() {
  const client = new pg.Client({ connectionString: targetConnectionString, ssl: { rejectUnauthorized: true, ca: supabaseCa } })
  await client.connect()

  console.log('Checking target database is empty before restoring...')
  for (const table of BACKUP_TABLES) {
    const res = await client.query(`select count(*)::int as count from public.${table}`)
    if (res.rows[0].count > 0) {
      console.error(
        `Refusing to restore: public.${table} already has ${res.rows[0].count} row(s). ` +
          `This tool only restores into an empty, freshly-migrated database - it does not merge or overwrite. ` +
          `See DISASTER_RECOVERY.md.`
      )
      await client.end()
      process.exit(1)
    }
  }

  console.log(`Restoring from ${backupDir}...\n`)
  const { manifest, loaded } = await loadAllTables(client, backupDir, fs, path)
  await client.end()

  console.log('Restored:')
  for (const [table, count] of Object.entries(loaded)) {
    console.log(`  ${table}: ${count} rows`)
  }
  const totalExpected = Object.values(manifest.tables).reduce((a, b) => a + b, 0)
  const totalLoaded = Object.values(loaded).reduce((a, b) => a + b, 0)
  if (totalLoaded !== totalExpected) {
    console.error(`\nWARNING: loaded ${totalLoaded} rows total, backup manifest recorded ${totalExpected}. Investigate before trusting this restore.`)
    process.exit(1)
  }
  console.log(`\nRestore complete: ${totalLoaded} rows, matching the backup manifest exactly.`)
}

main().catch((err) => {
  console.error('Restore failed:', err.message)
  process.exit(1)
})
