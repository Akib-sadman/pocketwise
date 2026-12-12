import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import { startTestEnv, stopTestEnv } from './setup.js'

let app

beforeAll(async () => {
  app = await startTestEnv()
})

afterAll(async () => {
  await stopTestEnv()
})

describe('security headers', () => {
  it('sets baseline security headers on every response', async () => {
    const res = await request(app).get('/api/health')
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN')
  })
})
