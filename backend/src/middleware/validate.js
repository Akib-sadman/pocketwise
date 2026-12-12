import { respondError } from '../lib/respond.js'

export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body)
    if (!result.success) {
      return respondError(req, res, 400, 'Invalid request body', result.error.flatten())
    }
    req.body = result.data
    next()
  }
}

export function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query)
    if (!result.success) {
      return respondError(req, res, 400, 'Invalid query parameters', result.error.flatten())
    }
    Object.defineProperty(req, 'query', { value: result.data, writable: true, configurable: true, enumerable: true })
    next()
  }
}
