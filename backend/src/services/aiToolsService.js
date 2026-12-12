import { listTransactions } from '../repositories/transactions.js'
import { listAccounts, accountBelongsToUser } from '../repositories/accounts.js'
import { getMonthlySummary } from '../repositories/transactions.js'
import { listHouseholdsForUser } from '../repositories/households.js'
import { computeAnalytics } from './analyticsService.js'
import { getBudgetStatus } from './budgetsService.js'
import { getAllUpcomingBillsForUser } from './dashboardService.js'
import { listGoals } from './goalsService.js'
import { listDebts } from './debtsService.js'
import { getHouseholdReport } from './householdReportsService.js'
import { KNOWN_BUDGET_CATEGORIES } from '../schemas/budget.js'
import { TRANSACTION_TYPES, PAYMENT_METHODS } from '../schemas/expense.js'
import { logger } from '../lib/logger.js'
import { sumUserBalance } from './accountTotalsService.js'

class AiToolError extends Error {
  constructor(message) {
    super(message)
    this.name = 'AiToolError'
  }
}

function periodString(date) {
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  return `${date.getUTCFullYear()}-${month}-01`
}

function monthsAgo(date, n) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - n, 1))
}

const MAX_TRANSACTIONS_RESULT = 50

// Categories are stored as lowercase keys ("food", "transport"), but the model and people write the labels the app
// shows ("Food", "Food & Dining", "Transportation"). An exact match on those found nothing, so the assistant said
// "you haven't spent anything on food" while the dashboard showed food spending.
const CATEGORY_ALIASES = { transportation: 'transport', utilities: 'bills', dining: 'food', grocery: 'groceries' }

export function normalizeCategory(raw) {
  if (typeof raw !== 'string') return undefined
  const text = raw.trim().toLowerCase()
  if (!text) return undefined
  const first = text.split(/\s*&\s*|\s+and\s+/)[0].trim()
  return CATEGORY_ALIASES[text] || CATEGORY_ALIASES[first] || (KNOWN_BUDGET_CATEGORIES.includes(first) ? first : text)
}

async function toolGetTransactions(userId, args = {}) {
  const limit = Math.min(Number(args.limit) || 20, MAX_TRANSACTIONS_RESULT)
  const filters = {
    limit,
    category: normalizeCategory(args.category),
    search: args.search || undefined,
    dateFrom: args.dateFrom ? new Date(args.dateFrom) : undefined,
    dateTo: args.dateTo ? new Date(args.dateTo) : undefined,
    minAmount: args.minAmount != null ? Number(args.minAmount) : undefined,
    maxAmount: args.maxAmount != null ? Number(args.maxAmount) : undefined,
  }
  const transactions = await listTransactions(userId, filters)
  return {
    count: transactions.length,
    transactions: transactions.map(({ items, ...rest }) => rest),
  }
}

async function toolGetSpendingSummary(userId) {
  return computeAnalytics(userId)
}

async function toolGetBudgetStatus(userId) {
  const budgets = await getBudgetStatus(userId)
  return { budgets }
}

async function toolGetUpcomingBills(userId) {
  const bills = await getAllUpcomingBillsForUser(userId)
  return { count: bills.length, bills }
}

async function toolGetAccounts(userId, args = {}) {
  const accounts = await listAccounts(userId)
  const includeArchived = args.includeArchived === true
  const filtered = includeArchived ? accounts : accounts.filter((a) => a.isActive)
  return { accounts: filtered }
}

async function toolGetGoals(userId) {
  const goals = await listGoals(userId)
  return { goals: goals.map(({ contributions, ...rest }) => rest) }
}

async function toolGetNetWorth(userId) {
  const [accounts, debts] = await Promise.all([listAccounts(userId), listDebts(userId)])
  const totalAssets = await sumUserBalance(userId, accounts)
  const totalLiabilities = debts.filter((d) => !d.isPaidOff).reduce((sum, d) => sum + Math.round(d.remainingPrincipal * 100), 0) / 100
  return {
    netWorth: totalAssets - totalLiabilities,
    totalAssets,
    totalLiabilities,
    note: 'Assets = active account balances only. Liabilities = remaining principal on tracked debts only. This app does not yet track other assets (property, investments) or liabilities, so this is a partial net worth figure, not a complete one.',
  }
}

const CASHFLOW_MAX_MONTHS = 12

async function toolGetCashflow(userId, args = {}) {
  const months = Math.min(Math.max(Number(args.months) || 6, 1), CASHFLOW_MAX_MONTHS)
  const now = new Date()
  const periods = Array.from({ length: months }, (_, idx) => monthsAgo(now, months - 1 - idx))
  const summaries = await Promise.all(periods.map((d) => getMonthlySummary(userId, periodString(d))))
  return {
    months: periods.map((d, idx) => ({
      period: periodString(d).slice(0, 7),
      income: summaries[idx].income,
      expenses: summaries[idx].expenses,
      savings: summaries[idx].income - summaries[idx].expenses,
      putIntoSavings: summaries[idx].saved,
    })),
  }
}

async function toolGetFamilyFinances(userId, args = {}) {
  const households = await listHouseholdsForUser(userId)
  if (households.length === 0) {
    return { error: 'no_households', message: 'This user is not a member of any household.' }
  }

  let target = households[0]
  if (args.householdName) {
    const needle = args.householdName.trim().toLowerCase()
    const matches = households.filter((h) => h.name.toLowerCase().includes(needle))
    if (matches.length === 0) {
      return {
        error: 'household_not_found',
        message: `No household matching "${args.householdName}" found among this user's households.`,
        households: households.map((h) => h.name),
      }
    }
    target = matches[0]
  } else if (households.length > 1) {
    return {
      error: 'ambiguous_household',
      message: 'This user belongs to more than one household - ask which one they mean.',
      households: households.map((h) => h.name),
    }
  }

  const report = await getHouseholdReport(target.id, args.period)
  return { household: target.name, report }
}

function todayDateString() {
  const now = new Date()
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`
}

function isValidDateString(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

async function toolProposeTransaction(userId, args = {}) {
  const errors = []
  const vendor = typeof args.vendor === 'string' ? args.vendor.trim() : ''
  if (!vendor) errors.push('vendor is required')

  const category = args.category
  if (!KNOWN_BUDGET_CATEGORIES.includes(category)) {
    errors.push(`category must be one of: ${KNOWN_BUDGET_CATEGORIES.join(', ')}`)
  }

  const amount = Number(args.amount)
  if (!Number.isFinite(amount) || amount <= 0) errors.push('amount must be a positive number')

  const type = args.type || 'expense'
  if (!TRANSACTION_TYPES.includes(type)) errors.push(`type must be one of: ${TRANSACTION_TYPES.join(', ')}`)

  const date = args.date || todayDateString()
  if (!isValidDateString(date)) errors.push('date must be a valid YYYY-MM-DD calendar date')

  let paymentMethod
  if (args.paymentMethod != null) {
    if (!PAYMENT_METHODS.includes(args.paymentMethod)) errors.push(`paymentMethod must be one of: ${PAYMENT_METHODS.join(', ')}`)
    else paymentMethod = args.paymentMethod
  }

  let accountId
  if (args.accountId != null) {
    const owns = await accountBelongsToUser(args.accountId, userId)
    if (!owns) errors.push('accountId does not belong to this user')
    else accountId = args.accountId
  }

  if (errors.length > 0) {
    return { error: 'validation_error', message: errors.join('; ') }
  }

  const proposal = { vendor, category, amount, type, date, ...(paymentMethod ? { paymentMethod } : {}), ...(accountId ? { accountId } : {}) }
  return {
    requiresConfirmation: true,
    proposal,
    summary: `${type === 'income' ? '+' : ''}${amount} for "${vendor}" (${category}) on ${date}`,
  }
}

const TOOL_HANDLERS = {
  get_transactions: toolGetTransactions,
  get_spending_summary: toolGetSpendingSummary,
  get_budget_status: toolGetBudgetStatus,
  get_upcoming_bills: toolGetUpcomingBills,
  get_accounts: toolGetAccounts,
  get_goals: toolGetGoals,
  get_net_worth: toolGetNetWorth,
  get_cashflow: toolGetCashflow,
  get_family_finances: toolGetFamilyFinances,
  propose_transaction: toolProposeTransaction,
}

export async function callAiTool(toolName, userId, args = {}) {
  const handler = TOOL_HANDLERS[toolName]
  if (!handler) {
    return { error: 'unknown_tool', message: `No such tool: ${toolName}` }
  }
  try {
    return await handler(userId, args)
  } catch (err) {
    if (!(err instanceof AiToolError)) logger.error('ai tool call failed', { toolName, args, err: err.message })
    return { error: 'tool_error', message: err instanceof AiToolError ? err.message : 'This tool call could not be completed - check the arguments and try again.' }
  }
}

export const AI_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'get_transactions',
      description:
        'List the current user\'s recent transactions (income, expenses, transfers, refunds), optionally filtered. Returns at most 50 transactions - use filters to narrow down rather than relying on a large limit.',
      parameters: {
        type: 'object',
        properties: {
          category: { type: 'string', description: `Filter to one category key: ${KNOWN_BUDGET_CATEGORIES.join(', ')}.` },
          search: { type: 'string', description: 'Search vendor/description text.' },
          dateFrom: { type: 'string', description: 'ISO date, inclusive lower bound, e.g. "2026-08-01".' },
          dateTo: { type: 'string', description: 'ISO date, inclusive upper bound, e.g. "2026-08-31".' },
          minAmount: { type: 'number', description: 'Minimum transaction amount.' },
          maxAmount: { type: 'number', description: 'Maximum transaction amount.' },
          limit: { type: 'number', description: 'Max results to return, capped at 50.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_spending_summary',
      description:
        'Get the current user\'s spending trends: monthly totals for the last 6 months, weekly totals for the last 4 weeks, spending by category for the last 30 days, and a category-by-category comparison of this month vs last month.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_budget_status',
      description:
        'Get the current user\'s per-category budget status for the current calendar month: limit, amount spent, amount remaining, percent used, and whether it is over budget or near its alert threshold.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_upcoming_bills',
      description:
        'Get the current user\'s unpaid upcoming bills (both personal and any household bills they belong to), sorted by due day.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_accounts',
      description: "Get the current user's accounts (cash, bank, savings, credit card, etc.) and each one's current balance.",
      parameters: {
        type: 'object',
        properties: {
          includeArchived: { type: 'boolean', description: 'Include archived/inactive accounts. Defaults to false.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_goals',
      description: "Get the current user's savings goals: target amount, amount saved, percent complete, and contribution schedule if one is set.",
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_net_worth',
      description:
        "Get the current user's net worth. NOTE: this is a partial figure - assets are active account balances only, liabilities are remaining principal on tracked debts only (this app does not track property/investments or other liability types).",
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_cashflow',
      description: "Get the current user's income, expenses, and savings for each of the last N months (default 6, max 12), oldest first.",
      parameters: {
        type: 'object',
        properties: {
          months: { type: 'number', description: 'How many recent months to include, 1-12. Defaults to 6.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_family_finances',
      description:
        'Get a household/family financial report (spending by category, budget performance, bill burden, savings progress, contribution analysis) for one of the households the current user belongs to. If the user is in more than one household and householdName is omitted, this returns the list of household names instead so you can ask which one they mean.',
      parameters: {
        type: 'object',
        properties: {
          householdName: { type: 'string', description: 'Which household to report on, if the user belongs to more than one.' },
          period: { type: 'string', description: 'Which month to report on, as "YYYY-MM-01". Defaults to the current month.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_transaction',
      description:
        'Use this when the user describes something they spent, earned, or want to log as a transaction in natural language (e.g. "I spent 850 taka on dinner yesterday"). This does NOT save anything - it validates the details and returns a proposal that the user must explicitly confirm in the app before it is actually recorded. Always call this rather than telling the user you have logged something.',
      parameters: {
        type: 'object',
        required: ['vendor', 'category', 'amount'],
        properties: {
          vendor: { type: 'string', description: 'Who was paid, or the source of income, e.g. "Dinner", "Salary".' },
          category: { type: 'string', enum: KNOWN_BUDGET_CATEGORIES, description: 'Closest matching category.' },
          amount: { type: 'number', description: 'A positive amount.' },
          type: { type: 'string', enum: TRANSACTION_TYPES, description: 'Defaults to "expense".' },
          date: { type: 'string', description: 'YYYY-MM-DD. Resolve relative dates ("yesterday", "last Friday") yourself using the current date given in your instructions. Defaults to today if omitted.' },
          paymentMethod: { type: 'string', enum: PAYMENT_METHODS },
          accountId: { type: 'string', description: 'Only set this if the user explicitly named one of their own accounts (from a prior get_accounts call).' },
        },
      },
    },
  },
]
