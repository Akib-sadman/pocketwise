import { z } from 'zod'

export const setTargetSchema = z.object({
  amount: z.number().finite().nonnegative().max(1_000_000_000),
})

const periodString = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'period must be YYYY-MM-DD')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  }, 'period must be a valid calendar date')

export const recordContributionSchema = z.object({
  userId: z.string().uuid().optional(),
  amount: z.number().finite().positive().max(1_000_000_000),
  period: periodString.optional(),
  note: z.string().trim().max(500).optional(),
})

export const contributionQuerySchema = z.object({
  period: periodString.optional(),
})
