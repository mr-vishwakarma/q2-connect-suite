const mongoose = require('mongoose');

const studentRoomHistorySchema = new mongoose.Schema(
  {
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
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
    },
    fromHostel: { type: String, trim: true, default: null },
    fromRoomNo: { type: String, trim: true, default: null },
    toHostel: { type: String, trim: true, default: null },
    toRoomNo: { type: String, trim: true, default: null },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    changedByName: { type: String, trim: true, default: '' },
    reason: { type: String, trim: true, default: '' },
    changedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

studentRoomHistorySchema.index({ organizationId: 1, studentId: 1, changedAt: -1 });

module.exports = mongoose.model('StudentRoomHistory', studentRoomHistorySchema);
