import { createNotification } from '../repositories/notifications.js'
import { sendPushToUser } from './pushNotificationService.js'
import { getNotificationChannelPrefs } from '../repositories/profiles.js'

export async function notifyUser(userId, { title, message, type, iconColor, category, link }) {
  if (category) {
    const prefs = await getNotificationChannelPrefs(userId)
    if (!prefs.notificationsEnabled) return null
    if (category === 'financial' && !prefs.financial) return null
    if (category === 'family' && !prefs.family) return null
  }
  const notification = await createNotification(userId, { title, message, type, iconColor, link })
  await sendPushToUser(userId, { title, body: message, data: { type, id: notification.id } })
  return notification
}
