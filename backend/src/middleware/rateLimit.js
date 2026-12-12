import rateLimit, { ipKeyGenerator } from 'express-rate-limit'
import { respondError } from '../lib/respond.js'

const limit = Number(process.env.AUTH_RATE_LIMIT) || 20

function tooManyRequests(req, res) {
  respondError(req, res, 429, 'Too many attempts, please try again later')
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequests,
})

export const passwordChangeRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequests,
})

const receiptLimit = Number(process.env.RECEIPT_UPLOAD_RATE_LIMIT) || 30
export const receiptUploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: receiptLimit,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip),
  handler: tooManyRequests,
})

const importLimit = Number(process.env.IMPORT_RATE_LIMIT) || 20
export const importRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: importLimit,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip),
  handler: tooManyRequests,
})

const exportLimit = Number(process.env.EXPORT_RATE_LIMIT) || 20
export const exportRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: exportLimit,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip),
  handler: tooManyRequests,
})

export const twoFactorRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  handler: tooManyRequests,
})

const aiChatLimit = Number(process.env.AI_CHAT_RATE_LIMIT) || 30
export const aiChatRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: aiChatLimit,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id || ipKeyGenerator(req.ip),
  handler: tooManyRequests,
})

const splitlyShareViewLimit = Number(process.env.SPLITLY_SHARE_VIEW_RATE_LIMIT) || 60
export const splitlyShareViewRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: splitlyShareViewLimit,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  handler: tooManyRequests,
})
