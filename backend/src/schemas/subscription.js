import { z } from 'zod'
import { KNOWN_BUDGET_CATEGORIES } from './budget.js'

const dateOnlyString = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  }, 'must be a valid calendar date')

export const createSubscriptionSchema = z.object({
  name: z.string().trim().min(1).max(200),
  provider: z.string().trim().max(200).nullable().optional(),
  category: z.enum(KNOWN_BUDGET_CATEGORIES),
  amount: z.number().finite().positive().max(1_000_000_000),
  billingCycle: z.enum(['monthly', 'yearly']),
  nextBillingDate: dateOnlyString,
}).strict()

export const updateSubscriptionSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    provider: z.string().trim().max(200).nullable().optional(),
    category: z.enum(KNOWN_BUDGET_CATEGORIES).optional(),
    amount: z.number().finite().positive().max(1_000_000_000).optional(),
    billingCycle: z.enum(['monthly', 'yearly']).optional(),
    nextBillingDate: dateOnlyString.optional(),
    isActive: z.boolean().optional(),
  })
  .strict()

export const subscriptionPaymentSchema = z.object({
  period: dateOnlyString.optional(),
  amount: z.number().finite().positive().max(1_000_000_000).optional(),
})

export const undoSubscriptionPaymentQuerySchema = z.object({
  period: dateOnlyString.optional(),
})
