import { env } from '../config/env.js'
import { logger } from './logger.js'

const RESEND_API_URL = 'https://api.resend.com/emails'

export async function sendEmail({ to, subject, text }) {
  try {
    const res = await fetch(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: env.RESEND_FROM_EMAIL, to, subject, text }),
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      logger.error('resend_send_failed', { status: res.status, detail })
      return false
    }
    return true
  } catch (err) {
    logger.error('resend_send_error', { message: err.message, stack: err.stack })
    return false
  }
}
