import { pool } from '../config/postgres.js'

function toJSON(row) {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    message: row.message,
    type: row.type,
    iconColor: row.icon_color || undefined,
    link: row.link || undefined,
    isRead: row.is_read,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const NOTIFICATIONS_SAFETY_CAP = 200
export async function listNotifications(userId) {
  const { rows } = await pool.query(
    'select * from public.notifications where user_id = $1 order by created_at desc limit $2',
    [userId, NOTIFICATIONS_SAFETY_CAP]
  )
  return rows.map(toJSON)
}

export async function createNotification(userId, { title, message, type, iconColor, link }) {
  const { rows } = await pool.query(
    `insert into public.notifications (user_id, title, message, type, icon_color, link)
     values ($1, $2, $3, coalesce($4, 'info'), $5, $6)
     returning *`,
    [userId, title, message, type, iconColor || null, link || null]
  )
  return toJSON(rows[0])
}

export async function markNotificationRead(id, userId) {
  const { rows } = await pool.query(
    'update public.notifications set is_read = true, updated_at = now() where id = $1 and user_id = $2 returning *',
    [id, userId]
  )
  return rows[0] ? toJSON(rows[0]) : null
}

export async function markAllNotificationsRead(userId) {
  await pool.query(
    'update public.notifications set is_read = true, updated_at = now() where user_id = $1 and is_read = false',
    [userId]
  )
}

export async function deleteNotification(id, userId) {
  const { rowCount } = await pool.query('delete from public.notifications where id = $1 and user_id = $2', [
    id,
    userId,
  ])
  return rowCount > 0
}

export async function deleteAllNotifications(userId) {
  await pool.query('delete from public.notifications where user_id = $1', [userId])
}
