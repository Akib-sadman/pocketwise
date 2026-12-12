import { z } from 'zod'

export const whatIfScenarioSchema = z
  .object({
    oneTimeExpense: z.number().finite().nonnegative().max(1_000_000_000).optional(),
    monthlyIncomeChangePct: z.number().finite().min(-100).max(1000).optional(),
    monthlyExpenseChangePct: z.number().finite().min(-100).max(1000).optional(),
    newMonthlyContribution: z.number().finite().nonnegative().max(1_000_000_000).optional(),
    monthsAhead: z.number().int().positive().max(24).optional(),
  })
  .strict()
  .refine(
    (data) => ['oneTimeExpense', 'monthlyIncomeChangePct', 'monthlyExpenseChangePct', 'newMonthlyContribution'].some((key) => data[key] !== undefined),
    { message: 'At least one scenario field (oneTimeExpense, monthlyIncomeChangePct, monthlyExpenseChangePct, newMonthlyContribution) is required' }
  )
