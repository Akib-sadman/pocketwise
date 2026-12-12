import { describe, it, expect } from 'vitest'
import { mapRowToExpenseInput, dateOnlyKeyUTC, isPossibleDuplicate } from '../src/lib/importValidation.js'

const accountsByName = new Map([['checking', 'acc-1']])

describe('mapRowToExpenseInput', () => {
  it('maps a simple amount column straight through', () => {
    const { input, errors } = mapRowToExpenseInput({ vendor: 'Cafe', category: 'food', amount: '25', date: '2026-09-01' }, accountsByName)
    expect(errors).toEqual([])
    expect(input).toMatchObject({ vendor: 'Cafe', category: 'food', amount: 25 })
  })

  it('derives an expense from a debit-only row', () => {
    const { input, errors } = mapRowToExpenseInput({ vendor: 'Cafe', category: 'food', debit: '25', credit: '0' }, accountsByName)
    expect(errors).toEqual([])
    expect(input).toMatchObject({ amount: 25, type: 'expense' })
  })

  it('derives income from a credit-only row', () => {
    const { input, errors } = mapRowToExpenseInput({ vendor: 'Employer', category: 'other', debit: '0', credit: '3000' }, accountsByName)
    expect(errors).toEqual([])
    expect(input).toMatchObject({ amount: 3000, type: 'income' })
  })

  it('rejects a row with both debit and credit set', () => {
    const { errors } = mapRowToExpenseInput({ vendor: 'Cafe', category: 'food', debit: '10', credit: '5' }, accountsByName)
    expect(errors).toContain('Row must have exactly one of debit or credit set, not both and not neither')
  })

  it('rejects a row with neither amount nor debit/credit', () => {
    const { errors } = mapRowToExpenseInput({ vendor: 'Cafe', category: 'food' }, accountsByName)
    expect(errors.some((e) => e.includes('Missing an amount'))).toBe(true)
  })

  it('resolves a known account name case-insensitively', () => {
    const { input, errors } = mapRowToExpenseInput({ vendor: 'Cafe', category: 'food', amount: '10', account: 'Checking' }, accountsByName)
    expect(errors).toEqual([])
    expect(input.accountId).toBe('acc-1')
  })

  it('reports an unknown account name as a row error', () => {
    const { errors } = mapRowToExpenseInput({ vendor: 'Cafe', category: 'food', amount: '10', account: 'Some Other Bank' }, accountsByName)
    expect(errors.some((e) => e.includes('Unknown account'))).toBe(true)
  })

  it('splits a semicolon- or comma-separated tags string', () => {
    const { input } = mapRowToExpenseInput({ vendor: 'Cafe', category: 'food', amount: '10', tags: 'work; lunch, urgent' }, accountsByName)
    expect(input.tags).toEqual(['work', 'lunch', 'urgent'])
  })
})

describe('dateOnlyKeyUTC', () => {
  it('formats a Date as a UTC calendar-day key', () => {
    expect(dateOnlyKeyUTC(new Date(Date.UTC(2026, 8, 9)))).toBe('2026-09-09')
  })
})

describe('isPossibleDuplicate', () => {
  const existing = [{ id: 'e1', vendor: 'Cafe', amount: 25, date: '2026-09-01T00:00:00Z' }]

  it('flags a same vendor/amount/day row as a duplicate', () => {
    const match = isPossibleDuplicate({ vendor: 'cafe', amount: 25, date: new Date('2026-09-01T12:00:00Z') }, existing)
    expect(match.id).toBe('e1')
  })

  it('does not flag a different amount as a duplicate', () => {
    expect(isPossibleDuplicate({ vendor: 'Cafe', amount: 30, date: new Date('2026-09-01T00:00:00Z') }, existing)).toBeUndefined()
  })

  it('does not flag a different day as a duplicate', () => {
    expect(isPossibleDuplicate({ vendor: 'Cafe', amount: 25, date: new Date('2026-09-02T00:00:00Z') }, existing)).toBeUndefined()
  })
})
