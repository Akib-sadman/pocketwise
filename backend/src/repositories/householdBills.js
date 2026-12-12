import { pool } from '../config/postgres.js'

function billToJSON(row) {
  return {
    id: row.id,
    householdId: row.household_id,
    name: row.name,
    category: row.category,
    amount: row.amount_cents / 100,
    dueDay: row.due_day,
    isActive: row.is_active,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function paymentToJSON(row) {
  return {
    id: row.id,
    billId: row.bill_id,
    period: row.period,
    paidBy: row.paid_by,
    amount: row.amount_cents / 100,
    paidAt: row.paid_at,
  }
}

export async function createBill(householdId, createdBy, { name, category, amount, dueDay }) {
  const { rows } = await pool.query(
    `insert into public.household_bills (household_id, created_by, name, category, amount_cents, due_day)
     values ($1, $2, $3, $4, $5, $6) returning *`,
    [householdId, createdBy, name, category, Math.round(amount * 100), dueDay]
  )
  return billToJSON(rows[0])
}

export async function findBillById(id) {
  const { rows } = await pool.query('select * from public.household_bills where id = $1', [id])
  return rows[0] ? billToJSON(rows[0]) : null
}

export async function listBillsForHousehold(householdId) {
  const { rows } = await pool.query(
    `select * from public.household_bills where household_id = $1
     order by is_active desc, name asc`,
    [householdId]
  )
  return rows.map(billToJSON)
}

export async function updateBill(id, { name, category, amount, dueDay, isActive }) {
  const { rows } = await pool.query(
    `update public.household_bills
     set name = coalesce($1, name),
         category = coalesce($2, category),
         amount_cents = coalesce($3, amount_cents),
         due_day = coalesce($4, due_day),
         is_active = coalesce($5, is_active),
         updated_at = now()
     where id = $6
     returning *`,
    [name ?? null, category ?? null, amount != null ? Math.round(amount * 100) : null, dueDay ?? null, isActive ?? null, id]
  )
  return rows[0] ? billToJSON(rows[0]) : null
}

export async function deleteBill(id) {
  const { rowCount } = await pool.query('delete from public.household_bills where id = $1', [id])
  return rowCount > 0
}

const PAYMENT_COLUMNS = `id, bill_id, paid_by, amount_cents, paid_at, to_char(period, 'YYYY-MM-DD') as period`

export async function listPaymentsForBills(billIds) {
  if (billIds.length === 0) return []
  const { rows } = await pool.query(
    `select ${PAYMENT_COLUMNS} from public.household_bill_payments
     where bill_id = any($1::uuid[]) order by period desc`,
    [billIds]
  )
  return rows.map(paymentToJSON)
}

export async function recordPayment(billId, paidBy, amount, period) {
  const { rows } = await pool.query(
    `with inserted as (
       insert into public.household_bill_payments (bill_id, paid_by, amount_cents, period)
       values ($1, $2, $3, date_trunc('month', $4::date))
       on conflict (bill_id, period) do nothing
       returning *
     )
     select ${PAYMENT_COLUMNS} from inserted`,
    [billId, paidBy, Math.round(amount * 100), period]
  )
  return rows[0] ? paymentToJSON(rows[0]) : null
}

export async function findPayment(billId, period) {
  const { rows } = await pool.query(
    `select ${PAYMENT_COLUMNS} from public.household_bill_payments
     where bill_id = $1 and period = date_trunc('month', $2::date)`,
    [billId, period]
  )
  return rows[0] ? paymentToJSON(rows[0]) : null
}

export async function deletePayment(billId, period) {
  const { rows } = await pool.query(
    `with deleted as (
       delete from public.household_bill_payments
       where bill_id = $1 and period = date_trunc('month', $2::date)
       returning *
     )
     select ${PAYMENT_COLUMNS} from deleted`,
    [billId, period]
  )
  return rows[0] ? paymentToJSON(rows[0]) : null
}
