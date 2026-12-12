export function getCurrencySymbol(code?: string): string {
  const symbols: Record<string, string> = {
    BDT: "৳", USD: "$", EUR: "€", GBP: "£", JPY: "¥", INR: "₹", CAD: "C$", AUD: "A$",
  }
  if (!code) return "৳"
  return symbols[code] || code
}

/**
 * Formats a money amount with the sign in front of the symbol and a real minus
 * sign, so negatives read "−৳890" everywhere instead of a mix of "৳-890" and "-৳890".
 */
export function formatMoney(amount: number, symbol: string, opts: { showPlus?: boolean; exact?: boolean } = {}): string {
  // Whole units by default; `exact` keeps the cents (to 2 places) when there are any, for amounts the user just typed.
  const cents = Math.round(amount * 100)
  const showCents = !!opts.exact && cents % 100 !== 0
  const rounded = showCents ? cents / 100 : Math.round(amount)
  const body = `${symbol}${Math.abs(rounded).toLocaleString(undefined, showCents ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : undefined)}`
  if (rounded < 0) return `−${body}`
  if (rounded > 0 && opts.showPlus) return `+${body}`
  return body
}
