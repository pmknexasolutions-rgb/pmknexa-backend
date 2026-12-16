import { inspectSmtpConfig, validateEnv } from './config/env.js'
import { connectDatabase, disconnectDatabase } from './config/db.js'
import { createApp } from './app.js'
import { createMailService } from './services/emailService.js'

async function startServer() {
  const config = validateEnv()
  const smtpStatus = inspectSmtpConfig(config)
  const mailService = createMailService({ config })

  if (!smtpStatus.configured) {
    console.warn(
      `[Startup Warning] Placeholder or incomplete SMTP settings (${smtpStatus.issues.join('; ')}). Database persistence will succeed, but email delivery will fail until real SMTP credentials are configured.`
    )
  } else {
    try {
      await mailService.verifyTransport()
      console.log(`[SMTP] Verified mail transport (${config.smtp.host}:${config.smtp.port})`)
    } catch (err) {
      console.warn(
        `[SMTP Warning] Transport verify failed (${err?.code || 'VERIFY_FAILED'}): emails may fail until resolved.`
      )
    }
  }
  await connectDatabase(config.mongodbUri)
  console.log('[DB] Connected to MongoDB Atlas')

  const app = createApp({ config, mailService })
  const server = app.listen(config.port, () => {
    console.log(`[Server] pmknexa-backend listening on port ${config.port} (${config.nodeEnv})`)
  })

  async function shutdown(signal) {
    console.log(`[Server] Received ${signal}, shutting down gracefully...`)
    server.close(async () => {
      await disconnectDatabase()
      process.exit(0)
    })
  }

  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
}

startServer().catch(err => {
  console.error('[Startup Error]', err.message)
  process.exit(1)
})
