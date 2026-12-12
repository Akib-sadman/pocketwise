import { z } from 'zod'
import { currencyCode } from './currency.js'

export const updateUserSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  avatar: z.string().trim().max(2000).optional(),
  preferences: z
    .object({
      currency: currencyCode.optional(),
      theme: z.enum(['light', 'dark', 'system']).optional(),
      notifications: z.boolean().optional(),
      language: z.string().trim().min(1).max(35).optional(),
      notificationChannels: z
        .object({
          financial: z.boolean().optional(),
          family: z.boolean().optional(),
        })
        .optional(),
      exchangeRatePreference: z.enum(['manual', 'automatic']).optional(),
    })
    .optional(),
})

export const saveOnboardingAnswersSchema = z.object({
  answers: z.record(z.string(), z.unknown()).refine((obj) => JSON.stringify(obj).length <= 20000, {
    message: 'answers payload too large',
  }),
})

export const completeOnboardingSchema = z.object({
  answers: z
    .record(z.string(), z.unknown())
    .refine((obj) => JSON.stringify(obj).length <= 20000, { message: 'answers payload too large' })
    .optional(),
  dashboardLayout: z.enum(['saving-focused', 'debt-focused', 'spending-control', 'beginner', 'advanced']),
})

export const deleteAccountSchema = z.object({
  password: z.string().min(1).max(200),
})
