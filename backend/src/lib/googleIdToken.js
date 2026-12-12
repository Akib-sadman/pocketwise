import { env } from '../config/env.js'

// Google validates the signature and expiry; we check audience, issuer and verified email.
// ponytail: one network hop per sign-in via tokeninfo; swap to local JWKS verification if sign-in volume grows.
export async function verifyGoogleIdToken(idToken) {
  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, {
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) return null
  const claims = await res.json()
  const issuerOk = claims.iss === 'accounts.google.com' || claims.iss === 'https://accounts.google.com'
  const emailVerified = claims.email_verified === true || claims.email_verified === 'true'
  if (claims.aud !== env.GOOGLE_CLIENT_ID || !issuerOk || !emailVerified || !claims.email) return null
  const email = String(claims.email).toLowerCase()
  return { email, name: String(claims.name || email.split('@')[0]).slice(0, 120) }
}
