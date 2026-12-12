import { z } from 'zod'
import { dateOnly } from './dateOnly.js'

export const listReceiptsQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().max(100_000).optional().default(1),
    limit: z.coerce.number().int().positive().max(200).optional().default(50),
    status: z.enum(['pending', 'converted', 'dismissed']).optional(),
    search: z.string().trim().min(1).max(200).optional(),
    dateFrom: dateOnly('dateFrom').optional(),
    dateTo: dateOnly('dateTo').optional(),
  })
  .refine((q) => !q.dateFrom || !q.dateTo || q.dateFrom <= q.dateTo, {
    message: 'dateFrom must not be after dateTo',
    path: ['dateTo'],
  })
