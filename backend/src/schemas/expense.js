import { z } from 'zod'
import { dateOnly } from './dateOnly.js'
import { currencyCode } from './currency.js'
import { KNOWN_BUDGET_CATEGORIES, CATEGORY_SUBCATEGORIES } from './budget.js'

export const PAYMENT_METHODS = ['cash', 'card', 'bank_transfer', 'mobile_wallet', 'other']

const tagsSchema = z
  .array(z.string().trim().min(1).max(30))
  .max(10)
  .transform((tags) => Array.from(new Set(tags.map((t) => t.toLowerCase()))))

const itemSchema = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  name: z.string().trim().max(200).optional(),
  price: z.number().finite().nonnegative().optional(),
})

export const TRANSACTION_TYPES = ['expense', 'income', 'transfer', 'refund']

const ORIGINAL_CURRENCY_GROUP_FIELDS = ['originalCurrency', 'originalAmount', 'exchangeRate', 'rateDate', 'rateSource']
function hasCompleteOrNoOriginalCurrencyGroup(d) {
  const presentCount = ORIGINAL_CURRENCY_GROUP_FIELDS.filter((f) => d[f] !== undefined).length
  return presentCount === 0 || presentCount === ORIGINAL_CURRENCY_GROUP_FIELDS.length
}

export const createExpenseSchema = z
  .object({
    date: z.coerce.date().optional(),
    vendor: z.string().trim().min(1).max(200),
    category: z.enum(KNOWN_BUDGET_CATEGORIES),
    amount: z.number().finite().positive().max(1_000_000_000),
    type: z.enum(TRANSACTION_TYPES).optional().default('expense'),
    accountId: z.string().uuid().nullable().optional(),
    transferAccountId: z.string().uuid().nullable().optional(),
    paymentMethod: z.enum(PAYMENT_METHODS).nullable().optional(),
    subcategory: z.string().trim().min(1).max(50).nullable().optional(),
    tags: tagsSchema.optional().default([]),
    description: z.string().trim().max(1000).optional().default(''),
    notes: z.string().trim().max(2000).optional(),
    receiptImage: z.string().trim().max(2000).optional(),
    items: z.array(itemSchema).max(200).optional(),
    householdId: z.string().uuid().nullable().optional(),
    originalCurrency: currencyCode.optional(),
    originalAmount: z.number().finite().positive().max(1_000_000_000).optional(),
    exchangeRate: z.number().finite().positive().max(1_000_000_000).optional(),
    rateDate: dateOnly('rateDate').optional(),
    rateSource: z.enum(['manual', 'automatic']).optional(),
  })
  .refine((d) => d.type !== 'transfer' || !!d.transferAccountId, {
    message: 'transferAccountId is required for a transfer',
    path: ['transferAccountId'],
  })
  .refine((d) => d.type !== 'transfer' || !!d.accountId, {
    message: 'accountId is required for a transfer',
    path: ['accountId'],
  })
  .refine((d) => d.type !== 'transfer' || d.accountId !== d.transferAccountId, {
    message: 'A transfer must be between two different accounts',
    path: ['transferAccountId'],
  })
  .refine((d) => !d.subcategory || CATEGORY_SUBCATEGORIES[d.category]?.includes(d.subcategory), {
    message: 'subcategory is not valid for the selected category',
    path: ['subcategory'],
  })
  .refine((d) => hasCompleteOrNoOriginalCurrencyGroup(d), {
    message: 'originalCurrency, originalAmount, exchangeRate, rateDate, and rateSource must all be provided together, or not at all',
    path: ['originalCurrency'],
  })

export const updateExpenseSchema = z
  .object({
    date: z.coerce.date().optional(),
    vendor: z.string().trim().min(1).max(200),
    category: z.enum(KNOWN_BUDGET_CATEGORIES),
    amount: z.number().finite().positive().max(1_000_000_000),
    type: z.enum(TRANSACTION_TYPES),
    accountId: z.string().uuid().nullable(),
    transferAccountId: z.string().uuid().nullable(),
    paymentMethod: z.enum(PAYMENT_METHODS).nullable(),
    subcategory: z.string().trim().min(1).max(50).nullable(),
    tags: tagsSchema,
    description: z.string().trim().max(1000),
    notes: z.string().trim().max(2000),
    receiptImage: z.string().trim().max(2000),
    items: z.array(itemSchema).max(200),
    householdId: z.string().uuid().nullable(),
    originalCurrency: currencyCode,
    originalAmount: z.number().finite().positive().max(1_000_000_000),
    exchangeRate: z.number().finite().positive().max(1_000_000_000),
    rateDate: dateOnly('rateDate'),
    rateSource: z.enum(['manual', 'automatic']),
    expectedUpdatedAt: z.coerce.date(),
  })
  .partial()
  .refine((d) => !d.subcategory || (d.category !== undefined && CATEGORY_SUBCATEGORIES[d.category]?.includes(d.subcategory)), {
    message: 'subcategory requires a matching category in the same update',
    path: ['subcategory'],
  })
  .refine((d) => hasCompleteOrNoOriginalCurrencyGroup(d), {
    message: 'originalCurrency, originalAmount, exchangeRate, rateDate, and rateSource must all be provided together, or not at all',
    path: ['originalCurrency'],
  })

export const listExpensesQuerySchema = z.object({
  page: z.coerce.number().int().positive().max(100_000).optional().default(1),
  limit: z.coerce.number().int().positive().max(2000).optional().default(2000),
  category: z.enum(KNOWN_BUDGET_CATEGORIES).optional(),
  subcategory: z.string().trim().min(1).max(50).optional(),
  type: z.enum(TRANSACTION_TYPES).optional(),
  accountId: z.string().uuid().optional(),
  search: z.string().trim().min(1).max(200).optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  minAmount: z.coerce.number().finite().nonnegative().max(1_000_000_000).optional(),
  maxAmount: z.coerce.number().finite().nonnegative().max(1_000_000_000).optional(),
  tags: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .optional()
    .transform((s, ctx) => {
      if (!s) return undefined
      const values = s.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)
      if (values.length === 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'tags must contain at least one non-empty value' })
        return z.NEVER
      }
      return values
    }),
})
  .refine((q) => q.minAmount === undefined || q.maxAmount === undefined || q.minAmount <= q.maxAmount, {
    message: 'minAmount must not exceed maxAmount',
    path: ['maxAmount'],
  })
  .refine((q) => !q.dateFrom || !q.dateTo || q.dateFrom <= q.dateTo, {
    message: 'dateFrom must not be after dateTo',
    path: ['dateTo'],
  })
