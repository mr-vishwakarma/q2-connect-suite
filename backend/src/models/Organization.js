const mongoose = require('mongoose');

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    slugAliases: { type: [String], default: [] },
    logo: { type: String },
    logoFileId: { type: String, trim: true },
    coverImage: { type: String, trim: true },
    coverImageFileId: { type: String, trim: true },
    tagline: { type: String, trim: true },
    description: { type: String, trim: true, maxlength: 2000 },
    amenities: { type: [String], default: [] },
    galleryImages: [
      {
        url: { type: String, trim: true },
        fileId: { type: String, trim: true },
        caption: { type: String, trim: true, maxlength: 140 },
      },
    ],
    diningInfo: { type: String, trim: true, maxlength: 600 },
    accommodationInfo: { type: String, trim: true, maxlength: 600 },
    publicPhone: { type: String, trim: true },
    publicEmail: { type: String, trim: true, lowercase: true },
    googleMapsUrl: { type: String, trim: true },
    website: { type: String, trim: true },
    publicProfileStatus: {
      type: String,
      enum: ['NOT_STARTED', 'IN_PROGRESS', 'READY_FOR_REVIEW', 'PUBLISHED', 'UNPUBLISHED'],
      default: 'NOT_STARTED',
    },
    publicProfileUpdatedAt: { type: Date },
    publicProfilePublishedAt: { type: Date },
    legalName: { type: String, trim: true },
    contactEmail: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    address: { type: String, trim: true },
    city: { type: String, trim: true },
    state: { type: String, trim: true },
    pincode: { type: String, trim: true },
    country: { type: String, default: 'India', trim: true },
    aadhaarNumber: { type: String, trim: true },
    aadhaarDocument: { type: String, trim: true },
    gstin: { type: String, trim: true },
    pan: { type: String, trim: true },
    orgType: { type: String, trim: true, default: 'Multi-Branch Chain' },
    primaryColor: { type: String, trim: true, default: '#f59e0b' },
    status: {
      type: String,
      enum: [
        'PENDING_PAYMENT',
        'TRIAL',
        'ACTIVE',
        'PAST_DUE',
        'EXPIRED',
        'PAYMENT_FAILED',
        'SUSPENDED',
        'CANCELLED',
        'ARCHIVED',
      ],
      default: 'TRIAL',
    },
    kycVerificationStatus: {
      type: String,
      enum: ['PENDING', 'VERIFIED', 'REJECTED'],
      default: 'PENDING',
    },
    kycVerifiedAt: { type: Date },
    subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subscription' },
    onboardingIdempotencyKey: { type: String, trim: true, unique: true, sparse: true },
    primaryAdminUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    primaryWardenUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    settings: {
      currency: { type: String, default: 'INR' },
      timezone: { type: String, default: 'Asia/Kolkata' },
      dateFormat: { type: String, default: 'DD/MM/YYYY' },
      allowMultiBranch: { type: Boolean, default: true },
    },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date },
  },
  { timestamps: true }
);

organizationSchema.index({ status: 1, createdAt: -1 });
organizationSchema.index({ isDeleted: 1, createdAt: -1 });
organizationSchema.index({ contactEmail: 1 });
organizationSchema.index({ slugAliases: 1 }, { sparse: true });
organizationSchema.index({ publicProfileStatus: 1, isDeleted: 1 });

module.exports = mongoose.model('Organization', organizationSchema);
