import { pool } from '../config/postgres.js'

function toJSON(row) {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    severity: row.severity,
    subjectId: row.subject_id,
    title: row.title,
    summary: row.summary,
    evidence: row.evidence,
    aiExplanation: row.ai_explanation || undefined,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    resolvedAt: row.resolved_at || undefined,
  }
}

// The unique index only covers open alerts, so without this a dismissed alert came straight back on the next run.
const DISMISSED_COOLDOWN = "interval '7 days'"

export async function createAlertIfNew(userId, { type, severity, subjectId, dedupeKey, title, summary, evidence }) {
  const recentlyDismissed = await pool.query(
    `select 1 from public.proactive_alerts
     where user_id = $1 and dedupe_key = $2 and status = 'dismissed' and resolved_at > now() - ${DISMISSED_COOLDOWN} limit 1`,
    [userId, dedupeKey]
  )
  if (recentlyDismissed.rowCount > 0) return null
  const { rows } = await pool.query(
    `insert into public.proactive_alerts (user_id, type, severity, subject_id, dedupe_key, title, summary, evidence)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (user_id, dedupe_key) where status = 'open' do nothing
     returning *`,
    [userId, type, severity, subjectId, dedupeKey, title, summary, JSON.stringify(evidence)]
  )
  return rows[0] ? toJSON(rows[0]) : null
}

export async function setAlertExplanation(id, aiExplanation) {
  const { rows } = await pool.query(
    `update public.proactive_alerts set ai_explanation = $1, updated_at = now() where id = $2 returning *`,
    [aiExplanation, id]
  )
  return rows[0] ? toJSON(rows[0]) : null
}

// Dismissed and resolved alerts pile up over the years, so a list is the newest few hundred.
export const ALERT_LIST_LIMIT = 500

export async function listAlertsForUser(userId, { status } = {}) {
  const { rows } = status
    ? await pool.query(
        'select * from public.proactive_alerts where user_id = $1 and status = $2 order by created_at desc limit $3',
        [userId, status, ALERT_LIST_LIMIT]
      )
    : await pool.query('select * from public.proactive_alerts where user_id = $1 order by created_at desc limit $2', [
        userId,
        ALERT_LIST_LIMIT,
      ])
  return rows.map(toJSON)
}

export async function dismissAlert(id, userId) {
  const { rows } = await pool.query(
    `update public.proactive_alerts
     set status = 'dismissed', resolved_at = now(), updated_at = now()
     where id = $1 and user_id = $2 and status = 'open'
     returning *`,
    [id, userId]
  )
  return rows[0] ? toJSON(rows[0]) : null
}

export async function resolveStaleAlerts(userId, activeDedupeKeys) {
  const { rows } = await pool.query(
    `update public.proactive_alerts
     set status = 'resolved', resolved_at = now(), updated_at = now()
     where user_id = $1 and status = 'open' and not (dedupe_key = any($2::text[]))
     returning id`,
    [userId, activeDedupeKeys]
  )
  return rows.length
}
