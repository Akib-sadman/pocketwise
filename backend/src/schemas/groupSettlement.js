import { z } from 'zod'

export const createGroupSettlementSchema = z
  .object({
    fromMemberId: z.string().uuid(),
    toMemberId: z.string().uuid(),
    amount: z.number().finite().positive().max(1_000_000_000),
    note: z.string().trim().max(500).optional(),
    settledAt: z.string().datetime().optional(),
  })
  .strict()
  .refine((v) => v.fromMemberId !== v.toMemberId, {
    message: 'fromMemberId and toMemberId must be different members',
  })
