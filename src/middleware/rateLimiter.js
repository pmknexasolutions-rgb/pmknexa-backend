import { rateLimit } from 'express-rate-limit'

export function createRateLimiters({
  globalMax = 100,
  submissionMax = 5,
  windowMs = 15 * 60 * 1000
} = {}) {
  const globalLimiter = rateLimit({
    windowMs,
    max: globalMax,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      ok: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please try again later.'
      }
    }
  })

  const submissionLimiter = rateLimit({
    windowMs,
    max: submissionMax,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      ok: false,
      error: {
        code: 'SUBMISSION_RATE_LIMITED',
        message: 'Too many submissions from this IP. Please wait 15 minutes before trying again.'
      }
    }
  })

  return { globalLimiter, submissionLimiter }
}
