import bcrypt from 'bcryptjs'
import { pool, withUserDbContext } from '../../src/config/postgres.js'
import { createProfile, completeOnboarding, markEmailVerified, findProfileByEmail } from '../../src/repositories/profiles.js'
import { seedSampleData } from '../../src/services/sampleDataService.js'

export const SAMPLE_EMAIL = 'akib@example.com'
export const SAMPLE_PASSWORD = 'pocketwise123'

// Creates the starter account with about three months of sample activity, unless it already exists.
export async function ensureSampleUser() {
  const existing = await findProfileByEmail(SAMPLE_EMAIL)
  if (existing) return { created: false }
  const passwordHash = await bcrypt.hash(SAMPLE_PASSWORD, 10)
  const profile = await createProfile({ email: SAMPLE_EMAIL, passwordHash, name: 'Akib Sadman Nafi' })
  await withUserDbContext(profile.id, async () => {
    await markEmailVerified(profile.id)
    await completeOnboarding(profile.id, { answers: {}, dashboardLayout: 'beginner' })
  })
  await withUserDbContext(profile.id, () => seedSampleData(profile.id))
  return { created: true }
}

export async function databaseIsEmpty() {
  const { rows } = await pool.query("select to_regclass('public.profiles') as t")
  return !rows[0].t
}

