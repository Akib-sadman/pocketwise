import { z } from 'zod'

const periodString = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'period must be YYYY-MM-DD')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  }, 'period must be a valid calendar date')

export const reportQuerySchema = z.object({
  period: periodString.optional(),
})
