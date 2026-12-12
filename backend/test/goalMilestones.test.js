import { describe, it, expect } from 'vitest'
import { crossedMilestones } from '../src/lib/goalMilestones.js'

describe('crossedMilestones', () => {
  it('reports a single threshold crossed by a small contribution', () => {
    expect(crossedMilestones(20, 30)).toEqual([25])
  })

  it('reports every threshold skipped by one large contribution', () => {
    expect(crossedMilestones(10, 80)).toEqual([25, 50, 75])
  })

  it('reports nothing when no new threshold is reached', () => {
    expect(crossedMilestones(30, 40)).toEqual([])
  })

  it('reports nothing for a contribution that stays within the same milestone band', () => {
    expect(crossedMilestones(60, 65)).toEqual([])
  })

  it('reports 100 when a goal is fully funded', () => {
    expect(crossedMilestones(90, 100)).toEqual([100])
  })

  it('never re-reports a threshold already reached before this contribution', () => {
    expect(crossedMilestones(50, 50)).toEqual([])
  })
})
