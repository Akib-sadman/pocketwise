import { pool } from '../config/postgres.js'
import { KNOWN_BUDGET_CATEGORIES } from '../schemas/budget.js'

const ZERO_BUDGETS = Object.fromEntries(KNOWN_BUDGET_CATEGORIES.map((c) => [c, 0]))
const DEFAULT_ALERT_THRESHOLD_PCT = 80

export async function getBudgets(userId) {
  const { rows } = await pool.query('select category, monthly_limit_cents from public.budgets where user_id = $1', [
    userId,
  ])
  const budgets = { ...ZERO_BUDGETS }
  for (const row of rows) budgets[row.category] = row.monthly_limit_cents / 100
  return budgets
}

export async function getBudgetRows(userId) {
  const { rows } = await pool.query(
    'select category, monthly_limit_cents, alert_threshold_pct, rollover_enabled from public.budgets where user_id = $1',
    [userId]
  )
  const byCategory = new Map(rows.map((r) => [r.category, r]))
  return KNOWN_BUDGET_CATEGORIES.map((category) => {
    const row = byCategory.get(category)
    return {
      category,
      monthlyLimitCents: row ? Number(row.monthly_limit_cents) : 0,
      alertThresholdPct: row ? row.alert_threshold_pct : DEFAULT_ALERT_THRESHOLD_PCT,
      rolloverEnabled: row ? row.rollover_enabled : false,
    }
  })
}

export async function updateBudgetSettings(userId, category, { alertThresholdPct, rolloverEnabled }) {
  await pool.query(
    `insert into public.budgets (user_id, category, alert_threshold_pct, rollover_enabled)
     values ($1, $2, coalesce($3, ${DEFAULT_ALERT_THRESHOLD_PCT}), coalesce($4, false))
     on conflict (user_id, category)
     do update set
       alert_threshold_pct = coalesce($3, public.budgets.alert_threshold_pct),
       rollover_enabled = coalesce($4, public.budgets.rollover_enabled),
       updated_at = now()`,
    [userId, category, alertThresholdPct ?? null, rolloverEnabled ?? null]
  )
  const rows = await getBudgetRows(userId)
  return rows.find((r) => r.category === category)
}

export async function upsertBudgets(userId, partial) {
  const entries = Object.entries(partial)
  if (entries.length > 0) {
    const client = await pool.connect()
    try {
      await client.query('begin')
      const params = [userId]
      const tuples = entries.map(([category, amount]) => {
        params.push(category, Math.round(amount * 100))
        return `($1, $${params.length - 1}, $${params.length})`
      })
      await client.query(
        `insert into public.budgets (user_id, category, monthly_limit_cents)
         values ${tuples.join(', ')}
         on conflict (user_id, category)
         do update set monthly_limit_cents = excluded.monthly_limit_cents, updated_at = now()`,
        params
      )
      await client.query('commit')
    } catch (err) {
      await client.query('rollback')
      throw err
    } finally {
      client.release()
    }
  }
  return getBudgets(userId)
}

export function computeTotal(budgets) {
  return Object.values(budgets).reduce((sum, v) => sum + Math.round((typeof v === 'number' ? v : 0) * 100), 0) / 100
}

export async function getMonthlyBudget(userId) {
  const { rows } = await pool.query('select monthly_budget_cents from public.profiles where id = $1', [userId])
  const cents = rows[0]?.monthly_budget_cents
  return cents == null ? null : Number(cents) / 100
}

export async function setMonthlyBudget(userId, amount) {
  await pool.query('update public.profiles set monthly_budget_cents = $2 where id = $1', [
    userId,
    amount == null ? null : Math.round(amount * 100),
  ])
  return getMonthlyBudget(userId)
}
