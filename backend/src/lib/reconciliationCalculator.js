
export function computeBalanceAsOf(startingBalanceCents, transactions, accountId, asOfDateExclusive) {
  let cents = startingBalanceCents
  for (const t of transactions) {
    if (t.occurredAt >= asOfDateExclusive) continue
    cents += signedEffectCents(t, accountId)
  }
  return cents
}

export function signedEffectCents(t, accountId) {
  let cents = 0
  if (t.accountId === accountId) {
    if (t.type === 'expense' || t.type === 'transfer') cents -= t.amountCents
    else if (t.type === 'income' || t.type === 'refund') cents += t.amountCents
  }
  if (t.transferAccountId === accountId && t.type === 'transfer') cents += t.amountCents
  return cents
}

export function computeDifferenceCents(statementBalanceCents, computedBalanceCents) {
  return statementBalanceCents - computedBalanceCents
}

export function reconciliationStatus(differenceCents) {
  return differenceCents === 0 ? 'balanced' : 'discrepancy'
}

export function suggestMatchingTransactions(differenceCents, unreconciledTransactions, accountId) {
  if (differenceCents === 0) return []
  const targetMagnitude = Math.abs(differenceCents)
  return unreconciledTransactions.filter((t) => Math.abs(signedEffectCents(t, accountId)) === targetMagnitude)
}
