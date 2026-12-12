import { accountBelongsToUser, getAccountById } from '../repositories/accounts.js'
import {
  createReconciliation,
  listReconciliationsForAccount,
  listAllTransactionsTouchingAccount,
  setTransactionReconciled,
} from '../repositories/reconciliations.js'
import { computeBalanceAsOf, computeDifferenceCents, reconciliationStatus, suggestMatchingTransactions } from '../lib/reconciliationCalculator.js'
import { explainFinding } from '../lib/proactiveAlertShared.js'

function toSuggestion(t) {
  return { id: t.id, vendor: t.vendor, description: t.description, amount: t.amountCents / 100, type: t.type, date: t.occurredAt }
}

export async function runAccountReconciliation(userId, accountId, { statementDate, statementBalance }) {
  const account = await getAccountById(accountId, userId)
  if (!account) return null

  const transactions = await listAllTransactionsTouchingAccount(accountId, userId)

  const asOfDateExclusive = new Date(`${statementDate}T00:00:00.000Z`)
  asOfDateExclusive.setUTCDate(asOfDateExclusive.getUTCDate() + 1)

  const startingBalanceCents = Math.round(account.startingBalance * 100)
  const computedBalanceCents = computeBalanceAsOf(startingBalanceCents, transactions, accountId, asOfDateExclusive)
  const statementBalanceCents = Math.round(statementBalance * 100)
  const differenceCents = computeDifferenceCents(statementBalanceCents, computedBalanceCents)
  const status = reconciliationStatus(differenceCents)

  const unreconciled = transactions.filter((t) => !t.isReconciled && t.occurredAt < asOfDateExclusive)
  const suggestions = suggestMatchingTransactions(differenceCents, unreconciled, accountId)

  let explanation = null
  if (status === 'discrepancy') {
    const differenceAmount = differenceCents / 100
    explanation = await explainFinding({
      title: `Reconciliation discrepancy on ${account.name}`,
      summary: `As of ${statementDate}, the real-world statement balance is ${statementBalance.toFixed(2)} ${account.currency} but ${account.name} shows ${(computedBalanceCents / 100).toFixed(2)} ${account.currency} in the app - a difference of ${differenceAmount.toFixed(2)} ${account.currency}.`,
      evidence: {
        accountName: account.name,
        currency: account.currency,
        statementDate,
        statementBalance,
        computedBalance: computedBalanceCents / 100,
        differenceAmount,
        matchingTransactionCount: suggestions.length,
      },
    })
  }

  const record = await createReconciliation(accountId, {
    statementDate,
    statementBalanceCents,
    computedBalanceCents,
    differenceCents,
    status,
    explanation,
  })

  return { ...record, suggestions: suggestions.map(toSuggestion) }
}

export async function listAccountReconciliations(userId, accountId) {
  if (!(await accountBelongsToUser(accountId, userId))) return null
  return listReconciliationsForAccount(accountId, userId)
}

export async function markTransactionReconciled(userId, accountId, transactionId, reconciled) {
  if (!(await accountBelongsToUser(accountId, userId))) return { accountFound: false, transaction: null }
  const transaction = await setTransactionReconciled(transactionId, userId, accountId, reconciled)
  return { accountFound: true, transaction }
}
