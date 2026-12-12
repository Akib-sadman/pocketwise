export function mapRowToExpenseInput(row, accountsByName) {
  const errors = []
  let amount
  let type = row.type || undefined

  const hasAmount = row.amount !== undefined && row.amount !== ''
  const hasDebit = row.debit !== undefined && row.debit !== ''
  const hasCredit = row.credit !== undefined && row.credit !== ''

  if (hasAmount) {
    amount = Number(row.amount)
  } else if (hasDebit || hasCredit) {
    const debit = Number(row.debit || 0)
    const credit = Number(row.credit || 0)
    if (debit > 0 && credit === 0) {
      amount = debit
      type = 'expense'
    } else if (credit > 0 && debit === 0) {
      amount = credit
      type = 'income'
    } else {
      errors.push('Row must have exactly one of debit or credit set, not both and not neither')
    }
  } else {
    errors.push('Missing an amount column (or debit/credit columns)')
  }

  let accountId
  const accountName = row.account ? String(row.account).trim() : ''
  if (accountName) {
    accountId = accountsByName.get(accountName.toLowerCase())
    if (!accountId) errors.push(`Unknown account "${accountName}" - it must already exist and belong to you`)
  }

  const tags = row.tags
    ? String(row.tags)
        .split(/[;,]/)
        .map((t) => t.trim())
        .filter(Boolean)
    : undefined

  const input = {
    vendor: row.vendor,
    category: row.category,
    amount: Number.isFinite(amount) ? amount : undefined,
    type,
    date: row.date || undefined,
    accountId,
    paymentMethod: row.paymentmethod || undefined,
    subcategory: row.subcategory || undefined,
    notes: row.notes || undefined,
    tags,
  }

  return { input, errors }
}

export function dateOnlyKeyUTC(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

export function isPossibleDuplicate(candidate, existingTransactions) {
  const candidateVendor = candidate.vendor.trim().toLowerCase()
  const candidateAmountCents = Math.round(candidate.amount * 100)
  const candidateDateKey = dateOnlyKeyUTC(candidate.date)

  return existingTransactions.find(
    (t) =>
      t.vendor.trim().toLowerCase() === candidateVendor &&
      Math.round(t.amount * 100) === candidateAmountCents &&
      dateOnlyKeyUTC(new Date(t.date)) === candidateDateKey
  )
}
