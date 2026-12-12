import { z } from 'zod'

export const auditLogQuerySchema = z.object({
  page: z.coerce.number().int().positive().max(100_000).optional().default(1),
  limit: z.coerce.number().int().positive().max(200).optional().default(50),
  action: z.string().min(1).max(100).optional(),
})
