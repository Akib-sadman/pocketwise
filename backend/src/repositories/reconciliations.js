import { pool } from '../config/postgres.js'

function toJSON(row) {
  return {
    id: row.id,
    accountId: row.account_id,
    statementDate: row.statement_date_text,
    statementBalance: Number(row.statement_balance_cents) / 100,
    computedBalance: Number(row.computed_balance_cents) / 100,
    difference: Number(row.difference_cents) / 100,
    status: row.status,
    explanation: row.explanation || undefined,
    createdAt: row.created_at,
  }
}

const RECONCILIATION_COLUMNS = `id, account_id, statement_balance_cents, computed_balance_cents, difference_cents, status, explanation, created_at, to_char(statement_date, 'YYYY-MM-DD') as statement_date_text`

export async function createReconciliation(accountId, { statementDate, statementBalanceCents, computedBalanceCents, differenceCents, status, explanation }) {
  const { rows } = await pool.query(
    `insert into public.account_reconciliations (account_id, user_id, statement_date, statement_balance_cents, computed_balance_cents, difference_cents, status, explanation)
     select $1, a.user_id, $2, $3, $4, $5, $6, $7 from public.accounts a where a.id = $1
     returning ${RECONCILIATION_COLUMNS}`,
    [accountId, statementDate, statementBalanceCents, computedBalanceCents, differenceCents, status, explanation || null]
  )
  return toJSON(rows[0])
}

export async function listReconciliationsForAccount(accountId, userId) {
  const { rows } = await pool.query(
    `select ${RECONCILIATION_COLUMNS} from public.account_reconciliations where account_id = $1 and user_id = $2 order by created_at desc`,
    [accountId, userId]
  )
  return rows.map(toJSON)
}

export async function listAllTransactionsTouchingAccount(accountId, userId) {
  const { rows } = await pool.query(
    `select id, type, amount_cents, account_id, transfer_account_id, occurred_at, vendor, description, is_reconciled
     from public.transactions
     where (account_id = $1 or transfer_account_id = $1) and user_id = $2 and deleted_at is null
     order by occurred_at asc`,
    [accountId, userId]
  )
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    amountCents: r.amount_cents,
    accountId: r.account_id,
    transferAccountId: r.transfer_account_id,
    occurredAt: r.occurred_at,
    vendor: r.vendor,
    description: r.description,
    isReconciled: r.is_reconciled,
  }))
}

export async function setTransactionReconciled(transactionId, userId, accountId, reconciled) {
  const { rows } = await pool.query(
    `update public.transactions
     set is_reconciled = $1, reconciled_at = case when $1 then now() else null end
     where id = $2 and user_id = $3 and (account_id = $4 or transfer_account_id = $4) and deleted_at is null
     returning id, is_reconciled, reconciled_at`,
    [reconciled, transactionId, userId, accountId]
  )
  if (!rows[0]) return null
  return { id: rows[0].id, isReconciled: rows[0].is_reconciled, reconciledAt: rows[0].reconciled_at }
}
