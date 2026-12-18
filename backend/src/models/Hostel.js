const mongoose = require('mongoose');

const hostelSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    slug: { type: String, trim: true, lowercase: true },
    address: { type: String, trim: true },
    city: { type: String, trim: true },
    state: { type: String, trim: true },
    country: { type: String, trim: true, default: 'India' },
    pincode: { type: String, trim: true },
    capacity: { type: Number, default: 0 },
    floors: { type: Number, default: 1 },
    totalRooms: { type: Number, default: 10 },
    genderType: { type: String, enum: ['GIRLS', 'BOYS', 'COED'], default: 'GIRLS' },
    amenities: [{ type: String }],
    contactPhone: { type: String, trim: true },
    contactEmail: { type: String, trim: true, lowercase: true },
    wardenName: { type: String, trim: true },
    wardenPhone: { type: String, trim: true },
    emergencyContact: { type: String, trim: true },
    logo: { type: String, trim: true },
    tagline: { type: String, trim: true },
    status: { type: String, enum: ['ACTIVE', 'SUSPENDED', 'INACTIVE', 'ARCHIVED'], default: 'ACTIVE' },
    settings: {
      lateFeePerDay: { type: Number, default: 20 },
      gracePeriodDays: { type: Number, default: 5 },
      laundrySlotsPerDay: { type: Number, default: 1 },
      monthlyRentDueDay: { type: Number, default: 5 },
      securityDeposit: { type: Number, default: 5000 },
      hasMess: { type: Boolean, default: true },
      messOffNoticeHours: { type: Number, default: 24 },
      messRebatePerDay: { type: Number, default: 120 },
      laundrySlotsPerWeek: { type: Number, default: 2 },
      curfewTime: { type: String, default: '21:30' },
      parentConsentRequired: { type: Boolean, default: true },
      laundry: {
        operatingDays: {
          type: [String],
          default: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
        },
        openingTime: { type: String, default: '06:00' },
        closingTime: { type: String, default: '22:00' },
        slotDurationMinutes: { type: Number, default: 60, min: 15, max: 240 },
        capacityPerSlot: { type: Number, default: 2, min: 1, max: 20 },
        maxBookingsPerWeek: { type: Number, default: 2, min: 1, max: 14 },
        advanceBookingDays: { type: Number, default: 7, min: 1, max: 30 },
        cancellationCutoffHours: { type: Number, default: 2, min: 0, max: 48 },
        closedDates: [{ type: String }],
        isActive: { type: Boolean, default: true },
      },
    },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date },
  },
  { timestamps: true }
);

// Pre-save hook: auto-generate slug from name if not provided
hostelSchema.pre('save', function (next) {
  if (!this.slug && this.name) {
    this.slug = this.name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  }
  next();
});

hostelSchema.index({ organizationId: 1, code: 1 }, { unique: true });
hostelSchema.index({ organizationId: 1, slug: 1 });
hostelSchema.index({ organizationId: 1, status: 1 });
hostelSchema.index({ isDeleted: 1, createdAt: -1 });
hostelSchema.index({ status: 1, isDeleted: 1, city: 1, genderType: 1 });
hostelSchema.index({ slug: 1, status: 1 });

module.exports = mongoose.model('Hostel', hostelSchema);
