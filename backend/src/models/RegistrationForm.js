const mongoose = require('mongoose');

const FIELD_TYPES = [
  'short_text',
  'long_text',
  'number',
  'email',
  'phone',
  'date',
  'url',
  'dropdown',
  'multi_select',
  'checkbox',
  'yes_no',
  'file_single',
  'file_multiple',
  'course',
];

const COLLECTION_STAGES = ['REGISTRATION', 'PROFILE_COMPLETION'];

const fieldOptionSchema = new mongoose.Schema(
  {
    optionId: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true, maxlength: 120 },
    value: { type: String, required: true, trim: true, maxlength: 120 },
    order: { type: Number, required: true, default: 0 },
    archived: { type: Boolean, default: false },
  },
  { _id: false }
);

const fieldValidationSchema = new mongoose.Schema(
  {
    minLength: { type: Number, min: 0, max: 5000, default: null },
    maxLength: { type: Number, min: 1, max: 5000, default: null },
    pattern: {
      type: String,
      enum: ['none', 'alphanumeric', 'alpha', 'numeric_text'],
      default: 'none',
    },
    min: { type: Number, default: null },
    max: { type: Number, default: null },
    numberKind: {
      type: String,
      enum: ['decimal', 'integer'],
      default: 'decimal',
    },
    defaultCountryCode: { type: String, trim: true, default: '+91', maxlength: 8 },
    allowedCountryCodes: [{ type: String, trim: true, maxlength: 8 }],
    minDate: { type: String, trim: true, default: null },
    maxDate: { type: String, trim: true, default: null },
    allowedMimeTypes: [{ type: String, trim: true }],
    maxFileSizeMb: { type: Number, min: 0.1, max: 10, default: 5 },
    maxFiles: { type: Number, min: 1, max: 5, default: 1 },
  },
  { _id: false }
);

const sectionSchema = new mongoose.Schema(
  {
    sectionId: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, default: '', maxlength: 500 },
    order: { type: Number, required: true, default: 0 },
    enabled: { type: Boolean, default: true },
    archived: { type: Boolean, default: false },
    isSystem: { type: Boolean, default: false },
    isTemplate: { type: Boolean, default: true },
    collectionStage: {
      type: String,
      enum: COLLECTION_STAGES,
      default: 'REGISTRATION',
    },
  },
  { _id: false }
);

const fieldSchema = new mongoose.Schema(
  {
    fieldId: { type: String, required: true, trim: true },
    sectionId: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true, maxlength: 140 },
    type: { type: String, enum: FIELD_TYPES, required: true },
    isSystem: { type: Boolean, default: false },
    locked: { type: Boolean, default: false },
    systemKey: { type: String, trim: true, default: null },
    placeholder: { type: String, trim: true, default: '', maxlength: 200 },
    helpText: { type: String, trim: true, default: '', maxlength: 400 },
    required: { type: Boolean, default: false },
    defaultValue: { type: mongoose.Schema.Types.Mixed, default: null },
    order: { type: Number, required: true, default: 0 },
    enabled: { type: Boolean, default: true },
    archived: { type: Boolean, default: false },
    hasResponses: { type: Boolean, default: false },
    collectionStage: {
      type: String,
      enum: COLLECTION_STAGES,
      default: 'REGISTRATION',
    },
    options: [fieldOptionSchema],
    validation: { type: fieldValidationSchema, default: () => ({}) },
    uiVariant: {
      type: String,
      enum: ['default', 'radio', 'dropdown'],
      default: 'default',
    },
    sensitivityLevel: {
      type: String,
      enum: ['standard', 'confidential'],
      default: 'standard',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { _id: false }
);

const registrationFormSchema = new mongoose.Schema(
  {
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
    scope: {
      type: String,
      enum: ['ORGANIZATION', 'BRANCH'],
      default: 'ORGANIZATION',
      required: true,
    },
    formName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
      default: 'Student Registration Form',
    },
    version: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
    },
    status: {
      type: String,
      enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'],
      default: 'DRAFT',
      required: true,
      index: true,
    },
    sections: {
      type: [sectionSchema],
      default: [],
    },
    fields: {
      type: [fieldSchema],
      default: [],
    },
    settings: {
      formDescription: { type: String, trim: true, default: '', maxlength: 500 },
      allowBranchOverrides: { type: Boolean, default: true },
      requireGuardianInfo: { type: Boolean, default: true },
      showFeeSectionAtRegistration: { type: Boolean, default: true },
      legacyStudentMigrationNote: { type: String, trim: true, default: '', maxlength: 500 },
      enableProfileCompletion: { type: Boolean, default: true },
      requireProfileCompletion: { type: Boolean, default: false },
      allowSaveAndContinueLater: { type: Boolean, default: true },
      showProfileCompletionReminder: { type: Boolean, default: true },
    },
    changeSummary: {
      type: String,
      trim: true,
      default: '',
      maxlength: 400,
    },
    parentPublishedFormId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RegistrationForm',
      default: null,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

registrationFormSchema.index({ organizationId: 1, hostelId: 1, status: 1, version: -1 });
registrationFormSchema.index(
  { organizationId: 1, hostelId: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['DRAFT', 'PUBLISHED'] } },
  }
);
registrationFormSchema.index(
  { organizationId: 1, hostelId: 1, version: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['PUBLISHED', 'ARCHIVED'] } },
  }
);

const RegistrationForm = mongoose.model('RegistrationForm', registrationFormSchema);
RegistrationForm.FIELD_TYPES = FIELD_TYPES;
RegistrationForm.COLLECTION_STAGES = COLLECTION_STAGES;

module.exports = RegistrationForm;
