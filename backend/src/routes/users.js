import express from 'express'
import bcrypt from 'bcryptjs'
import {
  findProfileById,
  updateProfile,
  updatePasswordHash,
  bumpTokenVersion,
  deleteProfile,
  profileToJSON,
  setPendingTotpSecret,
  enableTotp,
  disableTotp,
  getTotpStatus,
  saveOnboardingAnswers,
  completeOnboarding,
} from '../repositories/profiles.js'
import { listStoragePaths } from '../repositories/receipts.js'
import { deleteReceiptImages } from '../lib/receiptStorage.js'
import { insertAuditEvent, listAuditEventsForUser } from '../repositories/auditLog.js'
import { replaceRecoveryCodes, deleteAllRecoveryCodes } from '../repositories/totpRecoveryCodes.js'
import { createTotpSecret, verifyTotpToken, totpQrCodeDataUrl, generateRecoveryCodes, encryptTotpSecret, decryptTotpSecret } from '../lib/totp.js'
import { requireAuth, setAuthCookie, authCookieOptions, wantsBearerToken } from '../middleware/auth.js'
import { validateBody, validateQuery } from '../middleware/validate.js'
import { changePasswordSchema } from '../schemas/auth.js'
import { updateUserSchema, saveOnboardingAnswersSchema, completeOnboardingSchema, deleteAccountSchema } from '../schemas/user.js'
import { auditLogQuerySchema } from '../schemas/auditLog.js'
import { totpCodeSchema, disableTotpSchema } from '../schemas/totp.js'
import { passwordChangeRateLimiter, twoFactorRateLimiter } from '../middleware/rateLimit.js'
import { respondOk, respondError } from '../lib/respond.js'
import { logger } from '../lib/logger.js'

const router = express.Router()

router.put('/:id', requireAuth, validateBody(updateUserSchema), async (req, res, next) => {
  try {
    const { id } = req.params
    if (req.user.id !== id) return respondError(req, res, 403, 'Forbidden')
    const { name, avatar, preferences } = req.body
    const updates = {}
    if (name !== undefined) updates.name = name
    if (avatar !== undefined) updates.avatarUrl = avatar
    if (preferences?.currency !== undefined) updates.currency = preferences.currency
    if (preferences?.theme !== undefined) updates.theme = preferences.theme
    if (preferences?.notifications !== undefined) updates.notificationsEnabled = preferences.notifications
    if (preferences?.language !== undefined) updates.language = preferences.language
    if (preferences?.notificationChannels?.financial !== undefined) updates.notifyFinancial = preferences.notificationChannels.financial
    if (preferences?.notificationChannels?.family !== undefined) updates.notifyFamily = preferences.notificationChannels.family
    if (preferences?.exchangeRatePreference !== undefined) updates.exchangeRatePreference = preferences.exchangeRatePreference

    const profile = await updateProfile(id, updates)
    if (!profile) return respondError(req, res, 404, 'User not found')
    return respondOk(req, res, { user: profileToJSON(profile) })
  } catch (err) {
    next(err)
  }
})

router.put('/:id/onboarding', requireAuth, validateBody(saveOnboardingAnswersSchema), async (req, res, next) => {
  try {
    const { id } = req.params
    if (req.user.id !== id) return respondError(req, res, 403, 'Forbidden')
    const profile = await saveOnboardingAnswers(id, req.body.answers)
    if (!profile) return respondError(req, res, 404, 'User not found')
    return respondOk(req, res, { user: profileToJSON(profile) })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/onboarding/complete', requireAuth, validateBody(completeOnboardingSchema), async (req, res, next) => {
  try {
    const { id } = req.params
    if (req.user.id !== id) return respondError(req, res, 403, 'Forbidden')
    const profile = await completeOnboarding(id, req.body)
    if (!profile) return respondError(req, res, 404, 'User not found')
    return respondOk(req, res, { user: profileToJSON(profile) })
  } catch (err) {
    next(err)
  }
})

router.put('/:id/password', requireAuth, passwordChangeRateLimiter, validateBody(changePasswordSchema), async (req, res, next) => {
  try {
    const { id } = req.params
    if (req.user.id !== id) return respondError(req, res, 403, 'Forbidden')
    const { currentPassword, newPassword } = req.body
    const profile = await findProfileById(id)
    if (!profile) return respondError(req, res, 404, 'User not found')
    const ok = await bcrypt.compare(currentPassword, profile.password_hash)
    if (!ok) return respondError(req, res, 401, 'Current password is incorrect')
    const newHash = await bcrypt.hash(newPassword, 10)
    const newVersion = await updatePasswordHash(id, newHash)
    const token = setAuthCookie(res, id, newVersion)
    await insertAuditEvent(id, 'auth.password_changed')
    return respondOk(req, res, { ok: true, ...(wantsBearerToken(req) ? { token } : {}) })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/sessions/revoke-others', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params
    if (req.user.id !== id) return respondError(req, res, 403, 'Forbidden')
    const newVersion = await bumpTokenVersion(id)
    const token = setAuthCookie(res, id, newVersion)
    await insertAuditEvent(id, 'auth.sessions_revoked')
    return respondOk(req, res, { ok: true, ...(wantsBearerToken(req) ? { token } : {}) })
  } catch (err) {
    next(err)
  }
})

router.delete('/:id', requireAuth, passwordChangeRateLimiter, validateBody(deleteAccountSchema), async (req, res, next) => {
  try {
    const { id } = req.params
    if (req.user.id !== id) return respondError(req, res, 403, 'Forbidden')
    const profile = await findProfileById(id)
    if (!profile) return respondError(req, res, 404, 'User not found')
    const passwordOk = await bcrypt.compare(req.body.password, profile.password_hash)
    if (!passwordOk) return respondError(req, res, 401, 'Password is incorrect')
    const storagePaths = await listStoragePaths(id)
    await insertAuditEvent(id, 'account.deleted')
    const deleted = await deleteProfile(id)
    if (!deleted) return respondError(req, res, 404, 'User not found')
    res.clearCookie('token', authCookieOptions)
    respondOk(req, res, { ok: true })
    deleteReceiptImages(storagePaths).catch((err) => {
      logger.warn('account_delete_receipt_images_failed', { userId: id, count: storagePaths.length, message: err.message })
    })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/2fa/setup', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params
    if (req.user.id !== id) return respondError(req, res, 403, 'Forbidden')
    const profile = await findProfileById(id)
    if (!profile) return respondError(req, res, 404, 'User not found')
    // Setup rewrites the secret and recovery codes without asking for a password or code, so it must not run
    // while 2FA is on - a stolen session could otherwise swap in its own authenticator.
    if ((await getTotpStatus(id))?.totp_enabled) return respondError(req, res, 400, '2FA is already enabled - disable it first')

    const secret = createTotpSecret()
    await setPendingTotpSecret(id, encryptTotpSecret(secret))
    const recoveryCodes = generateRecoveryCodes()
    await replaceRecoveryCodes(id, recoveryCodes)
    const qrCodeDataUrl = await totpQrCodeDataUrl(secret, profile.email)

    return respondOk(req, res, { secret, qrCodeDataUrl, recoveryCodes })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/2fa/enable', requireAuth, twoFactorRateLimiter, validateBody(totpCodeSchema), async (req, res, next) => {
  try {
    const { id } = req.params
    if (req.user.id !== id) return respondError(req, res, 403, 'Forbidden')
    const status = await getTotpStatus(id)
    if (!status?.totp_secret) return respondError(req, res, 400, 'Call /2fa/setup first')
    if (status.totp_enabled) return respondError(req, res, 400, '2FA is already enabled')
    const valid = await verifyTotpToken(decryptTotpSecret(status.totp_secret), req.body.code)
    if (!valid) return respondError(req, res, 401, 'Invalid code')
    await enableTotp(id)
    await insertAuditEvent(id, 'auth.2fa_enabled')
    return respondOk(req, res, { ok: true })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/2fa/recovery-codes/regenerate', requireAuth, twoFactorRateLimiter, validateBody(disableTotpSchema), async (req, res, next) => {
  try {
    const { id } = req.params
    if (req.user.id !== id) return respondError(req, res, 403, 'Forbidden')
    const profile = await findProfileById(id)
    if (!profile) return respondError(req, res, 404, 'User not found')
    if (!profile.totp_enabled) return respondError(req, res, 400, '2FA is not enabled')
    const passwordOk = await bcrypt.compare(req.body.password, profile.password_hash)
    if (!passwordOk) return respondError(req, res, 401, 'Password is incorrect')
    const codeOk = await verifyTotpToken(decryptTotpSecret(profile.totp_secret), req.body.code)
    if (!codeOk) return respondError(req, res, 401, 'Invalid code')
    const recoveryCodes = generateRecoveryCodes()
    await replaceRecoveryCodes(id, recoveryCodes)
    await insertAuditEvent(id, 'auth.2fa_recovery_codes_regenerated')
    return respondOk(req, res, { recoveryCodes })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/2fa/disable', requireAuth, twoFactorRateLimiter, validateBody(disableTotpSchema), async (req, res, next) => {
  try {
    const { id } = req.params
    if (req.user.id !== id) return respondError(req, res, 403, 'Forbidden')
    const profile = await findProfileById(id)
    if (!profile) return respondError(req, res, 404, 'User not found')
    const passwordOk = await bcrypt.compare(req.body.password, profile.password_hash)
    if (!passwordOk) return respondError(req, res, 401, 'Password is incorrect')
    if (!profile.totp_enabled) return respondError(req, res, 400, '2FA is not enabled')
    const codeOk = await verifyTotpToken(decryptTotpSecret(profile.totp_secret), req.body.code)
    if (!codeOk) return respondError(req, res, 401, 'Invalid code')
    await disableTotp(id)
    await deleteAllRecoveryCodes(id)
    await insertAuditEvent(id, 'auth.2fa_disabled')
    return respondOk(req, res, { ok: true })
  } catch (err) {
    next(err)
  }
})

router.get('/:id/audit-log', requireAuth, validateQuery(auditLogQuerySchema), async (req, res, next) => {
  try {
    const { id } = req.params
    if (req.user.id !== id) return respondError(req, res, 403, 'Forbidden')
    const events = await listAuditEventsForUser(id, req.query)
    return respondOk(req, res, { events })
  } catch (err) {
    next(err)
  }
})

export default router
