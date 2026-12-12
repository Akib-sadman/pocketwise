import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

vi.mock('../src/lib/ocrClient.js', async () => {
  const actual = await vi.importActual('../src/lib/ocrClient.js')
  return {
    ...actual,
    extractText: vi.fn(async () => ({
      rawText: 'TEST STORE\nCoffee 4.50\nTotal: 4.50',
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
  }
})

vi.mock('../src/repositories/receipts.js', async () => {
  const actual = await vi.importActual('../src/repositories/receipts.js')
  return { ...actual, insertReceipt: vi.fn(actual.insertReceipt) }
})

let app
let extractText
let uploadReceiptImage
let deleteReceiptImage
let insertReceipt

beforeAll(async () => {
  app = await startTestEnv()
  ;({ extractText } = await import('../src/lib/ocrClient.js'))
  ;({ uploadReceiptImage, deleteReceiptImage } = await import('../src/lib/receiptStorage.js'))
  ;({ insertReceipt } = await import('../src/repositories/receipts.js'))
})

afterAll(async () => {
  await stopTestEnv()
})

afterEach(async () => {
  await clearCollections()
  vi.clearAllMocks()
  extractText.mockResolvedValue({
    rawText: 'TEST STORE\nCoffee 4.50\nTotal: 4.50',
    raw: { OCRExitCode: 1, IsErroredOnProcessing: false },
  })
  uploadReceiptImage.mockResolvedValue(undefined)
  deleteReceiptImage.mockResolvedValue(undefined)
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

describe('POST /api/v1/receipts', () => {
  it('requires authentication', async () => {
    const res = await request(app).post('/api/v1/receipts').attach('file', jpegBuffer(), { filename: 'r.jpg', contentType: 'image/jpeg' })
    expect(res.status).toBe(401)
  })

  it('uploads, OCRs, and stores a receipt as pending', async () => {
    const agent = await registerAndLogin('receipt1@example.com')
    const res = await agent.post('/api/v1/receipts').attach('file', jpegBuffer(), { filename: 'r.jpg', contentType: 'image/jpeg' })

    expect(res.status).toBe(201)
    expect(res.body.data.receipt.status).toBe('pending')
    expect(res.body.data.receipt.merchant).toBe('TEST STORE')
    expect(res.body.data.receipt.totalCents).toBe(450)
    expect(res.body.data.receipt.lineItems).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Coffee', unitPriceCents: 450 })]))
    expect(res.body.data.imageUrl).toContain('example-signed-url.test')
    expect(extractText).toHaveBeenCalledTimes(1)
    expect(res.body.data.receipt.suggestedCategory).toBe('other')
  })

  it('returns receiptDate as a plain YYYY-MM-DD string, never a Date-shifted value (regression guard for the DATE-as-JS-Date footgun)', async () => {
    const agent = await registerAndLogin('receipt-date@example.com')
    extractText.mockResolvedValueOnce({
      rawText: 'TEST STORE\nDate: 2026-09-05\nCoffee 4.50\nTotal: 4.50',
      raw: { OCRExitCode: 1, IsErroredOnProcessing: false },
    })

    const res = await agent.post('/api/v1/receipts').attach('file', jpegBuffer(), { filename: 'r.jpg', contentType: 'image/jpeg' })
    expect(res.status).toBe(201)
    expect(res.body.data.receipt.receiptDate).toBe('2026-09-05')
  })

  it('degrades gracefully (200, null date) instead of 500ing when OCR text yields a calendar-invalid date', async () => {
    const agent = await registerAndLogin('receipt-baddate@example.com')
    extractText.mockResolvedValueOnce({
      rawText: 'TEST STORE\nDate: 2026-02-30\nCoffee 4.50\nTotal: 4.50',
      raw: { OCRExitCode: 1, IsErroredOnProcessing: false },
    })

    const res = await agent.post('/api/v1/receipts').attach('file', jpegBuffer(), { filename: 'r.jpg', contentType: 'image/jpeg' })
    expect(res.status).toBe(201)
    expect(res.body.data.receipt.receiptDate).toBeNull()
  })

  it('surfaces a Storage upload failure as a clean, non-leaking 502, not a raw Supabase error', async () => {
    const agent = await registerAndLogin('receipt-storagefail@example.com')
    const { ReceiptStorageError } = await import('../src/lib/receiptStorage.js')
    uploadReceiptImage.mockRejectedValueOnce(
      new ReceiptStorageError('Could not store the receipt image', new Error('new row violates row-level security policy for table "objects"'))
    )

    const res = await agent.post('/api/v1/receipts').attach('file', jpegBuffer(), { filename: 'r.jpg', contentType: 'image/jpeg' })
    expect(res.status).toBe(502)
    expect(res.body.error.message).not.toMatch(/row-level security|objects/i)
  })

  it('deletes the just-uploaded Storage object if the DB insert fails afterward (no orphaned image)', async () => {
    const agent = await registerAndLogin('receipt-insertfail@example.com')
    insertReceipt.mockRejectedValueOnce(new Error('simulated insert failure'))

    const res = await agent.post('/api/v1/receipts').attach('file', jpegBuffer(), { filename: 'r.jpg', contentType: 'image/jpeg' })
    expect(res.status).toBe(500)
    expect(uploadReceiptImage).toHaveBeenCalledTimes(1)
    expect(deleteReceiptImage).toHaveBeenCalledTimes(1)
    expect(deleteReceiptImage).toHaveBeenCalledWith(uploadReceiptImage.mock.calls[0][0])
  })

  it('rejects a file over 1MB with a clean 400, not a raw multer error', async () => {
    const agent = await registerAndLogin('receipt2@example.com')
    const res = await agent
      .post('/api/v1/receipts')
      .attach('file', jpegBuffer(1024 * 1024 + 1), { filename: 'big.jpg', contentType: 'image/jpeg' })

    expect(res.status).toBe(400)
    expect(res.body.error.message).toMatch(/1MB/i)
    expect(extractText).not.toHaveBeenCalled()
  })

  it('rejects a non-image file type', async () => {
    const agent = await registerAndLogin('receipt3@example.com')
    const res = await agent
      .post('/api/v1/receipts')
      .attach('file', Buffer.from('not an image'), { filename: 'r.txt', contentType: 'text/plain' })

    expect(res.status).toBe(400)
    expect(extractText).not.toHaveBeenCalled()
  })

  it('rejects non-image bytes even when the Content-Type header claims image/jpeg (spoofed MIME type)', async () => {
    const agent = await registerAndLogin('receipt-spoofed-mime@example.com')
    const res = await agent
      .post('/api/v1/receipts')
      .attach('file', Buffer.from('<script>alert(document.cookie)</script><html>not an image</html>'), {
        filename: 'evil.jpg',
        contentType: 'image/jpeg',
      })

    expect(res.status).toBe(400)
    expect(extractText).not.toHaveBeenCalled()
  })

  it('rejects the request when no file is attached', async () => {
    const agent = await registerAndLogin('receipt4@example.com')
    const res = await agent.post('/api/v1/receipts')
    expect(res.status).toBe(400)
  })

  it('surfaces an OCR provider failure as a client-actionable 422, not a 500', async () => {
    const agent = await registerAndLogin('receipt5@example.com')
    const { OcrProviderError } = await import('../src/lib/ocrClient.js')
    extractText.mockRejectedValueOnce(new OcrProviderError('Image size is too small for OCR Engine 2', 422))

    const res = await agent.post('/api/v1/receipts').attach('file', jpegBuffer(2048), { filename: 'r.jpg', contentType: 'image/jpeg' })
    expect(res.status).toBe(422)
  })

  it('blocks an exact-duplicate re-upload (same bytes, same user) with 409, and allows it with ?force=true', async () => {
    const agent = await registerAndLogin('receipt6@example.com')
    const bytes = jpegBuffer(2048, 0x42)

    const first = await agent.post('/api/v1/receipts').attach('file', bytes, { filename: 'r.jpg', contentType: 'image/jpeg' })
    expect(first.status).toBe(201)

    const second = await agent.post('/api/v1/receipts').attach('file', bytes, { filename: 'r.jpg', contentType: 'image/jpeg' })
    expect(second.status).toBe(409)
    expect(second.body.error.details.code).toBe('duplicate_image')
    expect(second.body.error.details.existingReceipt.id).toBe(first.body.data.receipt.id)
    expect(extractText).toHaveBeenCalledTimes(1) 

    const forced = await agent.post('/api/v1/receipts?force=true').attach('file', bytes, { filename: 'r.jpg', contentType: 'image/jpeg' })
    expect(forced.status).toBe(201)
    expect(extractText).toHaveBeenCalledTimes(2)
  })

  it('the same image bytes uploaded by two different users are not treated as duplicates of each other', async () => {
    const alice = await registerAndLogin('receipt-alice@example.com')
    const bob = await registerAndLogin('receipt-bob@example.com')
    const bytes = jpegBuffer(2048, 0x77)

    const aliceRes = await alice.post('/api/v1/receipts').attach('file', bytes, { filename: 'r.jpg', contentType: 'image/jpeg' })
    const bobRes = await bob.post('/api/v1/receipts').attach('file', bytes, { filename: 'r.jpg', contentType: 'image/jpeg' })

    expect(aliceRes.status).toBe(201)
    expect(bobRes.status).toBe(201)
    expect(bobRes.body.data.receipt.userId).not.toBe(aliceRes.body.data.receipt.userId)
  })
})
