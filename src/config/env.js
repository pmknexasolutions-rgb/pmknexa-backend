import 'dotenv/config'

const REQUIRED_ENV_VARS = [
  'MONGODB_URI',
  'CORS_ORIGINS',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'ENQUIRY_TO_EMAIL',
  'HR_TO_EMAIL'
]

export function parseCsvList(value) {
  return String(value || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
}

export function parseTrustProxy(value, isProduction) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return isProduction ? 1 : false
  }
  const normalized = String(value).trim().toLowerCase()
  if (normalized === 'true') return true
  if (normalized === 'false' || normalized === '0') return false
  if (/^\d+$/.test(normalized)) return Number(normalized)
  return String(value).trim()
}

export function getEnvConfig() {
  const port = Number(process.env.PORT || 5000)
  const smtpPort = Number(process.env.SMTP_PORT || 587)
  const nodeEnv = process.env.NODE_ENV || 'development'
  const isProduction = nodeEnv === 'production'
  const corsOrigins = parseCsvList(process.env.CORS_ORIGINS)
  const frontendUrl = (process.env.FRONTEND_URL || corsOrigins[0] || '')
    .trim()
    .replace(/\/+$/, '')

  const publicBaseRaw = process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || ''
  const mailFrom = process.env.MAIL_FROM || process.env.EMAIL_FROM || ''

  return {
    port: Number.isFinite(port) && port > 0 ? port : 5000,
    nodeEnv,
    isProduction,
    trustProxy: parseTrustProxy(process.env.TRUST_PROXY, isProduction),
    mongodbUri: process.env.MONGODB_URI || '',
    corsOrigins,
    frontendUrl,
    publicBaseUrl: (publicBaseRaw || `http://localhost:${port || 5000}`).replace(/\/+$/, ''),
    smtp: {
      host: process.env.SMTP_HOST || '',
      port: Number.isFinite(smtpPort) && smtpPort > 0 ? smtpPort : 587,
      secure: String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true',
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || ''
    },
    mailFrom,
    enquiryToEmails: parseCsvList(process.env.ENQUIRY_TO_EMAIL),
    hrToEmails: parseCsvList(process.env.HR_TO_EMAIL)
  }
}

export function inspectSmtpConfig(cfg) {
  const host = String(cfg?.smtp?.host || '').trim().toLowerCase()
  const user = String(cfg?.smtp?.user || '').trim().toLowerCase()
  const pass = String(cfg?.smtp?.pass || '').trim()
  const mailFrom = String(cfg?.mailFrom || '').trim().toLowerCase()

  const issues = []
  const isPlaceholderHost = !host || host === 'smtp.example.com' || host.endsWith('.example.com')
  if (isPlaceholderHost) {
    issues.push('SMTP_HOST is unset or still using a placeholder domain (e.g. smtp.example.com)')
  }
  if (!user || /^your-smtp/i.test(user) || user.endsWith('@example.com')) {
    issues.push('SMTP_USER is unset or using a placeholder value')
  }
  if (!pass || /^your-smtp/i.test(pass) || pass === 'changeme') {
    issues.push('SMTP_PASS is unset or using a placeholder value')
  }
  if (!mailFrom || /@example\.com/i.test(mailFrom)) {
    issues.push('MAIL_FROM is unset or using an example.com placeholder')
  }

  return {
    configured: issues.length === 0,
    isPlaceholderHost,
    issues
  }
}

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export function validateEnv() {
  const missing = REQUIRED_ENV_VARS.filter(key => !String(process.env[key] || '').trim())
  if (!String(process.env.MAIL_FROM || process.env.EMAIL_FROM || '').trim()) {
    missing.push('MAIL_FROM')
  }
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`)
  }

  const cfg = getEnvConfig()
  if (!/^mongodb(\+srv)?:\/\//.test(cfg.mongodbUri)) {
    throw new Error('Invalid MONGODB_URI: must start with mongodb:// or mongodb+srv://')
  }
  if (cfg.corsOrigins.length === 0) {
    throw new Error('Invalid CORS_ORIGINS: provide at least one allowed origin')
  }
  if (cfg.enquiryToEmails.length === 0 || cfg.hrToEmails.length === 0) {
    throw new Error('ENQUIRY_TO_EMAIL and HR_TO_EMAIL must each contain at least one email')
  }

  if (cfg.frontendUrl && !isValidHttpUrl(cfg.frontendUrl)) {
    throw new Error('Invalid FRONTEND_URL / CORS_ORIGINS: must use http:// or https://')
  }

  if (cfg.isProduction) {
    const prodPublicUrl = String(
      process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || ''
    ).trim()
    if (!prodPublicUrl || !isValidHttpUrl(cfg.publicBaseUrl)) {
      throw new Error('PUBLIC_BASE_URL must be set to a valid http(s) URL in production')
    }
    const smtpStatus = inspectSmtpConfig(cfg)
    if (!smtpStatus.configured && process.env.ALLOW_PLACEHOLDER_SMTP !== 'true') {
      throw new Error(
        `Invalid production SMTP configuration: ${smtpStatus.issues.join('; ')}`
      )
    }
  }

  return cfg
}
