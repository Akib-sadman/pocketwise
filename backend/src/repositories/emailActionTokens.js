import crypto from 'crypto'
import { systemPool } from '../config/postgres.js'

const TOKEN_BYTES = 32 

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex')
}

export async function createEmailActionToken(userId, purpose, ttlMinutes) {
  const rawToken = crypto.randomBytes(TOKEN_BYTES).toString('hex')
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000)
  await systemPool.query(
    'insert into public.email_action_tokens (user_id, purpose, token_hash, expires_at) values ($1, $2, $3, $4)',
    [userId, purpose, hashToken(rawToken), expiresAt]
  )
  return rawToken
}

// One statement checks and spends the token, so two requests carrying the same link cannot both get through.
export async function consumeEmailActionToken(rawToken, purpose) {
  const { rows } = await systemPool.query(
    `update public.email_action_tokens set used_at = now()
     where token_hash = $1 and purpose = $2 and used_at is null and expires_at >= now()
     returning user_id`,
    [hashToken(rawToken), purpose]
  )
  return rows[0] ? { userId: rows[0].user_id } : null
}
