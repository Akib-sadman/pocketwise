import { z } from 'zod'
import { currencyCode } from './currency.js'

const ACCOUNT_TYPES = ['cash', 'bank', 'savings', 'credit_card', 'mobile_wallet', 'investment']

export const createAccountSchema = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.enum(ACCOUNT_TYPES),
  currency: currencyCode.optional(),
  startingBalance: z.number().finite().max(1_000_000_000).optional().default(0),
})

export const updateAccountSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    type: z.enum(ACCOUNT_TYPES),
    currency: currencyCode,
    startingBalance: z.number().finite().max(1_000_000_000),
    isActive: z.boolean(),
  })
  .partial()
