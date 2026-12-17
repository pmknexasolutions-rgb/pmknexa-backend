import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { createApp } from '../src/app.js'
import { createMailService, escapeHtml, sanitizeHeader } from '../src/services/emailService.js'
import { validateEnv, inspectSmtpConfig, parseTrustProxy } from '../src/config/env.js'

function makeTestConfig(overrides = {}) {
  return {
    port: 0,
    nodeEnv: 'production',
    isProduction: true,
    trustProxy: 1,
    mongodbUri: 'mongodb+srv://test:test@cluster.example.net/pmknexa',
    corsOrigins: ['http://localhost:5173'],
    frontendUrl: 'http://localhost:5173',
    publicBaseUrl: 'http://localhost:5000',
    smtp: { host: 'smtp.example.com', port: 587, secure: false, user: 'u', pass: 'p' },
    mailFrom: 'PMK Nexa Solutions <no-reply@example.com>',
    enquiryToEmails: ['pmknexasolutions@gmail.com', 'info@pmknexasolutions.com'],
    hrToEmails: ['pmknexasolutions@gmail.com', 'info@pmknexasolutions.com'],
    ...overrides
  }
}

function createInMemoryModel(initial = []) {
  const rows = [...initial]
  let seq = 1

  class Doc {
    constructor(data) {
      Object.assign(this, data)
      if (!this._id) this._id = `6760000000000000000000${String(seq++).padStart(2, '0')}`
      this.createdAt = this.createdAt || new Date()
      this.updatedAt = new Date()
    }
    async save() {
      this.updatedAt = new Date()
      const idx = rows.findIndex(r => r._id === this._id)
      if (idx === -1) rows.push(this)
      else rows[idx] = this
      return this
    }
  }

  return {
    rows,
    async create(data) {
      const d = new Doc(structuredClone(data))
      rows.push(d)
      return d
    },
    async findOne(query) {
      return (
        rows.find(row =>
          Object.entries(query).every(([k, v]) => row[k] === v)
        ) || null
      )
    }
  }
}

function createMemoryStorage() {
  const files = new Map()
  return {
    files,
    async uploadResumeToGridFS({ buffer, originalFilename, contentType, extension }) {
      const id = crypto.randomBytes(12).toString('hex')
      const storedFilename = `${crypto.randomUUID()}${extension}`
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex')
      const uploadedAt = new Date()
      files.set(id, { buffer: Buffer.from(buffer), storedFilename, originalFilename, contentType })
      return {
        gridFsFileId: id,
        storedFilename,
        originalFilename,
        contentType,
        sizeBytes: buffer.length,
        sha256,
        uploadedAt
      }
    },
    async deleteResumeFromGridFS(id) {
      files.delete(String(id))
    }
  }
}

async function withServer(options, fn) {
  const ContactEnquiry = createInMemoryModel()
  const ProjectEnquiry = createInMemoryModel()
  const CareerApplication = createInMemoryModel()
  const NewsletterSubscriber = createInMemoryModel()
  const storageService = options.storageService || createMemoryStorage()
  const sentEmails = []

  const transporter = options.failingSmtp
    ? {
        async sendMail() {
          throw new Error('SMTP connection refused')
        }
      }
    : {
        async sendMail(opts) {
          sentEmails.push(opts)
          return { messageId: `msg-${sentEmails.length}` }
        }
      }

  const config = makeTestConfig(options.config)
  const mailService = createMailService({
    transporter,
    config,
    readResumeBuffer: async id => {
      const file = storageService.files.get(String(id))
      if (!file) throw new Error('GridFS file not found')
      return file.buffer
    }
  })

  const app = createApp({
    config,
    mailService,
    storageService,
    models: {
      ContactEnquiry: options.ContactEnquiry || ContactEnquiry,
      ProjectEnquiry: options.ProjectEnquiry || ProjectEnquiry,
      CareerApplication: options.CareerApplication || CareerApplication,
      NewsletterSubscriber: options.NewsletterSubscriber || NewsletterSubscriber
    },
    checkDb: options.checkDb || (() => true),
    rateLimits: options.rateLimits || { globalMax: 200, submissionMax: 50, windowMs: 60000 }
  })

  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const { port } = server.address()
  const baseUrl = `http://127.0.0.1:${port}`

  try {
    await fn({
      baseUrl,
      sentEmails,
      storageService,
      models: { ContactEnquiry, ProjectEnquiry, CareerApplication, NewsletterSubscriber }
    })
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
}

test('GET /api/health returns healthy when DB connected and 503 when disconnected', async () => {
  await withServer({ checkDb: () => true }, async ({ baseUrl }) => {
    const res = await fetch(`${baseUrl}/api/health`)
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.ok, true)
    assert.equal(body.database, 'connected')
  })

  await withServer({ checkDb: () => false }, async ({ baseUrl }) => {
    const res = await fetch(`${baseUrl}/api/health`)
    assert.equal(res.status, 503)
    const body = await res.json()
    assert.equal(body.ok, false)
    assert.equal(body.database, 'disconnected')
  })
})

test('POST /api/v1/contact validates, persists, sends HTML-escaped emails, handles honeypot and NoSQL keys', async () => {
  await withServer({}, async ({ baseUrl, sentEmails, models }) => {
    // Valid contact enquiry
    const res = await fetch(`${baseUrl}/api/v1/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test <User>',
        company: 'Example Corp',
        email: 'Test.User@example.com',
        phone: '+91 90000 00001',
        topic: 'General enquiry',
        message: 'Testing contact enquiry <script>alert(1)</script>',
        website: ''
      })
    })
    assert.equal(res.status, 201)
    const body = await res.json()
    assert.equal(body.ok, true)
    assert.equal(body.emailNotificationStatus, 'sent')
    assert.equal(models.ContactEnquiry.rows.length, 1)
    assert.equal(models.ContactEnquiry.rows[0].email, 'test.user@example.com')
    assert.equal(sentEmails.length, 2)
    assert.ok(!sentEmails[0].html.includes('<script>'))
    assert.ok(sentEmails[0].html.includes('&lt;script&gt;'))

    // Invalid email & phone
    const badRes = await fetch(`${baseUrl}/api/v1/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test User',
        company: 'Example Corp',
        email: 'not-an-email',
        phone: '123',
        topic: 'General enquiry',
        message: 'Short test'
      })
    })
    assert.equal(badRes.status, 400)
    const badBody = await badRes.json()
    assert.equal(badBody.error.code, 'VALIDATION_ERROR')
    assert.ok(badBody.error.fields.email)
    assert.ok(badBody.error.fields.phone)

    // NoSQL operator injection attempt
    const nosqlRes = await fetch(`${baseUrl}/api/v1/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test',
        company: 'Test',
        email: { $gt: '' },
        phone: '9000000001',
        topic: 'General',
        message: 'Test'
      })
    })
    assert.equal(nosqlRes.status, 400)

    // Honeypot submission silently ignored
    const hpRes = await fetch(`${baseUrl}/api/v1/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bot',
        company: 'Spam LLC',
        email: 'bot@example.com',
        phone: '9000000001',
        topic: 'General',
        message: 'Buy now',
        website: 'http://spam.example.com'
      })
    })
    assert.equal(hpRes.status, 200)
    assert.equal(models.ContactEnquiry.rows.length, 1)
    assert.equal(sentEmails.length, 2)
  })
})

test('POST /api/v1/project-enquiries recomputes plannerEstimate server-side and retains DB on SMTP failure', async () => {
  await withServer({ failingSmtp: true }, async ({ baseUrl, models }) => {
    const res = await fetch(`${baseUrl}/api/v1/project-enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Planner Tester',
        company: 'Sample Logistics',
        email: 'planner@example.com',
        phone: '+91 90000 00002',
        service: 'Proposal',
        sourceRoute: '#planner',
        message: 'Scope from planner',
        plannerEstimate: {
          selectedServices: ['Event Operations', 'Technical Solutions'],
          companySize: '20–100 people',
          durationMonths: 3,
          monthlyHours: 40,
          reductionPercent: 35,
          estimatedHoursSaved: 999999 // spoofed client number
        }
      })
    })
    assert.equal(res.status, 201)
    const body = await res.json()
    assert.equal(body.ok, true)
    // 40 * 3 * 35 / 100 = 42
    assert.equal(body.plannerEstimate.estimatedHoursSaved, 42)
    assert.equal(body.emailNotificationStatus, 'failed')
    assert.equal(body.internalEmailStatus, 'failed')
    assert.equal(body.visitorEmailStatus, 'failed')
    assert.equal(models.ProjectEnquiry.rows.length, 1)
    assert.equal(models.ProjectEnquiry.rows[0].emailNotificationStatus, 'failed')
  })
})

test('POST /api/v1/applications validates magic bytes, size, stores GridFS, attaches to HR only, and cleans orphans', async () => {
  const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF')
  const validDocx = Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00]),
    Buffer.from('word/document.xml'),
    Buffer.alloc(16, 0x00)
  ])
  const validDoc = Buffer.concat([
    Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    Buffer.alloc(32, 0x00)
  ])

  await withServer({}, async ({ baseUrl, sentEmails, storageService, models }) => {
    // 1. Valid PDF upload
    const form = new FormData()
    form.set('jobId', 'fullstack-eng')
    form.set('roleTitle', 'Full-Stack Web & Cloud Developer')
    form.set('name', 'Candidate Test')
    form.set('email', 'candidate@example.com')
    form.set('phone', '+91 90000 00003')
    form.set('experience', '2 Years')
    form.set('portfolioUrl', 'https://github.com/example')
    form.set('message', 'Test application summary')
    form.set('resume', new Blob([validPdf], { type: 'application/pdf' }), '../evil/my resume.pdf')

    const res = await fetch(`${baseUrl}/api/v1/applications`, { method: 'POST', body: form })
    assert.equal(res.status, 201)
    const body = await res.json()
    assert.equal(body.ok, true)
    assert.equal(body.resume.originalFilename, 'my_resume.pdf')
    assert.equal(storageService.files.size, 1)
    assert.equal(sentEmails.length, 2)
    assert.equal(sentEmails[0].attachments.length, 1) // HR email has attachment
    assert.equal(sentEmails[1].attachments, undefined) // Applicant email does NOT receive resume

    // 2. Valid DOCX upload
    const docxForm = new FormData()
    docxForm.set('jobId', 'web-dev-intern')
    docxForm.set('roleTitle', 'Web Development Specialist Intern')
    docxForm.set('name', 'Intern Test')
    docxForm.set('email', 'intern@example.com')
    docxForm.set('phone', '+91 90000 00004')
    docxForm.set('experience', 'Fresher')
    docxForm.set('message', 'DOCX application test')
    docxForm.set(
      'resume',
      new Blob([validDocx], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      }),
      'intern.docx'
    )
    const docxRes = await fetch(`${baseUrl}/api/v1/applications`, { method: 'POST', body: docxForm })
    assert.equal(docxRes.status, 201)

    // 2b. Valid DOC upload
    const docForm = new FormData()
    docForm.set('jobId', 'event-ops-lead')
    docForm.set('roleTitle', 'Event Operations & Logistics Lead')
    docForm.set('name', 'Doc Test')
    docForm.set('email', 'doc@example.com')
    docForm.set('phone', '+91 90000 00008')
    docForm.set('experience', '3 Years')
    docForm.set('message', 'DOC application test')
    docForm.set('resume', new Blob([validDoc], { type: 'application/msword' }), 'legacy.doc')
    const docRes = await fetch(`${baseUrl}/api/v1/applications`, { method: 'POST', body: docForm })
    assert.equal(docRes.status, 201)

    // 2c. Missing required fields
    const missingForm = new FormData()
    missingForm.set('name', 'Incomplete')
    missingForm.set('resume', new Blob([validPdf], { type: 'application/pdf' }), 'missing.pdf')
    const missingRes = await fetch(`${baseUrl}/api/v1/applications`, { method: 'POST', body: missingForm })
    assert.equal(missingRes.status, 400)

    // 3. Spoofed PDF signature (plain text disguised as .pdf)
    const badSigForm = new FormData()
    badSigForm.set('jobId', 'fullstack-eng')
    badSigForm.set('roleTitle', 'Full-Stack')
    badSigForm.set('name', 'Spoof Tester')
    badSigForm.set('email', 'spoof@example.com')
    badSigForm.set('phone', '+91 90000 00005')
    badSigForm.set('experience', '1 Year')
    badSigForm.set('message', 'Testing magic bytes')
    badSigForm.set('resume', new Blob([Buffer.from('not a real pdf')], { type: 'application/pdf' }), 'fake.pdf')
    const badSigRes = await fetch(`${baseUrl}/api/v1/applications`, { method: 'POST', body: badSigForm })
    assert.equal(badSigRes.status, 400)

    // 4. Oversized > 5 MB file
    const bigBuf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(5 * 1024 * 1024 + 100, 0x41)])
    const bigForm = new FormData()
    bigForm.set('jobId', 'fullstack-eng')
    bigForm.set('roleTitle', 'Full-Stack')
    bigForm.set('name', 'Big File Tester')
    bigForm.set('email', 'big@example.com')
    bigForm.set('phone', '+91 90000 00006')
    bigForm.set('experience', '1 Year')
    bigForm.set('message', 'Oversized resume')
    bigForm.set('resume', new Blob([bigBuf], { type: 'application/pdf' }), 'big.pdf')
    const bigRes = await fetch(`${baseUrl}/api/v1/applications`, { method: 'POST', body: bigForm })
    assert.equal(bigRes.status, 413)

    // 5. Public resume download routes do not exist
    const pub1 = await fetch(`${baseUrl}/uploads/my_resume.pdf`)
    const pub2 = await fetch(`${baseUrl}/resumes/${models.CareerApplication.rows[0].resume.gridFsFileId}`)
    assert.equal(pub1.status, 404)
    assert.equal(pub2.status, 404)
  })

  // 6. Orphan cleanup when DB create fails after GridFS upload
  const failingAppModel = {
    async create() {
      throw new Error('Simulated DB write failure')
    }
  }
  const storageService = createMemoryStorage()
  await withServer({ CareerApplication: failingAppModel, storageService }, async ({ baseUrl }) => {
    const form = new FormData()
    form.set('jobId', 'fullstack-eng')
    form.set('roleTitle', 'Full-Stack')
    form.set('name', 'Orphan Test')
    form.set('email', 'orphan@example.com')
    form.set('phone', '+91 90000 00007')
    form.set('experience', '1 Year')
    form.set('message', 'Orphan cleanup check')
    form.set('resume', new Blob([validPdf], { type: 'application/pdf' }), 'orphan.pdf')

    const res = await fetch(`${baseUrl}/api/v1/applications`, { method: 'POST', body: form })
    assert.equal(res.status, 500)
    assert.equal(storageService.files.size, 0) // GridFS file was cleaned up
  })
})

test('Newsletter subscribe, duplicate handling, unsubscribe and reactivation work cleanly', async () => {
  await withServer({}, async ({ baseUrl, models, sentEmails }) => {
    const r1 = await fetch(`${baseUrl}/api/v1/newsletter/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'Reader@Example.COM', source: 'journal' })
    })
    assert.equal(r1.status, 201)
    const b1 = await r1.json()
    assert.equal(b1.status, 'subscribed')
    assert.equal(models.NewsletterSubscriber.rows[0].email, 'reader@example.com')
    const firstToken = models.NewsletterSubscriber.rows[0].unsubscribeToken
    assert.equal(firstToken.length, 64)

    // Duplicate active subscription handled gracefully
    const r2 = await fetch(`${baseUrl}/api/v1/newsletter/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reader@example.com' })
    })
    assert.equal(r2.status, 200)
    assert.equal((await r2.json()).status, 'already_subscribed')
    assert.equal(sentEmails.length, 1) // no duplicate email sent

    // Unsubscribe link in confirmation email points to frontend confirmation page
    assert.ok(sentEmails[0].html.includes(`http://localhost:5173/#unsubscribe?token=${firstToken}`))

    // Unsubscribe via POST confirmation
    const r3 = await fetch(`${baseUrl}/api/v1/newsletter/unsubscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: firstToken })
    })
    assert.equal(r3.status, 200)
    assert.equal((await r3.json()).status, 'unsubscribed')
    assert.equal(models.NewsletterSubscriber.rows[0].status, 'unsubscribed')

    // Second unsubscribe attempt clearly reports already_unsubscribed
    const r3Dup = await fetch(`${baseUrl}/api/v1/newsletter/unsubscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: firstToken })
    })
    assert.equal(r3Dup.status, 200)
    assert.equal((await r3Dup.json()).status, 'already_unsubscribed')

    // Invalid and inactive tokens return friendly HTML for browser GET and clear JSON for POST
    const rBadHtml = await fetch(`${baseUrl}/api/v1/newsletter/unsubscribe?token=short`, {
      headers: { Accept: 'text/html' }
    })
    assert.equal(rBadHtml.status, 400)
    assert.ok((rBadHtml.headers.get('content-type') || '').includes('text/html'))

    const rMissingJson = await fetch(`${baseUrl}/api/v1/newsletter/unsubscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'f'.repeat(64) })
    })
    assert.equal(rMissingJson.status, 404)
    assert.equal((await rMissingJson.json()).error.code, 'TOKEN_NOT_FOUND')

    // Reactivate unsubscribed email (also replaces token)
    const r4 = await fetch(`${baseUrl}/api/v1/newsletter/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reader@example.com' })
    })
    assert.equal(r4.status, 200)
    assert.equal((await r4.json()).status, 'resubscribed')
    assert.equal(models.NewsletterSubscriber.rows[0].status, 'active')
    assert.notEqual(models.NewsletterSubscriber.rows[0].unsubscribeToken, firstToken)

    // Old token returns 404 HTML when opened in browser GET
    const rOldHtml = await fetch(`${baseUrl}/api/v1/newsletter/unsubscribe?token=${firstToken}`, {
      headers: { Accept: 'text/html' }
    })
    assert.equal(rOldHtml.status, 404)
    assert.ok((rOldHtml.headers.get('content-type') || '').includes('text/html'))
  })
})

test('Rate limiting and CORS enforce configured thresholds', async () => {
  await withServer({ rateLimits: { globalMax: 100, submissionMax: 2, windowMs: 60000 } }, async ({ baseUrl }) => {
    const corsRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://disallowed.example.com' }
    })
    assert.equal(corsRes.status, 403)

    for (let i = 0; i < 2; i++) {
      const ok = await fetch(`${baseUrl}/api/v1/newsletter/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: `rl${i}@example.com` })
      })
      assert.equal(ok.status, 201)
    }

    const limited = await fetch(`${baseUrl}/api/v1/newsletter/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'rl3@example.com' })
    })
    assert.equal(limited.status, 429)
  })
})

test('Helpers sanitize headers, escape HTML, inspect SMTP placeholders, and validateEnv enforces config', () => {
  assert.equal(escapeHtml('<script>"x"</script>'), '&lt;script&gt;&quot;x&quot;&lt;/script&gt;')
  assert.equal(sanitizeHeader('Hello\r\nBcc: evil@example.com'), 'Hello Bcc: evil@example.com')

  assert.equal(parseTrustProxy(undefined, false), false)
  assert.equal(parseTrustProxy(undefined, true), 1)
  assert.equal(parseTrustProxy('2', true), 2)
  assert.equal(parseTrustProxy('false', true), false)

  const placeholderCheck = inspectSmtpConfig(makeTestConfig())
  assert.equal(placeholderCheck.configured, false)
  assert.equal(placeholderCheck.isPlaceholderHost, true)

  const realCheck = inspectSmtpConfig(
    makeTestConfig({
      smtp: { host: 'smtp.gmail.com', port: 587, secure: false, user: 'ops@pmknexasolutions.com', pass: 'app-pass' },
      mailFrom: 'PMK Nexa <ops@pmknexasolutions.com>'
    })
  )
  assert.equal(realCheck.configured, true)

  const prevUri = process.env.MONGODB_URI
  const prevEnv = process.env.NODE_ENV
  const prevAllow = process.env.ALLOW_PLACEHOLDER_SMTP
  const prevHost = process.env.SMTP_HOST
  const prevMailFrom = process.env.MAIL_FROM
  const prevEmailFrom = process.env.EMAIL_FROM
  const prevPublicBase = process.env.PUBLIC_BASE_URL
  const prevRenderUrl = process.env.RENDER_EXTERNAL_URL
  try {
    delete process.env.MONGODB_URI
    assert.throws(() => validateEnv(), /Missing required environment variables/)
    if (prevUri !== undefined) process.env.MONGODB_URI = prevUri

    process.env.NODE_ENV = 'production'
    process.env.SMTP_HOST = 'smtp.example.com'
    delete process.env.ALLOW_PLACEHOLDER_SMTP
    assert.throws(() => validateEnv(), /Invalid production SMTP configuration/)

    process.env.SMTP_HOST = 'smtp.gmail.com'
    delete process.env.MAIL_FROM
    process.env.EMAIL_FROM = 'PMK Nexa <pmknexasolutions@gmail.com>'
    delete process.env.PUBLIC_BASE_URL
    process.env.RENDER_EXTERNAL_URL = 'https://example-backend.onrender.com'
    const resolved = validateEnv()
    assert.equal(resolved.mailFrom, 'PMK Nexa <pmknexasolutions@gmail.com>')
    assert.equal(resolved.publicBaseUrl, 'https://example-backend.onrender.com')
  } finally {
    if (prevUri !== undefined) process.env.MONGODB_URI = prevUri
    else delete process.env.MONGODB_URI
    if (prevEnv !== undefined) process.env.NODE_ENV = prevEnv
    else delete process.env.NODE_ENV
    if (prevAllow !== undefined) process.env.ALLOW_PLACEHOLDER_SMTP = prevAllow
    else delete process.env.ALLOW_PLACEHOLDER_SMTP
    if (prevHost !== undefined) process.env.SMTP_HOST = prevHost
    else delete process.env.SMTP_HOST
    if (prevMailFrom !== undefined) process.env.MAIL_FROM = prevMailFrom
    else delete process.env.MAIL_FROM
    if (prevEmailFrom !== undefined) process.env.EMAIL_FROM = prevEmailFrom
    else delete process.env.EMAIL_FROM
    if (prevPublicBase !== undefined) process.env.PUBLIC_BASE_URL = prevPublicBase
    else delete process.env.PUBLIC_BASE_URL
    if (prevRenderUrl !== undefined) process.env.RENDER_EXTERNAL_URL = prevRenderUrl
    else delete process.env.RENDER_EXTERNAL_URL
  }
})
