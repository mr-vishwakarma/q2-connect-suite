const mongoose = require('mongoose');

const RAW_TTL_DAYS = Math.max(1, Number(process.env.FEATURE_USAGE_RAW_TTL_DAYS) || 90);
const RAW_TTL_SECONDS = RAW_TTL_DAYS * 24 * 60 * 60;

/**
 * Privacy-Safe Raw Feature Usage Event
 *
 * Strictly stores operational metadata only — zero PII, zero secrets,
 * zero request payloads, zero user-entered text. Automatically expired
 * by MongoDB TTL index after FEATURE_USAGE_RAW_TTL_DAYS (default 90 days).
 */
const featureUsageEventSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
    },
    hostelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hostel',
      default: null,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    userRole: {
      type: String,
      required: true,
      enum: [
        'super_admin',
        'admin',
        'warden',
        'student',
        'staff',
        'accountant',
        'receptionist',
        'owner',
        'other',
      ],
      default: 'other',
    },
    sessionId: {
      type: String,
      default: null,
      maxlength: 128,
    },
    featureKey: {
      type: String,
      required: true,
      maxlength: 80,
      trim: true,
    },
    eventType: {
      type: String,
      required: true,
      enum: ['feature_open', 'feature_click', 'feature_action'],
      default: 'feature_open',
    },
    actionName: {
      type: String,
      default: null,
      maxlength: 80,
      trim: true,
    },
    routePath: {
      type: String,
      default: null,
      maxlength: 200,
      trim: true,
    },
    dedupeKey: {
      type: String,
      maxlength: 200,
      trim: true,
    },
    occurredAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    dateKey: {
      type: String,
      required: true,
      maxlength: 10,
    },
    weekStartKey: {
      type: String,
      required: true,
      maxlength: 10,
    },
    monthKey: {
      type: String,
      required: true,
      maxlength: 7,
    },
    timezone: {
      type: String,
      required: true,
      default: 'Asia/Kolkata',
    },
  },
  {
    timestamps: false,
    versionKey: false,
  }
);

featureUsageEventSchema.index(
  { occurredAt: 1 },
  { expireAfterSeconds: RAW_TTL_SECONDS, name: 'feature_usage_event_ttl' }
);
featureUsageEventSchema.index(
  { dedupeKey: 1 },
  { unique: true, sparse: true, name: 'feature_usage_event_dedupe_uq' }
);
featureUsageEventSchema.index({ organizationId: 1, dateKey: -1, featureKey: 1 });
featureUsageEventSchema.index({ organizationId: 1, hostelId: 1, dateKey: -1, featureKey: 1 });
featureUsageEventSchema.index({ dateKey: -1, featureKey: 1 });
featureUsageEventSchema.index({ organizationId: 1, occurredAt: -1, userId: 1 });

module.exports = mongoose.model('FeatureUsageEvent', featureUsageEventSchema);
