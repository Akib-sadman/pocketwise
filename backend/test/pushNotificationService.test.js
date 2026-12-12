import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

vi.mock('../src/lib/pushClient.js', () => ({
  sendPushNotifications: vi.fn(),
}))

vi.mock('../src/lib/fcmClient.js', () => ({
  sendFcmMessages: vi.fn(async () => []),
}))

let app
let sendPushToUser, registerTokenRaw, listTokensForUser, withUserDbContext
let sendPushNotifications, sendFcmMessages

// Tokens are registered on behalf of the signed-in account, as a request would.
const registerToken = (userId, token, platform) => withUserDbContext(userId, () => registerTokenRaw(userId, token, platform))

beforeAll(async () => {
  app = await startTestEnv()
  ;({ sendPushNotifications } = await import('../src/lib/pushClient.js'))
  ;({ sendFcmMessages } = await import('../src/lib/fcmClient.js'))
  ;({ sendPushToUser } = await import('../src/services/pushNotificationService.js'))
  ;({ registerToken: registerTokenRaw, listTokensForUser } = await import('../src/repositories/pushTokens.js'))
  ;({ withUserDbContext } = await import('../src/config/postgres.js'))
})

afterAll(async () => {
  await stopTestEnv()
})

afterEach(async () => {
  await clearCollections()
  vi.clearAllMocks()
})

async function registerUser(email) {
  const res = await request(app).post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return res.body.data.user.id
}

describe('sendPushToUser', () => {
  it('does nothing and never calls the push provider when the user has no registered devices', async () => {
    const userId = await registerUser('push1@example.com')
    await sendPushToUser(userId, { title: 'Hi', body: 'Test' })
    expect(sendPushNotifications).not.toHaveBeenCalled()
  })

  it('sends a real message shaped for every registered device', async () => {
    sendPushNotifications.mockResolvedValueOnce([{ status: 'ok' }])
    const userId = await registerUser('push2@example.com')
    await registerToken(userId, 'ExponentPushToken[abc]', 'ios')

    await sendPushToUser(userId, { title: 'Budget Alert', body: 'food is over budget', data: { type: 'alert' } })
    expect(sendPushNotifications).toHaveBeenCalledWith([{ to: 'ExponentPushToken[abc]', title: 'Budget Alert', body: 'food is over budget', data: { type: 'alert' } }])
  })

  it('sends each device through the service that can reach it, as strings for Firebase', async () => {
    sendPushNotifications.mockResolvedValueOnce([{ status: 'ok' }])
    const userId = await registerUser('push-both@example.com')
    await registerToken(userId, 'ExponentPushToken[abc]', 'android')
    await registerToken(userId, 'native-fcm-token', 'android')

    await sendPushToUser(userId, { title: 'Budget', body: 'Over', data: { type: 'alert', id: 7 } })

    expect(sendPushNotifications.mock.calls[0][0].map((m) => m.to)).toEqual(['ExponentPushToken[abc]'])
    expect(sendFcmMessages).toHaveBeenCalledWith(['native-fcm-token'], { type: 'alert', id: '7', title: 'Budget', body: 'Over' })
  })

  it('removes a token Firebase says is gone', async () => {
    const userId = await registerUser('push-gone@example.com')
    await registerToken(userId, 'old-fcm-token', 'android')
    sendFcmMessages.mockResolvedValueOnce(['old-fcm-token'])

    await sendPushToUser(userId, { title: 'Hi', body: 'Test' })
    expect(await listTokensForUser(userId)).toEqual([])
  })

  it('still reaches Firebase devices when Expo is down', async () => {
    const userId = await registerUser('push-down@example.com')
    await registerToken(userId, 'ExponentPushToken[abc]', 'ios')
    await registerToken(userId, 'native-fcm-token', 'android')
    sendPushNotifications.mockRejectedValueOnce(new Error('Expo is down'))

    await expect(sendPushToUser(userId, { title: 'Hi', body: 'Test' })).resolves.toBeUndefined()
    expect(sendFcmMessages).toHaveBeenCalledTimes(1)
  })

  it('removes a token Expo reports as permanently invalid', async () => {
    const userId = await registerUser('push3@example.com')
    await registerToken(userId, 'ExponentPushToken[dead]', 'ios')
    sendPushNotifications.mockResolvedValueOnce([{ status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } }])

    await sendPushToUser(userId, { title: 'Hi', body: 'Test' })
    const tokens = await listTokensForUser(userId)
    expect(tokens).toEqual([])
  })

  it('never throws when the push provider fails - best effort only', async () => {
    const userId = await registerUser('push4@example.com')
    await registerToken(userId, 'ExponentPushToken[flaky]', 'android')
    sendPushNotifications.mockRejectedValueOnce(new Error('provider outage'))

    await expect(sendPushToUser(userId, { title: 'Hi', body: 'Test' })).resolves.toBeUndefined()
  })
})
