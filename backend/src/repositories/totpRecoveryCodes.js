import { pool } from '../config/postgres.js'
import bcrypt from 'bcryptjs'

export async function replaceRecoveryCodes(userId, plainCodes) {
  const client = await pool.connect()
  try {
    await client.query('begin')
    await client.query('delete from public.totp_recovery_codes where user_id = $1', [userId])
    for (const code of plainCodes) {
      const hash = await bcrypt.hash(code, 10)
      await client.query('insert into public.totp_recovery_codes (user_id, code_hash) values ($1, $2)', [userId, hash])
    }
    await client.query('commit')
  } catch (err) {
    await client.query('rollback')
    throw err
  } finally {
    client.release()
  }
}

export async function consumeRecoveryCode(userId, plainCode) {
  const { rows } = await pool.query(
    'select id, code_hash from public.totp_recovery_codes where user_id = $1 and used_at is null',
    [userId]
  )
  for (const row of rows) {
    if (await bcrypt.compare(plainCode, row.code_hash)) {
      // Only the request that flips used_at wins, so one code cannot be spent twice by parallel logins.
      const { rowCount } = await pool.query(
        'update public.totp_recovery_codes set used_at = now() where id = $1 and used_at is null',
        [row.id]
      )
      if (rowCount > 0) return true
    }
  }
  return false
}

export async function deleteAllRecoveryCodes(userId) {
  await pool.query('delete from public.totp_recovery_codes where user_id = $1', [userId])
}
