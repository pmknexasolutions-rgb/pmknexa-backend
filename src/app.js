import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import { getEnvConfig } from './config/env.js'
import { createRateLimiters } from './middleware/rateLimiter.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'
import { createMailService } from './services/emailService.js'
import { createContactController } from './controllers/contactController.js'
import { createProjectEnquiryController } from './controllers/projectEnquiryController.js'
import { createApplicationController } from './controllers/applicationController.js'
import { createNewsletterController } from './controllers/newsletterController.js'
import { createHealthRouter } from './routes/healthRoutes.js'
import { createContactRouter } from './routes/contactRoutes.js'
import { createProjectEnquiryRouter } from './routes/projectEnquiryRoutes.js'
import { createApplicationRouter } from './routes/applicationRoutes.js'
import { createNewsletterRouter } from './routes/newsletterRoutes.js'

export function createApp({
  config = getEnvConfig(),
  mailService = createMailService({ config }),
  storageService,
  models = {},
  checkDb,
  rateLimits
} = {}) {
  const app = express()
  app.disable('x-powered-by')
  const trustProxy = config.trustProxy !== undefined ? config.trustProxy : (config.isProduction ? 1 : false)
  if (trustProxy !== false) {
    app.set('trust proxy', trustProxy)
  }

  app.use(helmet())

  const allowedOrigins = new Set(config.corsOrigins)
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          return callback(null, true)
        }
        return callback(new Error('CORS origin not allowed'))
      },
      methods: ['GET', 'POST', 'OPTIONS']
    })
  )

  app.use(express.json({ limit: '32kb' }))

  const { globalLimiter, submissionLimiter } = createRateLimiters(rateLimits)
  app.use(globalLimiter)

  const contactController = createContactController({
    ContactModel: models.ContactEnquiry,
    mailService
  })
  const projectEnquiryController = createProjectEnquiryController({
    ProjectEnquiryModel: models.ProjectEnquiry,
    mailService
  })
  const applicationController = createApplicationController({
    ApplicationModel: models.CareerApplication,
    storageService,
    mailService
  })
  const newsletterController = createNewsletterController({
    SubscriberModel: models.NewsletterSubscriber,
    mailService
  })

  app.use('/api', createHealthRouter({ checkDb }))
  app.use('/api/v1/contact', createContactRouter({ contactController, submissionLimiter }))
  app.use(
    '/api/v1/project-enquiries',
    createProjectEnquiryRouter({ projectEnquiryController, submissionLimiter })
  )
  app.use('/api/v1/applications', createApplicationRouter({ applicationController, submissionLimiter }))
  app.use('/api/v1/newsletter', createNewsletterRouter({ newsletterController, submissionLimiter }))

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
