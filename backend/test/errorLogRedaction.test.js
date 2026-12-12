import { describe, it, expect, vi } from 'vitest'
import { redactPath } from '../src/middleware/requestContext.js'

describe('error logs never carry a public share token', () => {
  it('redacts the token from the public splitly path', () => {
    expect(redactPath('/api/v1/public/splitly/abc123SECRET?x=1')).toBe('/api/v1/public/splitly/[redacted]?x=1')
    expect(redactPath('/api/v1/accounts/1')).toBe('/api/v1/accounts/1')
  })

  it('the error handler logs the redacted path', async () => {
    const warn = vi.fn()
    vi.doMock('../src/lib/logger.js', () => ({ logger: { warn, error: warn, info: vi.fn() } }))
    const { errorHandler } = await import('../src/middleware/errorHandler.js?redaction')
    const res = { status: () => ({ json: () => {} }) }
    errorHandler(new Error('boom'), { originalUrl: '/api/v1/public/splitly/TOPSECRETTOKEN', method: 'GET', requestId: 'r' }, res, () => {})
    expect(JSON.stringify(warn.mock.calls)).not.toContain('TOPSECRETTOKEN')
  })
})
