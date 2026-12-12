import bcrypt from 'bcryptjs'
import { findProfileByEmail, updatePasswordHash } from '../repositories/profiles.js'
import { createEmailActionToken, consumeEmailActionToken } from '../repositories/emailActionTokens.js'
import { sendEmail } from '../lib/emailClient.js'
import { insertAuditEvent } from '../repositories/auditLog.js'
import { env } from '../config/env.js'
import { logger } from '../lib/logger.js'
import { AuthError } from './authService.js'
import { withUserDbContext } from '../config/postgres.js'

const RESET_TOKEN_TTL_MINUTES = 60

export async function requestPasswordReset(email) {
  const profile = await findProfileByEmail(email)
  if (!profile) return

  const rawToken = await createEmailActionToken(profile.id, 'password_reset', RESET_TOKEN_TTL_MINUTES)
  const resetUrl = `${env.APP_URL}/reset-password?token=${rawToken}`
  const sent = await sendEmail({
    to: profile.email,
    subject: 'Reset your Pocketwise password',
    text: `Someone requested a password reset for this account. If this was you, reset your password here (link expires in 1 hour):\n\n${resetUrl}\n\nIf you didn't request this, you can safely ignore this email - your password hasn't been changed.`,
  })
  if (!sent) {
    logger.error('password_reset_email_send_failed', { userId: profile.id })
  }
}

export async function resetPassword(rawToken, newPassword) {
  const consumed = await consumeEmailActionToken(rawToken, 'password_reset')
  if (!consumed) throw new AuthError('This reset link is invalid or has expired', 400)

  const passwordHash = await bcrypt.hash(newPassword, 10)
  await withUserDbContext(consumed.userId, async () => {
    await updatePasswordHash(consumed.userId, passwordHash)
    await insertAuditEvent(consumed.userId, 'auth.password_reset')
  })
}
