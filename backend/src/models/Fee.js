const mongoose = require('mongoose');

const feeSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization' },
    hostelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hostel' },
    hostel: { type: String },
    month: { type: String, required: true }, // e.g., "2024-01"
    amount: { type: Number, required: true, default: 0, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    lateFee: { type: Number, default: 0, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['paid', 'unpaid', 'partial'], default: 'unpaid' },
    dueDate: { type: Date },
    periodStart: { type: Date },
    periodEnd: { type: Date },
    cycleNumber: { type: Number },
    paidDate: { type: Date },
    paymentMode: { type: String, enum: ['cash', 'upi', 'bank', 'online'], default: null },
    receiptNo: { type: String, trim: true },
    notes: { type: String },
    lastReminderSentAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Unique: one fee record per student per month
feeSchema.index({ studentId: 1, month: 1 }, { unique: true });
feeSchema.index({ studentId: 1, month: -1, _id: -1 });
feeSchema.index({ organizationId: 1, hostel: 1, status: 1, month: 1 });
feeSchema.index({ organizationId: 1, hostel: 1, month: -1, _id: -1 });
feeSchema.index({ organizationId: 1, studentId: 1, status: 1 });
feeSchema.index({ organizationId: 1, month: 1, status: 1 });
feeSchema.index({ organizationId: 1, status: 1, dueDate: 1 });
feeSchema.index({ organizationId: 1, status: 1, month: -1, _id: -1 });
feeSchema.index({ organizationId: 1, hostelId: 1, month: 1 });
feeSchema.index({ organizationId: 1, status: 1, lastReminderSentAt: 1 });
feeSchema.index({ status: 1, lastReminderSentAt: 1 });
feeSchema.index({ status: 1, dueDate: 1 });

module.exports = mongoose.model('Fee', feeSchema);
