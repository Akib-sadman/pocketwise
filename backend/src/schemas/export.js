import { z } from 'zod'

export const exportQuerySchema = z.object({
  format: z.enum(['csv', 'xlsx', 'pdf']),
  style: z.enum(['simple', 'accountant']).optional().default('simple'),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
})
