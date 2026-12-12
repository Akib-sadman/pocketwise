import { z } from 'zod'

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(200),
  name: z.string().trim().min(1).max(120),
})

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
})

export const googleLoginSchema = z.object({
  credential: z.string().min(1).max(4000),
})

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(200),
    newPassword: z.string().min(8).max(200),
  })
  .refine((d) => d.newPassword !== d.currentPassword, {
    message: 'New password must be different from the current password',
    path: ['newPassword'],
  })

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
})

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1).max(500),
  newPassword: z.string().min(8).max(200),
})

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(1).max(500),
})
