import { Router } from 'express'

export function createNewsletterRouter({ newsletterController, submissionLimiter }) {
  const router = Router()
  router.post('/subscribe', submissionLimiter, newsletterController.subscribe)
  router.get('/unsubscribe', newsletterController.unsubscribe)
  router.post('/unsubscribe', submissionLimiter, newsletterController.unsubscribe)
  return router
}
