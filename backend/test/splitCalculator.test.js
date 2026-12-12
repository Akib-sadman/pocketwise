import { describe, it, expect } from 'vitest'
import { computeEqualSplit, computeExactSplit, computePercentageSplit, computeItemSplit, computeSplitShares, SplitValidationError } from '../src/lib/splitCalculator.js'

describe('computeEqualSplit', () => {
  it('splits evenly when it divides cleanly', () => {
    const result = computeEqualSplit(300, ['a', 'b', 'c'])
    expect(result).toEqual([
      { groupMemberId: 'a', shareCents: 100 },
      { groupMemberId: 'b', shareCents: 100 },
      { groupMemberId: 'c', shareCents: 100 },
    ])
  })

  it('distributes the remainder to the first members in order, one cent each', () => {
    const result = computeEqualSplit(100, ['a', 'b', 'c'])
    expect(result).toEqual([
      { groupMemberId: 'a', shareCents: 34 },
      { groupMemberId: 'b', shareCents: 33 },
      { groupMemberId: 'c', shareCents: 33 },
    ])
    expect(result.reduce((s, r) => s + r.shareCents, 0)).toBe(100)
  })

  it('handles a remainder larger than 1 (10 cents / 3 people)', () => {
    const result = computeEqualSplit(10, ['a', 'b', 'c'])
    expect(result.map((r) => r.shareCents)).toEqual([4, 3, 3])
    expect(result.reduce((s, r) => s + r.shareCents, 0)).toBe(10)
  })

  it('a single member gets the entire amount', () => {
    const result = computeEqualSplit(999, ['a'])
    expect(result).toEqual([{ groupMemberId: 'a', shareCents: 999 }])
  })

  it('rejects an empty member list', () => {
    expect(() => computeEqualSplit(100, [])).toThrow(SplitValidationError)
  })

  it('handles zero total (a fully-refunded or free shared item)', () => {
    const result = computeEqualSplit(0, ['a', 'b'])
    expect(result).toEqual([
      { groupMemberId: 'a', shareCents: 0 },
      { groupMemberId: 'b', shareCents: 0 },
    ])
  })
})

describe('computeExactSplit', () => {
  it('accepts amounts that sum exactly to the total', () => {
    const result = computeExactSplit(500, [
      { groupMemberId: 'a', amountCents: 300 },
      { groupMemberId: 'b', amountCents: 200 },
    ])
    expect(result).toEqual([
      { groupMemberId: 'a', shareCents: 300 },
      { groupMemberId: 'b', shareCents: 200 },
    ])
  })

  it('rejects amounts that sum to less than the total', () => {
    expect(() =>
      computeExactSplit(500, [
        { groupMemberId: 'a', amountCents: 300 },
        { groupMemberId: 'b', amountCents: 100 },
      ])
    ).toThrow(SplitValidationError)
  })

  it('rejects amounts that sum to more than the total', () => {
    expect(() =>
      computeExactSplit(500, [
        { groupMemberId: 'a', amountCents: 300 },
        { groupMemberId: 'b', amountCents: 300 },
      ])
    ).toThrow(SplitValidationError)
  })

  it('rejects an empty member list', () => {
    expect(() => computeExactSplit(100, [])).toThrow(SplitValidationError)
  })
})

describe('computePercentageSplit', () => {
  it('splits by percentage when it divides cleanly', () => {
    const result = computePercentageSplit(1000, [
      { groupMemberId: 'a', percentage: 50 },
      { groupMemberId: 'b', percentage: 50 },
    ])
    expect(result).toEqual([
      { groupMemberId: 'a', shareCents: 500 },
      { groupMemberId: 'b', shareCents: 500 },
    ])
  })

  it('distributes rounding remainder to the first members in order', () => {
    const result = computePercentageSplit(100, [
      { groupMemberId: 'a', percentage: 33 },
      { groupMemberId: 'b', percentage: 33 },
      { groupMemberId: 'c', percentage: 34 },
    ])
    expect(result.reduce((s, r) => s + r.shareCents, 0)).toBe(100)
  })

  it('handles a percentage split with an actual rounding remainder', () => {
    const result = computePercentageSplit(10, [
      { groupMemberId: 'a', percentage: 33.33 },
      { groupMemberId: 'b', percentage: 33.33 },
      { groupMemberId: 'c', percentage: 33.34 },
    ])
    expect(result.reduce((s, r) => s + r.shareCents, 0)).toBe(10)
  })

  it('never gives a rounding cent to a member who owes 0%', () => {
    const shares = computePercentageSplit(101, [
      { groupMemberId: 'a', percentage: 0 },
      { groupMemberId: 'b', percentage: 50 },
      { groupMemberId: 'c', percentage: 50 },
    ])
    expect(shares.find((s) => s.groupMemberId === 'a').shareCents).toBe(0)
    expect(shares.reduce((acc, s) => acc + s.shareCents, 0)).toBe(101)
  })

  it('hands leftover cents to the members who lost the most to rounding, and always sums to the total', () => {
    const shares = computePercentageSplit(100, [
      { groupMemberId: 'a', percentage: 33.5 },
      { groupMemberId: 'b', percentage: 33.4 },
      { groupMemberId: 'c', percentage: 33.1 },
    ])
    expect(shares.reduce((acc, s) => acc + s.shareCents, 0)).toBe(100)
    expect(shares.map((s) => s.shareCents)).toEqual([34, 33, 33])
  })

  it('rejects percentages that do not sum to 100', () => {
    expect(() =>
      computePercentageSplit(1000, [
        { groupMemberId: 'a', percentage: 50 },
        { groupMemberId: 'b', percentage: 40 },
      ])
    ).toThrow(SplitValidationError)
  })

  it('rejects an empty member list', () => {
    expect(() => computePercentageSplit(100, [])).toThrow(SplitValidationError)
  })
})

describe('computeItemSplit', () => {
  it('splits each item equally among only its assigned members, then sums per member across items', () => {
    const result = computeItemSplit(1500, [
      { amountCents: 1000, memberIds: ['a', 'b'] },
      { amountCents: 500, memberIds: ['b', 'c'] },
    ])
    const byMember = Object.fromEntries(result.map((r) => [r.groupMemberId, r.shareCents]))
    expect(byMember).toEqual({ a: 500, b: 750, c: 250 })
    expect(result.reduce((s, r) => s + r.shareCents, 0)).toBe(1500)
  })

  it('distributes a per-item remainder using the same rule as computeEqualSplit', () => {
    const result = computeItemSplit(100, [{ amountCents: 100, memberIds: ['a', 'b', 'c'] }])
    const byMember = Object.fromEntries(result.map((r) => [r.groupMemberId, r.shareCents]))
    expect(byMember).toEqual({ a: 34, b: 33, c: 33 })
  })

  it('a member on zero items simply does not appear in the result', () => {
    const result = computeItemSplit(1000, [{ amountCents: 1000, memberIds: ['a'] }])
    expect(result).toEqual([{ groupMemberId: 'a', shareCents: 1000 }])
  })

  it('rejects item amounts that do not sum to the total', () => {
    expect(() =>
      computeItemSplit(1000, [
        { amountCents: 500, memberIds: ['a'] },
        { amountCents: 400, memberIds: ['b'] },
      ])
    ).toThrow(SplitValidationError)
  })

  it('rejects an item with no assigned members', () => {
    expect(() => computeItemSplit(1000, [{ amountCents: 1000, memberIds: [] }])).toThrow(SplitValidationError)
  })

  it('rejects an empty items list', () => {
    expect(() => computeItemSplit(100, [])).toThrow(SplitValidationError)
  })
})

describe('computeSplitShares dispatch', () => {
  it('dispatches to equal', () => {
    const result = computeSplitShares('equal', 200, ['a', 'b'])
    expect(result).toEqual([
      { groupMemberId: 'a', shareCents: 100 },
      { groupMemberId: 'b', shareCents: 100 },
    ])
  })

  it('dispatches to exact', () => {
    const result = computeSplitShares('exact', 200, [{ groupMemberId: 'a', amountCents: 200 }])
    expect(result).toEqual([{ groupMemberId: 'a', shareCents: 200 }])
  })

  it('dispatches to percentage', () => {
    const result = computeSplitShares('percentage', 200, [{ groupMemberId: 'a', percentage: 100 }])
    expect(result).toEqual([{ groupMemberId: 'a', shareCents: 200 }])
  })

  it('dispatches to item', () => {
    const result = computeSplitShares('item', 200, [{ amountCents: 200, memberIds: ['a'] }])
    expect(result).toEqual([{ groupMemberId: 'a', shareCents: 200 }])
  })

  it('rejects an unknown split type', () => {
    expect(() => computeSplitShares('bogus', 100, [])).toThrow(SplitValidationError)
  })
})
