const mongoose = require('mongoose');

const MAX_ATTACHMENTS_PER_MESSAGE = 5;

const messageAttachmentSchema = new mongoose.Schema(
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

const supportTicketMessageSchema = new mongoose.Schema(
  {
    ticketId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SupportTicket',
      required: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    senderName: {
      type: String,
      trim: true,
      default: '',
    },
    senderRole: {
      type: String,
      enum: ['admin', 'warden', 'super_admin'],
      required: true,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: 5000,
    },
    isInternal: {
      type: Boolean,
      default: false,
    },
    attachments: {
      type: [messageAttachmentSchema],
      default: [],
      validate: {
        validator(arr) {
          return Array.isArray(arr) && arr.length <= MAX_ATTACHMENTS_PER_MESSAGE;
        },
        message: `A maximum of ${MAX_ATTACHMENTS_PER_MESSAGE} attachments is allowed per message.`,
      },
    },
    editedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

// Compound indexes for paginated thread retrieval & tenant isolation
supportTicketMessageSchema.index({ ticketId: 1, createdAt: 1, _id: 1 });
supportTicketMessageSchema.index({ ticketId: 1, isInternal: 1, createdAt: 1, _id: 1 });
supportTicketMessageSchema.index({ organizationId: 1, ticketId: 1, createdAt: -1 });

supportTicketMessageSchema.statics.MAX_ATTACHMENTS_PER_MESSAGE = MAX_ATTACHMENTS_PER_MESSAGE;

module.exports = mongoose.model('SupportTicketMessage', supportTicketMessageSchema);
