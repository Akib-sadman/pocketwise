import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import request from 'supertest'
import { startTestEnv, stopTestEnv, clearCollections } from './setup.js'

// Local mode: no Supabase settings, so receipt images go to disk. Images are written to a temporary folder.
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pocketwise-receipts-'))
process.env.LOCAL_RECEIPTS_DIR = tempDir
process.env.SUPABASE_URL = ''
process.env.SUPABASE_SERVICE_ROLE_KEY = ''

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

let app

beforeAll(async () => {
  app = await startTestEnv()
})

afterAll(async () => {
  await stopTestEnv()
  fs.rmSync(tempDir, { recursive: true, force: true })
})

afterEach(async () => {
  await clearCollections()
})

async function registerAndLogin(email) {
  const agent = request.agent(app)
  await agent.post('/api/v1/auth/register').send({ email, password: 'a-strong-enough-password', name: 'Test User' })
  return agent
}

function jpegBuffer(seed = 1) {
  const header = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
  return Buffer.concat([header, Buffer.alloc(2048, seed)])
}

async function upload(agent, buffer = jpegBuffer()) {
  return agent.post('/api/v1/receipts').attach('file', buffer, { filename: 'r.jpg', contentType: 'image/jpeg' })
}

function fileForImageUrl(imageUrl) {
  const [userId, file] = imageUrl.replace('/api/v1/receipts/local-image/', '').split('/')
  return path.join(tempDir, userId, file)
}

describe('local receipt image storage', () => {
  it('saves the uploaded image on disk and returns a local image URL', async () => {
    const agent = await registerAndLogin('local-store1@example.com')
    const buffer = jpegBuffer(7)
    const res = await upload(agent, buffer)

    expect(res.status).toBe(201)
    const { receipt, imageUrl } = res.body.data
    expect(imageUrl).toBe(`/api/v1/receipts/local-image/${receipt.storagePath}`)
    expect(fs.readFileSync(fileForImageUrl(imageUrl)).equals(buffer)).toBe(true)
  })

  it('serves the image to the user who uploaded it', async () => {
    const agent = await registerAndLogin('local-store2@example.com')
    const buffer = jpegBuffer(9)
    const { imageUrl } = (await upload(agent, buffer)).body.data

    const res = await agent.get(imageUrl).buffer(true).parse((r, cb) => {
      const chunks = []
      r.on('data', (c) => chunks.push(c))
      r.on('end', () => cb(null, Buffer.concat(chunks)))
    })
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/image\/jpeg/)
    expect(res.headers['cache-control']).toBe('private, no-store')
    expect(res.body.equals(buffer)).toBe(true)
  })

  it('requires sign-in and hides the image from other users', async () => {
    const owner = await registerAndLogin('local-owner@example.com')
    const { imageUrl } = (await upload(owner)).body.data

    expect((await request(app).get(imageUrl)).status).toBe(401)

    const other = await registerAndLogin('local-other@example.com')
    expect((await other.get(imageUrl)).status).toBe(404)
  })

  it('rejects file names that are not a stored receipt image', async () => {
    const agent = await registerAndLogin('local-store3@example.com')
    const { imageUrl } = (await upload(agent)).body.data
    const userId = imageUrl.split('/')[5]

    for (const name of ['..%2F..%2Fpackage.json', 'not-a-receipt.png', '00000000-0000-0000-0000-000000000000.exe']) {
      expect((await agent.get(`/api/v1/receipts/local-image/${userId}/${name}`)).status).toBe(404)
    }
  })

  it('removes the image from disk when the receipt is deleted', async () => {
    const agent = await registerAndLogin('local-store4@example.com')
    const { receipt, imageUrl } = (await upload(agent)).body.data
    const file = fileForImageUrl(imageUrl)
    expect(fs.existsSync(file)).toBe(true)

    expect((await agent.delete(`/api/v1/receipts/${receipt.id}`)).status).toBe(200)
    expect(fs.existsSync(file)).toBe(false)
  })
})
