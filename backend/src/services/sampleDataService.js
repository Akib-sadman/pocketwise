import { pool } from '../config/postgres.js'
import { createAccount } from '../repositories/accounts.js'
import { createTransactionsBulk, createTransaction } from '../repositories/transactions.js'
import { addContribution as addGoalContributionRow } from '../repositories/goals.js'
import { addContribution as addHouseholdGoalContributionRow } from '../repositories/householdGoals.js'
import { upsertBudgets, setMonthlyBudget } from '../repositories/budgets.js'
import { createConversation as createConversationRow } from '../repositories/aiConversations.js'
import { insertAuditEvent } from '../repositories/auditLog.js'
import { createBill, payBill } from './billsService.js'
import { createSubscription, paySubscription } from './subscriptionsService.js'
import { createDebt, addDebtPayment } from './debtsService.js'
import { createGoal } from './goalsService.js'
import { createGroup, addGroupMember, getGroup } from './groupsService.js'
import { createGroupExpense } from './groupExpensesService.js'
import { createGroupSettlement } from './groupSettlementsService.js'
import { createHouseholdForUser } from './householdService.js'
import { upsertHouseholdBudgets } from '../repositories/householdBudgets.js'
import { createHouseholdBill, payHouseholdBill } from './householdBillsService.js'
import { createHouseholdGoal } from './householdGoalsService.js'
import { createHouseholdSubscription } from './householdSubscriptionsService.js'
import { setContributionTarget, recordHouseholdContribution } from './householdContributionsService.js'
import { callAiTool } from './aiToolsService.js'
import { notifyUser } from './notificationService.js'

// Fills a fresh account with about three months of realistic activity so every
// screen (dashboard, insights, planning, Splitly, family, AI) has something to show.
// Everything is relative to `now`, so the data always looks current.
//
// Adding a transaction or a goal contribution through the services also fires
// background notification jobs on a separate database context. The seed runs in
// one transaction that isn't committed yet, so it writes those rows through the
// repositories directly instead.

const pad = (n) => String(n).padStart(2, '0')
const isoDate = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`

function makeCalendar(now) {
  const today = now.getUTCDate()
  // A date `monthsAgo` months back on `day` (clamped to that month's length), at midday UTC.
  const on = (monthsAgo, day) => {
    const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 1, 12))
    const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
    return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, lastDay), 12))
  }
  const happened = (monthsAgo, day) => monthsAgo > 0 || day <= today
  const daysFromNow = (n) => new Date(now.getTime() + n * 86_400_000)
  const monthsFromNow = (n) => on(-n, now.getUTCDate())
  return { on, happened, daysFromNow, monthsFromNow, today }
}

function buildTransactions(cal, acct) {
  const rows = []
  const add = (monthsAgo, day, row) => {
    if (cal.happened(monthsAgo, day)) rows.push({ ...row, date: cal.on(monthsAgo, day) })
  }
  const spend = (monthsAgo, day, vendor, category, amount, accountId, extra = {}) =>
    add(monthsAgo, day, { vendor, category, amount, type: 'expense', accountId, ...extra })

  for (const m of [2, 1, 0]) {
    add(m, 1, { vendor: 'Acme Tech Ltd', category: 'other', subcategory: 'salary', amount: 85000, type: 'income', accountId: acct.bank, description: 'Monthly salary' })
    add(m, 2, { vendor: 'Top up bKash', category: 'other', amount: 5000, type: 'transfer', accountId: acct.bank, transferAccountId: acct.bkash, description: 'Move money to bKash' })
    spend(m, 3, 'House rent', 'bills', 22000, acct.bank, { subcategory: 'rent', paymentMethod: 'bank_transfer' })
    spend(m, 8, 'DESCO', 'bills', 2400 + m * 150, acct.bkash, { subcategory: 'electricity', paymentMethod: 'mobile_wallet' })
    spend(m, 2, 'Shwapno', 'groceries', 4200 - m * 120, acct.bank, { subcategory: 'supermarket', paymentMethod: 'card' })
    spend(m, 12, 'Meena Bazar', 'groceries', 3100, acct.card, { subcategory: 'supermarket', paymentMethod: 'card' })
    spend(m, 22, 'Kawran Bazar', 'groceries', 1800, acct.cash, { subcategory: 'local_market', paymentMethod: 'cash' })
    spend(m, 4, 'Pathao Food', 'food', 650, acct.bkash, { subcategory: 'delivery', paymentMethod: 'mobile_wallet' })
    spend(m, 9, 'Kacchi Bhai', 'food', 1200, acct.cash, { subcategory: 'dining_out', paymentMethod: 'cash', tags: ['family'] })
    spend(m, 11, 'North End Coffee', 'food', 480, acct.card, { subcategory: 'coffee_shops', paymentMethod: 'card', tags: ['work'] })
    spend(m, 17, 'Foodpanda', 'food', 890, acct.bkash, { subcategory: 'delivery', paymentMethod: 'mobile_wallet' })
    spend(m, 24, "Sultan's Dine", 'food', 1850, acct.card, { subcategory: 'dining_out', paymentMethod: 'card', tags: ['family'] })
    spend(m, 5, 'Uber', 'transport', 420, acct.bkash, { subcategory: 'rideshare', paymentMethod: 'mobile_wallet', tags: ['work'] })
    spend(m, 13, 'Pathao Ride', 'transport', 260, acct.bkash, { subcategory: 'rideshare', paymentMethod: 'mobile_wallet' })
    spend(m, 20, 'Meghna Petroleum', 'transport', 3000, acct.bank, { subcategory: 'fuel', paymentMethod: 'card' })
    spend(m, 7, 'Netflix', 'entertainment', 800, acct.card, { subcategory: 'streaming', paymentMethod: 'card' })
    spend(m, 19, 'Star Cineplex', 'entertainment', 1200, acct.card, { subcategory: 'movies', paymentMethod: 'card' })
    spend(m, 18, 'Lazz Pharma', 'healthcare', 750, acct.cash, { subcategory: 'pharmacy', paymentMethod: 'cash' })
  }

  spend(2, 14, 'Aarong', 'shopping', 3800, acct.card, { subcategory: 'clothing', paymentMethod: 'card' })
  spend(1, 16, 'Daraz', 'shopping', 2200, acct.card, { subcategory: 'electronics', paymentMethod: 'card' })
  add(1, 23, { vendor: 'Daraz', category: 'shopping', amount: 600, type: 'refund', accountId: acct.card, description: 'Returned phone case' })
  add(1, 15, { vendor: 'Upwork client', category: 'other', subcategory: 'freelance', amount: 18000, type: 'income', accountId: acct.bank, description: 'Website project' })
  add(0, 8, { vendor: 'Upwork client', category: 'other', subcategory: 'freelance', amount: 26000, type: 'income', accountId: acct.bank, description: 'Mobile app project' })
  spend(1, 21, 'Rokomari', 'education', 1100, acct.bkash, { subcategory: 'books', paymentMethod: 'mobile_wallet' })
  spend(2, 26, 'Square Hospital', 'healthcare', 3500, acct.card, { subcategory: 'doctor', paymentMethod: 'card' })

  // This month: a couple of extra meals push food over budget, and one big one-off
  // purchase, so the budget alerts and the proactive alerts have something to say.
  spend(0, 1, 'Chillox', 'food', 1100, acct.card, { subcategory: 'fast_food', paymentMethod: 'card' })
  spend(0, 6, 'Star Kabab', 'food', 950, acct.cash, { subcategory: 'dining_out', paymentMethod: 'cash' })
  spend(0, 6, 'Yellow', 'shopping', 4500, acct.card, { subcategory: 'clothing', paymentMethod: 'card' })
  spend(0, 10, 'US-Bangla Airlines', 'travel', 18500, acct.card, { subcategory: 'flights', paymentMethod: 'card', description: "Flights to Cox's Bazar", tags: ['travel'] })

  return rows
}

// Inserts a whole conversation with staggered timestamps. The seed runs inside one
// database transaction, where now() is constant, so explicit times keep the order.
async function insertConversation(userId, title, messages, minutesAgo) {
  const conv = await createConversationRow(userId, title)
  const startSecs = minutesAgo * 60
  const params = [conv.id]
  const tuples = messages.map((m, i) => {
    params.push(m.role, m.content ?? null, m.toolCalls ? JSON.stringify(m.toolCalls) : null, m.toolCallId ?? null, startSecs - i * 5)
    const p = params.length - 5
    return `($1, $${p + 1}, $${p + 2}, $${p + 3}, $${p + 4}, now() - make_interval(secs => $${p + 5}))`
  })
  await pool.query(
    `insert into public.ai_messages (conversation_id, role, content, tool_calls, tool_call_id, created_at) values ${tuples.join(', ')}`,
    params
  )
  await pool.query('update public.ai_conversations set updated_at = now() - make_interval(secs => $2) where id = $1', [
    conv.id,
    Math.max(startSecs - messages.length * 5, 0),
  ])
  return conv
}

// One question answered by a real tool call against the seeded data, so the chat
// shows the same charts and numbers a live answer would.
async function toolConversation(userId, { title, question, tool, answer, minutesAgo }) {
  const result = await callAiTool(tool, userId, {})
  const callId = `call_demo_${tool}`
  return insertConversation(
    userId,
    title,
    [
      { role: 'user', content: question },
      { role: 'assistant', content: null, toolCalls: [{ id: callId, type: 'function', function: { name: tool, arguments: '{}' } }] },
      { role: 'tool', content: JSON.stringify(result), toolCallId: callId },
      { role: 'assistant', content: answer(result) },
    ],
    minutesAgo
  )
}

const taka = (n) => `৳${Math.round(n).toLocaleString('en-US')}`

async function seedAi(userId, accounts) {
  await toolConversation(userId, {
    title: 'How am I doing on my budgets?',
    question: 'How am I doing on my budgets this month?',
    tool: 'get_budget_status',
    minutesAgo: 240,
    answer: (r) => {
      const budgets = Array.isArray(r.budgets) ? r.budgets : []
      const over = budgets.filter((b) => b.isOverBudget)
      const lines = over.map((b) => `- ${b.category}: ${taka(b.spent)} of ${taka(b.effectiveLimit)} (${b.pct}%)`)
      return over.length
        ? `You're over budget in ${over.length} ${over.length === 1 ? 'category' : 'categories'}:\n${lines.join('\n')}\n\nEverything else is within its limit. ${
            over.some((b) => b.category === 'food')
              ? 'Most of the food overspend is eating out - cooking at home a couple more times a week would bring it back under.'
              : 'Holding off on non-essentials in those categories for the rest of the month would close the gap.'
          }`
        : "You're within budget in every category so far this month. Nice work!"
    },
  })
  await toolConversation(userId, {
    title: 'What bills are coming up?',
    question: 'What bills are coming up?',
    tool: 'get_upcoming_bills',
    minutesAgo: 180,
    answer: (r) => {
      const bills = Array.isArray(r.bills) ? r.bills : []
      if (!bills.length) return 'You have no unpaid bills coming up.'
      const total = bills.reduce((s, b) => s + b.amount, 0)
      return `You have ${bills.length} unpaid ${bills.length === 1 ? 'bill' : 'bills'} totalling ${taka(total)}:\n${bills
        .map((b) => `- ${b.name}: ${taka(b.amount)} (due on the ${b.dueDay})`)
        .join('\n')}`
    },
  })
  await toolConversation(userId, {
    title: "What's my net worth?",
    question: "What's my net worth right now?",
    tool: 'get_net_worth',
    minutesAgo: 120,
    answer: (r) =>
      typeof r.netWorth === 'number'
        ? `Your net worth is ${taka(r.netWorth)}: ${taka(r.totalAssets)} in accounts minus ${taka(r.totalLiabilities)} still owed on loans and cards. Paying down the credit card first would lift it fastest, since it has the highest interest rate.`
        : "I couldn't work out your net worth just now.",
  })
  await toolConversation(userId, {
    title: 'Am I saving more than last month?',
    question: 'Am I saving more than I did last month?',
    tool: 'get_cashflow',
    minutesAgo: 60,
    answer: (r) => {
      const months = Array.isArray(r.months) ? r.months : []
      const [prev, last] = months.slice(-2)
      if (!prev || !last) return 'There is not enough history yet to compare months.'
      return `Last full months: ${prev.period} you saved ${taka(prev.savings)}, and ${last.period} you saved ${taka(last.savings)}. ${
        last.savings >= prev.savings ? 'You are saving more - keep it up.' : 'Savings dipped, mostly from one-off purchases.'
      }`
    },
  })

  // A transaction "logged through the assistant", which is what the AI Activity tab lists.
  const lunch = await createTransaction(userId, {
    date: new Date(),
    vendor: 'Kacchi Bhai',
    category: 'food',
    subcategory: 'dining_out',
    amount: 450,
    type: 'expense',
    accountId: accounts.cash,
    paymentMethod: 'cash',
    description: 'Lunch',
    tags: [],
  })
  const conv = await insertConversation(
    userId,
    'Log my lunch',
    [
      { role: 'user', content: 'I paid 450 taka for lunch at Kacchi Bhai today, cash' },
      { role: 'assistant', content: 'Recorded: 450 for "Kacchi Bhai" (food) today, paid in cash.' },
    ],
    30
  )
  await insertAuditEvent(userId, 'ai.transaction_confirmed', {
    targetType: 'transaction',
    targetId: lunch.id,
    metadata: { conversationId: conv.id, vendor: lunch.vendor, amount: lunch.amount, category: lunch.category, type: lunch.type, date: lunch.date },
  })
}

async function seedSplitly(userId, cal, accounts) {
  const trip = await createGroup(userId, { name: "Cox's Bazar Trip", groupType: 'trip' })
  const me = (await getGroup(userId, trip.id)).members[0].id
  const rafi = (await addGroupMember(userId, trip.id, { displayName: 'Rafi' })).id
  const nadia = (await addGroupMember(userId, trip.id, { displayName: 'Nadia' })).id
  const all = [{ groupMemberId: me }, { groupMemberId: rafi }, { groupMemberId: nadia }]
  const day = (n) => isoDate(cal.daysFromNow(-n))
  await createGroupExpense(userId, trip.id, { description: 'Hotel (2 nights)', amount: 18000, category: 'travel', paidBy: me, accountId: accounts.bank, expenseDate: day(3), splitType: 'equal', shares: all })
  await createGroupExpense(userId, trip.id, { description: 'Bus tickets', amount: 4500, category: 'transport', paidBy: rafi, expenseDate: day(4), splitType: 'equal', shares: all })
  await createGroupExpense(userId, trip.id, { description: 'Seafood dinner', amount: 3600, category: 'food', paidBy: nadia, expenseDate: day(2), splitType: 'equal', shares: all })
  await createGroupSettlement(userId, trip.id, { fromMemberId: rafi, toMemberId: me, amount: 3000, note: 'bKash' })

  const flat = await createGroup(userId, { name: 'Flat 4B', groupType: 'apartment' })
  const flatMe = (await getGroup(userId, flat.id)).members[0].id
  const tanvir = (await addGroupMember(userId, flat.id, { displayName: 'Tanvir' })).id
  await createGroupExpense(userId, flat.id, {
    description: 'Internet (Link3)',
    amount: 1500,
    category: 'bills',
    paidBy: tanvir,
    expenseDate: day(6),
    splitType: 'equal',
    shares: [{ groupMemberId: flatMe }, { groupMemberId: tanvir }],
  })
}

async function seedFamily(userId, cal) {
  const household = await createHouseholdForUser(userId, 'Rahman Family')
  const hid = household.id
  await upsertHouseholdBudgets(hid, { groceries: 15000, bills: 20000, food: 6000 })
  const gas = await createHouseholdBill(hid, userId, { name: 'Gas (Titas)', category: 'bills', amount: 1200, dueDay: 10 })
  await createHouseholdBill(hid, userId, { name: 'Water (WASA)', category: 'bills', amount: 900, dueDay: 25 })
  if (cal.today >= 10) await payHouseholdBill(hid, gas.id, userId, {})
  await createHouseholdSubscription(hid, userId, { name: 'Bongo', provider: 'Bongo BD', category: 'entertainment', amount: 199, billingCycle: 'monthly', nextBillingDate: isoDate(cal.daysFromNow(9)) })
  const eid = await createHouseholdGoal(hid, userId, { name: 'Eid shopping', targetAmount: 30000, targetDate: isoDate(cal.monthsFromNow(4)) })
  await addHouseholdGoalContributionRow(eid.id, userId, 8000, 'First saving')
  await setContributionTarget(hid, userId, 20000)
  await recordHouseholdContribution(hid, userId, 'owner', { userId, amount: 15000, period: isoDate(cal.on(0, 1)), note: 'October share' })
  for (const [daysAgo, vendor, category, amount] of [
    [1, 'Shwapno (family)', 'groceries', 5200],
    [4, 'Agora', 'groceries', 2600],
    [7, 'Titas Gas', 'bills', 1200],
  ]) {
    await createTransaction(userId, { date: cal.daysFromNow(-daysAgo), vendor, category, amount, type: 'expense', householdId: hid, description: 'Shared household expense', tags: ['family'] })
  }
}

export async function seedSampleData(userId, now = new Date()) {
  const cal = makeCalendar(now)

  const accounts = {
    bank: (await createAccount(userId, { name: 'City Bank', type: 'bank', startingBalance: 95000 })).id,
    bkash: (await createAccount(userId, { name: 'bKash', type: 'mobile_wallet', startingBalance: 3000 })).id,
    cash: (await createAccount(userId, { name: 'Cash', type: 'cash', startingBalance: 18000 })).id,
    card: (await createAccount(userId, { name: 'EBL Visa Card', type: 'credit_card', startingBalance: 0 })).id,
  }
  await createAccount(userId, { name: 'DPS Savings', type: 'savings', startingBalance: 320000 })

  await createTransactionsBulk(userId, buildTransactions(cal, accounts))

  await upsertBudgets(userId, { food: 6000, groceries: 20000, transport: 6500, bills: 30000, entertainment: 3000, shopping: 10000, healthcare: 4000, education: 2000, travel: 28000 })
  await setMonthlyBudget(userId, 115000)

  const rent = await createBill(userId, { name: 'House rent', category: 'bills', amount: 22000, recurrence: 'monthly', dueDay: 3 })
  if (cal.today >= 3) await payBill(userId, rent.id, {}, now)
  await createBill(userId, { name: 'Internet (Link3)', category: 'bills', amount: 1500, recurrence: 'monthly', dueDay: 20 })
  await createBill(userId, { name: 'Electricity (DESCO)', category: 'bills', amount: 2500, recurrence: 'monthly', dueDay: 25 })
  await createBill(userId, { name: 'Car insurance', category: 'bills', amount: 9500, recurrence: 'one_time', dueDate: isoDate(cal.daysFromNow(18)) })

  const netflix = await createSubscription(userId, { name: 'Netflix', provider: 'Netflix', category: 'entertainment', amount: 800, billingCycle: 'monthly', nextBillingDate: isoDate(cal.daysFromNow(5)) })
  await paySubscription(userId, netflix.id, {}, now)
  await createSubscription(userId, { name: 'Spotify', provider: 'Spotify', category: 'entertainment', amount: 299, billingCycle: 'monthly', nextBillingDate: isoDate(cal.daysFromNow(12)) })
  await createSubscription(userId, { name: 'iCloud+ 200GB', provider: 'Apple', category: 'other', amount: 1200, billingCycle: 'yearly', nextBillingDate: isoDate(cal.monthsFromNow(4)) })

  const car = await createDebt(userId, { name: 'Car loan', debtType: 'auto_loan', principal: 300000, interestRatePct: 9, termMonths: 36, startDate: isoDate(cal.on(3, 5)) })
  // Past payments are dated on the loan's monthly due day, never later than now.
  const notFuture = (d) => (d > now ? now : d)
  for (const [i, note] of ['Installment 1', 'Installment 2', 'Installment 3'].entries()) {
    await addDebtPayment(userId, car.id, { amount: 9600, note, paidAt: notFuture(cal.on(2 - i, 5)).toISOString() })
  }
  const card = await createDebt(userId, { name: 'Credit card balance', debtType: 'credit_card', principal: 45000, interestRatePct: 24, termMonths: 12, startDate: isoDate(cal.on(2, 15)) })
  for (const [i, note] of ['First payment', 'Second payment'].entries()) {
    await addDebtPayment(userId, card.id, { amount: 4300, note, paidAt: notFuture(cal.on(1 - i, 15)).toISOString() })
  }

  const emergency = await createGoal(userId, { name: 'Emergency fund', targetAmount: 150000, targetDate: isoDate(cal.monthsFromNow(10)) })
  for (const [i, amount] of [20000, 15000, 10000].entries()) {
    await addGoalContributionRow(emergency.id, amount, 'Monthly saving', notFuture(cal.on(2 - i, 5)).toISOString())
  }
  const laptop = await createGoal(userId, { name: 'New laptop', targetAmount: 120000, scheduleAmount: 10000, scheduleDay: 5 })
  await addGoalContributionRow(laptop.id, 30000, null, notFuture(cal.on(1, 5)).toISOString())
  const trip = await createGoal(userId, { name: "Cox's Bazar trip", targetAmount: 25000, targetDate: isoDate(cal.monthsFromNow(2)) })
  await addGoalContributionRow(trip.id, 8000, null, notFuture(cal.on(1, 20)).toISOString())

  await seedSplitly(userId, cal, accounts)
  await seedFamily(userId, cal)
  await seedAi(userId, accounts)

  await notifyUser(userId, {
    title: 'Welcome to Pocketwise',
    message: 'This account comes with sample data so you can explore every feature. It is deleted when you log out.',
    type: 'info',
    category: 'financial',
    link: '/ai?tab=alerts',
  })
}
