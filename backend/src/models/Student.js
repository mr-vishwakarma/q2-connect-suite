const mongoose = require('mongoose');

const studentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    name: { type: String, required: true, trim: true },
    username: { type: String, required: true, unique: true, trim: true },
    phone: { type: String, trim: true },
    parentPhone: { type: String, trim: true },
    guardian: {
      name: { type: String, trim: true },
      relationship: { type: String, trim: true, default: 'Parent' },
      phone: { type: String, trim: true },
      alternatePhone: { type: String, trim: true },
      email: { type: String, trim: true, lowercase: true },
      isEmergencyContact: { type: Boolean, default: true },
    },
    email: { type: String, trim: true, lowercase: true },
    roomNo: { type: String, trim: true },
    floor: { type: String, trim: true },
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization' },
    hostelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hostel' },
    hostel: { type: String },
    fees: { type: Number, default: 0 },
    securityDeposit: { type: Number, default: 0 },
    startDate: { type: Date },
    validDate: { type: Date },
    address: { type: String, trim: true },
    dob: { type: Date },
    profilePhoto: { type: String }, // ImageKit URL
    profilePhotoFileId: { type: String }, // ImageKit fileId for deletion
    studentCode: { type: String, trim: true }, // e.g., Q2S2026001
    course: { type: String, trim: true, default: 'General' },
    yearSemester: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'FORMER_RESIDENT', 'SUSPENDED', 'ALUMNI'],
      default: 'ACTIVE',
    },
    isLegalHold: { type: Boolean, default: false },
    checkoutDate: { type: Date },
    welcomeEmailStatus: {
      type: String,
      enum: ['pending', 'sent', 'failed'],
      default: 'pending',
    },
    welcomeEmailSentAt: { type: Date },
    welcomeEmailError: { type: String },

    // Hybrid Dynamic Registration Form Version & Custom Responses
    registrationFormId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RegistrationForm',
      default: null,
    },
    registrationFormVersion: {
      type: Number,
      default: null,
    },
    registrationBranchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hostel',
      default: null,
    },
    customFields: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    profileCustomFields: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    profileCompletionStatus: {
      type: String,
      enum: ['NOT_REQUIRED', 'PENDING', 'IN_PROGRESS', 'SUBMITTED', 'NEEDS_UPDATE'],
      default: 'NOT_REQUIRED',
    },
    profileCompletionPercentage: {
      type: Number,
      default: 100,
      min: 0,
      max: 100,
    },
    profileCompletionRequired: {
      type: Boolean,
      default: false,
    },
    profileCompletionFormVersionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RegistrationForm',
      default: null,
    },
    profileCompletionStartedAt: {
      type: Date,
      default: null,
    },
    profileCompletionSubmittedAt: {
      type: Date,
      default: null,
    },
    profileCompletionUpdatedAt: {
      type: Date,
      default: null,
    },
    courseDetails: {
      courseId: { type: String, trim: true, default: '' },
      courseName: { type: String, trim: true, default: '' },
      category: { type: String, trim: true, default: '' },
      isOther: { type: Boolean, default: false },
      customCourseName: { type: String, trim: true, default: '' },
    },
    customFieldSnapshots: [
      {
        fieldId: { type: String, trim: true },
        label: { type: String, trim: true },
        type: { type: String, trim: true },
        sectionTitle: { type: String, trim: true },
        collectionStage: {
          type: String,
          enum: ['REGISTRATION', 'PROFILE_COMPLETION'],
          default: 'REGISTRATION',
        },
        sensitivityLevel: { type: String, enum: ['standard', 'confidential'], default: 'standard' },
      },
    ],
    customFieldFiles: [
      {
        fieldId: { type: String, trim: true },
        fileId: { type: String, trim: true },
        url: { type: String, trim: true },
        filePath: { type: String, trim: true },
        fileName: { type: String, trim: true },
        mimeType: { type: String, trim: true },
        size: { type: Number, default: 0 },
        collectionStage: {
          type: String,
          enum: ['REGISTRATION', 'PROFILE_COMPLETION'],
          default: 'REGISTRATION',
        },
      },
    ],
  },
  { timestamps: true }
);

studentSchema.index(
  { organizationId: 1, studentCode: 1 },
  {
    unique: true,
    partialFilterExpression: { studentCode: { $type: 'string' } },
  }
);
studentSchema.index({ organizationId: 1, registrationFormVersion: 1 });
studentSchema.index({ organizationId: 1, profileCompletionStatus: 1 });
studentSchema.index({ organizationId: 1, hostelId: 1 });
studentSchema.index({ organizationId: 1, status: 1, hostelId: 1 });
studentSchema.index({ hostelId: 1, isActive: 1 });
studentSchema.index({ organizationId: 1, isActive: 1, createdAt: -1, _id: -1 });
studentSchema.index({ organizationId: 1, hostel: 1, isActive: 1, createdAt: -1, _id: -1 });
studentSchema.index({ organizationId: 1, hostel: 1, createdAt: -1 });
studentSchema.index({ organizationId: 1, isActive: 1, validDate: 1, createdAt: -1 });
studentSchema.index({ organizationId: 1, name: 1, phone: 1 });
studentSchema.index(
  { organizationId: 1, roomNo: 1, name: 1, _id: 1 },
  { collation: { locale: 'en', numericOrdering: true } }
);

// Virtual: compute whether subscription is valid
studentSchema.virtual('isValid').get(function () {
  if (!this.validDate) return false;
  return new Date() <= new Date(this.validDate);
});

studentSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Student', studentSchema);
