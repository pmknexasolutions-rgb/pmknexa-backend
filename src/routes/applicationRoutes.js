import { Router } from 'express'
import { uploadSingleResume } from '../middleware/uploadResume.js'

export function createApplicationRouter({ applicationController, submissionLimiter }) {
  const router = Router()
  router.post('/', submissionLimiter, uploadSingleResume, applicationController)
  return router
}
