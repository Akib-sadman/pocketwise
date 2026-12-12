import bcrypt from 'bcryptjs'
import { randomBytes } from 'crypto'
import { verifyGoogleIdToken } from '../lib/googleIdToken.js'
import { createProfile, disableTotp, findProfileByEmail, findProfileById, markEmailVerified, profileToJSON, updatePasswordHash } from '../repositories/profiles.js'
import { deleteAllRecoveryCodes } from '../repositories/totpRecoveryCodes.js'
import { notifyUser } from './notificationService.js'
import { listPendingInvitationsForEmail, findHouseholdById } from '../repositories/households.js'
import { createEmailActionToken, consumeEmailActionToken } from '../repositories/emailActionTokens.js'
import { sendEmail } from '../lib/emailClient.js'
import { insertAuditEvent } from '../repositories/auditLog.js'
import { env } from '../config/env.js'
import { logger } from '../lib/logger.js'
import { withUserDbContext } from '../config/postgres.js'

const VERIFICATION_TOKEN_TTL_MINUTES = 60 * 24 

export class AuthError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

export async function registerUser({ email, password, name }, requestId, { verified = false } = {}) {
  const existing = await findProfileByEmail(email)
  if (existing) {
    throw new AuthError('Unable to register with the provided details', 400)
  }
  const passwordHash = await bcrypt.hash(password, 10)
  const profile = await createProfile({ email, passwordHash, name })

  withUserDbContext(profile.id, () =>
    notifyUser(profile.id, {
      title: 'Welcome to Pocketwise 🎉',
      message: 'Your account is ready. Add your first expense or set budgets to get started.',
      type: 'achievement',
      iconColor: 'text-primary',
      link: '/',
    })
  ).catch((err) =>
    logger.warn('welcome_notification_failed', { requestId, userId: profile.id, message: err.message, stack: err.stack })
  )

  withUserDbContext(profile.id, () => notifyOfPendingHouseholdInvitations(profile.id, email, requestId)).catch((err) =>
    logger.warn('invitation_notification_failed', { requestId, userId: profile.id, message: err.message, stack: err.stack })
  )

  if (verified) {
    await withUserDbContext(profile.id, () => markEmailVerified(profile.id))
  } else {
    sendVerificationEmail(profile.id, profile.email).catch((err) =>
      logger.warn('verification_email_failed', { requestId, userId: profile.id, message: err.message, stack: err.stack })
    )
  }

  return profileToJSON(profile)
}

async function sendVerificationEmail(userId, email) {
  const rawToken = await createEmailActionToken(userId, 'email_verification', VERIFICATION_TOKEN_TTL_MINUTES)
  const verifyUrl = `${env.APP_URL}/verify-email?token=${rawToken}`
  const sent = await sendEmail({
    to: email,
    subject: 'Verify your email - Pocketwise',
    text: `Welcome to Pocketwise! Verify your email address here (link expires in 24 hours):\n\n${verifyUrl}`,
  })
  if (!sent) logger.error('verification_email_send_failed', { userId })
}

export async function resendVerificationEmail(userId) {
  const profile = await findProfileById(userId)
  if (!profile) throw new AuthError('User not found', 404)
  if (profile.email_verified) throw new AuthError('Email is already verified', 400)
  await sendVerificationEmail(userId, profile.email)
}

export async function verifyEmail(rawToken) {
  const consumed = await consumeEmailActionToken(rawToken, 'email_verification')
  if (!consumed) throw new AuthError('This verification link is invalid or has expired', 400)
  await withUserDbContext(consumed.userId, async () => {
    await markEmailVerified(consumed.userId)
    await insertAuditEvent(consumed.userId, 'auth.email_verified')
  })
}

async function notifyOfPendingHouseholdInvitations(userId, email) {
  const invitations = await listPendingInvitationsForEmail(email)
  for (const invitation of invitations) {
    const household = await findHouseholdById(invitation.householdId)
    await notifyUser(userId, {
      title: 'Household invitation',
      message: `You've been invited to join "${household?.name}" as ${invitation.role.replace('_', ' ')}`,
      type: 'info',
      iconColor: 'text-primary',
      category: 'family',
      link: '/family-dashboard',
    })
  }
}

export async function authenticateUser({ email, password }) {
  const profile = await findProfileByEmail(email)
  if (!profile) throw new AuthError('Invalid credentials', 401)
  const ok = await bcrypt.compare(password, profile.password_hash)
  if (!ok) throw new AuthError('Invalid credentials', 401)
  return profile
}


export async function authenticateGoogleUser(credential, requestId) {
  if (!env.GOOGLE_CLIENT_ID) throw new AuthError('Google sign-in is not configured', 503)
  const google = await verifyGoogleIdToken(credential)
  if (!google) throw new AuthError('Google sign-in failed', 401)

  const existing = await findProfileByEmail(google.email)
  if (existing) {
    if (existing.email_verified) return existing
    // Nobody proved this address belongs to the registrant, so Google (which did) takes the account over:
    // the registrant's password, sessions and any 2FA they enrolled stop working.
    await withUserDbContext(existing.id, async () => {
      await updatePasswordHash(existing.id, await bcrypt.hash(randomBytes(32).toString('hex'), 10))
      await disableTotp(existing.id)
      await deleteAllRecoveryCodes(existing.id)
      await markEmailVerified(existing.id)
    })
    return findProfileByEmail(google.email)
  }
  // Google-only accounts get a random password nobody knows; "Forgot password" can set a real one later.
  await registerUser({ email: google.email, password: randomBytes(32).toString('hex'), name: google.name }, requestId, { verified: true })
  return findProfileByEmail(google.email)
}
