import { z } from 'zod'

const dateOnlyString = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  }, 'must be a valid calendar date')

const DEBT_TYPES = ['personal_loan', 'credit_card', 'auto_loan', 'student_loan', 'mortgage', 'other']

export const createDebtSchema = z.object({
  name: z.string().trim().min(1).max(200),
  debtType: z.enum(DEBT_TYPES),
  principal: z.number().finite().positive().max(1_000_000_000),
  interestRatePct: z.number().finite().min(0).max(100),
  termMonths: z.number().int().positive().max(600),
  startDate: dateOnlyString,
}).strict()

export const updateDebtSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    debtType: z.enum(DEBT_TYPES).optional(),
    principal: z.number().finite().positive().max(1_000_000_000).optional(),
    interestRatePct: z.number().finite().min(0).max(100).optional(),
    termMonths: z.number().int().positive().max(600).optional(),
    startDate: dateOnlyString.optional(),
    isActive: z.boolean().optional(),
  })
  .strict()

export const addDebtPaymentSchema = z.object({
  amount: z.number().finite().positive().max(1_000_000_000),
  note: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().uuid().optional(),
})
