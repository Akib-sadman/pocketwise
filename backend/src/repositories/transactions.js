import { pool } from '../config/postgres.js'

export class TransactionConflictError extends Error {
  constructor(currentTransaction) {
    super('Transaction was modified by someone else since it was last loaded')
    this.name = 'TransactionConflictError'
    this.currentTransaction = currentTransaction
  }
}

function toJSON(row, items = []) {
  return {
    id: row.id,
    userId: row.user_id,
    householdId: row.household_id || undefined,
    type: row.type,
    accountId: row.account_id || undefined,
    transferAccountId: row.transfer_account_id || undefined,
    paymentMethod: row.payment_method || undefined,
    subcategory: row.subcategory || undefined,
    tags: row.tags || [],
    date: row.occurred_at,
    vendor: row.vendor,
    category: row.category,
    amount: row.amount_cents / 100,
    description: row.description,
    notes: row.notes || undefined,
    receiptImage: row.receipt_image_url || undefined,
    receiptId: row.receipt_id || undefined,
    groupExpenseId: row.group_expense_id || undefined,
    items: items.map((i) => ({ id: i.id, name: i.name || undefined, price: i.unit_price_cents != null ? i.unit_price_cents / 100 : undefined })),
    originalCurrency: row.original_currency || undefined,
    originalAmount: row.original_amount_cents != null ? row.original_amount_cents / 100 : undefined,
    exchangeRate: row.exchange_rate != null ? Number(row.exchange_rate) : undefined,
    rateDate: row.rate_date_text || undefined,
    rateSource: row.rate_source || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// Money the user moves into their own savings is an expense tagged "savings", and money taken back out is income with
// that tag. It leaves (or rejoins) the month's money, but it is not spending or earnings, so every spending, income and
// budget figure leaves it out and reports it apart as "saved".
export const SAVINGS_TAG = 'savings'

export function isSavings(transaction) {
  return (transaction.tags || []).some((tag) => String(tag).toLowerCase() === SAVINGS_TAG)
}

const IS_SAVINGS = `'${SAVINGS_TAG}' = any(tags)`
const SPEND_CENTS = `case when ${IS_SAVINGS} then 0 when type = 'expense' then amount_cents when type = 'refund' then -amount_cents else 0 end`
const INCOME_CENTS = `case when type = 'income' and not ${IS_SAVINGS} then amount_cents else 0 end`
const SAVED_CENTS = `case when not ${IS_SAVINGS} then 0 when type = 'expense' then amount_cents when type = 'income' then -amount_cents else 0 end`

export function effectiveSpendAmount(transaction) {
  if (isSavings(transaction)) return 0
  if (transaction.type === 'expense') return transaction.amount
  if (transaction.type === 'refund') return -transaction.amount
  return 0
}

const OWNER_OR_SHARED_EDITOR_CLAUSE = `(
  user_id = $USER_ID
  or (
    household_id is not null
    and exists (
      select 1 from public.household_members hm
      where hm.household_id = public.transactions.household_id
        and hm.user_id = $USER_ID
        and hm.role in ('owner', 'admin', 'adult_member')
    )
  )
)`

async function fetchItemsByTransactionIds(transactionIds) {
  if (transactionIds.length === 0) return new Map()
  const { rows } = await pool.query(
    'select * from public.transaction_items where transaction_id = any($1::uuid[])',
    [transactionIds]
  )
  const byTransaction = new Map()
  for (const row of rows) {
    if (!byTransaction.has(row.transaction_id)) byTransaction.set(row.transaction_id, [])
    byTransaction.get(row.transaction_id).push(row)
  }
  return byTransaction
}

export async function listTransactions(
  userId,
  { skip = 0, limit = 2000, category, subcategory, type, accountId, search, dateFrom, dateTo, minAmount, maxAmount, tags } = {}
) {
  const conditions = ['user_id = $1', 'deleted_at is null']
  const values = [userId]

  if (category) {
    values.push(category)
    conditions.push(`category = $${values.length}`)
  }
  if (subcategory) {
    values.push(subcategory)
    conditions.push(`subcategory = $${values.length}`)
  }
  if (type) {
    values.push(type)
    conditions.push(`type = $${values.length}`)
  }
  if (accountId) {
    values.push(accountId)
    conditions.push(`(account_id = $${values.length} or transfer_account_id = $${values.length})`)
  }
  if (search) {
    const escapedSearch = search.replace(/[\\%_]/g, '\\$&')
    values.push(`%${escapedSearch}%`)
    conditions.push(`(vendor ilike $${values.length} escape '\\' or description ilike $${values.length} escape '\\')`)
  }
  if (dateFrom) {
    values.push(dateFrom)
    conditions.push(`occurred_at >= $${values.length}`)
  }
  if (dateTo) {
    const exclusiveDateTo = new Date(dateTo.getTime() + 24 * 60 * 60 * 1000)
    values.push(exclusiveDateTo)
    conditions.push(`occurred_at < $${values.length}`)
  }
  if (minAmount !== undefined) {
    values.push(Math.round(minAmount * 100))
    conditions.push(`amount_cents >= $${values.length}`)
  }
  if (maxAmount !== undefined) {
    values.push(Math.round(maxAmount * 100))
    conditions.push(`amount_cents <= $${values.length}`)
  }
  if (tags && tags.length > 0) {
    values.push(tags)
    conditions.push(`tags && $${values.length}::text[]`)
  }

  values.push(limit, skip)
  const limitPlaceholder = `$${values.length - 1}`
  const skipPlaceholder = `$${values.length}`

  const { rows } = await pool.query(
    `select *, to_char(rate_date, 'YYYY-MM-DD') as rate_date_text from public.transactions
     where ${conditions.join(' and ')}
     order by occurred_at desc
     limit ${limitPlaceholder} offset ${skipPlaceholder}`,
    values
  )
  const itemsByTransaction = await fetchItemsByTransactionIds(rows.map((r) => r.id))
  return rows.map((row) => toJSON(row, itemsByTransaction.get(row.id) || []))
}

// What changed for the phone's copy since [since]: rows edited or added (soft-deleted ones count as removed), plus rows
// deleted outright. Null when more than [limit] changed, so the caller sends the whole list instead.
export async function listTransactionChanges(userId, since, limit) {
  const { rows } = await pool.query(
    `select *, to_char(rate_date, 'YYYY-MM-DD') as rate_date_text from public.transactions
     where user_id = $1 and sync_changed_at >= $2
     order by sync_changed_at
     limit $3`,
    [userId, since, limit + 1]
  )
  if (rows.length > limit) return null
  const { rows: gone } = await pool.query(
    `select transaction_id from public.transaction_removals where user_id = $1 and removed_at >= $2`,
    [userId, since]
  )
  const live = rows.filter((row) => row.deleted_at == null)
  const itemsByTransaction = await fetchItemsByTransactionIds(live.map((row) => row.id))
  return {
    changed: live.map((row) => toJSON(row, itemsByTransaction.get(row.id) || [])),
    removed: [...new Set([...rows.filter((row) => row.deleted_at != null).map((row) => row.id), ...gone.map((row) => row.transaction_id)])],
  }
}

export async function clearOldTransactionRemovals(userId, before) {
  await pool.query('delete from public.transaction_removals where user_id = $1 and removed_at < $2', [userId, before])
}

export async function getMonthlySummary(userId, period) {
  const { rows } = await pool.query(
    `select
       coalesce(sum(${INCOME_CENTS}), 0)::bigint as income_cents,
       coalesce(sum(${SAVED_CENTS}), 0)::bigint as saved_cents,
       coalesce(sum(${SPEND_CENTS}), 0)::bigint as expense_cents
     from public.transactions
     where user_id = $1 and deleted_at is null
       and occurred_at >= date_trunc('month', $2::date)
       and occurred_at < date_trunc('month', $2::date) + interval '1 month'`,
    [userId, period]
  )
  const row = rows[0]
  return { income: Number(row.income_cents) / 100, expenses: Number(row.expense_cents) / 100, saved: Number(row.saved_cents) / 100 }
}

export async function getPersonalCategoryAverages(userId, period, monthsBack = 3) {
  const { rows } = await pool.query(
    `select category,
            sum(${SPEND_CENTS})::bigint as total_cents
     from public.transactions
     where user_id = $1 and deleted_at is null
       and occurred_at >= date_trunc('month', $2::date) - ($3::text || ' months')::interval
       and occurred_at < date_trunc('month', $2::date)
     group by category`,
    [userId, period, monthsBack]
  )
  return Object.fromEntries(rows.map((row) => [row.category, Number(row.total_cents) / 100 / monthsBack]))
}

export async function listTransactionsSince(userId, since) {
  const { rows } = await pool.query(
    `select *, to_char(rate_date, 'YYYY-MM-DD') as rate_date_text from public.transactions
     where user_id = $1 and deleted_at is null and occurred_at >= $2
     order by occurred_at desc`,
    [userId, since]
  )
  return rows.map((row) => toJSON(row, []))
}

export async function getCategorySpendCentsForMonth(userId, period) {
  const { rows } = await pool.query(
    `select category,
            greatest(sum(${SPEND_CENTS}), 0)::bigint as total_cents
     from public.transactions
     where user_id = $1 and deleted_at is null
       and occurred_at >= date_trunc('month', $2::date)
       and occurred_at < date_trunc('month', $2::date) + interval '1 month'
     group by category`,
    [userId, period]
  )
  return new Map(rows.map((row) => [row.category, Number(row.total_cents)]))
}

export async function listSharedTransactionsForHousehold(householdId, { skip = 0, limit = 2000 } = {}) {
  const { rows } = await pool.query(
    `select *, to_char(rate_date, 'YYYY-MM-DD') as rate_date_text from public.transactions
     where household_id = $1 and deleted_at is null
     order by occurred_at desc
     limit $2 offset $3`,
    [householdId, limit, skip]
  )
  const itemsByTransaction = await fetchItemsByTransactionIds(rows.map((r) => r.id))
  return rows.map((row) => toJSON(row, itemsByTransaction.get(row.id) || []))
}

export async function sumHouseholdSpendingByCategory(householdId, period) {
  const { rows } = await pool.query(
    `select category,
            sum(${SPEND_CENTS})::bigint as total_cents
     from public.transactions
     where household_id = $1 and deleted_at is null
       and occurred_at >= date_trunc('month', $2::date)
       and occurred_at < date_trunc('month', $2::date) + interval '1 month'
     group by category
     having sum(${SPEND_CENTS}) > 0
     order by total_cents desc`,
    [householdId, period]
  )
  return rows.map((row) => ({ category: row.category, amount: Number(row.total_cents) / 100 }))
}

export async function getHouseholdCategoryAverages(householdId, period, monthsBack = 3) {
  const { rows } = await pool.query(
    `select category,
            sum(${SPEND_CENTS})::bigint as total_cents
     from public.transactions
     where household_id = $1 and deleted_at is null
       and occurred_at >= date_trunc('month', $2::date) - ($3::text || ' months')::interval
       and occurred_at < date_trunc('month', $2::date)
     group by category`,
    [householdId, period, monthsBack]
  )
  return Object.fromEntries(rows.map((row) => [row.category, Number(row.total_cents) / 100 / monthsBack]))
}

export async function getHouseholdMonthlySummary(householdId, period) {
  const { rows } = await pool.query(
    `select
       coalesce(sum(${INCOME_CENTS}), 0)::bigint as income_cents,
       coalesce(sum(${SAVED_CENTS}), 0)::bigint as saved_cents,
       coalesce(sum(${SPEND_CENTS}), 0)::bigint as expense_cents
     from public.transactions
     where household_id = $1 and deleted_at is null
       and occurred_at >= date_trunc('month', $2::date)
       and occurred_at < date_trunc('month', $2::date) + interval '1 month'`,
    [householdId, period]
  )
  const row = rows[0]
  return { income: Number(row.income_cents) / 100, expenses: Number(row.expense_cents) / 100, saved: Number(row.saved_cents) / 100 }
}

export async function createTransaction(
  userId,
  {
    date,
    vendor,
    category,
    amount,
    type,
    accountId,
    transferAccountId,
    paymentMethod,
    subcategory,
    tags,
    description,
    notes,
    receiptImage,
    receiptId,
    groupExpenseId,
    items,
    householdId,
    originalCurrency,
    originalAmount,
    exchangeRate,
    rateDate,
    rateSource,
  }
) {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const { rows } = await client.query(
      `insert into public.transactions
         (user_id, household_id, occurred_at, vendor, category, amount_cents, type, account_id, transfer_account_id, payment_method, subcategory, tags, description, notes, receipt_image_url, receipt_id, original_currency, original_amount_cents, exchange_rate, rate_date, rate_source, group_expense_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
       returning *, to_char(rate_date, 'YYYY-MM-DD') as rate_date_text`,
      [
        userId,
        householdId || null,
        date || new Date(),
        vendor,
        category,
        Math.round(amount * 100),
        type || 'expense',
        accountId || null,
        transferAccountId || null,
        paymentMethod || null,
        subcategory || null,
        tags || [],
        description || '',
        notes || null,
        receiptImage || null,
        receiptId || null,
        originalCurrency || null,
        originalAmount != null ? Math.round(originalAmount * 100) : null,
        exchangeRate ?? null,
        rateDate || null,
        rateSource || null,
        groupExpenseId || null,
      ]
    )
    const transaction = rows[0]
    const insertedItems = await insertItems(client, transaction.id, items)
    await client.query('commit')
    return toJSON(transaction, insertedItems)
  } catch (err) {
    await client.query('rollback')
    throw err
  } finally {
    client.release()
  }
}

const AI_CONFIRM_DEDUPE_WINDOW_SECONDS = 10
export async function findRecentDuplicateTransaction(userId, { vendor, category, amount, type, date }) {
  const { rows } = await pool.query(
    `select *, to_char(rate_date, 'YYYY-MM-DD') as rate_date_text
       from public.transactions
      where user_id = $1
        and vendor = $2
        and category = $3
        and amount_cents = $4
        and type = $5
        and occurred_at = $6
        and created_at > now() - ($7 || ' seconds')::interval
      order by created_at desc
      limit 1`,
    [userId, vendor, category, Math.round(amount * 100), type, date, AI_CONFIRM_DEDUPE_WINDOW_SECONDS]
  )
  return rows[0] ? toJSON(rows[0], []) : null
}

// One multi-row INSERT per chunk instead of one round trip per row. 13 params per
// row keeps a 500-row chunk well under Postgres' 65,535 bind-parameter limit.
const BULK_CHUNK_ROWS = 500

export async function createTransactionsBulk(userId, rows) {
  if (rows.length === 0) return []
  const client = await pool.connect()
  try {
    await client.query('begin')
    const inserted = []
    for (let start = 0; start < rows.length; start += BULK_CHUNK_ROWS) {
      const chunk = rows.slice(start, start + BULK_CHUNK_ROWS)
      const params = []
      const tuples = chunk.map((row) => {
        params.push(
          userId,
          row.date || new Date(),
          row.vendor,
          row.category,
          Math.round(row.amount * 100),
          row.type || 'expense',
          row.accountId || null,
          row.transferAccountId || null,
          row.paymentMethod || null,
          row.subcategory || null,
          row.tags || [],
          row.description || '',
          row.notes || null
        )
        const base = params.length - 13
        return `(${Array.from({ length: 13 }, (_, i) => `$${base + i + 1}`).join(', ')})`
      })
      const { rows: resultRows } = await client.query(
        `insert into public.transactions
           (user_id, occurred_at, vendor, category, amount_cents, type, account_id, transfer_account_id, payment_method, subcategory, tags, description, notes)
         values ${tuples.join(', ')}
         returning *`,
        params
      )
      inserted.push(...resultRows)
    }
    await client.query('commit')
    return inserted.map((row) => toJSON(row, []))
  } catch (err) {
    await client.query('rollback')
    throw err
  } finally {
    client.release()
  }
}

async function insertItems(client, transactionId, items) {
  if (!items || items.length === 0) return []
  const inserted = []
  for (const item of items) {
    const { rows } = await client.query(
      `insert into public.transaction_items (transaction_id, name, unit_price_cents, quantity)
       values ($1, $2, $3, $4)
       returning *`,
      [transactionId, item.name || null, item.price != null ? Math.round(item.price * 100) : null, 1]
    )
    inserted.push(rows[0])
  }
  return inserted
}

const UPDATABLE_COLUMNS = {
  date: 'occurred_at',
  vendor: 'vendor',
  category: 'category',
  type: 'type',
  accountId: 'account_id',
  transferAccountId: 'transfer_account_id',
  paymentMethod: 'payment_method',
  subcategory: 'subcategory',
  tags: 'tags',
  description: 'description',
  notes: 'notes',
  receiptImage: 'receipt_image_url',
  householdId: 'household_id',
  originalCurrency: 'original_currency',
  exchangeRate: 'exchange_rate',
  rateDate: 'rate_date',
  rateSource: 'rate_source',
}

const NULLABLE_CLEARABLE_FIELDS = new Set(['householdId', 'accountId', 'transferAccountId', 'paymentMethod', 'subcategory'])

export async function getTransactionAccounts(id, userId) {
  const { rows } = await pool.query(
    `select type, account_id, transfer_account_id from public.transactions
     where id = $1 and deleted_at is null and ${OWNER_OR_SHARED_EDITOR_CLAUSE.replaceAll('$USER_ID', '$2')}`,
    [id, userId]
  )
  return rows[0] ? { type: rows[0].type, accountId: rows[0].account_id, transferAccountId: rows[0].transfer_account_id } : null
}

export async function updateTransaction(id, userId, updates) {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const sets = []
    const values = []
    for (const [key, column] of Object.entries(UPDATABLE_COLUMNS)) {
      if (updates[key] !== undefined) {
        values.push(NULLABLE_CLEARABLE_FIELDS.has(key) ? updates[key] || null : updates[key])
        sets.push(`${column} = $${values.length}`)
      }
    }
    if (updates.amount !== undefined) {
      values.push(Math.round(updates.amount * 100))
      sets.push(`amount_cents = $${values.length}`)
    }
    if (updates.originalAmount !== undefined) {
      values.push(Math.round(updates.originalAmount * 100))
      sets.push(`original_amount_cents = $${values.length}`)
    }

    let transaction
    if (sets.length > 0) {
      sets.push('updated_at = now()')
      values.push(id, userId)
      const idPlaceholder = `$${values.length - 1}`
      const userPlaceholder = `$${values.length}`
      const whereClause = OWNER_OR_SHARED_EDITOR_CLAUSE.replaceAll('$USER_ID', userPlaceholder)
      let concurrencyClause = ''
      if (updates.expectedUpdatedAt !== undefined) {
        values.push(updates.expectedUpdatedAt)
        // The client only ever holds a millisecond-precision copy; Postgres stores microseconds.
        concurrencyClause = ` and date_trunc('milliseconds', updated_at) = $${values.length}`
      }
      const { rows } = await client.query(
        `update public.transactions set ${sets.join(', ')}
         where id = ${idPlaceholder} and deleted_at is null and ${whereClause}${concurrencyClause}
         returning *, to_char(rate_date, 'YYYY-MM-DD') as rate_date_text`,
        values
      )
      transaction = rows[0]

      if (!transaction && updates.expectedUpdatedAt !== undefined) {
        const current = await client.query(
          `select *, to_char(rate_date, 'YYYY-MM-DD') as rate_date_text from public.transactions
           where id = $1 and deleted_at is null and ${OWNER_OR_SHARED_EDITOR_CLAUSE.replaceAll('$USER_ID', '$2')}`,
          [id, userId]
        )
        if (current.rows[0]) {
          throw new TransactionConflictError(toJSON(current.rows[0]))
        }
      }
    } else {
      const { rows } = await client.query(
        `select *, to_char(rate_date, 'YYYY-MM-DD') as rate_date_text from public.transactions
         where id = $1 and deleted_at is null and ${OWNER_OR_SHARED_EDITOR_CLAUSE.replaceAll('$USER_ID', '$2')}`,
        [id, userId]
      )
      transaction = rows[0]
    }

    if (!transaction) {
      await client.query('rollback')
      return null
    }

    let items
    if (updates.items !== undefined) {
      await client.query('delete from public.transaction_items where transaction_id = $1', [id])
      items = await insertItems(client, id, updates.items)
    } else {
      const { rows } = await client.query('select * from public.transaction_items where transaction_id = $1', [id])
      items = rows
    }

    await client.query('commit')
    return toJSON(transaction, items)
  } catch (err) {
    await client.query('rollback')
    throw err
  } finally {
    client.release()
  }
}

export async function deleteTransaction(id, userId) {
  const { rowCount } = await pool.query(
    `update public.transactions set deleted_at = now()
     where id = $1 and deleted_at is null and ${OWNER_OR_SHARED_EDITOR_CLAUSE.replaceAll('$USER_ID', '$2')}`,
    [id, userId]
  )
  return rowCount > 0
}

// Carries a group expense's edits over to the caller's personal copy of it. Row-level
// security limits this to the caller's own transaction, so other members' copies are untouched.
export async function syncGroupExpenseTransaction(groupExpenseId, { vendor, category, occurredAt }) {
  await pool.query(
    `update public.transactions
        set vendor = coalesce($2, vendor),
            category = coalesce($3, category),
            occurred_at = coalesce($4, occurred_at),
            updated_at = now()
      where group_expense_id = $1`,
    [groupExpenseId, vendor ?? null, category ?? null, occurredAt ?? null]
  )
}
