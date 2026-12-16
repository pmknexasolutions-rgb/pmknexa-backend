import mongoose from 'mongoose'

const resumeMetadataSchema = new mongoose.Schema(
  {
    gridFsFileId: { type: mongoose.Schema.Types.ObjectId, required: true },
    storedFilename: { type: String, required: true, trim: true, maxlength: 160 },
    originalFilename: { type: String, required: true, trim: true, maxlength: 160 },
    contentType: {
      type: String,
      required: true,
      enum: [
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ]
    },
    sizeBytes: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
    sha256: { type: String, required: true, trim: true, length: 64 },
    uploadedAt: { type: Date, required: true, default: Date.now }
  },
  { _id: false }
)

const careerApplicationSchema = new mongoose.Schema(
  {
    jobId: { type: String, required: true, trim: true, maxlength: 80 },
    roleTitle: { type: String, required: true, trim: true, maxlength: 160 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 180 },
    phone: { type: String, required: true, trim: true, minlength: 7, maxlength: 20 },
    experience: { type: String, required: true, trim: true, maxlength: 120 },
    portfolioUrl: { type: String, trim: true, maxlength: 300, default: '' },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    resume: { type: resumeMetadataSchema, required: true },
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
    applicationStatus: {
      type: String,
      enum: ['received', 'shortlisted', 'rejected'],
      default: 'received'
    }
  },
  {
    timestamps: true,
    collection: 'career_applications'
  }
)

careerApplicationSchema.index({ createdAt: -1, jobId: 1 })
careerApplicationSchema.index({ email: 1 })

export const CareerApplication = mongoose.model('CareerApplication', careerApplicationSchema)
