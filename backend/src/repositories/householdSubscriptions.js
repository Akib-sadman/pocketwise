import { pool } from '../config/postgres.js'

const SUBSCRIPTION_COLUMNS = `id, household_id, name, provider, category, amount_cents, billing_cycle,
  is_active, created_by, created_at, updated_at,
  to_char(next_billing_date, 'YYYY-MM-DD') as next_billing_date`

function subscriptionToJSON(row) {
  return {
    id: row.id,
    householdId: row.household_id,
    name: row.name,
    provider: row.provider || undefined,
    category: row.category,
    amount: row.amount_cents / 100,
    billingCycle: row.billing_cycle,
    nextBillingDate: row.next_billing_date,
    isActive: row.is_active,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const PAYMENT_COLUMNS = `id, subscription_id, paid_by, amount_cents, paid_at, to_char(period, 'YYYY-MM-DD') as period, to_char(previous_billing_date, 'YYYY-MM-DD') as previous_billing_date`

function paymentToJSON(row) {
  return {
    previousBillingDate: row.previous_billing_date ?? null,
    id: row.id,
    subscriptionId: row.subscription_id,
    paidBy: row.paid_by,
    amount: row.amount_cents / 100,
    period: row.period,
    paidAt: row.paid_at,
  }
}

export async function createSubscription(householdId, createdBy, { name, provider, category, amount, billingCycle, nextBillingDate }) {
  const { rows } = await pool.query(
    `with inserted as (
       insert into public.household_subscriptions
         (household_id, created_by, name, provider, category, amount_cents, billing_cycle, next_billing_date)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       returning *
     )
     select ${SUBSCRIPTION_COLUMNS} from inserted`,
    [householdId, createdBy, name, provider ?? null, category, Math.round(amount * 100), billingCycle, nextBillingDate]
  )
  return subscriptionToJSON(rows[0])
}

export async function findSubscriptionById(id) {
  const { rows } = await pool.query(`select ${SUBSCRIPTION_COLUMNS} from public.household_subscriptions where id = $1`, [id])
  return rows[0] ? subscriptionToJSON(rows[0]) : null
}

export async function listSubscriptionsForHousehold(householdId) {
  const { rows } = await pool.query(
    `select ${SUBSCRIPTION_COLUMNS} from public.household_subscriptions where household_id = $1
     order by is_active desc, next_billing_date asc`,
    [householdId]
  )
  return rows.map(subscriptionToJSON)
}

export async function updateSubscription(id, data) {
  const { name, provider, category, amount, billingCycle, isActive } = data
  const nextBillingDateProvided = Object.prototype.hasOwnProperty.call(data, 'nextBillingDate')
  const { rows } = await pool.query(
    `with updated as (
       update public.household_subscriptions
       set name = coalesce($1, name),
           provider = case when $2 then $3 else provider end,
           category = coalesce($4, category),
           amount_cents = coalesce($5, amount_cents),
           billing_cycle = coalesce($6, billing_cycle),
           next_billing_date = case when $7 then $8 else next_billing_date end,
           is_active = coalesce($9, is_active),
           updated_at = now()
       where id = $10
       returning *
     )
     select ${SUBSCRIPTION_COLUMNS} from updated`,
    [
      name ?? null,
      Object.prototype.hasOwnProperty.call(data, 'provider'),
      provider ?? null,
      category ?? null,
      amount != null ? Math.round(amount * 100) : null,
      billingCycle ?? null,
      nextBillingDateProvided,
      data.nextBillingDate ?? null,
      isActive ?? null,
      id,
    ]
  )
  return rows[0] ? subscriptionToJSON(rows[0]) : null
}

export async function deleteSubscription(id) {
  const { rowCount } = await pool.query('delete from public.household_subscriptions where id = $1', [id])
  return rowCount > 0
}

export async function listPaymentsForSubscriptions(subscriptionIds) {
  if (subscriptionIds.length === 0) return []
  const { rows } = await pool.query(
    `select ${PAYMENT_COLUMNS} from public.household_subscription_payments
     where subscription_id = any($1::uuid[]) order by period desc`,
    [subscriptionIds]
  )
  return rows.map(paymentToJSON)
}

export async function recordPayment(subscriptionId, paidBy, amount, period, truncateTo, previousBillingDate = null) {
  const { rows } = await pool.query(
    `with inserted as (
       insert into public.household_subscription_payments (subscription_id, paid_by, amount_cents, period, previous_billing_date)
       values ($1, $2, $3, date_trunc($4, $5::date), $6::date)
       on conflict (subscription_id, period) do nothing
       returning *
     )
     select ${PAYMENT_COLUMNS} from inserted`,
    [subscriptionId, paidBy, Math.round(amount * 100), truncateTo, period, previousBillingDate]
  )
  return rows[0] ? paymentToJSON(rows[0]) : null
}

export async function findPayment(subscriptionId, period, truncateTo) {
  const { rows } = await pool.query(
    `select ${PAYMENT_COLUMNS} from public.household_subscription_payments
     where subscription_id = $1 and period = date_trunc($2, $3::date)`,
    [subscriptionId, truncateTo, period]
  )
  return rows[0] ? paymentToJSON(rows[0]) : null
}

export async function deletePayment(subscriptionId, period, truncateTo) {
  const { rows } = await pool.query(
    `with deleted as (
       delete from public.household_subscription_payments
       where subscription_id = $1 and period = date_trunc($2, $3::date)
       returning *
     )
     select ${PAYMENT_COLUMNS} from deleted`,
    [subscriptionId, truncateTo, period]
  )
  return rows[0] ? paymentToJSON(rows[0]) : null
}
