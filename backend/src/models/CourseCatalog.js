const mongoose = require('mongoose');

const courseCatalogSchema = new mongoose.Schema(
  {
    courseId: { type: String, required: true, trim: true },
    courseName: { type: String, required: true, trim: true, maxlength: 140 },
    category: { type: String, required: true, trim: true, maxlength: 80 },
    abbreviation: { type: String, trim: true, default: '', maxlength: 40 },
    qualificationLevel: {
      type: String,
      enum: ['Undergraduate', 'Postgraduate', 'Diploma', 'Doctorate', 'Professional', 'Other'],
      default: 'Undergraduate',
    },
    isActive: { type: Boolean, default: true },
    isSystemDefault: { type: Boolean, default: true },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
      index: true,
    },
    sortOrder: { type: Number, default: 100 },
  },
  { timestamps: true }
);

courseCatalogSchema.index({ courseId: 1, organizationId: 1 }, { unique: true });
courseCatalogSchema.index({ isActive: 1, category: 1, sortOrder: 1 });
courseCatalogSchema.index({ courseName: 'text', abbreviation: 'text', category: 'text' });

module.exports = mongoose.model('CourseCatalog', courseCatalogSchema);
