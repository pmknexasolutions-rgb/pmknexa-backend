import nodemailer from 'nodemailer'
import { getEnvConfig } from '../config/env.js'
import { getResumeDownloadStream, streamToBuffer } from './storageService.js'

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function sanitizeHeader(value, maxLen = 200) {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, maxLen)
}

export function createMailService({ transporter: customTransporter, config: customConfig, readResumeBuffer } = {}) {
  const config = customConfig || getEnvConfig()

  const transporter =
    customTransporter ||
    nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass
      }
    })

  const fetchResumeBuffer =
    readResumeBuffer ||
    (async gridFsFileId => {
      const stream = getResumeDownloadStream(gridFsFileId)
      return streamToBuffer(stream)
    })

  async function safeSendMail(mailOptions) {
    try {
      await transporter.sendMail(mailOptions)
      return { ok: true, error: '' }
    } catch (err) {
      const message = String(err?.message || 'Email delivery failed').slice(0, 140)
      return { ok: false, error: message }
    }
  }

  function summarizeStatuses(internalRes, visitorRes) {
    const internalEmailStatus = internalRes.ok ? 'sent' : 'failed'
    const visitorEmailStatus = visitorRes.ok ? 'sent' : 'failed'
    let emailNotificationStatus = 'failed'
    if (internalRes.ok && visitorRes.ok) emailNotificationStatus = 'sent'
    else if (internalRes.ok || visitorRes.ok) emailNotificationStatus = 'partial'

    const errors = [internalRes.error, visitorRes.error].filter(Boolean)
    return {
      internalEmailStatus,
      visitorEmailStatus,
      emailNotificationStatus,
      emailError: errors.join(' | ').slice(0, 300)
    }
  }

  async function sendContactNotifications(enquiry) {
    const safeName = escapeHtml(enquiry.name)
    const safeCompany = escapeHtml(enquiry.company)
    const safeEmail = escapeHtml(enquiry.email)
    const safePhone = escapeHtml(enquiry.phone)
    const safeTopic = escapeHtml(enquiry.topic)
    const safeMessage = escapeHtml(enquiry.message).replaceAll('\n', '<br>')

    const [internalRes, visitorRes] = await Promise.all([
      safeSendMail({
        from: config.mailFrom,
        to: config.enquiryToEmails,
        replyTo: sanitizeHeader(enquiry.email, 180),
        subject: sanitizeHeader(`[PMK Nexa Contact] ${enquiry.topic} — ${enquiry.company}`),
        html: `
        <h2>New Contact Enquiry</h2>
        <p><strong>Name:</strong> ${safeName}</p>
        <p><strong>Company:</strong> ${safeCompany}</p>
        <p><strong>Email:</strong> ${safeEmail}</p>
        <p><strong>Phone:</strong> ${safePhone}</p>
        <p><strong>Topic:</strong> ${safeTopic}</p>
        <p><strong>Source Route:</strong> ${escapeHtml(enquiry.sourceRoute)}</p>
        <p><strong>Message:</strong><br>${safeMessage}</p>
      `
      }),
      safeSendMail({
        from: config.mailFrom,
        to: sanitizeHeader(enquiry.email, 180),
        subject: 'We received your enquiry | PMK Nexa Solutions',
        html: `
        <p>Dear ${safeName},</p>
        <p>Thank you for contacting <strong>PMK Nexa Solutions Private Limited</strong> regarding <strong>${safeTopic}</strong>.</p>
        <p>Our team has recorded your message (Reference ID: <code>${escapeHtml(enquiry._id)}</code>) and aims to respond within 24 hours.</p>
        <p>Regards,<br>PMK Nexa Solutions<br>pmknexasolutions@gmail.com | info@pmknexasolutions.com</p>
      `
      })
    ])

    return summarizeStatuses(internalRes, visitorRes)
  }

  async function sendProjectEnquiryNotifications(enquiry) {
    const safeName = escapeHtml(enquiry.name)
    const safeCompany = escapeHtml(enquiry.company)
    const safeEmail = escapeHtml(enquiry.email)
    const safePhone = escapeHtml(enquiry.phone)
    const safeService = escapeHtml(enquiry.service)
    const safeMessage = escapeHtml(enquiry.message).replaceAll('\n', '<br>')

    let plannerHtml = ''
    if (enquiry.plannerEstimate) {
      const p = enquiry.plannerEstimate
      plannerHtml = `
        <h3>Planner Estimate (Server-Verified)</h3>
        <ul>
          <li><strong>Services:</strong> ${escapeHtml(p.selectedServices.join(', '))}</li>
          <li><strong>Company size:</strong> ${escapeHtml(p.companySize)}</li>
          <li><strong>Duration:</strong> ${escapeHtml(p.durationMonths)} month(s)</li>
          <li><strong>Monthly hours:</strong> ${escapeHtml(p.monthlyHours)}</li>
          <li><strong>Assumed reduction:</strong> ${escapeHtml(p.reductionPercent)}%</li>
          <li><strong>Estimated hours saved:</strong> ${escapeHtml(p.estimatedHoursSaved)}</li>
        </ul>
      `
    }

    const [internalRes, visitorRes] = await Promise.all([
      safeSendMail({
        from: config.mailFrom,
        to: config.enquiryToEmails,
        replyTo: sanitizeHeader(enquiry.email, 180),
        subject: sanitizeHeader(`[PMK Nexa Project Enquiry] ${enquiry.service} — ${enquiry.company}`),
        html: `
        <h2>New Project Enquiry</h2>
        <p><strong>Name:</strong> ${safeName}</p>
        <p><strong>Company:</strong> ${safeCompany}</p>
        <p><strong>Email:</strong> ${safeEmail}</p>
        <p><strong>Phone:</strong> ${safePhone}</p>
        <p><strong>Service / Scope:</strong> ${safeService}</p>
        <p><strong>Source Route:</strong> ${escapeHtml(enquiry.sourceRoute)}</p>
        <p><strong>Requirements:</strong><br>${safeMessage}</p>
        ${plannerHtml}
      `
      }),
      safeSendMail({
        from: config.mailFrom,
        to: sanitizeHeader(enquiry.email, 180),
        subject: 'We received your project enquiry | PMK Nexa Solutions',
        html: `
        <p>Dear ${safeName},</p>
        <p>Thank you for sharing your project requirements for <strong>${safeService}</strong> with <strong>PMK Nexa Solutions Private Limited</strong>.</p>
        <p>Your brief has been logged (Reference ID: <code>${escapeHtml(enquiry._id)}</code>). Our operations team aims to respond within 24 hours.</p>
        <p>Regards,<br>PMK Nexa Solutions<br>pmknexasolutions@gmail.com | info@pmknexasolutions.com</p>
      `
      })
    ])

    return summarizeStatuses(internalRes, visitorRes)
  }

  async function sendApplicationNotifications(application) {
    const safeName = escapeHtml(application.name)
    const safeRole = escapeHtml(application.roleTitle)
    const safeJobId = escapeHtml(application.jobId)
    const safeEmail = escapeHtml(application.email)
    const safePhone = escapeHtml(application.phone)
    const safeExperience = escapeHtml(application.experience)
    const safePortfolio = escapeHtml(application.portfolioUrl || 'Not provided')
    const safeMessage = escapeHtml(application.message).replaceAll('\n', '<br>')

    let internalPromise
    try {
      const resumeBuffer = await fetchResumeBuffer(application.resume.gridFsFileId)
      internalPromise = safeSendMail({
        from: config.mailFrom,
        to: config.hrToEmails,
        replyTo: sanitizeHeader(application.email, 180),
        subject: sanitizeHeader(`[PMK Nexa Careers] ${application.roleTitle} — ${application.name}`),
        html: `
          <h2>New Career Application</h2>
          <p><strong>Role:</strong> ${safeRole} (${safeJobId})</p>
          <p><strong>Applicant:</strong> ${safeName}</p>
          <p><strong>Email:</strong> ${safeEmail}</p>
          <p><strong>Phone:</strong> ${safePhone}</p>
          <p><strong>Experience:</strong> ${safeExperience}</p>
          <p><strong>Portfolio / Link:</strong> ${safePortfolio}</p>
          <p><strong>About Applicant:</strong><br>${safeMessage}</p>
          <p><strong>Resume Attached:</strong> ${escapeHtml(application.resume.originalFilename)} (${escapeHtml(application.resume.sizeBytes)} bytes)</p>
        `,
        attachments: [
          {
            filename: sanitizeHeader(application.resume.originalFilename, 120),
            content: resumeBuffer,
            contentType: application.resume.contentType
          }
        ]
      })
    } catch (err) {
      internalPromise = Promise.resolve({
        ok: false,
        error: String(err?.message || 'Failed to retrieve resume from GridFS').slice(0, 140)
      })
    }

    // Never send resume files to the applicant
    const visitorPromise = safeSendMail({
      from: config.mailFrom,
      to: sanitizeHeader(application.email, 180),
      subject: sanitizeHeader(`Application received: ${application.roleTitle} | PMK Nexa Solutions`),
      html: `
        <p>Dear ${safeName},</p>
        <p>Thank you for applying for <strong>${safeRole}</strong> at <strong>PMK Nexa Solutions Private Limited</strong>.</p>
        <p>We have received your application and résumé (Reference ID: <code>${escapeHtml(application._id)}</code>). Our recruitment team will review your profile and get in touch if your background matches our requirements.</p>
        <p>Regards,<br>PMK Nexa Talent Team</p>
      `
    })

    const [internalRes, visitorRes] = await Promise.all([internalPromise, visitorPromise])
    return summarizeStatuses(internalRes, visitorRes)
  }

  async function sendNewsletterConfirmation(subscriber) {
    const encodedToken = encodeURIComponent(subscriber.unsubscribeToken)
    const unsubscribeUrl = config.frontendUrl
      ? `${config.frontendUrl}/#unsubscribe?token=${encodedToken}`
      : `${config.publicBaseUrl}/api/v1/newsletter/unsubscribe?token=${encodedToken}`

    const visitorRes = await safeSendMail({
      from: config.mailFrom,
      to: sanitizeHeader(subscriber.email, 180),
      subject: 'Subscribed to The Nexa Journal | PMK Nexa Solutions',
      html: `
        <p>Hello,</p>
        <p>Your email address (<strong>${escapeHtml(subscriber.email)}</strong>) is now subscribed to updates from <strong>The Nexa Journal</strong> by PMK Nexa Solutions Private Limited.</p>
        <p>If you did not request this or wish to stop receiving updates at any time, you can <a href="${escapeHtml(unsubscribeUrl)}">unsubscribe here</a>.</p>
        <p>Regards,<br>PMK Nexa Solutions</p>
      `
    })

    return {
      emailNotificationStatus: visitorRes.ok ? 'sent' : 'failed',
      emailError: visitorRes.error
    }
  }

  async function verifyTransport() {
    if (typeof transporter.verify !== 'function') return true
    return transporter.verify()
  }

  return {
    verifyTransport,
    sendContactNotifications,
    sendProjectEnquiryNotifications,
    sendApplicationNotifications,
    sendNewsletterConfirmation
  }
}
