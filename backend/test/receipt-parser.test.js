import { describe, it, expect } from 'vitest'
import { parseOcrText, rowsFromOverlay } from '../src/lib/receiptParser.js'

describe('receiptParser.parseOcrText', () => {
  it('extracts merchant, date, total, and line items from a typical receipt layout', () => {
    const text = [
      'AGORA SUPERSHOP',
      'House 12, Road 5',
      'Date: 2026-09-05',
      'Milk 120.00',
      'Bread 45.50',
      'Subtotal: 165.50',
      'VAT: 12.00',
      'TOTAL: 177.50',
    ].join('\n')

    const result = parseOcrText(text)

    expect(result.merchant).toBe('AGORA SUPERSHOP')
    expect(result.receiptDate).toBe('2026-09-05')
    expect(result.totalCents).toBe(17750)
    expect(result.subtotalCents).toBe(16550)
    expect(result.taxCents).toBe(1200)
    expect(result.lineItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Milk', unitPriceCents: 12000 }),
        expect.objectContaining({ name: 'Bread', unitPriceCents: 4550 }),
      ])
    )
    expect(result.fieldConfidence.total).toBeGreaterThan(0.8)
  })

  it('falls back to the largest currency-looking number when no TOTAL line exists, at a lower confidence', () => {
    const text = ['SOME STORE', 'Item A 50.00', 'Item B 30.00'].join('\n')
    const result = parseOcrText(text)

    expect(result.totalCents).toBe(5000) 
    expect(result.fieldConfidence.total).toBeLessThan(0.7)
    expect(result.fieldConfidence.total).toBeGreaterThan(0)
  })

  it('handles multiple TOTAL-like lines by preferring the first pattern match, not the largest number', () => {
    const text = ['SHOP', 'Subtotal: 100.00', 'Total: 110.00', 'Grand Total: 110.00'].join('\n')
    const result = parseOcrText(text)
    expect(result.totalCents).toBe(11000)
  })

  it('returns null with zero confidence for a total that cannot be found at all', () => {
    const result = parseOcrText('no numbers here at all')
    expect(result.totalCents).toBeNull()
    expect(result.fieldConfidence.total).toBe(0)
  })

  it('detects currency symbols: ৳ (BDT), $ (USD), and defaults to BDT when none present', () => {
    expect(parseOcrText('Total: ৳100.00').currency).toBe('BDT')
    expect(parseOcrText('Total: $100.00').currency).toBe('USD')
    expect(parseOcrText('Total: 100.00').currency).toBe('BDT')
  })

  it('never returns a negative or non-finite cents value for a garbled amount', () => {
    const result = parseOcrText('Total: -50.00')
    expect(result.totalCents === null || result.totalCents >= 0).toBe(true)
  })

  it('produces no line items from garbled/no-match text, not a false-positive item', () => {
    const result = parseOcrText('###!!! unreadable garbage ///')
    expect(result.lineItems).toEqual([])
  })

  it('excludes summary lines (TOTAL/TAX/SUBTOTAL/CASH/CARD) from line items', () => {
    const text = ['SHOP', 'Coffee 4.50', 'Total 4.50', 'Cash 5.00', 'Change 0.50'].join('\n')
    const result = parseOcrText(text)
    const names = result.lineItems.map((i) => i.name)
    expect(names).toContain('Coffee')
    expect(names).not.toContain('Total')
    expect(names).not.toContain('Cash')
    expect(names).not.toContain('Change')
  })

  it('suggests a category from known merchant/item keywords, defaulting to "other"', () => {
    expect(parseOcrText('AGORA SUPERSHOP\nMilk 100.00').suggestedCategory).toBe('groceries')
    expect(parseOcrText('STARBUCKS CAFE\nLatte 300.00').suggestedCategory).toBe('food')
    expect(parseOcrText('UNKNOWN VENDOR XYZ\nWidget 10.00').suggestedCategory).toBe('other')
  })

  it('detects a payment method keyword when present, null otherwise', () => {
    expect(parseOcrText('Paid by VISA card\nTotal 10.00').paymentMethod).toBe('card')
    expect(parseOcrText('CASH\nTotal 10.00').paymentMethod).toBe('cash')
    expect(parseOcrText('Total 10.00').paymentMethod).toBeNull()
  })

  it('rejects a calendar-invalid date (e.g. Feb 30) instead of returning a value Postgres would reject', () => {
    expect(parseOcrText('Date: 2026-02-30\nTotal: 10.00').receiptDate).toBeNull()
    expect(parseOcrText('Date: 2026-11-31\nTotal: 10.00').receiptDate).toBeNull()
    expect(parseOcrText('Date: 09/31/2026\nTotal: 10.00').receiptDate).toBeNull()
  })

  it('does not mistake a "Sub Total" line for the final total', () => {
    const text = ['SHOP', 'Item 500.00', 'Sub Total: 500.00', 'Tax: 75.00', 'Total: 575.00'].join('\n')
    const result = parseOcrText(text)
    expect(result.totalCents).toBe(57500)
    expect(result.subtotalCents).toBe(50000)
    expect(parseOcrText('SHOP\nSub-Total 10.00\nTOTAL 11.00').totalCents).toBe(1100)
  })

  it('reads slash dates day-first unless the numbers force month-first', () => {
    expect(parseOcrText('SHOP\nDate: 05/11/2026\nTotal: 10.00').receiptDate).toBe('2026-11-05')
    expect(parseOcrText('SHOP\nDate: 25/12/2026\nTotal: 10.00').receiptDate).toBe('2026-12-25')
    expect(parseOcrText('SHOP\nDate: 12/25/2026\nTotal: 10.00').receiptDate).toBe('2026-12-25')
  })

  it('still accepts a real leap-day date', () => {
    expect(parseOcrText('Date: 2028-02-29\nTotal: 10.00').receiptDate).toBe('2028-02-29')
  })

  it('correctly parses a total with thousands separators, not truncating at the second comma', () => {
    expect(parseOcrText('SHOP\nTotal: 1,234.56').totalCents).toBe(123456)
    expect(parseOcrText('SHOP\nTotal: 1,234,567.89').totalCents).toBe(123456789)
  })

  it('correctly parses a 4+ digit total with no thousands separator at all, not truncating to 3 digits', () => {
    expect(parseOcrText('SHOP\nTOTAL 1071.00').totalCents).toBe(107100)
    expect(parseOcrText('SHOP\nTotal: 25000.50').totalCents).toBe(2500050)
    expect(parseOcrText('SHOP\nSubtotal 1020.00\nTax 51.00\nTOTAL 1071.00').subtotalCents).toBe(102000)
  })

  it('correctly parses a line item price with a thousands separator', () => {
    const result = parseOcrText('SHOP\nLaptop 1,234.56')
    expect(result.lineItems).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Laptop', unitPriceCents: 123456 })]))
  })

  it('handles an empty string without throwing', () => {
    expect(() => parseOcrText('')).not.toThrow()
    const result = parseOcrText('')
    expect(result.merchant).toBeNull()
    expect(result.totalCents).toBeNull()
    expect(result.lineItems).toEqual([])
  })
})

describe('receiptParser.rowsFromOverlay', () => {
  const line = (text, top, left, height = 28) => ({
    LineText: text,
    Words: text.split(' ').map((word, i) => ({ WordText: word, Top: top, Left: left + i * 90, Height: height, Width: 80 })),
  })

  // As OCR.space really returns a wide receipt: every name, then every price, with no line holding both.
  const columns = {
    Lines: [
      line('SHWAPNO SUPER SHOP', 80, 60),
      line('Rice 5kg', 329, 63),
      line('Milk 1L', 391, 61),
      line('450.00', 331, 476),
      line('110.00', 393, 479),
      line('TOTAL', 703, 62),
      line('560.00', 705, 476),
    ],
  }

  it('puts each name back beside its price', () => {
    expect(rowsFromOverlay(columns).split('\n')).toEqual(['SHWAPNO SUPER SHOP', 'Rice 5kg 450.00', 'Milk 1L 110.00', 'TOTAL 560.00'])
  })

  it('finds the line items of a receipt read in columns', () => {
    const result = parseOcrText(rowsFromOverlay(columns))
    expect(result.lineItems.map((i) => [i.name, i.unitPriceCents])).toEqual([['Rice 5kg', 45000], ['Milk 1L', 11000]])
    expect(result.totalCents).toBe(56000)
  })

  it('leaves rows that are close together apart', () => {
    const overlay = { Lines: [line('Tea 10.00', 100, 60), line('Cake 20.00', 132, 60)] }
    expect(rowsFromOverlay(overlay).split('\n')).toEqual(['Tea 10.00', 'Cake 20.00'])
  })

  it('has nothing to offer without positions, so the plain text is used', () => {
    expect(rowsFromOverlay(undefined)).toBeNull()
    expect(rowsFromOverlay({ Lines: [] })).toBeNull()
  })
})
