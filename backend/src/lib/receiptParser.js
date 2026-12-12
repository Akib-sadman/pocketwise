
import { KNOWN_BUDGET_CATEGORIES } from '../schemas/budget.js'
import { PAYMENT_METHODS } from '../schemas/expense.js'

const CURRENCY_SYMBOLS = [
  { pattern: /৳|tk\.?\b/i, code: 'BDT' },
  { pattern: /\$/, code: 'USD' },
  { pattern: /€/, code: 'EUR' },
  { pattern: /£/, code: 'GBP' },
  { pattern: /₹/, code: 'INR' },
]

const PAYMENT_METHOD_KEYWORDS = [
  { pattern: /\b(visa|mastercard|amex|credit card|debit card|card)\b/i, value: 'card' },
  { pattern: /\b(bkash|nagad|rocket|mobile wallet|mobile banking)\b/i, value: 'mobile_wallet' },
  { pattern: /\b(bank transfer|wire transfer|neft|rtgs)\b/i, value: 'bank_transfer' },
  { pattern: /\bcash\b/i, value: 'cash' },
]

const CATEGORY_KEYWORDS = {
  groceries: ['SUPERSHOP', 'AGORA', 'MEENA', 'SWAPNO', 'WALMART', 'KROGER', 'WHOLE FOODS', 'TRADER', 'MARKET', 'GROCERY'],
  food: ['RESTAURANT', 'CAFE', 'STARBUCKS', 'MCDONALD', 'BURGER', 'PIZZA', 'KFC', 'BIRYANI', 'DINER', 'BAKERY'],
  transport: ['UBER', 'PATHAO', 'TAXI', 'CNG', 'FUEL', 'PETROL', 'SHELL', 'FILLING STATION', 'RAILWAY', 'BUS'],
  shopping: ['TARGET', 'BEST BUY', 'MALL', 'DEPARTMENT STORE', 'FASHION', 'CLOTHING'],
  bills: ['ELECTRIC', 'DESCO', 'WASA', 'INTERNET', 'WIFI', 'BROADBAND', 'UTILITY'],
  healthcare: ['PHARMACY', 'CVS', 'WALGREENS', 'HOSPITAL', 'CLINIC', 'DRUG'],
  education: ['SCHOOL', 'COLLEGE', 'UNIVERSITY', 'BOOKSTORE', 'TUITION'],
  travel: ['AIRLINES', 'AIRWAYS', 'TRAVEL', 'HOTEL', 'RESORT'],
  entertainment: ['CINEMA', 'MOVIE', 'THEATRE', 'GAME ZONE'],
}

const AMOUNT_CAPTURE = '(\\d+(?:,\\d{3})*(?:\\.\\d{1,2})?)'

function toCents(numberLike) {
  const n = Number.parseFloat(String(numberLike).replace(/,/g, ''))
  if (!Number.isFinite(n) || n < 0) return null
  return Math.round(n * 100)
}

function detectCurrency(text) {
  for (const { pattern, code } of CURRENCY_SYMBOLS) {
    if (pattern.test(text)) return code
  }
  return 'BDT'
}

function extractMerchant(lines) {
  const candidates = lines.slice(0, 5).filter((l) => {
    const trimmed = l.trim()
    if (trimmed.length < 2 || trimmed.length > 60) return false
    if (/^\d/.test(trimmed)) return false
    if (/^(receipt|invoice|tax invoice|bill)\b/i.test(trimmed)) return false
    return /[a-zA-Z]{2,}/.test(trimmed)
  })
  if (candidates.length === 0) return { value: null, confidence: 0 }
  const value = candidates[0].trim()
  const confidence = /^[A-Z0-9\s&.'-]{4,}$/.test(value) ? 0.85 : value.length >= 4 ? 0.6 : 0.35
  return { value, confidence }
}

const DATE_PATTERNS = [
  /(\d{4})-(\d{1,2})-(\d{1,2})/, 
  // Anchored so they cannot match the tail of a longer number, e.g. "26-02-30" inside the ISO date 2026-02-30.
  /(?<![\d/])(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?!\d)/,
  /(?<![\d-])(\d{1,2})-(\d{1,2})-(\d{2,4})(?!\d)/,
]

function extractDate(text) {
  for (const pattern of DATE_PATTERNS) {
    const match = text.match(pattern)
    if (!match) continue
    let year, month, day
    let ambiguous = false
    if (pattern === DATE_PATTERNS[0]) {
      ;[, year, month, day] = match
    } else {
      // Day-first is the local convention; only a second part above 12 forces month-first.
      const [, first, second, y] = match
      year = y
      if (Number(second) > 12) [month, day] = [first, second]
      else [day, month] = [first, second]
      ambiguous = Number(first) <= 12 && Number(second) <= 12 && first !== second
    }
    const y = year.length === 2 ? Number(`20${year}`) : Number(year)
    const m = Number(month)
    const d = Number(day)
    if (m < 1 || m > 12 || d < 1 || d > 31) continue
    const roundTrip = new Date(Date.UTC(y, m - 1, d))
    if (roundTrip.getUTCFullYear() !== y || roundTrip.getUTCMonth() !== m - 1 || roundTrip.getUTCDate() !== d) continue
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const confidence = pattern === DATE_PATTERNS[0] ? 0.9 : ambiguous ? 0.5 : 0.65
    return { value: iso, confidence }
  }
  return { value: null, confidence: 0 }
}

const TOTAL_PATTERNS = [
  new RegExp(`\\bgrand\\s*total[:\\s]*[৳$€£₹]?\\s*${AMOUNT_CAPTURE}`, 'i'),
  // not "Sub Total", which would otherwise be read as the final total
  new RegExp(`(?<!\\bsub[\\s-]*)\\btotal[:\\s]*[৳$€£₹]?\\s*${AMOUNT_CAPTURE}`, 'i'),
  new RegExp(`\\bamount\\s*due[:\\s]*[৳$€£₹]?\\s*${AMOUNT_CAPTURE}`, 'i'),
]

function extractAmountField(lines, patterns) {
  for (const line of lines) {
    for (const pattern of patterns) {
      const match = line.match(pattern)
      if (match) {
        const cents = toCents(match[1])
        if (cents !== null && cents > 0) return { value: cents, confidence: 0.9 }
      }
    }
  }
  return { value: null, confidence: 0 }
}

function extractTotalWithFallback(lines) {
  const direct = extractAmountField(lines, TOTAL_PATTERNS)
  if (direct.value !== null) return direct

  let largest = null
  for (const line of lines) {
    const matches = line.matchAll(/[৳$€£₹]?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})\b/g)
    for (const m of matches) {
      const cents = toCents(m[1])
      if (cents !== null && (largest === null || cents > largest)) largest = cents
    }
  }
  return largest !== null ? { value: largest, confidence: 0.45 } : { value: null, confidence: 0 }
}

const SUBTOTAL_PATTERNS = [new RegExp(`\\bsub\\s*-?\\s*total[:\\s]*[৳$€£₹]?\\s*${AMOUNT_CAPTURE}`, 'i')]
const TAX_PATTERNS = [new RegExp(`\\b(?:vat|tax|gst)[:\\s]*[৳$€£₹]?\\s*${AMOUNT_CAPTURE}`, 'i')]

const SUMMARY_LINE = /^(total|grand\s*total|sub\s*-?\s*total|tax|vat|gst|change|cash|card|amount\s*due|balance)\b/i

// OCR.space reads a wide receipt a column at a time: every name, then every price, with no line holding both. Each
// line's position on the page puts the rows back together.
export function rowsFromOverlay(overlay) {
  const lines = (overlay?.Lines ?? [])
    .filter((line) => line.Words?.length)
    .map((line) => {
      const top = Math.min(...line.Words.map((w) => w.Top))
      const bottom = Math.max(...line.Words.map((w) => w.Top + w.Height))
      return { text: line.LineText, left: Math.min(...line.Words.map((w) => w.Left)), middle: (top + bottom) / 2, height: bottom - top }
    })
  if (lines.length === 0) return null

  const rows = []
  for (const line of lines.sort((a, b) => a.middle - b.middle)) {
    const row = rows[rows.length - 1]
    if (row && Math.abs(line.middle - row.middle) < Math.min(line.height, row.height) / 2) row.parts.push(line)
    else rows.push({ middle: line.middle, height: line.height, parts: [line] })
  }
  return rows.map((row) => row.parts.sort((a, b) => a.left - b.left).map((part) => part.text).join(' ')).join('\n')
}

function extractLineItems(lines) {
  const items = []
  const itemPattern = /^(.{2,60}?)\s+[৳$€£₹]?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})\s*$/
  for (const line of lines) {
    const trimmed = line.trim()
    if (SUMMARY_LINE.test(trimmed)) continue
    const match = trimmed.match(itemPattern)
    if (!match) continue
    const name = match[1].trim()
    const unitPriceCents = toCents(match[2])
    if (unitPriceCents === null || unitPriceCents <= 0) continue
    if (!/[a-zA-Z]{2,}/.test(name)) continue 
    const confidence = name.length >= 3 && /^[a-zA-Z0-9\s&.'/-]+$/.test(name) ? 0.75 : 0.4
    items.push({ name, unitPriceCents, quantity: 1, confidence })
  }
  return items.slice(0, 200) 
}

function detectPaymentMethod(text) {
  for (const { pattern, value } of PAYMENT_METHOD_KEYWORDS) {
    if (pattern.test(text)) return { value, confidence: 0.7 }
  }
  return { value: null, confidence: 0 }
}

function suggestCategory(merchant, lineItems) {
  const haystack = `${merchant || ''} ${lineItems.map((i) => i.name).join(' ')}`.toUpperCase()
  for (const category of KNOWN_BUDGET_CATEGORIES) {
    const keywords = CATEGORY_KEYWORDS[category]
    if (keywords?.some((k) => haystack.includes(k))) return category
  }
  return 'other'
}

export function parseOcrText(rawText) {
  const text = rawText || ''
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)

  const merchant = extractMerchant(lines)
  const receiptDate = extractDate(text)
  const total = extractTotalWithFallback(lines)
  const subtotal = extractAmountField(lines, SUBTOTAL_PATTERNS)
  const tax = extractAmountField(lines, TAX_PATTERNS)
  const lineItems = extractLineItems(lines)
  const paymentMethod = detectPaymentMethod(text)
  const currency = detectCurrency(text)

  return {
    merchant: merchant.value,
    receiptDate: receiptDate.value,
    totalCents: total.value,
    subtotalCents: subtotal.value,
    taxCents: tax.value,
    currency,
    paymentMethod: PAYMENT_METHODS.includes(paymentMethod.value) ? paymentMethod.value : null,
    lineItems: lineItems.map(({ name, unitPriceCents, quantity, confidence }) => ({ name, unitPriceCents, quantity, confidence })),
    suggestedCategory: suggestCategory(merchant.value, lineItems),
    fieldConfidence: {
      merchant: merchant.confidence,
      receiptDate: receiptDate.confidence,
      total: total.confidence,
      subtotal: subtotal.value !== null ? subtotal.confidence : null,
      tax: tax.value !== null ? tax.confidence : null,
      paymentMethod: paymentMethod.value !== null ? paymentMethod.confidence : null,
    },
    rawText: text,
  }
}
