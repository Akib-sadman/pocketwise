import { z } from 'zod'
import { KNOWN_BUDGET_CATEGORIES } from './budget.js'

const dateOnlyString = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  }, 'must be a valid calendar date')

const SPLIT_TYPES = ['equal', 'exact', 'percentage', 'item']

const equalShareSchema = z.object({ groupMemberId: z.string().uuid() }).strict()
const exactShareSchema = z.object({ groupMemberId: z.string().uuid(), amount: z.number().finite().positive().max(1_000_000_000) }).strict()
const percentageShareSchema = z.object({ groupMemberId: z.string().uuid(), percentage: z.number().finite().min(0).max(100) }).strict()

const expenseItemSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    amount: z.number().finite().positive().max(1_000_000_000),
    memberIds: z.array(z.string().uuid()).min(1).max(100),
  })
  .strict()
  .refine((v) => new Set(v.memberIds).size === v.memberIds.length, {
    message: 'memberIds must not repeat the same member within one item',
  })

const baseGroupExpenseSchema = z.object({
  description: z.string().trim().min(1).max(300),
  amount: z.number().finite().positive().max(1_000_000_000),
  paidBy: z.string().uuid(),
  category: z.enum(KNOWN_BUDGET_CATEGORIES).optional(),
  expenseDate: dateOnlyString.optional(),
  splitType: z.enum(SPLIT_TYPES),
  // Where the logging member's own share is recorded as a personal expense.
  accountId: z.string().uuid().nullable().optional(),
  shares: z.array(z.union([equalShareSchema, exactShareSchema, percentageShareSchema])).min(1).max(100).optional(),
  items: z.array(expenseItemSchema).min(1).max(100).optional(),
})

export const createGroupExpenseSchema = baseGroupExpenseSchema
  .strict()
  .refine(
    (v) => {
      if (v.splitType === 'item') return v.items != null && v.shares == null
      return v.shares != null && v.items == null
    },
    { message: "splitType 'item' requires `items` (not `shares`); every other splitType requires `shares` (not `items`)" }
  )
  .refine(
    (v) => {
      if (v.shares == null) return true
      if (v.splitType === 'equal') return v.shares.every((s) => Object.keys(s).length === 1 && 'groupMemberId' in s)
      if (v.splitType === 'exact') return v.shares.every((s) => 'amount' in s)
      if (v.splitType === 'percentage') return v.shares.every((s) => 'percentage' in s)
      return true
    },
    { message: 'shares must match splitType: equal needs only groupMemberId, exact needs amount, percentage needs percentage' }
  )
  .refine((v) => v.shares == null || new Set(v.shares.map((s) => s.groupMemberId)).size === v.shares.length, {
    message: 'shares must not repeat the same groupMemberId',
  })

export const updateGroupExpenseSchema = z
  .object({
    description: z.string().trim().min(1).max(300).optional(),
    category: z.enum(KNOWN_BUDGET_CATEGORIES).nullable().optional(),
    expenseDate: dateOnlyString.optional(),
  })
  .strict()
