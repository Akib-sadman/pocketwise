import express from 'express'
import { requireAuth } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { createNotificationSchema } from '../schemas/notification.js'
import { respondOk, respondError } from '../lib/respond.js'
import {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  deleteAllNotifications,
} from '../repositories/notifications.js'
import { notifyUser } from '../services/notificationService.js'

const router = express.Router()

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const items = await listNotifications(req.user.id)
    respondOk(req, res, items)
  } catch (err) {
    next(err)
  }
})

router.post('/', requireAuth, validateBody(createNotificationSchema), async (req, res, next) => {
  try {
    const n = await notifyUser(req.user.id, req.body)
    respondOk(req, res, n, 201)
  } catch (err) {
    next(err)
  }
})

router.post('/:id/read', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params
    const n = await markNotificationRead(id, req.user.id)
    if (!n) return respondError(req, res, 404, 'Not found')
    respondOk(req, res, n)
  } catch (err) {
    next(err)
  }
})

router.post('/read-all', requireAuth, async (req, res, next) => {
  try {
    await markAllNotificationsRead(req.user.id)
    respondOk(req, res, { ok: true })
  } catch (err) {
    next(err)
  }
})

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params
    const deleted = await deleteNotification(id, req.user.id)
    if (!deleted) return respondError(req, res, 404, 'Not found')
    respondOk(req, res, { ok: true })
  } catch (err) {
    next(err)
  }
})

router.delete('/', requireAuth, async (req, res, next) => {
  try {
    await deleteAllNotifications(req.user.id)
    respondOk(req, res, { ok: true })
  } catch (err) {
    next(err)
  }
})

export default router
