import { z } from 'zod'

const dateString = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'targetDate must be YYYY-MM-DD')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  }, 'targetDate must be a valid calendar date')

export const createGoalSchema = z.object({
  name: z.string().trim().min(1).max(200),
  targetAmount: z.number().finite().positive().max(1_000_000_000),
  targetDate: dateString.nullable().optional(),
})

export const updateGoalSchema = createGoalSchema.partial().extend({
  isActive: z.boolean().optional(),
})

export const addContributionSchema = z.object({
  amount: z.number().finite().positive().max(1_000_000_000),
  note: z.string().trim().max(500).optional(),
})
