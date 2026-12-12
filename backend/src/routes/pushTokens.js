import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { registerPushTokenSchema, unregisterPushTokenSchema } from '../schemas/pushToken.js'
import { registerToken, removeToken } from '../repositories/pushTokens.js'
import { respondOk } from '../lib/respond.js'

const router = express.Router()

router.post('/', requireAuth, validateBody(registerPushTokenSchema), async (req, res, next) => {
  try {
    const registered = await registerToken(req.user.id, req.body.token, req.body.platform)
    respondOk(req, res, registered, 201)
  } catch (err) {
    next(err)
  }
})

router.delete('/', requireAuth, validateBody(unregisterPushTokenSchema), async (req, res, next) => {
  try {
    await removeToken(req.user.id, req.body.token)
    respondOk(req, res, { ok: true })
  } catch (err) {
    next(err)
  }
})

export default router
