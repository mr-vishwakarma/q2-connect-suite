const mongoose = require('mongoose');

/**
 * Permanent Daily Feature Usage Rollup (NO TTL Index)
 *
 * Atomically incremented via $inc bulkWrite/updateOne on accepted raw events.
 * Authoritative MongoDB source of truth for daily, weekly (Mon-Sun), and
 * monthly calendar reporting without Redis persistence or idle workers.
 */
const featureUsageDailySchema = new mongoose.Schema(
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
    featureKey: {
      type: String,
      required: true,
      maxlength: 80,
      trim: true,
    },
    opens: {
      type: Number,
      default: 0,
      min: 0,
    },
    clicks: {
      type: Number,
      default: 0,
      min: 0,
    },
    actions: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalEvents: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

featureUsageDailySchema.index(
  { organizationId: 1, hostelId: 1, dateKey: 1, featureKey: 1 },
  { unique: true, name: 'feature_usage_daily_bucket_uq' }
);
featureUsageDailySchema.index({ organizationId: 1, weekStartKey: -1, featureKey: 1 });
featureUsageDailySchema.index({ organizationId: 1, monthKey: -1, featureKey: 1 });
featureUsageDailySchema.index({ dateKey: -1, featureKey: 1 });
featureUsageDailySchema.index({ weekStartKey: -1, featureKey: 1 });
featureUsageDailySchema.index({ monthKey: -1, featureKey: 1 });

module.exports = mongoose.model('FeatureUsageDaily', featureUsageDailySchema);
