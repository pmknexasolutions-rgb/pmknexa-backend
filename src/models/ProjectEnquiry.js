import mongoose from 'mongoose'

const plannerEstimateSchema = new mongoose.Schema(
  {
    selectedServices: { type: [String], required: true },
    companySize: { type: String, required: true, trim: true, maxlength: 60 },
    durationMonths: { type: Number, required: true, min: 1, max: 60 },
    monthlyHours: { type: Number, required: true, min: 0, max: 10000 },
    reductionPercent: { type: Number, required: true, min: 0, max: 100 },
    estimatedHoursSaved: { type: Number, required: true, min: 0 }
  },
  { _id: false }
)

const projectEnquirySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    company: { type: String, required: true, trim: true, maxlength: 160 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 180 },
    phone: { type: String, required: true, trim: true, minlength: 7, maxlength: 20 },
    service: { type: String, required: true, trim: true, maxlength: 140 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    sourceRoute: { type: String, trim: true, maxlength: 240, default: '#services' },
    plannerEstimate: { type: plannerEstimateSchema, required: false },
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
      enum: ['new', 'scoping', 'quoted', 'closed'],
      default: 'new'
    }
  },
  {
    timestamps: true,
    collection: 'project_enquiries'
  }
)

projectEnquirySchema.index({ createdAt: -1, service: 1 })
projectEnquirySchema.index({ email: 1 })

export const ProjectEnquiry = mongoose.model('ProjectEnquiry', projectEnquirySchema)
