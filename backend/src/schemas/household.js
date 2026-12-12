import { z } from 'zod'

const ASSIGNABLE_ROLES = ['admin', 'adult_member', 'limited_member', 'read_only_member']

export const createHouseholdSchema = z.object({
  name: z.string().trim().min(1).max(120),
})

export const updateHouseholdSchema = z.object({
  name: z.string().trim().min(1).max(120),
})

export const createInvitationSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  role: z.enum(ASSIGNABLE_ROLES),
})

export const updateMemberRoleSchema = z.object({
  role: z.enum(ASSIGNABLE_ROLES),
})
