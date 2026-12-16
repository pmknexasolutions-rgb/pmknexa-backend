import mongoose from 'mongoose'

const contactEnquirySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    company: { type: String, required: true, trim: true, maxlength: 160 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 180 },
    phone: { type: String, required: true, trim: true, minlength: 7, maxlength: 20 },
    topic: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    sourceRoute: { type: String, trim: true, maxlength: 240, default: '#contact' },
    emailNotificationStatus: {
      type: String,
      enum: ['pending', 'sent', 'partial', 'failed'],
      default: 'pending'
    },
    internalEmailStatus: {
      type: String,
      enum: ['pending', 'sent', 'failed'],
      default: 'pending'
    },
    visitorEmailStatus: {
      type: String,
      enum: ['pending', 'sent', 'failed'],
      default: 'pending'
    },
    emailError: { type: String, trim: true, maxlength: 300, default: '' },
    enquiryStatus: {
      type: String,
      enum: ['new', 'reviewed', 'closed'],
      default: 'new'
    }
  },
  {
    timestamps: true,
    collection: 'contact_enquiries'
  }
)

contactEnquirySchema.index({ createdAt: -1, enquiryStatus: 1 })
contactEnquirySchema.index({ email: 1 })

export const ContactEnquiry = mongoose.model('ContactEnquiry', contactEnquirySchema)
