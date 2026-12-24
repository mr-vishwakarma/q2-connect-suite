const mongoose = require('mongoose');

const emailLogSchema = new mongoose.Schema(
  {
    recipient: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    recipientMasked: {
      type: String,
      trim: true,
    },
    purpose: {
      type: String,
      required: true,
      enum: [
        'STUDENT_WELCOME_ACTIVATION',
        'STUDENT_ANNOUNCEMENT',
        'PASSWORD_RESET',
        'SECONDARY_ADMIN_WELCOME',
        'ADMIN_ACTION_OTP',
        'FEE_REMINDER',
        'ADMIN_NEW_STUDENT_REGISTERED',
        'MESS_REQUEST_UPDATE',
        'HOSTEL_ONBOARDING_WELCOME',
        'WARDEN_WELCOME_ACTIVATION',
        'LOGIN_MFA_OTP',
        'SUPPORT_TICKET_CREATED',
        'SUPPORT_TICKET_REPLY',
        'SUPPORT_TICKET_STATUS_CHANGED',
        'GENERAL_NOTIFICATION',
      ],
      index: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: [
        'REQUESTED',
        'QUEUED',
        'PROCESSING',
        'SMTP_ACCEPTED',
        'RESEND_ACCEPTED',
        'DELIVERED',
        'BOUNCED',
        'COMPLAINED',
        'OPENED',
        'CLICKED',
        'FAILED_RETRYABLE',
        'FAILED_PERMANENT',
        'SUPPRESSED_UNROUTABLE',
        'SUPPRESSED_BOUNCED',
      ],
      default: 'REQUESTED',
    },
    provider: {
      type: String,
      enum: ['smtp', 'resend', 'simulated'],
      default: 'smtp',
    },
    correlationId: {
      type: String,
      trim: true,
    },
    jobId: {
      type: String,
      trim: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      default: 3,
    },
    smtpMessageId: {
      type: String,
      trim: true,
    },
    resendMessageId: {
      type: String,
      trim: true,
    },
    lastError: {
      type: String,
    },
    lastErrorCode: {
      type: String,
    },
    targetUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    targetStudentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    bouncedAt: {
      type: Date,
      default: null,
    },
    complainedAt: {
      type: Date,
      default: null,
    },
    bounceReason: {
      type: String,
      trim: true,
    },
    complaintFeedbackType: {
      type: String,
      trim: true,
    },
    webhookEventId: {
      type: String,
      trim: true,
    },
    failedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

emailLogSchema.index({ correlationId: 1, createdAt: -1 });
emailLogSchema.index({ resendMessageId: 1 }, { sparse: true });
emailLogSchema.index({ recipient: 1, purpose: 1, createdAt: -1 });
emailLogSchema.index({ status: 1, createdAt: -1 });
// Transient email delivery logs expire after 180 days
emailLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

module.exports = mongoose.model('EmailLog', emailLogSchema);
