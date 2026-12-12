import { z } from 'zod'

export const registerPushTokenSchema = z.object({
  token: z.string().trim().min(1).max(500),
  platform: z.enum(['ios', 'android', 'web']),
})

export const unregisterPushTokenSchema = z.object({
  token: z.string().trim().min(1).max(500),
})
