import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { logger } from './logger.js'

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const MESSAGING_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging'
const TOKEN_LIFETIME_SECONDS = 3600
const EARLY_RENEWAL_SECONDS = 60
const TIMEOUT_MS = 10000

let cachedToken = null

// A 404 alone is not enough: a mistyped project answers 404 too, and that must not wipe every device's token.
async function isUnregistered(response) {
  const body = await response.json().catch(() => null)
  return body?.error?.details?.some((detail) => detail.errorCode === 'UNREGISTERED') ?? false
}

async function accessToken(account) {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value

  const assertion = jwt.sign({ scope: MESSAGING_SCOPE }, account.private_key, {
    algorithm: 'RS256',
    issuer: account.client_email,
    audience: TOKEN_URL,
    expiresIn: TOKEN_LIFETIME_SECONDS,
  })
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`Google refused the push service account: HTTP ${response.status}`)

  const { access_token: value, expires_in: expiresIn } = await response.json()
  cachedToken = { value, expiresAt: Date.now() + (expiresIn - EARLY_RENEWAL_SECONDS) * 1000 }
  return value
}

/**
 * Data-only, so the Android app draws the alert itself and can hide its text on a locked phone.
 * Resolves to the tokens Firebase no longer knows. With no service account configured, nothing is sent.
 */
export async function sendFcmMessages(tokens, data) {
  if (!env.FCM_SERVICE_ACCOUNT_JSON) return []

  const account = JSON.parse(env.FCM_SERVICE_ACCOUNT_JSON)
  const bearer = await accessToken(account)
  const url = `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`

  const outcomes = await Promise.all(
    tokens.map(async (token) => {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
        body: JSON.stringify({ message: { token, data, android: { priority: 'high' } } }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (response.ok) return null
      if (response.status === 404 && (await isUnregistered(response))) return token
      logger.warn('fcm_send_failed', { status: response.status })
      return null
    })
  )
  return outcomes.filter(Boolean)
}

export function forgetFcmAccessToken() {
  cachedToken = null
}
