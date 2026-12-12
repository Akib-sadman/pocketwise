import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { startTestEnv, stopTestEnv } from './setup.js'
import { processInBatches } from '../src/lib/batchRunner.js'

let pool
let jobLease
let createProfile

beforeAll(async () => {
  await startTestEnv()
  ;({ pool } = await import('../src/config/postgres.js'))
  jobLease = await import('../src/lib/jobLease.js')
  ;({ createProfile } = await import('../src/repositories/profiles.js'))
})

afterAll(async () => {
  await stopTestEnv()
})

describe('job lease', () => {
  it('lets only one holder run a job at a time', async () => {
    const first = await jobLease.acquireLease('test-job')
    expect(first).toBeTruthy()
    expect(await jobLease.acquireLease('test-job')).toBeNull()
    await jobLease.releaseLease('test-job', first)
    expect(await jobLease.acquireLease('test-job')).toBeTruthy()
  })

  it('hands the job over once the holder stops renewing', async () => {
    const first = await jobLease.acquireLease('crashy-job', 1)
    await pool.query("update public.job_locks set locked_until = now() - interval '1 second' where name = 'crashy-job'")
    const second = await jobLease.acquireLease('crashy-job')
    expect(second).toBeTruthy()
    expect(second).not.toBe(first)
    expect(await jobLease.renewLease('crashy-job', first)).toBe(false)
    expect(await jobLease.renewLease('crashy-job', second)).toBe(true)
  })

  it('skips the work and returns undefined when another run holds the lease', async () => {
    const holder = await jobLease.acquireLease('busy-job')
    let ran = false
    const result = await jobLease.runWithLease('busy-job', async () => {
      ran = true
    })
    expect(result).toBeUndefined()
    expect(ran).toBe(false)
    await jobLease.releaseLease('busy-job', holder)
  })

  it('releases the lease when the work throws', async () => {
    await expect(
      jobLease.runWithLease('failing-job', async () => {
        throw new Error('boom')
      })
    ).rejects.toThrow('boom')
    expect(await jobLease.acquireLease('failing-job')).toBeTruthy()
  })
})

describe('batch runner', () => {
  it('visits every item once, page by page, never more than `concurrency` at a time', async () => {
    const all = Array.from({ length: 23 }, (_, i) => i + 1)
    const pagesRequested = []
    let active = 0
    let maxActive = 0
    const seen = []
    const result = await processInBatches({
      fetchPage: async (after, limit) => {
        pagesRequested.push(after)
        return all.filter((n) => after === null || n > after).slice(0, limit)
      },
      keyOf: (n) => n,
      handle: async (n) => {
        active++
        maxActive = Math.max(maxActive, active)
        await new Promise((r) => setTimeout(r, 2))
        seen.push(n)
        active--
      },
      batchSize: 10,
      concurrency: 3,
    })
    expect(result).toEqual({ total: 23, succeeded: 23, failed: 0, aborted: false })
    expect(seen.sort((a, b) => a - b)).toEqual(all)
    expect(pagesRequested).toEqual([null, 10, 20])
    expect(maxActive).toBeLessThanOrEqual(3)
  })

  it('keeps going past a failing item and reports it', async () => {
    const errors = []
    const result = await processInBatches({
      fetchPage: async (after) => (after === null ? [1, 2, 3] : []),
      keyOf: (n) => n,
      handle: async (n) => {
        if (n === 2) throw new Error('bad item')
      },
      onError: (item, err) => errors.push([item, err.message]),
      batchSize: 3,
    })
    expect(result).toMatchObject({ total: 3, succeeded: 2, failed: 1 })
    expect(errors).toEqual([[2, 'bad item']])
  })

  it('stops when the lease is lost', async () => {
    const handled = []
    const result = await processInBatches({
      fetchPage: async (after, limit) => [1, 2, 3, 4, 5, 6].filter((n) => after === null || n > after).slice(0, limit),
      keyOf: (n) => n,
      handle: async (n) => handled.push(n),
      renew: async () => false,
      batchSize: 2,
    })
    expect(result.aborted).toBe(true)
    expect(handled).toEqual([1, 2])
  })
})

describe('proactive check over all users', () => {
  it('checks every profile, and does nothing while another run holds the lease', async () => {
    for (let i = 0; i < 3; i++) {
      await createProfile({ email: `batch-${i}@example.com`, passwordHash: 'x', name: `Batch ${i}` })
    }
    const { runProactiveCheckForAllUsers } = await import('../src/services/proactiveAgentService.js')

    const holder = await jobLease.acquireLease('proactive-check-users')
    expect(await runProactiveCheckForAllUsers()).toBeNull()
    await jobLease.releaseLease('proactive-check-users', holder)

    const result = await runProactiveCheckForAllUsers()
    expect(result.userCount).toBe(3)
    expect(result.failed).toBe(0)
    const { rowCount } = await pool.query("select 1 from public.job_locks where name = 'proactive-check-users' and locked_until <= now()")
    expect(rowCount).toBe(1)
  })

  it('checks every household', async () => {
    const { runProactiveCheckForAllHouseholds } = await import('../src/services/householdProactiveAgentService.js')
    const result = await runProactiveCheckForAllHouseholds()
    expect(result).toMatchObject({ householdCount: 0, failed: 0 })
  })
})
