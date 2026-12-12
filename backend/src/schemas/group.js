import { z } from 'zod'
import { currencyCode } from './currency.js'

const GROUP_TYPES = ['trip', 'apartment', 'family_event', 'friends', 'project', 'other']

export const createGroupSchema = z.object({
  name: z.string().trim().min(1).max(200),
  groupType: z.enum(GROUP_TYPES),
  currency: currencyCode.optional(),
}).strict()

export const updateGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    groupType: z.enum(GROUP_TYPES).optional(),
    currency: currencyCode.optional(),
    isActive: z.boolean().optional(),
  })
  .strict()

export const addGroupMemberSchema = z
  .object({
    displayName: z.string().trim().min(1).max(100).optional(),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
  })
  .strict()
  .refine((data) => data.displayName || data.email, {
    message: 'Provide a displayName for a placeholder member, or an email to link a real account',
  })

export const updateGroupMemberSchema = z.object({
  displayName: z.string().trim().min(1).max(100),
}).strict()
