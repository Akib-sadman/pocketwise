import { pool } from '../config/postgres.js'

const GOAL_COLUMNS = `id, household_id, name, target_cents, is_active, created_by, created_at, updated_at,
  to_char(target_date, 'YYYY-MM-DD') as target_date`

function goalToJSON(row) {
  return {
    id: row.id,
    householdId: row.household_id,
    name: row.name,
    targetAmount: row.target_cents / 100,
    targetDate: row.target_date,
    isActive: row.is_active,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function contributionToJSON(row) {
  return {
    id: row.id,
    goalId: row.goal_id,
    contributedBy: row.contributed_by,
    amount: row.amount_cents / 100,
    note: row.note || undefined,
    contributedAt: row.contributed_at,
  }
}

export async function createGoal(householdId, createdBy, { name, targetAmount, targetDate }) {
  const { rows } = await pool.query(
    `with inserted as (
       insert into public.household_goals (household_id, created_by, name, target_cents, target_date)
       values ($1, $2, $3, $4, $5) returning *
     )
     select ${GOAL_COLUMNS} from inserted`,
    [householdId, createdBy, name, Math.round(targetAmount * 100), targetDate ?? null]
  )
  return goalToJSON(rows[0])
}

export async function findGoalById(id) {
  const { rows } = await pool.query(`select ${GOAL_COLUMNS} from public.household_goals where id = $1`, [id])
  return rows[0] ? goalToJSON(rows[0]) : null
}

export async function listGoalsForHousehold(householdId) {
  const { rows } = await pool.query(
    `select ${GOAL_COLUMNS} from public.household_goals where household_id = $1
     order by is_active desc, created_at desc`,
    [householdId]
  )
  return rows.map(goalToJSON)
}

export async function updateGoal(id, data) {
  const { name, targetAmount, isActive } = data
  const targetDateProvided = Object.prototype.hasOwnProperty.call(data, 'targetDate')
  const { rows } = await pool.query(
    `with updated as (
       update public.household_goals
       set name = coalesce($1, name),
           target_cents = coalesce($2, target_cents),
           target_date = case when $3 then $4 else target_date end,
           is_active = coalesce($5, is_active),
           updated_at = now()
       where id = $6
       returning *
     )
     select ${GOAL_COLUMNS} from updated`,
    [name ?? null, targetAmount != null ? Math.round(targetAmount * 100) : null, targetDateProvided, data.targetDate ?? null, isActive ?? null, id]
  )
  return rows[0] ? goalToJSON(rows[0]) : null
}

export async function deleteGoal(id) {
  const { rowCount } = await pool.query('delete from public.household_goals where id = $1', [id])
  return rowCount > 0
}

export async function listContributionsForGoals(goalIds) {
  if (goalIds.length === 0) return []
  const { rows } = await pool.query(
    `select * from public.household_goal_contributions where goal_id = any($1::uuid[]) order by contributed_at desc`,
    [goalIds]
  )
  return rows.map(contributionToJSON)
}

export async function sumContributionsForGoals(goalIds) {
  if (goalIds.length === 0) return {}
  const { rows } = await pool.query(
    `select goal_id, sum(amount_cents)::bigint as total_cents
     from public.household_goal_contributions
     where goal_id = any($1::uuid[])
     group by goal_id`,
    [goalIds]
  )
  return Object.fromEntries(rows.map((row) => [row.goal_id, Number(row.total_cents)]))
}

export async function addContribution(goalId, contributedBy, amount, note) {
  const { rows } = await pool.query(
    `insert into public.household_goal_contributions (goal_id, contributed_by, amount_cents, note)
     values ($1, $2, $3, $4) returning *`,
    [goalId, contributedBy, Math.round(amount * 100), note ?? null]
  )
  return contributionToJSON(rows[0])
}

export async function findContributionById(id) {
  const { rows } = await pool.query('select * from public.household_goal_contributions where id = $1', [id])
  return rows[0] ? contributionToJSON(rows[0]) : null
}

export async function deleteContribution(id) {
  const { rowCount } = await pool.query('delete from public.household_goal_contributions where id = $1', [id])
  return rowCount > 0
}
