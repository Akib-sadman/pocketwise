import { pool } from '../config/postgres.js'

function toJSON(row) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    type: row.type,
    currency: row.currency,
    startingBalance: row.starting_balance_cents / 100,
    balance: Number(row.balance_cents) / 100,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const BALANCE_SELECT = `
  select
    a.*,
    a.starting_balance_cents
      + coalesce(sum(case
          when t.account_id = a.id and t.type in ('expense', 'transfer') then -t.amount_cents
          when t.account_id = a.id and t.type in ('income', 'refund') then t.amount_cents
          when t.transfer_account_id = a.id and t.type = 'transfer' then t.amount_cents
          else 0
        end), 0) as balance_cents
  from public.accounts a
  left join public.transactions t
    on (t.account_id = a.id or t.transfer_account_id = a.id) and t.deleted_at is null and t.user_id = a.user_id
`

export async function accountBelongsToUser(accountId, userId) {
  const { rows } = await pool.query('select 1 from public.accounts where id = $1 and user_id = $2', [accountId, userId])
  return rows.length > 0
}

export async function listAccounts(userId) {
  const { rows } = await pool.query(
    `${BALANCE_SELECT}
     where a.user_id = $1
     group by a.id
     order by a.created_at asc`,
    [userId]
  )
  return rows.map(toJSON)
}

export async function getAccountById(id, userId) {
  const { rows } = await pool.query(`${BALANCE_SELECT} where a.id = $1 and a.user_id = $2 group by a.id`, [id, userId])
  return rows[0] ? toJSON(rows[0]) : null
}

export async function createAccount(userId, { name, type, currency, startingBalance }) {
  const { rows } = await pool.query(
    `insert into public.accounts (user_id, name, type, currency, starting_balance_cents)
     values ($1, $2, $3, $4, $5)
     returning *, starting_balance_cents as balance_cents`,
    [userId, name, type, currency || 'BDT', Math.round((startingBalance || 0) * 100)]
  )
  return toJSON(rows[0])
}

const UPDATABLE_COLUMNS = {
  name: 'name',
  type: 'type',
  currency: 'currency',
  isActive: 'is_active',
}

export async function updateAccount(id, userId, updates) {
  const sets = []
  const values = []
  for (const [key, column] of Object.entries(UPDATABLE_COLUMNS)) {
    if (updates[key] !== undefined) {
      values.push(updates[key])
      sets.push(`${column} = $${values.length}`)
    }
  }
  if (updates.startingBalance !== undefined) {
    values.push(Math.round(updates.startingBalance * 100))
    sets.push(`starting_balance_cents = $${values.length}`)
  }
  if (sets.length === 0) return getAccountById(id, userId)

  sets.push('updated_at = now()')
  values.push(id, userId)
  const idPlaceholder = `$${values.length - 1}`
  const userPlaceholder = `$${values.length}`
  const { rowCount } = await pool.query(
    `update public.accounts set ${sets.join(', ')} where id = ${idPlaceholder} and user_id = ${userPlaceholder}`,
    values
  )
  if (rowCount === 0) return null
  return getAccountById(id, userId)
}

export async function deleteAccount(id, userId) {
  const { rowCount } = await pool.query(`delete from public.accounts where id = $1 and user_id = $2`, [id, userId])
  return rowCount > 0
}
