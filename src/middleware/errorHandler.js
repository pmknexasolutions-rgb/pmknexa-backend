import multer from 'multer'
import { ValidationError } from '../validators/submissionValidators.js'

export function notFoundHandler(_req, res) {
  res.status(404).json({
    ok: false,
    error: {
      code: 'NOT_FOUND',
      message: 'Endpoint not found.'
    }
  })
}

export function errorHandler(err, _req, res, _next) {
  const isProd = process.env.NODE_ENV === 'production'

  if (err instanceof ValidationError) {
    return res.status(err.statusCode).json({
      ok: false,
      error: {
        code: err.code,
        message: err.message,
        ...(Object.keys(err.fields || {}).length > 0 ? { fields: err.fields } : {})
      }
    })
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        ok: false,
        error: {
          code: 'FILE_TOO_LARGE',
          message: 'Resume file exceeds the maximum allowed size of 5 MB.'
        }
      })
    }
    return res.status(400).json({
      ok: false,
      error: {
        code: 'UPLOAD_ERROR',
        message:
          err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE'
            ? 'Upload exactly one resume file under the "resume" field.'
            : 'Invalid multipart upload.'
      }
    })
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      ok: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request payload.'
      }
    })
  }

  if (err?.name === 'MongooseError' || err?.name === 'MongoServerError') {
    if (err.code === 11000) {
      return res.status(409).json({
        ok: false,
        error: {
          code: 'DUPLICATE_RECORD',
          message: 'A matching record already exists.'
        }
      })
    }
  }

  if (err?.message === 'CORS origin not allowed') {
    return res.status(403).json({
      ok: false,
      error: {
        code: 'CORS_FORBIDDEN',
        message: 'Origin is not permitted by CORS policy.'
      }
    })
  }

  if (!isProd) {
    console.error('[API Error]', err)
  } else {
    console.error('[API Error]', err?.message || 'Internal Server Error')
  }

  return res.status(err?.statusCode || 500).json({
    ok: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred. Please try again later.'
    }
  })
}
