import { z } from 'zod'

const dateOnlyString = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  }, 'must be a valid calendar date')

export const createGoalSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    targetAmount: z.number().finite().positive().max(1_000_000_000),
    targetDate: dateOnlyString.nullable().optional(),
    scheduleAmount: z.number().finite().positive().max(1_000_000_000).optional(),
    scheduleDay: z.number().int().min(1).max(31).optional(),
  })
  .strict()
  .refine((v) => (v.scheduleAmount != null) === (v.scheduleDay != null), {
    message: 'scheduleAmount and scheduleDay must be provided together',
  })

export const updateGoalSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    targetAmount: z.number().finite().positive().max(1_000_000_000).optional(),
    targetDate: dateOnlyString.nullable().optional(),
    scheduleAmount: z.number().finite().positive().max(1_000_000_000).nullable().optional(),
    scheduleDay: z.number().int().min(1).max(31).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()

export const addGoalContributionSchema = z.object({
  amount: z.number().finite().positive().max(1_000_000_000),
  note: z.string().trim().max(500).optional(),
})
