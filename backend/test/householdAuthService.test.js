import { describe, it, expect, vi } from 'vitest'
import {
  HouseholdAuthError,
  requireHouseholdRole,
  canWriteSharedData,
  canEditOthersSharedItems,
} from '../src/services/householdAuthService.js'

describe('household role hierarchy - every role pair', () => {
  it('canWriteSharedData is true for everyone except read_only_member', () => {
    expect(canWriteSharedData('owner')).toBe(true)
    expect(canWriteSharedData('admin')).toBe(true)
    expect(canWriteSharedData('adult_member')).toBe(true)
    expect(canWriteSharedData('limited_member')).toBe(true)
    expect(canWriteSharedData('read_only_member')).toBe(false)
  })

  it('canEditOthersSharedItems is true for adult_member and above only', () => {
    expect(canEditOthersSharedItems('owner')).toBe(true)
    expect(canEditOthersSharedItems('admin')).toBe(true)
    expect(canEditOthersSharedItems('adult_member')).toBe(true)
    expect(canEditOthersSharedItems('limited_member')).toBe(false)
    expect(canEditOthersSharedItems('read_only_member')).toBe(false)
  })
})

describe('requireHouseholdRole', () => {
  it('rejects a non-member with a 403 HouseholdAuthError', async () => {
    vi.doMock('../src/repositories/households.js', () => ({ findMembership: vi.fn().mockResolvedValue(null) }))
    const { requireHouseholdRole: freshRequire } = await import('../src/services/householdAuthService.js?non-member')
    await expect(freshRequire('user-1', 'household-1', 'read_only_member')).rejects.toMatchObject({
      status: 403,
      message: 'Not a member of this household',
    })
    vi.doUnmock('../src/repositories/households.js')
  })

  it('rejects a member ranked below the required minimum', async () => {
    vi.doMock('../src/repositories/households.js', () => ({
      findMembership: vi.fn().mockResolvedValue({ role: 'read_only_member' }),
    }))
    const { requireHouseholdRole: freshRequire } = await import('../src/services/householdAuthService.js?below-min')
    await expect(freshRequire('user-1', 'household-1', 'admin')).rejects.toMatchObject({
      status: 403,
      message: 'Insufficient household role',
    })
    vi.doUnmock('../src/repositories/households.js')
  })

  it('returns the membership row when the role meets or exceeds the minimum', async () => {
    const membership = { role: 'owner', userId: 'user-1' }
    vi.doMock('../src/repositories/households.js', () => ({ findMembership: vi.fn().mockResolvedValue(membership) }))
    const { requireHouseholdRole: freshRequire } = await import('../src/services/householdAuthService.js?meets-min')
    const result = await freshRequire('user-1', 'household-1', 'limited_member')
    expect(result).toEqual(membership)
    vi.doUnmock('../src/repositories/households.js')
  })

  it('HouseholdAuthError carries the status it was constructed with', () => {
    const err = new HouseholdAuthError('nope', 403)
    expect(err.message).toBe('nope')
    expect(err.status).toBe(403)
    expect(err).toBeInstanceOf(Error)
  })
})
