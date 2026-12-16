import crypto from 'node:crypto'
import { Readable } from 'node:stream'
import mongoose from 'mongoose'

const RESUME_BUCKET_NAME = 'resumes'

export function getResumeBucket() {
  const db = mongoose.connection.db
  if (!db) {
    throw new Error('Database connection is not ready for GridFS operations.')
  }
  return new mongoose.mongo.GridFSBucket(db, { bucketName: RESUME_BUCKET_NAME })
}

export async function uploadResumeToGridFS({ buffer, originalFilename, contentType, extension }) {
  const bucket = getResumeBucket()
  const storedFilename = `${crypto.randomUUID()}${extension}`
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex')
  const uploadedAt = new Date()

  const gridFsFileId = await new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(storedFilename, {
      contentType,
      metadata: {
        originalFilename,
        contentType,
        sizeBytes: buffer.length,
        sha256,
        uploadedAt
      }
    })

    uploadStream.on('error', reject)
    uploadStream.on('finish', () => resolve(uploadStream.id))

    Readable.from(buffer).pipe(uploadStream)
  })

  return {
    gridFsFileId,
    storedFilename,
    originalFilename,
    contentType,
    sizeBytes: buffer.length,
    sha256,
    uploadedAt
  }
}

export function getResumeDownloadStream(gridFsFileId) {
  const bucket = getResumeBucket()
  return bucket.openDownloadStream(new mongoose.Types.ObjectId(gridFsFileId))
}

export async function streamToBuffer(readableStream) {
  return new Promise((resolve, reject) => {
    const chunks = []
    readableStream.on('data', chunk => chunks.push(chunk))
    readableStream.on('error', reject)
    readableStream.on('end', () => resolve(Buffer.concat(chunks)))
  })
}

export async function deleteResumeFromGridFS(gridFsFileId) {
  if (!gridFsFileId) return
  try {
    const bucket = getResumeBucket()
    await bucket.delete(new mongoose.Types.ObjectId(gridFsFileId))
  } catch (err) {
    if (err?.message && /FileNotFound/i.test(err.message)) {
      return
    }
    throw err
  }
}
