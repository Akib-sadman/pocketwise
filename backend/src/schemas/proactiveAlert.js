import { z } from 'zod'

export const listProactiveAlertsQuerySchema = z.object({
  status: z.enum(['open', 'dismissed', 'resolved']).optional(),
})
