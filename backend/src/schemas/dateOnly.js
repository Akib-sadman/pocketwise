import { z } from 'zod'

// A calendar date as YYYY-MM-DD text. Feb 31 matches the pattern but is not a date, so the check goes further.
export function dateOnly(label = 'date') {
  return z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be YYYY-MM-DD`)
    .refine((value) => {
      const [year, month, day] = value.split('-').map(Number)
      const date = new Date(Date.UTC(year, month - 1, day))
      return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    }, `${label} must be a valid calendar date`)
}
