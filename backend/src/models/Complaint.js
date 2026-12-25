const mongoose = require('mongoose');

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

const complaintSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization' },
    hostelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hostel' },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
    hostel: { type: String, trim: true, default: 'Q2' },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    status: { type: String, enum: ['pending', 'in_progress', 'resolved', 'rejected'], default: 'pending' },
    adminReply: { type: String },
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

module.exports = mongoose.model('Complaint', complaintSchema);
