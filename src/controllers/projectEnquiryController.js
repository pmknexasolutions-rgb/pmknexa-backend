import { ProjectEnquiry } from '../models/ProjectEnquiry.js'
import {
  isHoneypotTriggered,
  validateProjectEnquiryInput
} from '../validators/submissionValidators.js'

export function createProjectEnquiryController({
  ProjectEnquiryModel = ProjectEnquiry,
  mailService
} = {}) {
  return async function submitProjectEnquiry(req, res) {
    if (isHoneypotTriggered(req.body)) {
      return res.status(200).json({
        ok: true,
        message: 'Your project enquiry has been received.'
      })
    }

    const input = validateProjectEnquiryInput(req.body)

    const record = await ProjectEnquiryModel.create({
      ...input,
      emailNotificationStatus: 'pending',
      internalEmailStatus: 'pending',
      visitorEmailStatus: 'pending',
      enquiryStatus: 'new'
    })

    const emailResult = await mailService.sendProjectEnquiryNotifications(record)
    record.internalEmailStatus = emailResult.internalEmailStatus
    record.visitorEmailStatus = emailResult.visitorEmailStatus
    record.emailNotificationStatus = emailResult.emailNotificationStatus
    record.emailError = emailResult.emailError
    await record.save()

    return res.status(201).json({
      ok: true,
      id: String(record._id),
      enquiryStatus: record.enquiryStatus,
      ...(record.plannerEstimate ? { plannerEstimate: record.plannerEstimate } : {}),
      emailNotificationStatus: record.emailNotificationStatus,
      internalEmailStatus: record.internalEmailStatus,
      visitorEmailStatus: record.visitorEmailStatus,
      message:
        record.emailNotificationStatus === 'sent'
          ? 'Your project enquiry has been received and confirmation emails were sent.'
          : 'Your project enquiry has been saved, though email notification delivery failed.'
    })
  }
}
