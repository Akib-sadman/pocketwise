import { z } from 'zod'

export const SYNC_OUTCOMES = ['pushed', 'local_won', 'server_won', 'dropped', 'error']

const syncEvent = z.object({
  at: z.string().datetime({ offset: true }),
  entity: z.string().trim().min(1).max(40),
  entityId: z.string().max(100).nullable().optional(),
  localId: z.string().max(100).nullable().optional(),
  outcome: z.enum(SYNC_OUTCOMES),
  detail: z.string().max(500).optional().default(''),
})

export const syncEventsSchema = z.object({
  events: z.array(syncEvent).min(1).max(100),
})
