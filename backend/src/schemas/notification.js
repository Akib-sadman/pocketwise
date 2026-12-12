import { z } from 'zod'

export const createNotificationSchema = z.object({
  title: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(1000),
  type: z.enum(['alert', 'summary', 'prediction', 'reminder', 'achievement', 'info']).optional(),
  iconColor: z.string().trim().max(60).optional(),
  link: z.string().trim().max(200).regex(/^\/(?!\/)\S*$/, 'link must be an in-app path').optional(),
})
