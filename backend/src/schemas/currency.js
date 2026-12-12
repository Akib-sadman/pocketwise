import { z } from 'zod'

// An ISO 4217-style code: three letters, stored in capitals so lookups and display always see the same form.
export const currencyCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'currency must be a three-letter code')
