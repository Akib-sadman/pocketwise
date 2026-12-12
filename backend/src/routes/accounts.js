import express from 'express'
import { listAccounts, createAccount, updateAccount, deleteAccount } from '../repositories/accounts.js'
import { requireAuth } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { createAccountSchema, updateAccountSchema } from '../schemas/account.js'
import { runReconciliationSchema } from '../schemas/reconciliation.js'
import { runAccountReconciliation, listAccountReconciliations, markTransactionReconciled } from '../services/reconciliationService.js'
import { respondOk, respondError } from '../lib/respond.js'

const router = express.Router()

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const accounts = await listAccounts(req.user.id)
    respondOk(req, res, accounts)
  } catch (err) {
    next(err)
  }
})

router.post('/', requireAuth, validateBody(createAccountSchema), async (req, res, next) => {
  try {
    const account = await createAccount(req.user.id, req.body)
    respondOk(req, res, account, 201)
  } catch (err) {
    next(err)
  }
})

router.put('/:id', requireAuth, validateBody(updateAccountSchema), async (req, res, next) => {
  try {
    const account = await updateAccount(req.params.id, req.user.id, req.body)
    if (!account) return respondError(req, res, 404, 'Account not found')
    respondOk(req, res, account)
  } catch (err) {
    next(err)
  }
})

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const deleted = await deleteAccount(req.params.id, req.user.id)
    if (!deleted) return respondError(req, res, 404, 'Account not found')
    respondOk(req, res, { ok: true })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/reconcile', requireAuth, validateBody(runReconciliationSchema), async (req, res, next) => {
  try {
    const result = await runAccountReconciliation(req.user.id, req.params.id, req.body)
    if (!result) return respondError(req, res, 404, 'Account not found')
    respondOk(req, res, result, 201)
  } catch (err) {
    next(err)
  }
})

router.get('/:id/reconciliations', requireAuth, async (req, res, next) => {
  try {
    const reconciliations = await listAccountReconciliations(req.user.id, req.params.id)
    if (!reconciliations) return respondError(req, res, 404, 'Account not found')
    respondOk(req, res, reconciliations)
  } catch (err) {
    next(err)
  }
})

router.post('/:id/transactions/:transactionId/reconcile', requireAuth, async (req, res, next) => {
  try {
    const { accountFound, transaction } = await markTransactionReconciled(req.user.id, req.params.id, req.params.transactionId, true)
    if (!accountFound) return respondError(req, res, 404, 'Account not found')
    if (!transaction) return respondError(req, res, 404, 'Transaction not found')
    respondOk(req, res, transaction)
  } catch (err) {
    next(err)
  }
})

router.post('/:id/transactions/:transactionId/unreconcile', requireAuth, async (req, res, next) => {
  try {
    const { accountFound, transaction } = await markTransactionReconciled(req.user.id, req.params.id, req.params.transactionId, false)
    if (!accountFound) return respondError(req, res, 404, 'Account not found')
    if (!transaction) return respondError(req, res, 404, 'Transaction not found')
    respondOk(req, res, transaction)
  } catch (err) {
    next(err)
  }
})

export default router
