import crypto from 'crypto'
import { systemPool } from '../config/postgres.js'
import { logger } from './logger.js'

// A lease is a row in public.job_locks that says "this holder owns job X until time T". Taking it is one atomic
// upsert, so when several server instances start the same job at once exactly one wins. The deadline uses the
// database clock, so instances with drifting clocks cannot both think they own it. A crashed holder simply stops
// renewing, and the next instance takes over once the deadline passes.
const DEFAULT_LEASE_MS = 10 * 60_000

const held = new Map()

export async function acquireLease(name, leaseMs = DEFAULT_LEASE_MS) {
  const holder = crypto.randomUUID()
  const { rows } = await systemPool.query(
    `insert into public.job_locks (name, holder, locked_until)
     values ($1, $2, now() + make_interval(secs => $3))
     on conflict (name) do update
       set holder = excluded.holder, locked_until = excluded.locked_until
       where public.job_locks.locked_until <= now()
     returning holder`,
    [name, holder, leaseMs / 1000]
  )
  if (rows.length === 0) return null
  held.set(name, holder)
  return holder
}

// Pushes the deadline out. False means the lease was lost (it expired and someone else took it): stop working.
export async function renewLease(name, holder, leaseMs = DEFAULT_LEASE_MS) {
  const { rowCount } = await systemPool.query(
    `update public.job_locks set locked_until = now() + make_interval(secs => $3)
     where name = $1 and holder = $2`,
    [name, holder, leaseMs / 1000]
  )
  return rowCount > 0
}

export async function releaseLease(name, holder) {
  held.delete(name)
  await systemPool.query(`update public.job_locks set locked_until = now() where name = $1 and holder = $2`, [name, holder])
}

// Called on shutdown so a deploy does not leave the job locked until the lease runs out.
export async function releaseAllLeases() {
  await Promise.all(
    [...held].map(([name, holder]) =>
      releaseLease(name, holder).catch((err) => logger.warn('job_lease_release_failed', { name, message: err.message }))
    )
  )
}

// Runs fn only if no other instance (or an earlier, still-running pass of this one) holds the lease. fn gets a
// `renew` function to call between batches; it returns false if the lease has been lost, and fn should stop then.
// Returns undefined when the lease was not available.
export async function runWithLease(name, fn, { leaseMs = DEFAULT_LEASE_MS } = {}) {
  const holder = await acquireLease(name, leaseMs)
  if (!holder) {
    logger.info('job_skipped_lease_held', { job: name })
    return undefined
  }
  try {
    return await fn(() => renewLease(name, holder, leaseMs))
  } finally {
    await releaseLease(name, holder).catch((err) => logger.warn('job_lease_release_failed', { name, message: err.message }))
  }
}
