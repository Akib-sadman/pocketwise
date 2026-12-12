import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { loadAllTables } from './lib/dataBackup.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backupsRoot = path.resolve(__dirname, '..', '..', 'backups')
const migrationsDir = path.resolve(__dirname, '..', '..', 'supabase', 'migrations')

const requested = process.argv[2]
const backupDir = requested
  ? path.join(backupsRoot, requested)
  : path.join(
      backupsRoot,
      fs.readdirSync(backupsRoot).filter((d) => fs.statSync(path.join(backupsRoot, d)).isDirectory()).sort().at(-1) || ''
    )

if (!backupDir || !fs.existsSync(path.join(backupDir, 'manifest.json'))) {
  console.error(`No backup found at ${backupDir}. Run "npm run backup" first, or pass a backup timestamp as an argument.`)
  process.exit(1)
}

async function main() {
  console.log(`Verifying restorability of: ${backupDir}\n`)

  const { PGlite } = await import('@electric-sql/pglite')
  const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto')
  const db = new PGlite({ extensions: { pgcrypto } })
  const client = {
    query: async (text, params) => db.query(text, params),
  }

  console.log('Rebuilding schema from supabase/migrations/*.sql...')
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
  for (const file of files) {
    await db.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'))
  }
  console.log(`  applied ${files.length} migrations\n`)

  console.log('Loading backup data...')
  const { manifest, loaded } = await loadAllTables(client, backupDir, fs, path)

  console.log('\nVerifying row counts against manifest:')
  let allMatch = true
  for (const [table, expected] of Object.entries(manifest.tables)) {
    const actual = loaded[table] ?? 0
    const ok = actual === expected
    if (!ok) allMatch = false
    console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${table}: expected ${expected}, loaded ${actual}`)
  }

  await db.close()

  if (!allMatch) {
    console.error('\nRestore verification FAILED - row counts did not match. This backup is not provably restorable.')
    process.exit(1)
  }
  console.log('\nRestore verification PASSED - every table restored with the exact row count it was backed up with.')
}

main().catch((err) => {
  console.error('Restore verification failed:', err.message)
  process.exit(1)
})
