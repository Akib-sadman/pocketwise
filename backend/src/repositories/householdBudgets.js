import { pool } from '../config/postgres.js'
import { KNOWN_BUDGET_CATEGORIES } from '../schemas/budget.js'

const ZERO_BUDGETS = Object.fromEntries(KNOWN_BUDGET_CATEGORIES.map((c) => [c, 0]))

export async function getHouseholdBudgets(householdId) {
  const { rows } = await pool.query(
    'select category, monthly_limit_cents from public.household_budgets where household_id = $1',
    [householdId]
  )
  const budgets = { ...ZERO_BUDGETS }
  for (const row of rows) budgets[row.category] = row.monthly_limit_cents / 100
  return budgets
}

export async function upsertHouseholdBudgets(householdId, partial) {
  const entries = Object.entries(partial)
  if (entries.length > 0) {
    const client = await pool.connect()
    try {
      await client.query('begin')
      for (const [category, amount] of entries) {
        await client.query(
          `insert into public.household_budgets (household_id, category, monthly_limit_cents)
           values ($1, $2, $3)
           on conflict (household_id, category)
           do update set monthly_limit_cents = excluded.monthly_limit_cents, updated_at = now()`,
          [householdId, category, Math.round(amount * 100)]
        )
      }
      await client.query('commit')
    } catch (err) {
      await client.query('rollback')
      throw err
    } finally {
      client.release()
    }
  }
  return getHouseholdBudgets(householdId)
}

export function computeTotal(budgets) {
  return Object.values(budgets).reduce((sum, v) => sum + Math.round((typeof v === 'number' ? v : 0) * 100), 0) / 100
}
