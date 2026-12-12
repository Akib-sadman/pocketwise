import { pool } from '../config/postgres.js'

const DEBT_COLUMNS = `id, user_id, name, debt_type, principal_cents, interest_rate_bps, term_months,
  is_active, created_at, updated_at,
  to_char(start_date, 'YYYY-MM-DD') as start_date`

function debtToJSON(row) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    debtType: row.debt_type,
    principal: row.principal_cents / 100,
    interestRatePct: row.interest_rate_bps / 100,
    termMonths: row.term_months,
    startDate: row.start_date,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function paymentToJSON(row) {
  return {
    id: row.id,
    debtId: row.debt_id,
    amount: row.amount_cents / 100,
    note: row.note || undefined,
    paidAt: row.paid_at,
  }
}

export async function createDebt(userId, { name, debtType, principal, interestRatePct, termMonths, startDate }) {
  const { rows } = await pool.query(
    `with inserted as (
       insert into public.debts (user_id, name, debt_type, principal_cents, interest_rate_bps, term_months, start_date)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning *
     )
     select ${DEBT_COLUMNS} from inserted`,
    [userId, name, debtType, Math.round(principal * 100), Math.round(interestRatePct * 100), termMonths, startDate]
  )
  return debtToJSON(rows[0])
}

export async function findDebtById(id) {
  const { rows } = await pool.query(`select ${DEBT_COLUMNS} from public.debts where id = $1`, [id])
  return rows[0] ? debtToJSON(rows[0]) : null
}

export async function listDebtsForUser(userId) {
  const { rows } = await pool.query(
    `select ${DEBT_COLUMNS} from public.debts where user_id = $1
     order by is_active desc, created_at desc`,
    [userId]
  )
  return rows.map(debtToJSON)
}

export async function updateDebt(id, data) {
  const { name, debtType, principal, interestRatePct, termMonths, isActive } = data
  const startDateProvided = Object.prototype.hasOwnProperty.call(data, 'startDate')
  const { rows } = await pool.query(
    `with updated as (
       update public.debts
       set name = coalesce($1, name),
           debt_type = coalesce($2, debt_type),
           principal_cents = coalesce($3, principal_cents),
           interest_rate_bps = coalesce($4, interest_rate_bps),
           term_months = coalesce($5, term_months),
           start_date = case when $6 then $7 else start_date end,
           is_active = coalesce($8, is_active),
           updated_at = now()
       where id = $9
       returning *
     )
     select ${DEBT_COLUMNS} from updated`,
    [
      name ?? null,
      debtType ?? null,
      principal != null ? Math.round(principal * 100) : null,
      interestRatePct != null ? Math.round(interestRatePct * 100) : null,
      termMonths ?? null,
      startDateProvided,
      data.startDate ?? null,
      isActive ?? null,
      id,
    ]
  )
  return rows[0] ? debtToJSON(rows[0]) : null
}

export async function deleteDebt(id) {
  const { rowCount } = await pool.query('delete from public.debts where id = $1', [id])
  return rowCount > 0
}

export async function listPaymentsForDebts(debtIds) {
  if (debtIds.length === 0) return []
  const { rows } = await pool.query(
    `select * from public.debt_payments where debt_id = any($1::uuid[]) order by paid_at asc`,
    [debtIds]
  )
  return rows.map(paymentToJSON)
}

export async function addPayment(debtId, amount, note, idempotencyKey = null, paidAt = null) {
  const { rows } = await pool.query(
    `insert into public.debt_payments (debt_id, amount_cents, note, idempotency_key, paid_at)
     values ($1, $2, $3, $4, coalesce($5::timestamptz, now()))
     on conflict (debt_id, idempotency_key) do nothing
     returning *`,
    [debtId, Math.round(amount * 100), note ?? null, idempotencyKey, paidAt]
  )
  if (rows[0]) return paymentToJSON(rows[0])
  if (!idempotencyKey) return null 
  const existing = await pool.query(
    'select * from public.debt_payments where debt_id = $1 and idempotency_key = $2',
    [debtId, idempotencyKey]
  )
  return paymentToJSON(existing.rows[0])
}

export async function findPaymentById(id) {
  const { rows } = await pool.query('select * from public.debt_payments where id = $1', [id])
  return rows[0] ? paymentToJSON(rows[0]) : null
}

export async function deletePayment(id) {
  const { rowCount } = await pool.query('delete from public.debt_payments where id = $1', [id])
  return rowCount > 0
}
