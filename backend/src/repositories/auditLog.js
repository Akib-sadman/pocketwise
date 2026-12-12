import { pool } from '../config/postgres.js'
import { logger } from '../lib/logger.js'

function toJSON(row) {
  return {
    id: row.id,
    action: row.action,
    targetType: row.target_type || undefined,
    targetId: row.target_id || undefined,
    metadata: row.metadata,
    createdAt: row.created_at,
  }
}

export async function insertAuditEvent(actorUserId, action, { targetType = null, targetId = null, metadata = {} } = {}) {
  try {
    await pool.query(
      `insert into public.security_audit_log (actor_user_id, action, target_type, target_id, metadata)
       values ($1, $2, $3, $4, $5)`,
      [actorUserId, action, targetType, targetId, JSON.stringify(metadata)]
    )
  } catch (err) {
    logger.warn('audit_log_write_failed', { actorUserId, action, message: err.message })
  }
}

export async function listAuditEventsForUser(userId, { page = 1, limit = 50, action } = {}) {
  const offset = (page - 1) * limit
  const params = action ? [userId, action, limit, offset] : [userId, limit, offset]
  const { rows } = await pool.query(
    action
      ? `select * from public.security_audit_log where actor_user_id = $1 and action = $2 order by created_at desc limit $3 offset $4`
      : `select * from public.security_audit_log where actor_user_id = $1 order by created_at desc limit $2 offset $3`,
    params
  )
  return rows.map(toJSON)
}
