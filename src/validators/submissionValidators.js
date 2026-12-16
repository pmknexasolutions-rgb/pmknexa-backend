import path from 'node:path'

export class ValidationError extends Error {
  constructor(message, fields = {}) {
    super(message)
    this.name = 'ValidationError'
    this.statusCode = 400
    this.code = 'VALIDATION_ERROR'
    this.fields = fields
  }
}

export function hasUnsafeMongoKeys(value) {
  if (Array.isArray(value)) {
    return value.some(hasUnsafeMongoKeys)
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor') {
        return true
      }
      if (hasUnsafeMongoKeys(v)) return true
    }
  }
  return false
}

export function assertPlainBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be a JSON object.')
  }
  if (hasUnsafeMongoKeys(body)) {
    throw new ValidationError('Request contains disallowed key names.')
  }
}

export function isHoneypotTriggered(body) {
  return typeof body?.website === 'string' && body.website.trim().length > 0
}

function cleanString(value, maxLen, fieldLabel, fields, { required = true, minLen = 1 } = {}) {
  if (value === undefined || value === null || String(value).trim() === '') {
    if (required) fields[fieldLabel] = `${fieldLabel} is required.`
    return ''
  }
  if (typeof value !== 'string') {
    fields[fieldLabel] = `${fieldLabel} must be text.`
    return ''
  }
  const trimmed = value.trim()
  if (trimmed.length < minLen) {
    fields[fieldLabel] = `${fieldLabel} must be at least ${minLen} characters.`
    return ''
  }
  if (trimmed.length > maxLen) {
    fields[fieldLabel] = `${fieldLabel} must be at most ${maxLen} characters.`
    return ''
  }
  return trimmed
}

export function validateEmail(rawEmail, fields) {
  const email = cleanString(rawEmail, 180, 'email', fields, { required: true, minLen: 5 }).toLowerCase()
  if (!email) return ''
  // Reject newlines, commas, semicolons, angle brackets to block email header injection
  if (/[\r\n<>,;]/.test(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    fields.email = 'Please provide a valid email address.'
    return ''
  }
  return email
}

export function validatePhone(rawPhone, fields) {
  const phone = cleanString(rawPhone, 20, 'phone', fields, { required: true, minLen: 7 })
  if (!phone) return ''
  const digits = phone.replace(/\D/g, '')
  if (!/^[+\d\s().-]{7,20}$/.test(phone) || digits.length < 7 || digits.length > 15) {
    fields.phone = 'Please provide a valid phone number (7 to 20 characters).'
    return ''
  }
  return phone
}

export function validateOptionalHttpUrl(rawUrl, fieldName, fields) {
  if (rawUrl === undefined || rawUrl === null || String(rawUrl).trim() === '') {
    return ''
  }
  if (typeof rawUrl !== 'string') {
    fields[fieldName] = `${fieldName} must be a URL string.`
    return ''
  }
  const trimmed = rawUrl.trim()
  if (trimmed.length > 300) {
    fields[fieldName] = `${fieldName} must be at most 300 characters.`
    return ''
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      fields[fieldName] = `${fieldName} must use http:// or https://.`
      return ''
    }
    return parsed.toString()
  } catch {
    fields[fieldName] = `${fieldName} must be a valid URL.`
    return ''
  }
}

export function validateContactInput(body) {
  assertPlainBody(body)
  const fields = {}
  const name = cleanString(body.name, 120, 'name', fields)
  const company = cleanString(body.company, 160, 'company', fields)
  const email = validateEmail(body.email, fields)
  const phone = validatePhone(body.phone, fields)
  const topic = cleanString(body.topic || 'General enquiry', 120, 'topic', fields)
  const message = cleanString(body.message, 1000, 'message', fields)
  const sourceRoute = cleanString(body.sourceRoute || '#contact', 240, 'sourceRoute', fields, {
    required: false,
    minLen: 0
  })

  if (Object.keys(fields).length > 0) {
    throw new ValidationError('Invalid contact enquiry input.', fields)
  }

  return {
    name,
    company,
    email,
    phone,
    topic,
    message,
    sourceRoute: sourceRoute || '#contact'
  }
}

export function validatePlannerEstimate(rawEstimate, fields) {
  if (rawEstimate === undefined || rawEstimate === null) return undefined
  if (typeof rawEstimate !== 'object' || Array.isArray(rawEstimate)) {
    fields.plannerEstimate = 'plannerEstimate must be an object.'
    return undefined
  }

  if (!Array.isArray(rawEstimate.selectedServices) || rawEstimate.selectedServices.length === 0) {
    fields['plannerEstimate.selectedServices'] = 'At least one service must be selected.'
    return undefined
  }
  if (rawEstimate.selectedServices.length > 10) {
    fields['plannerEstimate.selectedServices'] = 'Too many services selected.'
    return undefined
  }
  const selectedServices = []
  for (const s of rawEstimate.selectedServices) {
    if (typeof s !== 'string' || !s.trim() || s.trim().length > 120) {
      fields['plannerEstimate.selectedServices'] = 'Each selected service must be a valid string.'
      return undefined
    }
    selectedServices.push(s.trim())
  }

  const companySize =
    typeof rawEstimate.companySize === 'string' && rawEstimate.companySize.trim()
      ? rawEstimate.companySize.trim().slice(0, 60)
      : ''
  if (!companySize) {
    fields['plannerEstimate.companySize'] = 'Company size is required.'
  }

  const durationMonths = Number(rawEstimate.durationMonths)
  if (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > 60) {
    fields['plannerEstimate.durationMonths'] = 'Duration months must be an integer between 1 and 60.'
  }

  const monthlyHours = Number(rawEstimate.monthlyHours)
  if (!Number.isFinite(monthlyHours) || monthlyHours < 0 || monthlyHours > 10000) {
    fields['plannerEstimate.monthlyHours'] = 'Monthly hours must be between 0 and 10000.'
  }

  const reductionPercent = Number(rawEstimate.reductionPercent)
  if (!Number.isFinite(reductionPercent) || reductionPercent < 0 || reductionPercent > 100) {
    fields['plannerEstimate.reductionPercent'] = 'Reduction percent must be between 0 and 100.'
  }

  if (Object.keys(fields).length > 0) return undefined

  // Recompute server-side; never trust client-calculated estimatedHoursSaved
  const estimatedHoursSaved = Math.round((monthlyHours * durationMonths * reductionPercent) / 100)

  return {
    selectedServices,
    companySize,
    durationMonths,
    monthlyHours,
    reductionPercent,
    estimatedHoursSaved
  }
}

export function validateProjectEnquiryInput(body) {
  assertPlainBody(body)
  const fields = {}
  const name = cleanString(body.name, 120, 'name', fields)
  const company = cleanString(body.company, 160, 'company', fields)
  const email = validateEmail(body.email, fields)
  const phone = validatePhone(body.phone, fields)
  const service = cleanString(body.service, 140, 'service', fields)
  const message = cleanString(body.message, 1000, 'message', fields)
  const sourceRoute = cleanString(body.sourceRoute || '#services', 240, 'sourceRoute', fields, {
    required: false,
    minLen: 0
  })
  const plannerEstimate = validatePlannerEstimate(body.plannerEstimate, fields)

  if (Object.keys(fields).length > 0) {
    throw new ValidationError('Invalid project enquiry input.', fields)
  }

  return {
    name,
    company,
    email,
    phone,
    service,
    message,
    sourceRoute: sourceRoute || '#services',
    ...(plannerEstimate ? { plannerEstimate } : {})
  }
}

export function validateApplicationInput(body) {
  assertPlainBody(body)
  const fields = {}
  const jobId = cleanString(body.jobId, 80, 'jobId', fields)
  const roleTitle = cleanString(body.roleTitle, 160, 'roleTitle', fields)
  const name = cleanString(body.name, 120, 'name', fields)
  const email = validateEmail(body.email, fields)
  const phone = validatePhone(body.phone, fields)
  const experience = cleanString(body.experience, 120, 'experience', fields)
  const portfolioUrl = validateOptionalHttpUrl(body.portfolioUrl, 'portfolioUrl', fields)
  const message = cleanString(body.message, 1000, 'message', fields)

  if (Object.keys(fields).length > 0) {
    throw new ValidationError('Invalid career application input.', fields)
  }

  return {
    jobId,
    roleTitle,
    name,
    email,
    phone,
    experience,
    portfolioUrl,
    message
  }
}

export function validateNewsletterInput(body) {
  assertPlainBody(body)
  const fields = {}
  const email = validateEmail(body.email, fields)
  const source = cleanString(body.source || 'journal', 80, 'source', fields, {
    required: false,
    minLen: 0
  })

  if (Object.keys(fields).length > 0) {
    throw new ValidationError('Invalid newsletter subscription input.', fields)
  }

  return { email, source: source || 'journal' }
}

const ALLOWED_SIGNATURES = {
  '.pdf': {
    mimeType: 'application/pdf',
    matches(buf) {
      return (
        buf.length >= 5 &&
        buf[0] === 0x25 && // %
        buf[1] === 0x50 && // P
        buf[2] === 0x44 && // D
        buf[3] === 0x46 && // F
        buf[4] === 0x2d    // -
      )
    }
  },
  '.doc': {
    mimeType: 'application/msword',
    matches(buf) {
      return (
        buf.length >= 8 &&
        buf[0] === 0xd0 &&
        buf[1] === 0xcf &&
        buf[2] === 0x11 &&
        buf[3] === 0xe0 &&
        buf[4] === 0xa1 &&
        buf[5] === 0xb1 &&
        buf[6] === 0x1a &&
        buf[7] === 0xe1
      )
    }
  },
  '.docx': {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    matches(buf) {
      if (buf.length < 30) return false
      const isZip = buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04
      if (!isZip) return false
      // Verify OOXML Word markers exist inside ZIP central directory / entries
      return buf.includes(Buffer.from('word/')) || buf.includes(Buffer.from('[Content_Types].xml'))
    }
  }
}

export function sanitizeFilename(originalName) {
  const base = path.basename(String(originalName || 'resume'))
  const cleaned = base
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
  return (cleaned || 'resume').slice(0, 120)
}

export function validateResumeFile(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new ValidationError('A valid resume file (PDF, DOC, or DOCX) is required.', {
      resume: 'Resume file is required.'
    })
  }

  if (file.size > 5 * 1024 * 1024 || file.buffer.length > 5 * 1024 * 1024) {
    throw new ValidationError('Resume file exceeds the 5 MB size limit.', {
      resume: 'Maximum allowed file size is 5 MB.'
    })
  }

  const ext = path.extname(file.originalname || '').toLowerCase()
  const spec = ALLOWED_SIGNATURES[ext]
  if (!spec) {
    throw new ValidationError('Unsupported resume file format. Upload PDF, DOC, or DOCX only.', {
      resume: 'Only .pdf, .doc, and .docx files are allowed.'
    })
  }

  if (!spec.matches(file.buffer)) {
    throw new ValidationError(
      'File signature does not match the declared PDF, DOC, or DOCX format.',
      { resume: 'Invalid or corrupted file content for the selected file type.' }
    )
  }

  return {
    originalFilename: sanitizeFilename(file.originalname),
    contentType: spec.mimeType,
    extension: ext,
    sizeBytes: file.buffer.length
  }
}
