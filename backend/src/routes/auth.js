import express from 'express'
import { findProfileById, profileToJSON } from '../repositories/profiles.js'
import { requireAuth, setAuthCookie, authCookieOptions, signTwoFactorChallenge, verifyTwoFactorChallenge, wantsBearerToken } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { registerSchema, loginSchema, googleLoginSchema, forgotPasswordSchema, resetPasswordSchema, verifyEmailSchema } from '../schemas/auth.js'
import { verifyTwoFactorSchema } from '../schemas/totp.js'
import { authRateLimiter, twoFactorRateLimiter } from '../middleware/rateLimit.js'
import { registerUser, authenticateUser, authenticateGoogleUser, verifyEmail, resendVerificationEmail, AuthError } from '../services/authService.js'
import { requestPasswordReset, resetPassword } from '../services/passwordResetService.js'
import { insertAuditEvent } from '../repositories/auditLog.js'
import { verifyTotpToken, decryptTotpSecret } from '../lib/totp.js'
import { consumeRecoveryCode } from '../repositories/totpRecoveryCodes.js'
import { respondOk, respondError } from '../lib/respond.js'
import { withUserDbContext } from '../config/postgres.js'
import { logger } from '../lib/logger.js'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'

const router = express.Router()

router.post('/register', authRateLimiter, validateBody(registerSchema), async (req, res, next) => {
  try {
    const user = await registerUser(req.body, req.requestId)
    const token = setAuthCookie(res, user.id, 0)
    await withUserDbContext(user.id, () => insertAuditEvent(user.id, 'auth.register'))
    return respondOk(req, res, wantsBearerToken(req) ? { user, token } : { user }, 201)
  } catch (err) {
    if (err instanceof AuthError) return respondError(req, res, err.status, err.message)
    next(err)
  }
})

async function finishLogin(req, res, profile) {
  if (profile.totp_enabled) {
    const challengeToken = signTwoFactorChallenge(profile.id)
    return respondOk(req, res, { requiresTwoFactor: true, challengeToken })
  }
  const token = setAuthCookie(res, profile.id, profile.token_version)
  const user = profileToJSON(profile)
  await withUserDbContext(profile.id, () => insertAuditEvent(profile.id, 'auth.login'))
  return respondOk(req, res, wantsBearerToken(req) ? { user, token } : { user })
}

router.post('/login', authRateLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    return await finishLogin(req, res, await authenticateUser(req.body))
  } catch (err) {
    if (err instanceof AuthError) return respondError(req, res, err.status, err.message)
    next(err)
  }
})

router.post('/google', authRateLimiter, validateBody(googleLoginSchema), async (req, res, next) => {
  try {
    return await finishLogin(req, res, await authenticateGoogleUser(req.body.credential, req.requestId))
  } catch (err) {
    if (err instanceof AuthError) return respondError(req, res, err.status, err.message)
    next(err)
  }
})

router.post('/login/2fa', twoFactorRateLimiter, validateBody(verifyTwoFactorSchema), async (req, res, next) => {
  try {
    const userId = verifyTwoFactorChallenge(req.body.challengeToken)
    if (!userId) return respondError(req, res, 401, 'Invalid or expired challenge')

    return await withUserDbContext(userId, async () => {
      const profile = await findProfileById(userId)
      if (!profile || !profile.totp_enabled) return respondError(req, res, 401, 'Invalid or expired challenge')

      const totpOk = await verifyTotpToken(decryptTotpSecret(profile.totp_secret), req.body.code)
      const ok = totpOk || (await consumeRecoveryCode(userId, req.body.code))
      if (!ok) return respondError(req, res, 401, 'Invalid code')

      const token = setAuthCookie(res, profile.id, profile.token_version)
      const user = profileToJSON(profile)
      await insertAuditEvent(profile.id, 'auth.login')
      return respondOk(req, res, wantsBearerToken(req) ? { user, token } : { user })
    })
  } catch (err) {
    next(err)
  }
})

router.post('/logout', async (req, res) => {
  res.clearCookie('token', authCookieOptions)
  respondOk(req, res, { ok: true })
})

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const profile = await findProfileById(req.user.id)
    if (!profile) return respondError(req, res, 401, 'Unauthorized')
    return respondOk(req, res, { user: profileToJSON(profile) })
  } catch (err) {
    next(err)
  }
})

router.post('/forgot-password', authRateLimiter, validateBody(forgotPasswordSchema), async (req, res, next) => {
  try {
    await requestPasswordReset(req.body.email)
    respondOk(req, res, { message: 'If an account exists for that email, a reset link has been sent.' })
  } catch (err) {
    next(err)
  }
})

router.post('/reset-password', authRateLimiter, validateBody(resetPasswordSchema), async (req, res, next) => {
  try {
    await resetPassword(req.body.token, req.body.newPassword)
    respondOk(req, res, { ok: true })
  } catch (err) {
    if (err instanceof AuthError) return respondError(req, res, err.status, err.message)
    next(err)
  }
})

router.post('/verify-email', authRateLimiter, validateBody(verifyEmailSchema), async (req, res, next) => {
  try {
    await verifyEmail(req.body.token)
    respondOk(req, res, { ok: true })
  } catch (err) {
    if (err instanceof AuthError) return respondError(req, res, err.status, err.message)
    next(err)
  }
})

router.post('/resend-verification', requireAuth, authRateLimiter, async (req, res, next) => {
  try {
    await resendVerificationEmail(req.user.id)
    respondOk(req, res, { ok: true })
  } catch (err) {
    if (err instanceof AuthError) return respondError(req, res, err.status, err.message)
    next(err)
  }
})

export default router
