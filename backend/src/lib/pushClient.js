const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send'

class PushProviderError extends Error {
  constructor(message, cause) {
    super(message, cause !== undefined ? { cause } : undefined)
    this.name = 'PushProviderError'
  }
}

export async function sendPushNotifications(messages) {
  let response
  try {
    response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(10000),
    })
  } catch (err) {
    throw new PushProviderError('Failed to reach the push notification service', err)
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '')
    throw new PushProviderError(`Push notification service returned HTTP ${response.status}: ${bodyText}`)
  }

  const json = await response.json()
  return json.data || []
}
