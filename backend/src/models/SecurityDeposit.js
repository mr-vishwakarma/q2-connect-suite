const mongoose = require('mongoose');

const securityDepositSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization' },
    hostelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hostel' },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    hostel: { type: String, trim: true, default: 'Q2', required: true },
    amount: { type: Number, default: 0, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    paymentMode: { type: String, enum: ['cash', 'upi', 'bank'] },
    status: { type: String, enum: ['pending', 'collected', 'held', 'refunded', 'forfeited'], default: 'pending' },
    receiptNo: { type: String, trim: true },
    collectedDate: { type: Date },
    refundDate: { type: Date },
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    adminName: { type: String },
    notes: { type: String },
    receiptSnapshot: { type: mongoose.Schema.Types.Mixed },
    feePaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeePayment' },
    idempotencyKey: { type: String, sparse: true, index: true },
  },
  { timestamps: true }
);

securityDepositSchema.index({ organizationId: 1, studentId: 1, createdAt: -1 });
securityDepositSchema.index({ organizationId: 1, status: 1, collectedDate: -1 });
securityDepositSchema.index({ organizationId: 1, receiptNo: 1 });
securityDepositSchema.index({ receiptNo: 1 }, { sparse: true });

module.exports = mongoose.model('SecurityDeposit', securityDepositSchema);
