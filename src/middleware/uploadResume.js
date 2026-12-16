import path from 'node:path'
import multer from 'multer'
import { ValidationError } from '../validators/submissionValidators.js'

const MAX_RESUME_BYTES = 5 * 1024 * 1024

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.doc', '.docx'])
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  // Some browsers/clients send generic octet-stream for .doc/.docx; magic bytes still enforce truth
  'application/octet-stream'
])

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_RESUME_BYTES,
    files: 1,
    fields: 20,
    parts: 25
  },
  fileFilter(_req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase()
    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(
        new ValidationError('Only PDF, DOC, or DOCX resume files are allowed.', {
          resume: 'Unsupported file type. Upload a .pdf, .doc, or .docx file.'
        })
      )
    }
    cb(null, true)
  }
})

export const uploadSingleResume = upload.single('resume')
