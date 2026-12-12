import { listTokensForUser, removeTokenByValue } from '../repositories/pushTokens.js'
import { sendPushNotifications } from '../lib/pushClient.js'
import { sendFcmMessages } from '../lib/fcmClient.js'
import { logger } from '../lib/logger.js'

const isExpoToken = (token) => /^Expo(nent)?PushToken\[/.test(token)

async function sendThroughExpo(tokens, { title, body, data }) {
  const messages = tokens.map((t) => ({ to: t.token, title, body, data }))
  const tickets = await sendPushNotifications(messages)

  await Promise.all(
    tickets.map((ticket, i) => {
      if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
        return removeTokenByValue(tokens[i].token)
      }
      return null
    })
  )
}

async function sendThroughFirebase(tokens, { title, body, data }) {
  // Firebase takes string values only.
  const fields = Object.fromEntries(Object.entries({ ...data, title, body }).map(([key, value]) => [key, String(value)]))
  const gone = await sendFcmMessages(tokens.map((t) => t.token), fields)
  await Promise.all(gone.map(removeTokenByValue))
}

export async function sendPushToUser(userId, { title, body, data } = {}) {
  try {
    const tokens = await listTokensForUser(userId)
    const expo = tokens.filter((t) => isExpoToken(t.token))
    const native = tokens.filter((t) => !isExpoToken(t.token))
    const message = { title, body, data }

    // One provider being down must not cost the other's devices their alert.
    const results = await Promise.allSettled([
      expo.length > 0 && sendThroughExpo(expo, message),
      native.length > 0 && sendThroughFirebase(native, message),
    ])
    for (const result of results) {
      if (result.status === 'rejected') logger.warn('push_notification_failed', { userId, message: result.reason.message })
    }
  } catch (err) {
    logger.warn('push_notification_failed', { userId, message: err.message })
  }
}
