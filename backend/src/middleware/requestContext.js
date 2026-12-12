import crypto from 'crypto'
import { logger } from '../lib/logger.js'

// The raw share-link token lives in the URL path itself (no auth header to carry
// it instead), so it would otherwise be written to plaintext logs on every view -
// same leak class as the Gemini API key query-string fix, just via a different path.
const SECRET_PATH_PATTERN = /^(\/api\/v1\/public\/splitly)\/[^/?]+/

export function redactPath(originalUrl) {
  return originalUrl.replace(SECRET_PATH_PATTERN, '$1/[redacted]')
}

export function requestContext(req, res, next) {
  const requestId = req.headers['x-request-id'] || crypto.randomUUID()
  req.requestId = requestId
  res.setHeader('x-request-id', requestId)

  const start = Date.now()
  res.on('finish', () => {
    logger.info('request', {
      requestId,
      method: req.method,
      path: redactPath(req.originalUrl),
      status: res.statusCode,
      durationMs: Date.now() - start,
      userId: req.user?.id,
    })
  })

  next()
}
