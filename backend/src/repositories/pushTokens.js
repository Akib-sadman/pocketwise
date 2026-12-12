import { pool } from '../config/postgres.js'

function toJSON(row) {
  return {
    id: row.id,
    userId: row.user_id,
    token: row.token,
    platform: row.platform,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// A token already held by another account (a shared or re-signed-in phone) moves to the caller. The database function
// does that, because the caller cannot see the other account's row.
export async function registerToken(userId, token, platform) {
  const { rows } = await pool.query('select * from private.claim_push_token($1, $2)', [token, platform])
  return toJSON(rows[0])
}

export async function listTokensForUser(userId) {
  const { rows } = await pool.query('select * from public.device_push_tokens where user_id = $1', [userId])
  return rows.map(toJSON)
}

export async function removeToken(userId, token) {
  const { rowCount } = await pool.query('delete from public.device_push_tokens where user_id = $1 and token = $2', [userId, token])
  return rowCount > 0
}

export async function removeTokenByValue(token) {
  await pool.query('delete from public.device_push_tokens where token = $1', [token])
}
