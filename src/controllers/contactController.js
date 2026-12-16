import { ContactEnquiry } from '../models/ContactEnquiry.js'
import { isHoneypotTriggered, validateContactInput } from '../validators/submissionValidators.js'

export function createContactController({ ContactModel = ContactEnquiry, mailService } = {}) {
  return async function submitContactEnquiry(req, res) {
    if (isHoneypotTriggered(req.body)) {
      return res.status(200).json({
        ok: true,
        message: 'Your enquiry has been received.'
      })
    }

    const input = validateContactInput(req.body)

    const record = await ContactModel.create({
      ...input,
      emailNotificationStatus: 'pending',
      internalEmailStatus: 'pending',
      visitorEmailStatus: 'pending',
      enquiryStatus: 'new'
    })

    const emailResult = await mailService.sendContactNotifications(record)
    record.internalEmailStatus = emailResult.internalEmailStatus
    record.visitorEmailStatus = emailResult.visitorEmailStatus
    record.emailNotificationStatus = emailResult.emailNotificationStatus
    record.emailError = emailResult.emailError
    await record.save()

    return res.status(201).json({
      ok: true,
      id: String(record._id),
      enquiryStatus: record.enquiryStatus,
      emailNotificationStatus: record.emailNotificationStatus,
      internalEmailStatus: record.internalEmailStatus,
      visitorEmailStatus: record.visitorEmailStatus,
      message:
        record.emailNotificationStatus === 'sent'
          ? 'Your enquiry has been received and confirmation emails were sent.'
          : 'Your enquiry has been saved, though email notification delivery failed.'
    })
  }
}
