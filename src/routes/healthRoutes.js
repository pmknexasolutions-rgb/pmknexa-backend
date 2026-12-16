import { Router } from 'express'
import { isDatabaseConnected } from '../config/db.js'

export function createHealthRouter({ checkDb = isDatabaseConnected } = {}) {
  const router = Router()

  router.get('/health', (_req, res) => {
    const dbUp = Boolean(checkDb())
    res.status(dbUp ? 200 : 503).json({
      ok: dbUp,
      status: dbUp ? 'healthy' : 'degraded',
      database: dbUp ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString()
    })
  })

  return router
}
