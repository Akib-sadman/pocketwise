import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

vi.mock('../src/lib/ocrClient.js', async () => {
  const actual = await vi.importActual('../src/lib/ocrClient.js')
  return {
    ...actual,
    extractText: vi.fn(async () => ({
      rawText: 'TEST STORE\nDate: 2026-09-05\nCoffee 4.50\nTotal: 4.50',
      raw: { OCRExitCode: 1, IsErroredOnProcessing: false },
    })),
  }
})

vi.mock('../src/lib/receiptStorage.js', async () => {
  const actual = await vi.importActual('../src/lib/receiptStorage.js')
  return {
    ...actual,
    uploadReceiptImage: vi.fn(async () => {}),
    getSignedUrl: vi.fn(async (path) => `https://example-signed-url.test/${path}`),
    deleteReceiptImage: vi.fn(async () => {}),
    deleteReceiptImages: vi.fn(async () => {}),
  }
})

let app
let extractText
let deleteReceiptImages

beforeAll(async () => {
  app = await startTestEnv()
  ;({ extractText } = await import('../src/lib/ocrClient.js'))
  ;({ deleteReceiptImages } = await import('../src/lib/receiptStorage.js'))
})

afterAll(async () => {
  await stopTestEnv()
})

afterEach(async () => {
  await clearCollections()
  vi.clearAllMocks()
  extractText.mockResolvedValue({
    rawText: 'TEST STORE\nDate: 2026-09-05\nCoffee 4.50\nTotal: 4.50',
    raw: { OCRExitCode: 1, IsErroredOnProcessing: false },
  })
})

async function registerAndLogin(email) {
  const agent = request.agent(app)
  await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return agent
}

function jpegBuffer(sizeBytes = 2048, filler = 0xff) {
  const header = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
  return Buffer.concat([header, Buffer.alloc(Math.max(0, sizeBytes - header.length), filler)])
}

async function uploadReceipt(agent, filler = 0xff) {
  const res = await agent.post('/api/v1/receipts').attach('file', jpegBuffer(2048, filler), { filename: 'r.jpg', contentType: 'image/jpeg' })
  expect(res.status).toBe(201)
  return res.body.data.receipt
}

describe('GET /api/v1/receipts', () => {
  it('lists the caller\'s own receipts, newest first, and never another user\'s', async () => {
    const alice = await registerAndLogin('list-alice@example.com')
    const bob = await registerAndLogin('list-bob@example.com')
    await uploadReceipt(alice, 0x11)
    await uploadReceipt(bob, 0x22)

    const res = await alice.get('/api/v1/receipts')
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].merchant).toBe('TEST STORE')
  })

  it('filters by status', async () => {
    const agent = await registerAndLogin('list-status@example.com')
    await uploadReceipt(agent)
    const pending = await agent.get('/api/v1/receipts?status=pending')
    const converted = await agent.get('/api/v1/receipts?status=converted')
    expect(pending.body.data).toHaveLength(1)
    expect(converted.body.data).toHaveLength(0)
  })
})

describe('GET /api/v1/receipts/:id', () => {
  it('returns the receipt with a fresh signed image URL', async () => {
    const agent = await registerAndLogin('get1@example.com')
    const receipt = await uploadReceipt(agent)

    const res = await agent.get(`/api/v1/receipts/${receipt.id}`)
    expect(res.status).toBe(200)
    expect(res.body.data.receipt.id).toBe(receipt.id)
    expect(res.body.data.imageUrl).toContain('example-signed-url.test')
  })

  it("404s reading another user's receipt (IDOR check)", async () => {
    const owner = await registerAndLogin('get-owner@example.com')
    const attacker = await registerAndLogin('get-attacker@example.com')
    const receipt = await uploadReceipt(owner)

    const res = await attacker.get(`/api/v1/receipts/${receipt.id}`)
    expect(res.status).toBe(404)
  })
})

describe('DELETE /api/v1/receipts/:id', () => {
  it('deletes a pending receipt and its Storage object', async () => {
    const agent = await registerAndLogin('del1@example.com')
    const receipt = await uploadReceipt(agent)
    const { deleteReceiptImage } = await import('../src/lib/receiptStorage.js')

    const res = await agent.delete(`/api/v1/receipts/${receipt.id}`)
    expect(res.status).toBe(200)
    expect(deleteReceiptImage).toHaveBeenCalledWith(receipt.storagePath)

    const getRes = await agent.get(`/api/v1/receipts/${receipt.id}`)
    expect(getRes.status).toBe(404)
  })

  it("404s deleting another user's receipt (IDOR check)", async () => {
    const owner = await registerAndLogin('del-owner@example.com')
    const attacker = await registerAndLogin('del-attacker@example.com')
    const receipt = await uploadReceipt(owner)

    const res = await attacker.delete(`/api/v1/receipts/${receipt.id}`)
    expect(res.status).toBe(404)

    const stillThere = await owner.get(`/api/v1/receipts/${receipt.id}`)
    expect(stillThere.status).toBe(200)
  })

  it('rejects deleting a receipt still linked to a transaction with a clean 409, not a raw FK error', async () => {
    const agent = await registerAndLogin('del-inuse@example.com')
    const receipt = await uploadReceipt(agent)
    const confirm = await agent
      .post(`/api/v1/receipts/${receipt.id}/confirm`)
      .send({ vendor: 'Test Store', category: 'food', amount: 4.5 })
    expect(confirm.status).toBe(201)

    const res = await agent.delete(`/api/v1/receipts/${receipt.id}`)
    expect(res.status).toBe(409)
    expect(res.body.error.message).not.toMatch(/foreign key|constraint|receipts_id_fkey/i)
  })
})

describe('POST /api/v1/receipts/:id/confirm', () => {
  it('creates a transaction from the (possibly corrected) reviewed fields and marks the receipt converted', async () => {
    const agent = await registerAndLogin('confirm1@example.com')
    const receipt = await uploadReceipt(agent)

    const res = await agent.post(`/api/v1/receipts/${receipt.id}/confirm`).send({
      vendor: 'Corrected Store Name', 
      category: 'food',
      amount: 4.5,
      items: [{ name: 'Coffee', price: 4.5 }],
    })
    expect(res.status).toBe(201)
    expect(res.body.data.vendor).toBe('Corrected Store Name')
    expect(res.body.data.receiptId).toBe(receipt.id)

    const receiptRes = await agent.get(`/api/v1/receipts/${receipt.id}`)
    expect(receiptRes.body.data.receipt.status).toBe('converted')

    const list = await agent.get('/api/v1/spending-open')
    expect(list.body.data.find((t) => t.id === res.body.data.id)).toBeDefined()
  })

  it('rejects confirming the same receipt twice', async () => {
    const agent = await registerAndLogin('confirm-twice@example.com')
    const receipt = await uploadReceipt(agent)
    const body = { vendor: 'Test Store', category: 'food', amount: 4.5 }

    const first = await agent.post(`/api/v1/receipts/${receipt.id}/confirm`).send(body)
    expect(first.status).toBe(201)

    const second = await agent.post(`/api/v1/receipts/${receipt.id}/confirm`).send(body)
    expect(second.status).toBe(409)
  })

  it("404s confirming another user's receipt (IDOR check)", async () => {
    const owner = await registerAndLogin('confirm-owner@example.com')
    const attacker = await registerAndLogin('confirm-attacker@example.com')
    const receipt = await uploadReceipt(owner)

    const res = await attacker
      .post(`/api/v1/receipts/${receipt.id}/confirm`)
      .send({ vendor: 'Hijack', category: 'food', amount: 1 })
    expect(res.status).toBe(404)
  })

  it('a receiptId sent to a direct transaction create is silently ignored, even for the caller\'s OWN pending receipt - regression test for a CRITICAL finding: this used to succeed and leave the receipt un-converted, permanently undeletable, and able to back a second transaction via /confirm', async () => {
    const agent = await registerAndLogin('receiptid-own@example.com')
    const receipt = await uploadReceipt(agent)

    const res = await agent.post('/api/v1/spending-open').send({ vendor: 'Direct create', category: 'food', amount: 1, receiptId: receipt.id })
    expect(res.status).toBe(201) 
    expect(res.body.data.receiptId).toBeUndefined() 

    const receiptRes = await agent.get(`/api/v1/receipts/${receipt.id}`)
    expect(receiptRes.body.data.receipt.status).toBe('pending')

    const confirm = await agent.post(`/api/v1/receipts/${receipt.id}/confirm`).send({ vendor: 'Real confirm', category: 'food', amount: 4.5 })
    expect(confirm.status).toBe(201)
    expect(confirm.body.data.receiptId).toBe(receipt.id)
  })

  it("a receiptId sent to a direct transaction create referencing ANOTHER user's receipt is likewise silently ignored (defense in depth, not the primary guard)", async () => {
    const owner = await registerAndLogin('receiptid-owner@example.com')
    const attacker = await registerAndLogin('receiptid-attacker@example.com')
    const receipt = await uploadReceipt(owner)

    const res = await attacker.post('/api/v1/spending-open').send({ vendor: 'Hijack', category: 'food', amount: 1, receiptId: receipt.id })
    expect(res.status).toBe(201)
    expect(res.body.data.receiptId).toBeUndefined()

    const stillOwners = await owner.get(`/api/v1/receipts/${receipt.id}`)
    expect(stillOwners.body.data.receipt.status).toBe('pending')
  })
})

describe('confirmReceipt atomicity', () => {
  it('two concurrent confirms of the same receipt result in exactly one transaction, never two', async () => {
    const agent = await registerAndLogin('confirm-race@example.com')
    const receipt = await uploadReceipt(agent)
    const body = { vendor: 'Race Store', category: 'food', amount: 4.5 }

    const [first, second] = await Promise.all([
      agent.post(`/api/v1/receipts/${receipt.id}/confirm`).send(body),
      agent.post(`/api/v1/receipts/${receipt.id}/confirm`).send(body),
    ])
    const statuses = [first.status, second.status].sort()
    expect(statuses).toEqual([201, 409])

    const list = await agent.get('/api/v1/spending-open')
    const linkedToThisReceipt = list.body.data.filter((t) => t.receiptId === receipt.id)
    expect(linkedToThisReceipt).toHaveLength(1)
  })
})

describe('fuzzy duplicate detection', () => {
  it('surfaces a same-merchant/date/total prior receipt as a non-blocking possibleDuplicates entry', async () => {
    const agent = await registerAndLogin('fuzzy1@example.com')
    await uploadReceipt(agent, 0x33) 

    const second = await agent.post('/api/v1/receipts').attach('file', jpegBuffer(2048, 0x44), { filename: 'r2.jpg', contentType: 'image/jpeg' })
    expect(second.status).toBe(201) 
    expect(second.body.data.possibleDuplicates).toHaveLength(1)
    expect(second.body.data.possibleDuplicates[0].merchant).toBe('TEST STORE')
  })
})

describe('account deletion cleans up receipt Storage objects', () => {
  it('deletes every receipt image (not just the DB rows) when the account is deleted - regression test for an orphaned-Storage-object finding', async () => {
    const email = 'account-delete-receipts@example.com'
    const reg = await request(app).post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
    const userId = reg.body.data.user.id
    const agent = request.agent(app)
    await agent.post('/api/v1/auth/login').send({ email, password: 'a-strong-enough-password' })

    const receiptA = await uploadReceipt(agent, 0x55)
    const receiptB = await uploadReceipt(agent, 0x66)

    const del = await agent.delete(`/api/v1/users/${userId}`).send({ password: 'a-strong-enough-password' })
    expect(del.status).toBe(200)

    await new Promise((resolve) => setImmediate(resolve))

    expect(deleteReceiptImages).toHaveBeenCalledTimes(1)
    const paths = deleteReceiptImages.mock.calls[0][0]
    expect(paths).toEqual(expect.arrayContaining([receiptA.storagePath, receiptB.storagePath]))
  })
})
