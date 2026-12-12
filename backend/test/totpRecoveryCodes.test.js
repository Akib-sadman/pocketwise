import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

let createProfile
let replaceRecoveryCodes
let consumeRecoveryCode
let withUserDbContext

beforeAll(async () => {
  await startTestEnv()
  ;({ createProfile } = await import('../src/repositories/profiles.js'))
  ;({ replaceRecoveryCodes, consumeRecoveryCode } = await import('../src/repositories/totpRecoveryCodes.js'))
  ;({ withUserDbContext } = await import('../src/config/postgres.js'))
})

afterAll(async () => {
  await stopTestEnv()
})

afterEach(async () => {
  await clearCollections()
})

describe('recovery codes', () => {
  it('accepts a code once, even if it is presented by several requests at the same moment', async () => {
    const profile = await createProfile({ email: 'recovery-race@example.com', passwordHash: 'x', name: 'Racer' })
    const results = await withUserDbContext(profile.id, async () => {
      await replaceRecoveryCodes(profile.id, ['ABCDE-FGHJK', 'LMNPQ-RSTUV'])
      return Promise.all([1, 2, 3].map(() => consumeRecoveryCode(profile.id, 'ABCDE-FGHJK')))
    })
    expect(results.filter(Boolean)).toHaveLength(1)
  })
})
