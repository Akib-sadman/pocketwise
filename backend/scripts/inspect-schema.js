import pg from 'pg'
import dotenv from 'dotenv'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

const connectionString = process.env.SUPABASE_DB_URL
if (!connectionString) {
  console.error('SUPABASE_DB_URL is not set in .env')
  process.exit(1)
}

const supabaseCa = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'config', 'supabase-ca.pem'), 'utf8')

const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: true, ca: supabaseCa } })

async function main() {
  await client.connect()

  const version = await client.query('select version()')
  console.log('=== Postgres version ===')
  console.log(version.rows[0].version)

  const schemas = await client.query(`
    select schema_name from information_schema.schemata
    order by schema_name
  `)
  console.log('\n=== Schemas ===')
  console.log(schemas.rows.map((r) => r.schema_name).join(', '))

  const tables = await client.query(`
    select table_schema, table_name
    from information_schema.tables
    where table_schema not in ('pg_catalog', 'information_schema')
    order by table_schema, table_name
  `)
  console.log('\n=== Tables (non-system schemas) ===')
  if (tables.rows.length === 0) {
    console.log('(none)')
  } else {
    for (const row of tables.rows) {
      console.log(`${row.table_schema}.${row.table_name}`)
    }
  }

  const extensions = await client.query('select extname, extversion from pg_extension order by extname')
  console.log('\n=== Installed extensions ===')
  console.log(extensions.rows.map((r) => `${r.extname}@${r.extversion}`).join(', '))

  for (const row of tables.rows.filter((r) => r.table_schema === 'public')) {
    const cols = await client.query(
      `select column_name, data_type, is_nullable, column_default
       from information_schema.columns
       where table_schema = $1 and table_name = $2
       order by ordinal_position`,
      [row.table_schema, row.table_name]
    )
    console.log(`\n--- columns: public.${row.table_name} ---`)
    for (const c of cols.rows) {
      console.log(`${c.column_name} | ${c.data_type} | nullable=${c.is_nullable} | default=${c.column_default}`)
    }
  }

  await client.end()
}

main().catch((err) => {
  console.error('Inspection failed:', err.message)
  process.exit(1)
})
