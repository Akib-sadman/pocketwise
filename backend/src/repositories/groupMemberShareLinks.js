import crypto from 'crypto'
import { pool, systemPool } from '../config/postgres.js'

const TOKEN_BYTES = 32
const TTL_DAYS = Number(process.env.SPLITLY_SHARE_LINK_TTL_DAYS) || 30

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex')
}

function toJSON(row) {
  return {
    id: row.id,
    groupId: row.group_id,
    groupMemberId: row.group_member_id,
    createdBy: row.created_by,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    lastViewedAt: row.last_viewed_at,
    createdAt: row.created_at,
  }
}

export async function createShareLink(groupId, groupMemberId, createdBy) {
  await pool.query(
    `update public.group_member_share_links set revoked_at = now()
     where group_member_id = $1 and revoked_at is null`,
    [groupMemberId]
  )
  const rawToken = crypto.randomBytes(TOKEN_BYTES).toString('hex')
  const expiresAt = new Date(Date.now() + TTL_DAYS * 24 * 60 * 60 * 1000)
  const { rows } = await pool.query(
    `insert into public.group_member_share_links (group_id, group_member_id, created_by, token_hash, expires_at)
     values ($1, $2, $3, $4, $5) returning *`,
    [groupId, groupMemberId, createdBy, hashToken(rawToken), expiresAt]
  )
  return { ...toJSON(rows[0]), rawToken }
}

export async function revokeShareLink(groupMemberId) {
  await pool.query(
    `update public.group_member_share_links set revoked_at = now()
     where group_member_id = $1 and revoked_at is null`,
    [groupMemberId]
  )
}

export async function resolveShareLink(rawToken) {
  const { rows } = await systemPool.query(
    'select * from public.group_member_share_links where token_hash = $1',
    [hashToken(rawToken)]
  )
  const row = rows[0]
  if (!row || row.revoked_at || new Date(row.expires_at) < new Date()) return null
  await systemPool.query('update public.group_member_share_links set last_viewed_at = now() where id = $1', [row.id])
  return toJSON(row)
}
