const mongoose = require('mongoose');

const TICKET_CATEGORIES = Object.freeze([
  'LOGIN_AUTH',
  'STUDENT_MANAGEMENT',
  'FEES_PAYMENTS',
  'ROOMS_BEDS',
  'REGISTRATION_ONBOARDING',
  'SUBSCRIPTION_BILLING',
  'TECHNICAL_ISSUE',
  'FEATURE_REQUEST',
  'OTHER',
]);

const TICKET_PRIORITIES = Object.freeze(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);

const TICKET_STATUSES = Object.freeze([
  'OPEN',
  'IN_PROGRESS',
  'WAITING_FOR_HOSTEL',
  'RESOLVED',
  'CLOSED',
]);

const MAX_ATTACHMENTS_PER_TICKET = 5;
const MAX_STATUS_HISTORY_ENTRIES = 50;

const supportAttachmentSchema = new mongoose.Schema(
  {
    mediaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MediaMetadata',
      default: null,
    },
    fileId: {
      type: String,
      required: true,
      trim: true,
    },
    filePath: {
      type: String,
      trim: true,
      default: '',
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
    },
    originalName: {
      type: String,
      trim: true,
      default: '',
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
    },
    size: {
      type: Number,
      default: 0,
      min: 0,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
    isPrivate: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false }
);

const statusHistorySchema = new mongoose.Schema(
  {
    fromStatus: {
      type: String,
      enum: [...TICKET_STATUSES, null],
      default: null,
    },
    toStatus: {
      type: String,
      enum: TICKET_STATUSES,
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorName: {
      type: String,
      trim: true,
      default: '',
    },
    actorRole: {
      type: String,
      trim: true,
      default: '',
    },
    isInternal: {
      type: Boolean,
      default: false,
    },
    changedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const supportTicketSchema = new mongoose.Schema(
  {
    ticketNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    hostelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hostel',
      default: null,
    },
    hostelCode: {
      type: String,
      trim: true,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    createdByRole: {
      type: String,
      enum: ['admin', 'warden', 'super_admin'],
      default: 'admin',
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    category: {
      type: String,
      enum: TICKET_CATEGORIES,
      required: true,
    },
    priority: {
      type: String,
      enum: TICKET_PRIORITIES,
      default: 'MEDIUM',
    },
    status: {
      type: String,
      enum: TICKET_STATUSES,
      default: 'OPEN',
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 5000,
    },
    attachments: {
      type: [supportAttachmentSchema],
      default: [],
      validate: {
        validator(arr) {
          return Array.isArray(arr) && arr.length <= MAX_ATTACHMENTS_PER_TICKET;
        },
        message: `A maximum of ${MAX_ATTACHMENTS_PER_TICKET} attachments is allowed per ticket.`,
      },
    },
    messageCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
    },
    lastMessageByRole: {
      type: String,
      enum: ['admin', 'warden', 'super_admin', null],
      default: null,
    },
    resolution: {
      summary: { type: String, trim: true, maxlength: 2000, default: '' },
      resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      resolvedAt: { type: Date, default: null },
      closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      closedAt: { type: Date, default: null },
    },
    reopenCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastReopenedAt: {
      type: Date,
      default: null,
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
      validate: {
        validator(arr) {
          return Array.isArray(arr) && arr.length <= MAX_STATUS_HISTORY_ENTRIES;
        },
        message: `Status history is bounded to ${MAX_STATUS_HISTORY_ENTRIES} entries.`,
      },
    },
  },
  { timestamps: true }
);

// Keep statusHistory strictly bounded even if callers push directly before saving
supportTicketSchema.pre('validate', function (next) {
  if (Array.isArray(this.statusHistory) && this.statusHistory.length > MAX_STATUS_HISTORY_ENTRIES) {
    this.statusHistory = this.statusHistory.slice(-MAX_STATUS_HISTORY_ENTRIES);
  }
  next();
});

// Compound indexes for tenant-isolated queries, branch scoping, and Super Admin global triage
supportTicketSchema.index({ organizationId: 1, status: 1, lastMessageAt: -1, _id: -1 });
supportTicketSchema.index({ organizationId: 1, hostelId: 1, status: 1, createdAt: -1, _id: -1 });
supportTicketSchema.index({ organizationId: 1, createdBy: 1, createdAt: -1 });
supportTicketSchema.index({ status: 1, priority: 1, lastMessageAt: -1, _id: -1 });
supportTicketSchema.index({ assignedTo: 1, status: 1, lastMessageAt: -1 });

supportTicketSchema.statics.TICKET_CATEGORIES = TICKET_CATEGORIES;
supportTicketSchema.statics.TICKET_PRIORITIES = TICKET_PRIORITIES;
supportTicketSchema.statics.TICKET_STATUSES = TICKET_STATUSES;
supportTicketSchema.statics.MAX_ATTACHMENTS_PER_TICKET = MAX_ATTACHMENTS_PER_TICKET;
supportTicketSchema.statics.MAX_STATUS_HISTORY_ENTRIES = MAX_STATUS_HISTORY_ENTRIES;

module.exports = mongoose.model('SupportTicket', supportTicketSchema);
