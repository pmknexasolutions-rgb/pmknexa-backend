import { Router } from 'express'

export function createContactRouter({ contactController, submissionLimiter }) {
  const router = Router()
  router.post('/', submissionLimiter, contactController)
  return router
}
