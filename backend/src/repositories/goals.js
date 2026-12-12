import { pool } from '../config/postgres.js'

const GOAL_COLUMNS = `id, user_id, name, target_cents, schedule_amount_cents, schedule_day, is_active, created_at, updated_at,
  to_char(target_date, 'YYYY-MM-DD') as target_date`

function goalToJSON(row) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    targetAmount: row.target_cents / 100,
    targetDate: row.target_date ?? undefined,
    scheduleAmount: row.schedule_amount_cents != null ? row.schedule_amount_cents / 100 : undefined,
    scheduleDay: row.schedule_day ?? undefined,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function contributionToJSON(row) {
  return {
    id: row.id,
    goalId: row.goal_id,
    amount: row.amount_cents / 100,
    note: row.note || undefined,
    contributedAt: row.contributed_at,
  }
}

export async function createGoal(userId, { name, targetAmount, targetDate, scheduleAmount, scheduleDay }) {
  const { rows } = await pool.query(
    `with inserted as (
       insert into public.goals (user_id, name, target_cents, target_date, schedule_amount_cents, schedule_day)
       values ($1, $2, $3, $4, $5, $6) returning *
     )
     select ${GOAL_COLUMNS} from inserted`,
    [userId, name, Math.round(targetAmount * 100), targetDate ?? null, scheduleAmount != null ? Math.round(scheduleAmount * 100) : null, scheduleDay ?? null]
  )
  return goalToJSON(rows[0])
}

export async function findGoalById(id) {
  const { rows } = await pool.query(`select ${GOAL_COLUMNS} from public.goals where id = $1`, [id])
  return rows[0] ? goalToJSON(rows[0]) : null
}

export async function listGoalsForUser(userId) {
  const { rows } = await pool.query(
    `select ${GOAL_COLUMNS} from public.goals where user_id = $1
     order by is_active desc, created_at desc`,
    [userId]
  )
  return rows.map(goalToJSON)
}

export async function updateGoal(id, data) {
  const { name, targetAmount, isActive } = data
  const targetDateProvided = Object.prototype.hasOwnProperty.call(data, 'targetDate')
  const scheduleAmountProvided = Object.prototype.hasOwnProperty.call(data, 'scheduleAmount')
  const scheduleDayProvided = Object.prototype.hasOwnProperty.call(data, 'scheduleDay')
  const { rows } = await pool.query(
    `with updated as (
       update public.goals
       set name = coalesce($1, name),
           target_cents = coalesce($2, target_cents),
           target_date = case when $3 then $4 else target_date end,
           schedule_amount_cents = case when $5 then $6 else schedule_amount_cents end,
           schedule_day = case when $7 then $8 else schedule_day end,
           is_active = coalesce($9, is_active),
           updated_at = now()
       where id = $10
       returning *
     )
     select ${GOAL_COLUMNS} from updated`,
    [
      name ?? null,
      targetAmount != null ? Math.round(targetAmount * 100) : null,
      targetDateProvided,
      data.targetDate ?? null,
      scheduleAmountProvided,
      data.scheduleAmount != null ? Math.round(data.scheduleAmount * 100) : null,
      scheduleDayProvided,
      data.scheduleDay ?? null,
      isActive ?? null,
      id,
    ]
  )
  return rows[0] ? goalToJSON(rows[0]) : null
}

export async function deleteGoal(id) {
  const { rowCount } = await pool.query('delete from public.goals where id = $1', [id])
  return rowCount > 0
}

export async function listContributionsForGoals(goalIds) {
  if (goalIds.length === 0) return []
  const { rows } = await pool.query(
    `select * from public.goal_contributions where goal_id = any($1::uuid[]) order by contributed_at desc`,
    [goalIds]
  )
  return rows.map(contributionToJSON)
}

export async function sumContributionsForGoals(goalIds) {
  if (goalIds.length === 0) return {}
  const { rows } = await pool.query(
    `select goal_id, sum(amount_cents)::bigint as total_cents
     from public.goal_contributions
     where goal_id = any($1::uuid[])
     group by goal_id`,
    [goalIds]
  )
  return Object.fromEntries(rows.map((row) => [row.goal_id, Number(row.total_cents)]))
}

export async function addContribution(goalId, amount, note, contributedAt = null) {
  const { rows } = await pool.query(
    `insert into public.goal_contributions (goal_id, amount_cents, note, contributed_at)
     values ($1, $2, $3, coalesce($4::timestamptz, now())) returning *`,
    [goalId, Math.round(amount * 100), note ?? null, contributedAt]
  )
  return contributionToJSON(rows[0])
}

export async function findContributionById(id) {
  const { rows } = await pool.query('select * from public.goal_contributions where id = $1', [id])
  return rows[0] ? contributionToJSON(rows[0]) : null
}

export async function deleteContribution(id) {
  const { rowCount } = await pool.query('delete from public.goal_contributions where id = $1', [id])
  return rowCount > 0
}
