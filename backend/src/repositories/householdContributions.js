import { pool } from '../config/postgres.js'

function targetToJSON(row) {
  return {
    userId: row.user_id,
    amount: row.amount_cents / 100,
    updatedAt: row.updated_at,
  }
}

const CONTRIBUTION_COLUMNS = `id, household_id, user_id, amount_cents, recorded_by, note, created_at,
  to_char(period, 'YYYY-MM-DD') as period`

function contributionToJSON(row) {
  return {
    id: row.id,
    householdId: row.household_id,
    userId: row.user_id,
    amount: row.amount_cents / 100,
    period: row.period,
    recordedBy: row.recorded_by,
    note: row.note || undefined,
    createdAt: row.created_at,
  }
}

export async function listTargetsForHousehold(householdId) {
  const { rows } = await pool.query(
    'select user_id, amount_cents, updated_at from public.household_contribution_targets where household_id = $1',
    [householdId]
  )
  return rows.map(targetToJSON)
}

export async function setTarget(householdId, userId, amount) {
  const { rows } = await pool.query(
    `insert into public.household_contribution_targets (household_id, user_id, amount_cents)
     values ($1, $2, $3)
     on conflict (household_id, user_id)
     do update set amount_cents = excluded.amount_cents, updated_at = now()
     returning user_id, amount_cents, updated_at`,
    [householdId, userId, Math.round(amount * 100)]
  )
  return targetToJSON(rows[0])
}

export async function listContributionsForPeriod(householdId, period) {
  const { rows } = await pool.query(
    `select ${CONTRIBUTION_COLUMNS} from public.household_contributions
     where household_id = $1 and period = date_trunc('month', $2::date)
     order by created_at desc`,
    [householdId, period]
  )
  return rows.map(contributionToJSON)
}

export async function listRecentContributionsForHousehold(householdId, limit = 20) {
  const { rows } = await pool.query(
    `select ${CONTRIBUTION_COLUMNS} from public.household_contributions
     where household_id = $1
     order by created_at desc
     limit $2`,
    [householdId, limit]
  )
  return rows.map(contributionToJSON)
}

export async function sumContributionsByUserForPeriod(householdId, period) {
  const { rows } = await pool.query(
    `select user_id, sum(amount_cents)::bigint as total_cents
     from public.household_contributions
     where household_id = $1 and period = date_trunc('month', $2::date)
     group by user_id`,
    [householdId, period]
  )
  return Object.fromEntries(rows.map((row) => [row.user_id, Number(row.total_cents)]))
}

export async function recordContribution(householdId, userId, recordedBy, amount, period, note) {
  const { rows } = await pool.query(
    `with inserted as (
       insert into public.household_contributions (household_id, user_id, recorded_by, amount_cents, period, note)
       values ($1, $2, $3, $4, date_trunc('month', $5::date), $6)
       returning *
     )
     select ${CONTRIBUTION_COLUMNS} from inserted`,
    [householdId, userId, recordedBy, Math.round(amount * 100), period, note ?? null]
  )
  return contributionToJSON(rows[0])
}

export async function findContributionById(id) {
  const { rows } = await pool.query(`select ${CONTRIBUTION_COLUMNS} from public.household_contributions where id = $1`, [id])
  return rows[0] ? contributionToJSON(rows[0]) : null
}

export async function deleteContribution(id) {
  const { rowCount } = await pool.query('delete from public.household_contributions where id = $1', [id])
  return rowCount > 0
}
