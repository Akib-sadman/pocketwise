import { pool } from '../config/postgres.js'

function billToJSON(row) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    category: row.category,
    amount: row.amount_cents / 100,
    recurrence: row.recurrence,
    dueDay: row.due_day ?? undefined,
    dueDate: row.due_date_text ?? undefined,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function paymentToJSON(row) {
  return {
    id: row.id,
    billId: row.bill_id,
    period: row.period_text,
    amount: row.amount_cents / 100,
    paidAt: row.paid_at,
  }
}

const BILL_COLUMNS = `id, user_id, name, category, amount_cents, recurrence, due_day, is_active, created_at, updated_at, to_char(due_date, 'YYYY-MM-DD') as due_date_text`
const PAYMENT_COLUMNS = `id, bill_id, amount_cents, paid_at, to_char(period, 'YYYY-MM-DD') as period_text`

export async function createBill(userId, { name, category, amount, recurrence, dueDay, dueDate }) {
  const { rows } = await pool.query(
    `insert into public.bills (user_id, name, category, amount_cents, recurrence, due_day, due_date)
     values ($1, $2, $3, $4, $5, $6, $7)
     returning ${BILL_COLUMNS}`,
    [userId, name, category, Math.round(amount * 100), recurrence, dueDay ?? null, dueDate ?? null]
  )
  return billToJSON(rows[0])
}

export async function findBillById(id) {
  const { rows } = await pool.query(`select ${BILL_COLUMNS} from public.bills where id = $1`, [id])
  return rows[0] ? billToJSON(rows[0]) : null
}

export async function listBillsForUser(userId) {
  const { rows } = await pool.query(
    `select ${BILL_COLUMNS} from public.bills where user_id = $1
     order by is_active desc, name asc`,
    [userId]
  )
  return rows.map(billToJSON)
}

export async function updateBill(id, { name, category, amount, dueDay, dueDate, isActive }) {
  const { rows } = await pool.query(
    `update public.bills
     set name = coalesce($1, name),
         category = coalesce($2, category),
         amount_cents = coalesce($3, amount_cents),
         due_day = coalesce($4, due_day),
         due_date = coalesce($5, due_date),
         is_active = coalesce($6, is_active),
         updated_at = now()
     where id = $7
     returning ${BILL_COLUMNS}`,
    [
      name ?? null,
      category ?? null,
      amount != null ? Math.round(amount * 100) : null,
      dueDay ?? null,
      dueDate ?? null,
      isActive ?? null,
      id,
    ]
  )
  return rows[0] ? billToJSON(rows[0]) : null
}

export async function deleteBill(id) {
  const { rowCount } = await pool.query('delete from public.bills where id = $1', [id])
  return rowCount > 0
}

export async function listPaymentsForBills(billIds) {
  if (billIds.length === 0) return []
  const { rows } = await pool.query(
    `select ${PAYMENT_COLUMNS} from public.bill_payments
     where bill_id = any($1::uuid[]) order by period desc`,
    [billIds]
  )
  return rows.map(paymentToJSON)
}

export async function recordPayment(billId, amount, period) {
  const { rows } = await pool.query(
    `with inserted as (
       insert into public.bill_payments (bill_id, amount_cents, period)
       values ($1, $2, $3::date)
       on conflict (bill_id, period) do nothing
       returning *
     )
     select ${PAYMENT_COLUMNS} from inserted`,
    [billId, Math.round(amount * 100), period]
  )
  return rows[0] ? paymentToJSON(rows[0]) : null
}

export async function findPayment(billId, period) {
  const { rows } = await pool.query(
    `select ${PAYMENT_COLUMNS} from public.bill_payments where bill_id = $1 and period = $2::date`,
    [billId, period]
  )
  return rows[0] ? paymentToJSON(rows[0]) : null
}

export async function deletePayment(billId, period) {
  const { rows } = await pool.query(
    `with deleted as (
       delete from public.bill_payments where bill_id = $1 and period = $2::date
       returning *
     )
     select ${PAYMENT_COLUMNS} from deleted`,
    [billId, period]
  )
  return rows[0] ? paymentToJSON(rows[0]) : null
}
