import { z } from 'zod'
import { dateOnly } from './dateOnly.js'

export const runReconciliationSchema = z.object({
  statementDate: dateOnly('statementDate'),
  statementBalance: z.number().finite().max(1_000_000_000),
})
