import { z } from 'zod'
import { createExpenseSchema } from './expense.js'
import { MAX_IMPORT_ROWS } from '../services/importService.js'

export const commitImportSchema = z.object({
  rows: z.array(createExpenseSchema).min(1).max(MAX_IMPORT_ROWS),
})
