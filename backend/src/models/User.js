const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    username: { type: String, unique: true, sparse: true, trim: true },
    usernameLower: { type: String, lowercase: true, trim: true, index: true },
    password: { 
      type: String, 
      required: function () { return this.authProvider !== 'google'; }, 
      minlength: 6 
    },
    role: { type: String, enum: ['super_admin', 'admin', 'student', 'warden', 'accountant', 'staff'], default: 'student' },
    isSuperAdmin: { type: Boolean, default: false },
    isPrimaryAdmin: { type: Boolean, default: false },
    activeOrganizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization' },
    activeHostelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hostel' },
    // Admin can manage multiple hostels
    hostels: [{ type: String }],
    // Link to student profile if role is student
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    phone: { type: String, trim: true },
    isPhoneVerified: { type: Boolean, default: false },
    isEmailVerified: { type: Boolean, default: false },
    activationToken: { type: String },
    activationExpires: { type: Date },
    isActive: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'SUSPENDED', 'INVITED', 'DEACTIVATED'],
      default: 'ACTIVE',
      index: true,
    },
    mustChangePassword: { type: Boolean, default: false },
    temporaryPasswordIssuedAt: { type: Date },
    tokenVersion: { type: Number, default: 0 },
    refreshTokens: [{ type: String }],
    resetPasswordToken: { type: String },
    resetPasswordExpires: { type: Date },
    activeResetTokens: [
      {
        token: { type: String },
        expires: { type: Date },
      },
    ],

    // Invitation Email Delivery Tracking (Phase: Admin Management & Email Delivery)
    invitationEmailStatus: {
      type: String,
      enum: ['pending', 'sent', 'failed'],
      default: 'pending',
    },
    invitationEmailSentAt: { type: Date },
    invitationEmailError: { type: String },

    // Security & Anti-Brute-Force Lockout
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },

    // Google OAuth & Hybrid Auth
    googleId: { type: String, sparse: true, unique: true },
    authProvider: { type: String, enum: ['local', 'google', 'both'], default: 'local' },
    lastLoginAt: { type: Date, default: null },
    lastLoginMethod: { type: String, enum: ['password', 'google', 'impersonation', null], default: null },

    // Resident Registration & Admin Approval Workflow
    registrationStatus: {
      type: String,
      enum: ['active', 'pending_approval', 'approved', 'rejected'],
      default: 'active',
    },
    registrationDetails: {
      phone: { type: String },
      hostel: { type: String },
      picture: { type: String },
      rejectionReason: { type: String },
      submittedAt: { type: Date },
      approvedAt: { type: Date },
      approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
  },
  { timestamps: true }
);

userSchema.index({ role: 1, isActive: 1, createdAt: -1 });
userSchema.index({ activeOrganizationId: 1, role: 1, isPrimaryAdmin: 1 });
userSchema.index({ activeOrganizationId: 1, role: 1, registrationStatus: 1, createdAt: -1 });
userSchema.index({ createdAt: -1, _id: -1 });
userSchema.index({ resetPasswordToken: 1 }, { sparse: true });
userSchema.index({ activationToken: 1 }, { sparse: true });
userSchema.index({ 'activeResetTokens.token': 1 }, { sparse: true });
userSchema.index({ lockUntil: 1 });

// Method: Check if account is locked
userSchema.methods.isLocked = function () {
  return !!(this.lockUntil && this.lockUntil > Date.now());
};

// Synchronize status, isActive, and normalized lowercase username
userSchema.pre('save', function (next) {
  if (this.username) {
    this.usernameLower = String(this.username).trim().toLowerCase();
  } else if (this.isModified('username') && !this.username) {
    this.usernameLower = undefined;
  }
  if (this.isModified('status')) {
    this.isActive = this.status === 'ACTIVE' || this.status === 'INVITED';
  } else if (this.isModified('isActive') && !this.isModified('status')) {
    this.status = this.isActive ? 'ACTIVE' : 'DEACTIVATED';
  }
  next();
});

// Hash password before saving (skip if already a valid bcrypt hash pre-computed outside a DB transaction)
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  if (typeof this.password === 'string' && /^\$2[aby]\$\d{2}\$.{53}$/.test(this.password)) {
    return next();
  }
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// Compare password
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

// Remove sensitive fields from JSON output
userSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.refreshTokens;
  delete obj.resetPasswordToken;
  delete obj.resetPasswordExpires;
  delete obj.activeResetTokens;
  delete obj.activationToken;
  delete obj.activationExpires;
  delete obj.googleId;
  delete obj.failedLoginAttempts;
  delete obj.lockUntil;
  return obj;
};

module.exports = mongoose.model('User', userSchema);
