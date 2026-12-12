import { logger } from '../lib/logger.js'
import { env } from '../config/env.js'
import { respondError } from '../lib/respond.js'
import { redactPath } from './requestContext.js'

export function notFoundHandler(req, res) {
  respondError(req, res, 404, 'Not found')
}

const PG_CODE_RESPONSES = {
  '22P02': { status: 400, message: 'Invalid request' }, 
  '23505': { status: 409, message: 'Already exists' }, 
  '23503': { status: 400, message: 'Invalid request' }, 
  '23514': { status: 400, message: 'Invalid request' }, 
}

function classify(err) {
  if (err?.status && Number.isInteger(err.status)) return { status: err.status, message: err.message }
  if (err?.code && PG_CODE_RESPONSES[err.code]) return PG_CODE_RESPONSES[err.code]
  return { status: 500, message: 'Internal server error' }
}

export function errorHandler(err, req, res, _next) {
  const { status, message } = classify(err)
  logger[status >= 500 ? 'error' : 'warn']('unhandled_error', {
    requestId: req.requestId,
    method: req.method,
    path: redactPath(req.originalUrl),
    status,
    userId: req.user?.id,
    errorType: err?.name,
    message: err?.message,
    code: err?.code,
    stack: err?.stack,
    cause: err?.cause?.message ?? err?.cause,
  })

  const details = env.NODE_ENV === 'development' && status === 500
    ? { message: err?.message, stack: err?.stack }
    : undefined
  respondError(req, res, status, message, details)
}
