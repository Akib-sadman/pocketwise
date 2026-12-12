import { z } from 'zod'
import { currencyCode } from './currency.js'

export const getExchangeRateQuerySchema = z.object({
  from: currencyCode,
  to: currencyCode,
})
