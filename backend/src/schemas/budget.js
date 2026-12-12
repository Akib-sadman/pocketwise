import { z } from 'zod'

export const KNOWN_BUDGET_CATEGORIES = [
  'food',
  'transport',
  'shopping',
  'bills',
  'entertainment',
  'healthcare',
  'education',
  'travel',
  'groceries',
  'other',
]

const INCOME_SOURCES = ['salary', 'freelance', 'business', 'investments', 'gifts', 'rental', 'other_income']

export const CATEGORY_SUBCATEGORIES = {
  food: ['dining_out', 'coffee_shops', 'fast_food', 'delivery', 'other'],
  transport: ['fuel', 'public_transit', 'rideshare', 'parking', 'maintenance', 'other'],
  shopping: ['clothing', 'electronics', 'home_goods', 'personal_care', 'other'],
  bills: ['electricity', 'water', 'gas', 'internet', 'phone', 'rent', 'other'],
  entertainment: ['movies', 'streaming', 'games', 'events', 'other'],
  healthcare: ['doctor', 'pharmacy', 'dental', 'insurance', 'other'],
  education: ['tuition', 'books', 'courses', 'supplies', 'other'],
  travel: ['flights', 'hotels', 'transportation_costs', 'activities', 'other'],
  groceries: ['supermarket', 'local_market', 'other'],
  // Income has no categories of its own - it is filed under 'other' with its
  // source as the subcategory, so budgets and spend breakdowns never see it.
  other: ['other', ...INCOME_SOURCES],
}

const budgetValue = z.number().finite().nonnegative().max(1_000_000_000)

export const updateBudgetsSchema = z
  .object(Object.fromEntries(KNOWN_BUDGET_CATEGORIES.map((c) => [c, budgetValue.optional()])))
  .strict()

export const budgetCategoryParamSchema = z.enum(KNOWN_BUDGET_CATEGORIES)

export const updateBudgetSettingsSchema = z
  .object({
    alertThresholdPct: z.number().int().min(1).max(100).optional(),
    rolloverEnabled: z.boolean().optional(),
  })
  .strict()
  .refine((v) => v.alertThresholdPct !== undefined || v.rolloverEnabled !== undefined, {
    message: 'Provide at least one of alertThresholdPct or rolloverEnabled',
  })

// null clears the overall budget.
export const monthlyBudgetSchema = z.object({ amount: budgetValue.nullable() }).strict()
