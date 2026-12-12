import { pool } from '../config/postgres.js'

const EXPENSE_COLUMNS = `id, group_id, description, amount_cents, paid_by, category,
  to_char(expense_date, 'YYYY-MM-DD') as expense_date,
  split_type, created_by, created_at, updated_at`

function expenseToJSON(row) {
  return {
    id: row.id,
    groupId: row.group_id,
    description: row.description,
    amount: row.amount_cents / 100,
    paidBy: row.paid_by,
    category: row.category || undefined,
    expenseDate: row.expense_date,
    splitType: row.split_type,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function shareToJSON(row) {
  return {
    id: row.id,
    groupExpenseId: row.group_expense_id,
    groupMemberId: row.group_member_id,
    amount: row.share_cents / 100,
  }
}

function itemToJSON(row) {
  return {
    id: row.id,
    groupExpenseId: row.group_expense_id,
    name: row.name,
    amount: row.amount_cents / 100,
    memberIds: row.member_ids || [],
  }
}

export async function createGroupExpense(groupId, userId, { description, amountCents, paidBy, category, expenseDate, splitType }, computedShares, displayItems) {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const expenseResult = await client.query(
      `insert into public.group_expenses (group_id, description, amount_cents, paid_by, category, expense_date, split_type, created_by)
       values ($1, $2, $3, $4, $5, coalesce($6, current_date), $7, $8)
       returning *`,
      [groupId, description, amountCents, paidBy, category ?? null, expenseDate ?? null, splitType, userId]
    )
    const expenseId = expenseResult.rows[0].id
    for (const share of computedShares) {
      await client.query(
        `insert into public.group_expense_shares (group_expense_id, group_member_id, share_cents) values ($1, $2, $3)`,
        [expenseId, share.groupMemberId, share.shareCents]
      )
    }
    if (displayItems) {
      for (const item of displayItems) {
        const itemResult = await client.query(
          `insert into public.group_expense_items (group_expense_id, name, amount_cents) values ($1, $2, $3) returning id`,
          [expenseId, item.name, item.amountCents]
        )
        const itemId = itemResult.rows[0].id
        for (const memberId of item.memberIds) {
          await client.query(
            `insert into public.group_expense_item_members (item_id, group_member_id) values ($1, $2)`,
            [itemId, memberId]
          )
        }
      }
    }
    await client.query('commit')
    const { rows } = await client.query(`select ${EXPENSE_COLUMNS} from public.group_expenses where id = $1`, [expenseId])
    return expenseToJSON(rows[0])
  } catch (err) {
    await client.query('rollback')
    throw err
  } finally {
    client.release()
  }
}

export async function findGroupExpenseById(id) {
  const { rows } = await pool.query(`select ${EXPENSE_COLUMNS} from public.group_expenses where id = $1`, [id])
  return rows[0] ? expenseToJSON(rows[0]) : null
}

export async function listExpensesForGroup(groupId) {
  const { rows } = await pool.query(
    `select ${EXPENSE_COLUMNS} from public.group_expenses where group_id = $1 order by expense_date desc, created_at desc`,
    [groupId]
  )
  return rows.map(expenseToJSON)
}

// Newest first, same order as listExpensesForGroup, but only the first `limit`.
export async function listRecentExpensesForGroup(groupId, limit) {
  const { rows } = await pool.query(
    `select ${EXPENSE_COLUMNS} from public.group_expenses where group_id = $1 order by expense_date desc, created_at desc limit $2`,
    [groupId, limit]
  )
  return rows.map(expenseToJSON)
}

export async function listSharesForExpenses(expenseIds) {
  if (expenseIds.length === 0) return []
  const { rows } = await pool.query(
    `select * from public.group_expense_shares where group_expense_id = any($1::uuid[])`,
    [expenseIds]
  )
  return rows.map(shareToJSON)
}

export async function listItemsForExpenses(expenseIds) {
  if (expenseIds.length === 0) return []
  const { rows } = await pool.query(
    `select i.*, coalesce(array_agg(m.group_member_id) filter (where m.group_member_id is not null), '{}') as member_ids
     from public.group_expense_items i
     left join public.group_expense_item_members m on m.item_id = i.id
     where i.group_expense_id = any($1::uuid[])
     group by i.id
     order by i.created_at asc`,
    [expenseIds]
  )
  return rows.map(itemToJSON)
}

export async function updateGroupExpense(id, data) {
  const { description, category, expenseDate } = data
  const categoryProvided = Object.prototype.hasOwnProperty.call(data, 'category')
  const { rows } = await pool.query(
    `with updated as (
       update public.group_expenses
       set description = coalesce($1, description),
           category = case when $2 then $3 else category end,
           expense_date = coalesce($4, expense_date),
           updated_at = now()
       where id = $5
       returning *
     )
     select ${EXPENSE_COLUMNS} from updated`,
    [description ?? null, categoryProvided, category ?? null, expenseDate ?? null, id]
  )
  return rows[0] ? expenseToJSON(rows[0]) : null
}

export async function deleteGroupExpense(id) {
  const { rowCount } = await pool.query('delete from public.group_expenses where id = $1', [id])
  return rowCount > 0
}
