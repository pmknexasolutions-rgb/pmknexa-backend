import { Router } from 'express'

export function createProjectEnquiryRouter({ projectEnquiryController, submissionLimiter }) {
  const router = Router()
  router.post('/', submissionLimiter, projectEnquiryController)
  return router
}
