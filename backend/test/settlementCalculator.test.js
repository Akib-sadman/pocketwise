import { describe, it, expect } from 'vitest'
import { computeNetBalances, computeSettlementPlan, SettlementError } from '../src/lib/settlementCalculator.js'

describe('computeNetBalances', () => {
  it('a single payer splitting equally with one other member: payer is owed, the other owes', () => {
    const balances = computeNetBalances(
      [{ paidBy: 'alice', amountCents: 1000 }],
      [
        { groupMemberId: 'alice', shareCents: 500 },
        { groupMemberId: 'bob', shareCents: 500 },
      ]
    )
    const byMember = Object.fromEntries(balances.map((b) => [b.groupMemberId, b.netCents]))
    expect(byMember.alice).toBe(500)
    expect(byMember.bob).toBe(-500)
  })

  it('sums across multiple expenses for the same member', () => {
    const balances = computeNetBalances(
      [
        { paidBy: 'alice', amountCents: 1000 },
        { paidBy: 'bob', amountCents: 400 },
      ],
      [
        { groupMemberId: 'alice', shareCents: 500 },
        { groupMemberId: 'bob', shareCents: 500 },
        { groupMemberId: 'alice', shareCents: 200 },
        { groupMemberId: 'bob', shareCents: 200 },
      ]
    )
    const byMember = Object.fromEntries(balances.map((b) => [b.groupMemberId, b.netCents]))
    expect(byMember.alice).toBe(300)
    expect(byMember.bob).toBe(-300)
  })

  it('a member with no expenses of their own but a share is included with a negative balance', () => {
    const balances = computeNetBalances(
      [{ paidBy: 'alice', amountCents: 300 }],
      [
        { groupMemberId: 'alice', shareCents: 100 },
        { groupMemberId: 'bob', shareCents: 100 },
        { groupMemberId: 'carol', shareCents: 100 },
      ]
    )
    const byMember = Object.fromEntries(balances.map((b) => [b.groupMemberId, b.netCents]))
    expect(byMember.alice).toBe(200)
    expect(byMember.bob).toBe(-100)
    expect(byMember.carol).toBe(-100)
  })

  it('a member who paid for something but was not in the split (treating others) is still owed in full', () => {
    const balances = computeNetBalances([{ paidBy: 'alice', amountCents: 500 }], [{ groupMemberId: 'bob', shareCents: 500 }])
    const byMember = Object.fromEntries(balances.map((b) => [b.groupMemberId, b.netCents]))
    expect(byMember.alice).toBe(500)
    expect(byMember.bob).toBe(-500)
  })

  it('returns an empty array for a group with no expenses', () => {
    expect(computeNetBalances([], [])).toEqual([])
  })

  it('nets to exactly zero when a member is fully settled (paid == owed)', () => {
    const balances = computeNetBalances(
      [{ paidBy: 'alice', amountCents: 500 }],
      [
        { groupMemberId: 'alice', shareCents: 500 },
      ]
    )
    expect(balances).toEqual([{ groupMemberId: 'alice', netCents: 0 }])
  })

  it('a recorded settlement moves both parties toward zero by the same amount', () => {
    const balances = computeNetBalances(
      [{ paidBy: 'alice', amountCents: 1000 }],
      [
        { groupMemberId: 'alice', shareCents: 500 },
        { groupMemberId: 'bob', shareCents: 500 },
      ],
      [{ fromMemberId: 'bob', toMemberId: 'alice', amountCents: 500 }]
    )
    const byMember = Object.fromEntries(balances.map((b) => [b.groupMemberId, b.netCents]))
    expect(byMember.alice).toBe(0)
    expect(byMember.bob).toBe(0)
  })

  it('a partial settlement reduces but does not zero out a balance', () => {
    const balances = computeNetBalances(
      [{ paidBy: 'alice', amountCents: 1000 }],
      [
        { groupMemberId: 'alice', shareCents: 500 },
        { groupMemberId: 'bob', shareCents: 500 },
      ],
      [{ fromMemberId: 'bob', toMemberId: 'alice', amountCents: 200 }]
    )
    const byMember = Object.fromEntries(balances.map((b) => [b.groupMemberId, b.netCents]))
    expect(byMember.alice).toBe(300)
    expect(byMember.bob).toBe(-300)
  })

  it('an overpayment settlement flips the payer to a creditor', () => {
    const balances = computeNetBalances(
      [{ paidBy: 'alice', amountCents: 1000 }],
      [
        { groupMemberId: 'alice', shareCents: 500 },
        { groupMemberId: 'bob', shareCents: 500 },
      ],
      [{ fromMemberId: 'bob', toMemberId: 'alice', amountCents: 800 }]
    )
    const byMember = Object.fromEntries(balances.map((b) => [b.groupMemberId, b.netCents]))
    expect(byMember.alice).toBe(-300)
    expect(byMember.bob).toBe(300)
  })
})

describe('computeSettlementPlan', () => {
  it('a single debtor and single creditor produce one direct transfer', () => {
    const plan = computeSettlementPlan([
      { groupMemberId: 'alice', netCents: 500 },
      { groupMemberId: 'bob', netCents: -500 },
    ])
    expect(plan).toEqual([{ fromMemberId: 'bob', toMemberId: 'alice', amountCents: 500 }])
  })

  it('a three-person cycle (A owes B, B owes C, C owes A in equal amounts) collapses to fewer transfers than the naive pairwise debts', () => {
    const plan = computeSettlementPlan([
      { groupMemberId: 'a', netCents: 0 },
      { groupMemberId: 'b', netCents: 0 },
      { groupMemberId: 'c', netCents: 0 },
    ])
    expect(plan).toEqual([])
  })

  it('multiple debtors and one creditor produce one transfer per debtor', () => {
    const plan = computeSettlementPlan([
      { groupMemberId: 'alice', netCents: 900 },
      { groupMemberId: 'bob', netCents: -400 },
      { groupMemberId: 'carol', netCents: -500 },
    ])
    expect(plan).toHaveLength(2)
    expect(plan.reduce((s, t) => s + t.amountCents, 0)).toBe(900)
    const byDebtor = Object.fromEntries(plan.map((t) => [t.fromMemberId, t.amountCents]))
    expect(byDebtor.bob).toBe(400)
    expect(byDebtor.carol).toBe(500)
  })

  it('uses at most N-1 transfers for N participants with a nonzero balance', () => {
    const plan = computeSettlementPlan([
      { groupMemberId: 'a', netCents: 700 },
      { groupMemberId: 'b', netCents: 300 },
      { groupMemberId: 'c', netCents: -600 },
      { groupMemberId: 'd', netCents: -400 },
    ])
    expect(plan.length).toBeLessThanOrEqual(3)
    expect(plan.reduce((s, t) => s + t.amountCents, 0)).toBe(1000)
    for (const t of plan) {
      expect(['c', 'd']).toContain(t.fromMemberId)
      expect(['a', 'b']).toContain(t.toMemberId)
    }
  })

  it('an empty balances list produces an empty plan', () => {
    expect(computeSettlementPlan([])).toEqual([])
  })

  it('a group where everyone is already settled (all zero) produces an empty plan', () => {
    expect(
      computeSettlementPlan([
        { groupMemberId: 'a', netCents: 0 },
        { groupMemberId: 'b', netCents: 0 },
      ])
    ).toEqual([])
  })

  it('rejects balances that do not sum to zero (an internal bookkeeping bug, not user input)', () => {
    expect(() =>
      computeSettlementPlan([
        { groupMemberId: 'a', netCents: 500 },
        { groupMemberId: 'b', netCents: -400 },
      ])
    ).toThrow(SettlementError)
  })
})
