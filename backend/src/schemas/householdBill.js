import { z } from 'zod'
import { KNOWN_BUDGET_CATEGORIES } from './budget.js'

export const createBillSchema = z.object({
  name: z.string().trim().min(1).max(200),
  category: z.enum(KNOWN_BUDGET_CATEGORIES),
  amount: z.number().finite().positive().max(1_000_000_000),
  dueDay: z.number().int().min(1).max(31),
})

export const updateBillSchema = createBillSchema.partial().extend({
  isActive: z.boolean().optional(),
})

const periodString = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'period must be YYYY-MM-DD')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  }, 'period must be a valid calendar date')

export const billPeriodSchema = z.object({
  period: periodString.optional(),
  amount: z.number().finite().positive().max(1_000_000_000).optional(),
})

export const undoPaymentQuerySchema = z.object({
  period: periodString.optional(),
})
