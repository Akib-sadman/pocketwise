import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { aiChatRateLimiter } from '../middleware/rateLimit.js'
import { validateBody } from '../middleware/validate.js'
import { sendMessageSchema, confirmTransactionSchema } from '../schemas/aiChat.js'
import {
  createConversation,
  listConversations,
  getConversationWithMessages,
  deleteConversation,
  deleteAllConversations,
  sendMessage,
  confirmProposedTransaction,
} from '../services/aiChatService.js'
import { respondOk } from '../lib/respond.js'
import { insertAuditEvent } from '../repositories/auditLog.js'

const router = express.Router()

router.post('/conversations', requireAuth, async (req, res, next) => {
  try {
    const conversation = await createConversation(req.user.id)
    respondOk(req, res, conversation, 201)
  } catch (err) {
    next(err)
  }
})

router.get('/conversations', requireAuth, async (req, res, next) => {
  try {
    const conversations = await listConversations(req.user.id)
    respondOk(req, res, conversations)
  } catch (err) {
    next(err)
  }
})

router.get('/conversations/:id', requireAuth, async (req, res, next) => {
  try {
    const conversation = await getConversationWithMessages(req.user.id, req.params.id)
    respondOk(req, res, conversation)
  } catch (err) {
    next(err)
  }
})

router.delete('/conversations/:id', requireAuth, async (req, res, next) => {
  try {
    await deleteConversation(req.user.id, req.params.id)
    respondOk(req, res, { deleted: true })
  } catch (err) {
    next(err)
  }
})

router.delete('/conversations', requireAuth, async (req, res, next) => {
  try {
    const count = await deleteAllConversations(req.user.id)
    await insertAuditEvent(req.user.id, 'ai.history_cleared', { metadata: { count } })
    respondOk(req, res, { deletedCount: count })
  } catch (err) {
    next(err)
  }
})

router.post('/conversations/:id/messages', requireAuth, aiChatRateLimiter, validateBody(sendMessageSchema), async (req, res, next) => {
  try {
    const reply = await sendMessage(req.user.id, req.params.id, req.body.message)
    respondOk(req, res, reply, 201)
  } catch (err) {
    next(err)
  }
})

router.post('/conversations/:id/transactions', requireAuth, validateBody(confirmTransactionSchema), async (req, res, next) => {
  try {
    const expense = await confirmProposedTransaction(req.user.id, req.params.id, req.body)
    await insertAuditEvent(req.user.id, 'ai.transaction_confirmed', {
      targetType: 'transaction',
      targetId: expense.id,
      metadata: {
        conversationId: req.params.id,
        vendor: expense.vendor,
        amount: expense.amount,
        category: expense.category,
        type: expense.type,
        date: expense.date,
      },
    })
    respondOk(req, res, expense, 201)
  } catch (err) {
    next(err)
  }
})

export default router
