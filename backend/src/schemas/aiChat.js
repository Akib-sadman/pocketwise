import { z } from 'zod'
import { KNOWN_BUDGET_CATEGORIES } from './budget.js'
import { PAYMENT_METHODS } from './expense.js'

export const sendMessageSchema = z
  .object({
    message: z.string().trim().min(1).max(4000),
  })
  .strict()

export const confirmTransactionSchema = z
  .object({
    vendor: z.string().trim().min(1).max(200),
    category: z.enum(KNOWN_BUDGET_CATEGORIES),
    amount: z.number().finite().positive().max(1_000_000_000),
    type: z.enum(['expense', 'income', 'refund']),
    date: z.coerce.date(),
    paymentMethod: z.enum(PAYMENT_METHODS).nullable().optional(),
    accountId: z.string().uuid().nullable().optional(),
  })
  .strict()
