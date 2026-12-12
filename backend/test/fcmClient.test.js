import { generateKeyPairSync } from 'crypto'
import jwt from 'jsonwebtoken'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})

const account = { project_id: 'demo-project', client_email: 'sender@demo-project.iam.gserviceaccount.com', private_key: privateKey }

function reply(status, body = {}) {
  return { ok: status < 400, status, json: async () => body }
}

async function load(serviceAccount) {
  vi.resetModules()
  vi.doMock('../src/config/env.js', () => ({ env: { FCM_SERVICE_ACCOUNT_JSON: serviceAccount } }))
  return import('../src/lib/fcmClient.js')
}

describe('sendFcmMessages', () => {
  let fetchMock

  beforeEach(() => {
    fetchMock = vi.fn(async (url) => {
      if (String(url).includes('oauth2.googleapis.com')) return reply(200, { access_token: 'google-access', expires_in: 3600 })
      return reply(200)
    })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.doUnmock('../src/config/env.js')
  })

  it('sends nothing at all when no service account is configured', async () => {
    const { sendFcmMessages } = await load('')
    await expect(sendFcmMessages(['t1'], { id: 'n1' })).resolves.toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('signs in with a token only this service account could have made', async () => {
    const { sendFcmMessages } = await load(JSON.stringify(account))
    await sendFcmMessages(['t1'], { id: 'n1' })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://oauth2.googleapis.com/token')
    const claims = jwt.verify(init.body.get('assertion'), publicKey, { algorithms: ['RS256'] })
    expect(claims.iss).toBe(account.client_email)
    expect(claims.aud).toBe('https://oauth2.googleapis.com/token')
    expect(claims.scope).toBe('https://www.googleapis.com/auth/firebase.messaging')
    expect(claims.exp - claims.iat).toBe(3600)
  })

  it('sends a data-only, high priority message to the project', async () => {
    const { sendFcmMessages } = await load(JSON.stringify(account))
    await sendFcmMessages(['t1'], { id: 'n1', title: 'Budget', body: 'Food is over' })

    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toBe('https://fcm.googleapis.com/v1/projects/demo-project/messages:send')
    expect(init.headers.Authorization).toBe('Bearer google-access')
    expect(JSON.parse(init.body)).toEqual({
      message: { token: 't1', data: { id: 'n1', title: 'Budget', body: 'Food is over' }, android: { priority: 'high' } },
    })
  })

  it('reuses the access token instead of asking Google every time', async () => {
    const { sendFcmMessages } = await load(JSON.stringify(account))
    await sendFcmMessages(['t1'], { id: 'n1' })
    await sendFcmMessages(['t2'], { id: 'n2' })
    const tokenCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('oauth2.googleapis.com'))
    expect(tokenCalls).toHaveLength(1)
  })

  it('reports tokens Firebase no longer knows, and keeps those that merely failed', async () => {
    fetchMock.mockImplementation(async (url, init) => {
      if (String(url).includes('oauth2.googleapis.com')) return reply(200, { access_token: 'a', expires_in: 3600 })
      const { token } = JSON.parse(init.body).message
      if (token === 'gone') return reply(404, { error: { details: [{ errorCode: 'UNREGISTERED' }] } })
      return reply(token === 'busy' ? 503 : 200)
    })
    const { sendFcmMessages } = await load(JSON.stringify(account))
    await expect(sendFcmMessages(['gone', 'busy', 'fine'], { id: 'n1' })).resolves.toEqual(['gone'])
  })

  it('keeps every token when the 404 is about the project, not the device', async () => {
    fetchMock.mockImplementation(async (url) => {
      if (String(url).includes('oauth2.googleapis.com')) return reply(200, { access_token: 'a', expires_in: 3600 })
      return reply(404, { error: { status: 'NOT_FOUND', message: 'Requested entity was not found.' } })
    })
    const { sendFcmMessages } = await load(JSON.stringify(account))
    await expect(sendFcmMessages(['t1', 't2'], { id: 'n1' })).resolves.toEqual([])
  })

  it('fails loudly when Google refuses the service account', async () => {
    fetchMock.mockImplementation(async () => reply(401))
    const { sendFcmMessages } = await load(JSON.stringify(account))
    await expect(sendFcmMessages(['t1'], { id: 'n1' })).rejects.toThrow('Google refused the push service account: HTTP 401')
  })
})
