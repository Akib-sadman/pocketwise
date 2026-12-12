import { z } from 'zod'
import { KNOWN_BUDGET_CATEGORIES } from './budget.js'

const dateOnlyString = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  }, 'must be a valid calendar date')

export const createBillSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    category: z.enum(KNOWN_BUDGET_CATEGORIES),
    amount: z.number().finite().positive().max(1_000_000_000),
    recurrence: z.enum(['one_time', 'monthly']),
    dueDay: z.number().int().min(1).max(31).optional(),
    dueDate: dateOnlyString.optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.recurrence === 'monthly'
        ? v.dueDay != null && v.dueDate == null
        : v.dueDate != null && v.dueDay == null,
    { message: "monthly bills require dueDay (not dueDate); one_time bills require dueDate (not dueDay)" }
  )

export const updateBillSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    category: z.enum(KNOWN_BUDGET_CATEGORIES).optional(),
    amount: z.number().finite().positive().max(1_000_000_000).optional(),
    dueDay: z.number().int().min(1).max(31).optional(),
    dueDate: dateOnlyString.optional(),
    isActive: z.boolean().optional(),
  })
  .strict()

export const billPaymentSchema = z.object({
  period: dateOnlyString.optional(),
  amount: z.number().finite().positive().max(1_000_000_000).optional(),
})

export const undoBillPaymentQuerySchema = z.object({
  period: dateOnlyString.optional(),
})
