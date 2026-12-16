import { CareerApplication } from '../models/CareerApplication.js'
import * as defaultStorage from '../services/storageService.js'
import {
  isHoneypotTriggered,
  validateApplicationInput,
  validateResumeFile
} from '../validators/submissionValidators.js'

export function createApplicationController({
  ApplicationModel = CareerApplication,
  storageService = defaultStorage,
  mailService
} = {}) {
  return async function submitCareerApplication(req, res) {
    if (isHoneypotTriggered(req.body)) {
      return res.status(200).json({
        ok: true,
        message: 'Your application has been received.'
      })
    }

    const input = validateApplicationInput(req.body)
    const fileInfo = validateResumeFile(req.file)

    const resumeMeta = await storageService.uploadResumeToGridFS({
      buffer: req.file.buffer,
      originalFilename: fileInfo.originalFilename,
      contentType: fileInfo.contentType,
      extension: fileInfo.extension
    })

    let record
    try {
      record = await ApplicationModel.create({
        ...input,
        resume: resumeMeta,
        emailNotificationStatus: 'pending',
        internalEmailStatus: 'pending',
        visitorEmailStatus: 'pending',
        applicationStatus: 'received'
      })
    } catch (dbErr) {
      // Prevent orphaned GridFS files when document persistence fails
      try {
        await storageService.deleteResumeFromGridFS(resumeMeta.gridFsFileId)
      } catch (cleanupErr) {
        console.error('[GridFS Orphan Cleanup Failed]', cleanupErr?.message || cleanupErr)
      }
      throw dbErr
    }

    const emailResult = await mailService.sendApplicationNotifications(record)
    record.internalEmailStatus = emailResult.internalEmailStatus
    record.visitorEmailStatus = emailResult.visitorEmailStatus
    record.emailNotificationStatus = emailResult.emailNotificationStatus
    record.emailError = emailResult.emailError
    await record.save()

    return res.status(201).json({
      ok: true,
      id: String(record._id),
      applicationStatus: record.applicationStatus,
      resume: {
        originalFilename: record.resume.originalFilename,
        contentType: record.resume.contentType,
        sizeBytes: record.resume.sizeBytes
      },
      emailNotificationStatus: record.emailNotificationStatus,
      internalEmailStatus: record.internalEmailStatus,
      visitorEmailStatus: record.visitorEmailStatus,
      message:
        record.emailNotificationStatus === 'sent'
          ? 'Your application and résumé have been received and confirmation emails were sent.'
          : 'Your application and résumé have been saved, though email notification delivery failed.'
    })
  }
}
