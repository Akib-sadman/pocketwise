import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { logger } from '../lib/logger.js'
import { respondError } from '../lib/respond.js'
import { getTokenVersion } from '../repositories/profiles.js'
import { dbContext, beginRequestDbContext } from '../config/postgres.js'

export async function requireAuth(req, res, next) {
  const token = req.cookies?.token || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null)
  if (!token) return respondError(req, res, 401, 'Unauthorized')
  let payload
  try {
    payload = jwt.verify(token, env.JWT_SECRET)
  } catch (err) {
    logger.warn('auth_token_rejected', { requestId: req.requestId, name: err.name, message: err.message })
    return respondError(req, res, 401, 'Unauthorized')
  }

  let client
  try {
    client = await beginRequestDbContext(payload.sub)
  } catch (err) {
    return next(err)
  }

  try {
    const currentVersion = await dbContext.run(client, () => getTokenVersion(payload.sub))
    if (currentVersion === null || payload.tv !== currentVersion) {
      logger.warn('auth_token_revoked', { requestId: req.requestId, userId: payload.sub })
      await client.query('ROLLBACK').catch(() => {})
      client.release()
      return respondError(req, res, 401, 'Unauthorized')
    }
    req.user = { id: payload.sub }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    client.release()
    return next(err)
  }

  let finished = false
  const finalize = async (commit) => {
    if (finished) return
    finished = true
    try {
      await client.query(commit ? 'COMMIT' : 'ROLLBACK')
    } catch (err) {
      logger.error('db_request_context_finalize_error', { requestId: req.requestId, message: err.message })
    } finally {
      client.release()
    }
  }
  res.on('finish', () => finalize(res.statusCode < 500))
  res.on('close', () => finalize(false))

  dbContext.run(client, next)
}

const isProd = env.NODE_ENV === 'production'
export const authCookieOptions = {
  httpOnly: true,
  sameSite: isProd ? 'none' : 'lax',
  secure: isProd,
}

// Native apps keep the token themselves, and ask for it in the body. A browser never gets it there: script could read it.
export function wantsBearerToken(req) {
  return req.get('X-Client-Platform') === 'mobile'
}

export function setAuthCookie(res, userId, tokenVersion, remember = true) {
  const token = jwt.sign({ tv: tokenVersion }, env.JWT_SECRET, { subject: userId.toString(), expiresIn: remember ? '30d' : '1d' })
  res.cookie('token', token, {
    ...authCookieOptions,
    maxAge: remember ? 1000 * 60 * 60 * 24 * 30 : 1000 * 60 * 60 * 24,
  })
  return token
}

export function signTwoFactorChallenge(userId) {
  return jwt.sign({ purpose: '2fa_challenge' }, env.JWT_SECRET, { subject: userId.toString(), expiresIn: '5m' })
}

export function verifyTwoFactorChallenge(token) {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET)
    if (payload.purpose !== '2fa_challenge') return null
    return payload.sub
  } catch {
    return null
  }
}
