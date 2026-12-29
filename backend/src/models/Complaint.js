const mongoose = require('mongoose');

const COMPLAINT_CATEGORIES = [
  'water',
  'electricity',
  'wifi',
  'maintenance',
  'mess',
  'washroom',
  'lift',
  'cleanliness',
  'security',
  'other',
];

const COMPLAINT_STATUSES = [
  'pending',
  'acknowledged',
  'in_progress',
  'resolved',
  'reopened',
  'rejected',
];

const AFFECTED_SCOPES = [
  'room',
  'floor',
  'wing',
  'common_area',
  'hostel_wide',
];

const complaintAttachmentSchema = new mongoose.Schema(
  {
    mediaId: { type: mongoose.Schema.Types.ObjectId, ref: 'MediaMetadata', required: true },
    fileId: { type: String, required: true, trim: true },
    filePath: { type: String, required: true, trim: true },
    fileName: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true, trim: true },
    fileType: { type: String, enum: ['image', 'video'], required: true },
    size: { type: Number, default: 0 },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const residentConfirmationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    source: {
      type: String,
      enum: ['reporter', 'confirm', 'linked_report'],
      default: 'confirm',
    },
    confirmedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const statusHistoryEntrySchema = new mongoose.Schema(
  {
    previousStatus: { type: String, default: null },
    newStatus: { type: String, required: true },
    note: { type: String, trim: true, maxlength: 600, default: '' },
    updatedById: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedByName: { type: String, trim: true, default: 'System' },
    updatedByRole: { type: String, trim: true, default: 'system' },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const adminUpdateEntrySchema = new mongoose.Schema(
  {
    message: { type: String, required: true, trim: true, maxlength: 800 },
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    authorName: { type: String, trim: true, default: 'Administration' },
    authorRole: { type: String, trim: true, default: 'admin' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const complaintSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization' },
    hostelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hostel' },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
    hostel: { type: String, trim: true, default: 'Q2' },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    category: {
      type: String,
      enum: COMPLAINT_CATEGORIES,
      default: 'other',
    },
    status: {
      type: String,
      enum: COMPLAINT_STATUSES,
      default: 'pending',
    },
    adminReply: { type: String },

    // Community Issues & Duplicate Prevention fields
    visibility: {
      type: String,
      enum: ['individual', 'community'],
      default: 'individual',
    },
    isPotentialCommon: { type: Boolean, default: false },
    publicationStatus: {
      type: String,
      enum: ['private', 'pending_review', 'published', 'unpublished'],
      default: 'private',
    },
    publishedAt: { type: Date, default: null },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    affectedScope: {
      type: String,
      enum: AFFECTED_SCOPES,
      default: 'room',
    },
    affectedLocation: { type: String, trim: true, maxlength: 120, default: '' },
    affectedFloor: { type: String, trim: true, maxlength: 40, default: '' },
    affectedFacility: { type: String, trim: true, maxlength: 60, default: '' },
    displayReporterName: { type: Boolean, default: false },

    // Duplicate Grouping & Concurrency Protection
    canonicalComplaintId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Complaint',
      default: null,
    },
    linkedReportCount: { type: Number, default: 0 },
    incidentKey: { type: String, trim: true, default: null },

    // Resident Confirmations
    confirmations: {
      type: [residentConfirmationSchema],
      default: [],
    },
    confirmationCount: { type: Number, default: 0 },

    // Auditable Lifecycle & Updates
    statusHistory: {
      type: [statusHistoryEntrySchema],
      default: [],
    },
    adminUpdates: {
      type: [adminUpdateEntrySchema],
      default: [],
    },
    latestAdminUpdate: { type: String, trim: true, default: null },
    resolvedAt: { type: Date, default: null },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolutionSummary: { type: String, trim: true, maxlength: 600, default: null },
    reopenedAt: { type: Date, default: null },
    reopenedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reopenCount: { type: Number, default: 0 },

    // Existing media attachments (private — NEVER exposed on community board)
    attachments: {
      type: [complaintAttachmentSchema],
      default: [],
      validate: [(arr) => !arr || arr.length <= 4, 'Maximum 4 media attachments allowed per complaint'],
    },
    mediaCleanedAt: { type: Date, default: null },
    mediaPurgedCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

complaintSchema.index({ organizationId: 1, createdAt: -1, _id: -1 });
complaintSchema.index({ organizationId: 1, status: 1, createdAt: -1, _id: -1 });
complaintSchema.index({ organizationId: 1, userId: 1, createdAt: -1, _id: -1 });
complaintSchema.index({ organizationId: 1, userId: 1, status: 1, createdAt: -1, _id: -1 });
complaintSchema.index({ organizationId: 1, hostel: 1, createdAt: -1, _id: -1 });
complaintSchema.index({
  organizationId: 1,
  hostel: 1,
  visibility: 1,
  publicationStatus: 1,
  status: 1,
  updatedAt: -1,
});
complaintSchema.index({
  organizationId: 1,
  hostelId: 1,
  visibility: 1,
  publicationStatus: 1,
  status: 1,
  updatedAt: -1,
});
complaintSchema.index({ canonicalComplaintId: 1 });
complaintSchema.index(
  { incidentKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      incidentKey: { $type: 'string' },
      visibility: 'community',
      publicationStatus: 'published',
      status: { $in: ['pending', 'acknowledged', 'in_progress', 'reopened'] },
    },
  }
);

module.exports = mongoose.model('Complaint', complaintSchema);
module.exports.COMPLAINT_CATEGORIES = COMPLAINT_CATEGORIES;
module.exports.COMPLAINT_STATUSES = COMPLAINT_STATUSES;
module.exports.AFFECTED_SCOPES = AFFECTED_SCOPES;
