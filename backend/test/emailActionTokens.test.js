import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

let createEmailActionToken
let consumeEmailActionToken
let createProfile

beforeAll(async () => {
  await startTestEnv()
  ;({ createEmailActionToken, consumeEmailActionToken } = await import('../src/repositories/emailActionTokens.js'))
  ;({ createProfile } = await import('../src/repositories/profiles.js'))
})

afterAll(async () => {
  await stopTestEnv()
})

afterEach(async () => {
  await clearCollections()
})

describe('email action tokens', () => {
  it('hands a token to only one of several simultaneous consumers', async () => {
    const profile = await createProfile({ email: 'token-race@example.com', passwordHash: 'x', name: 'Racer' })
    const raw = await createEmailActionToken(profile.id, 'password_reset', 60)
    const results = await Promise.all([1, 2, 3].map(() => consumeEmailActionToken(raw, 'password_reset')))
    expect(results.filter(Boolean)).toHaveLength(1)
  })

  it('rejects an expired token and a token used for another purpose', async () => {
    const profile = await createProfile({ email: 'token-expiry@example.com', passwordHash: 'x', name: 'Expiry' })
    const expired = await createEmailActionToken(profile.id, 'password_reset', -5)
    expect(await consumeEmailActionToken(expired, 'password_reset')).toBeNull()
    const other = await createEmailActionToken(profile.id, 'email_verification', 60)
    expect(await consumeEmailActionToken(other, 'password_reset')).toBeNull()
    expect(await consumeEmailActionToken(other, 'email_verification')).toEqual({ userId: profile.id })
  })
})
