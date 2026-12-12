import { pool, systemPool } from '../config/postgres.js'

function toJSON(row) {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatar: row.avatar_url || undefined,
    preferences: {
      currency: row.currency,
      theme: row.theme,
      notifications: row.notifications_enabled,
      language: row.language,
      notificationChannels: {
        financial: row.notify_financial,
        family: row.notify_family,
      },
      exchangeRatePreference: row.exchange_rate_preference,
    },
    twoFactorEnabled: row.totp_enabled ?? false,
    emailVerified: row.email_verified ?? false,
    onboarding: {
      answers: row.onboarding_answers ?? null,
      dashboardLayout: row.dashboard_layout ?? null,
      completedAt: row.onboarding_completed_at ?? null,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export async function createProfile({ email, passwordHash, name }) {
  const { rows } = await systemPool.query(
    `insert into public.profiles (email, password_hash, name)
     values ($1, $2, $3)
     returning *`,
    [email, passwordHash, name]
  )
  return rows[0]
}

export async function findProfileByEmail(email) {
  const { rows } = await systemPool.query('select * from public.profiles where email = $1', [email])
  return rows[0] || null
}

export async function findProfileById(id) {
  const { rows } = await pool.query('select * from public.profiles where id = $1', [id])
  return rows[0] || null
}

export async function listAllProfileIds() {
  const { rows } = await systemPool.query('select id from public.profiles')
  return rows.map((r) => r.id)
}

// One page of profile ids in id order, starting after `afterId` (null for the first page).
export async function listProfileIdsPage(afterId, limit) {
  const { rows } = await systemPool.query(
    'select id from public.profiles where ($1::uuid is null or id > $1::uuid) order by id limit $2',
    [afterId, limit]
  )
  return rows.map((r) => r.id)
}

const COLUMN_MAP = {
  name: 'name',
  avatarUrl: 'avatar_url',
  currency: 'currency',
  theme: 'theme',
  notificationsEnabled: 'notifications_enabled',
  language: 'language',
  notifyFinancial: 'notify_financial',
  notifyFamily: 'notify_family',
  exchangeRatePreference: 'exchange_rate_preference',
}

export async function updateProfile(id, updates) {
  const sets = []
  const values = []
  for (const [key, column] of Object.entries(COLUMN_MAP)) {
    if (updates[key] !== undefined) {
      values.push(updates[key])
      sets.push(`${column} = $${values.length}`)
    }
  }
  if (sets.length === 0) return findProfileById(id)

  sets.push('updated_at = now()')
  values.push(id)
  const { rows } = await pool.query(
    `update public.profiles set ${sets.join(', ')} where id = $${values.length} returning *`,
    values
  )
  return rows[0] || null
}

export async function saveOnboardingAnswers(id, answers) {
  const { rows } = await pool.query(
    `update public.profiles
     set onboarding_answers = coalesce(onboarding_answers, '{}'::jsonb) || $1::jsonb, updated_at = now()
     where id = $2
     returning *`,
    [JSON.stringify(answers), id]
  )
  return rows[0] || null
}

export async function completeOnboarding(id, { answers, dashboardLayout }) {
  const { rows } = await pool.query(
    `update public.profiles
     set onboarding_answers = coalesce(onboarding_answers, '{}'::jsonb) || $1::jsonb,
         dashboard_layout = $2,
         onboarding_completed_at = now(),
         updated_at = now()
     where id = $3
     returning *`,
    [JSON.stringify(answers ?? {}), dashboardLayout, id]
  )
  return rows[0] || null
}

export async function updatePasswordHash(id, passwordHash) {
  const { rows } = await pool.query(
    'update public.profiles set password_hash = $1, token_version = token_version + 1, updated_at = now() where id = $2 returning token_version',
    [passwordHash, id]
  )
  return rows[0]?.token_version
}

export async function markEmailVerified(id) {
  await pool.query('update public.profiles set email_verified = true, updated_at = now() where id = $1', [id])
}

export async function bumpTokenVersion(id) {
  const { rows } = await pool.query(
    'update public.profiles set token_version = token_version + 1, updated_at = now() where id = $1 returning token_version',
    [id]
  )
  return rows[0]?.token_version
}

export async function getTokenVersion(id) {
  const { rows } = await pool.query('select token_version from public.profiles where id = $1', [id])
  return rows[0]?.token_version ?? null
}

export async function getNotificationChannelPrefs(id) {
  const { rows } = await pool.query('select notifications_enabled, notify_financial, notify_family from public.profiles where id = $1', [id])
  if (!rows[0]) return { notificationsEnabled: true, financial: true, family: true }
  return { notificationsEnabled: rows[0].notifications_enabled, financial: rows[0].notify_financial, family: rows[0].notify_family }
}

export async function deleteProfile(id) {
  const { rowCount } = await pool.query('delete from public.profiles where id = $1', [id])
  return rowCount > 0
}

export async function setPendingTotpSecret(id, secret) {
  await pool.query('update public.profiles set totp_secret = $1, totp_enabled = false where id = $2', [secret, id])
}

export async function enableTotp(id) {
  await pool.query('update public.profiles set totp_enabled = true where id = $1', [id])
}

export async function disableTotp(id) {
  await pool.query('update public.profiles set totp_secret = null, totp_enabled = false where id = $1', [id])
}

export async function getTotpStatus(id) {
  const { rows } = await pool.query('select totp_secret, totp_enabled from public.profiles where id = $1', [id])
  return rows[0] || null
}

export const profileToJSON = toJSON
