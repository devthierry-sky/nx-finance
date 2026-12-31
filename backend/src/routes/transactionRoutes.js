import { Router } from 'express'
import express from 'express'
import * as transactionController from '../controllers/transactionController.js'
import * as attachmentController from '../controllers/transactionAttachmentController.js'

const router = Router()

router.get('/', transactionController.getAll)
router.get('/category-stats', transactionController.getCategoryStats)
router.get('/:id/attachments', attachmentController.list)
router.post('/:id/attachments', express.raw({ type: 'application/octet-stream', limit: '8mb' }), attachmentController.upload)
router.get('/attachments/:attachmentId', attachmentController.download)
router.delete('/attachments/:attachmentId', attachmentController.remove)
router.get('/:id', transactionController.getById)
router.post('/installments', transactionController.createInstallments)
router.post('/', transactionController.create)
router.put('/:id', transactionController.update)
router.delete('/:id', transactionController.remove)

export default router
