const mongoose = require('mongoose');

const REQUEST_CATEGORIES = [
  'conditional_logic',
  'new_field_type',
  'workflow_change',
  'external_integration',
  'sensitive_data',
  'advanced_processing',
  'architecture_change',
];

const REQUEST_STATUSES = [
  'draft',
  'submitted',
  'under_review',
  'need_more_info',
  'approved',
  'rejected',
  'implemented',
  'closed',
];

const REQUEST_PRIORITIES = ['low', 'medium', 'high', 'urgent'];

const reviewHistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    fromStatus: { type: String, trim: true, default: null },
    toStatus: { type: String, trim: true, required: true },
    comment: { type: String, trim: true, default: '', maxlength: 2000 },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, trim: true, default: 'System' },
    actorRole: { type: String, trim: true, default: 'admin' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const internalNoteSchema = new mongoose.Schema(
  {
    note: { type: String, required: true, trim: true, maxlength: 2000 },
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    authorName: { type: String, trim: true, default: 'Super Admin' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const sensitiveDataSchema = new mongoose.Schema(
  {
    businessPurpose: { type: String, trim: true, default: '', maxlength: 1500 },
    dataCollected: { type: String, trim: true, default: '', maxlength: 1500 },
    authorizedAccessRoles: [{ type: String, trim: true, maxlength: 60 }],
    necessityReason: { type: String, trim: true, default: '', maxlength: 1500 },
    retentionPeriodDays: { type: Number, min: 1, max: 3650, default: null },
    legalBasisOrConsentRequired: { type: Boolean, default: true },
    consentTextSummary: { type: String, trim: true, default: '', maxlength: 1000 },
    securityPrivacyReviewed: { type: Boolean, default: false },
    privacyReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    privacyReviewedAt: { type: Date, default: null },
  },
  { _id: false }
);

const customizationRequestSchema = new mongoose.Schema(
  {
    requestCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    hostelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hostel',
      default: null,
      index: true,
    },
    registrationFormId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RegistrationForm',
      default: null,
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    category: {
      type: String,
      enum: REQUEST_CATEGORIES,
      required: true,
      index: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 3000,
    },
    businessJustification: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    priority: {
      type: String,
      enum: REQUEST_PRIORITIES,
      default: 'medium',
      index: true,
    },
    status: {
      type: String,
      enum: REQUEST_STATUSES,
      default: 'draft',
      required: true,
      index: true,
    },
    sensitiveDataDetails: {
      type: sensitiveDataSchema,
      default: () => ({}),
    },
    assignedReviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    internalNotes: {
      type: [internalNoteSchema],
      default: [],
    },
    reviewHistory: {
      type: [reviewHistorySchema],
      default: [],
    },
    implementationTaskRef: {
      taskId: { type: String, trim: true, default: null },
      summary: { type: String, trim: true, default: '' },
      targetRelease: { type: String, trim: true, default: '' },
      createdAt: { type: Date, default: null },
      markedImplementedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      markedImplementedAt: { type: Date, default: null },
    },
    adminFollowUpResponse: {
      type: String,
      trim: true,
      default: '',
      maxlength: 2000,
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1500,
    },
    submittedAt: { type: Date, default: null },
    decidedAt: { type: Date, default: null },
    implementedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

customizationRequestSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
customizationRequestSchema.index({ status: 1, priority: 1, createdAt: -1 });

const CustomizationRequest = mongoose.model('CustomizationRequest', customizationRequestSchema);
CustomizationRequest.REQUEST_CATEGORIES = REQUEST_CATEGORIES;
CustomizationRequest.REQUEST_STATUSES = REQUEST_STATUSES;
CustomizationRequest.REQUEST_PRIORITIES = REQUEST_PRIORITIES;

module.exports = CustomizationRequest;
