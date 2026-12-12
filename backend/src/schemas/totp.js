import { z } from 'zod'

export const totpCodeSchema = z.object({
  code: z.string().trim().min(1).max(200),
})

export const verifyTwoFactorSchema = z.object({
  challengeToken: z.string().min(1),
  code: z.string().trim().min(1).max(200),
})

export const disableTotpSchema = z.object({
  password: z.string().min(1).max(200),
  code: z.string().trim().min(1).max(200),
})
