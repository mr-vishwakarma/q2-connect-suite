const mongoose = require('mongoose');

/**
 * AuthSession Schema
 * Authoritative server-side refresh session registry.
 * - Stores SHA-256 hashes of refresh tokens (NEVER plaintext refresh tokens).
 * - Anchors absolute session lifetime (7 days) to initial login (no indefinite extension).
 * - Supports one-time refresh token rotation and reuse detection.
 */
const authSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sessionFamilyId: {
      type: String,
      required: true,
      index: true,
    },
    currentTokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    previousTokenHash: {
      type: String,
      default: null,
      index: true,
    },
    rotatedTokenHashes: [{ type: String }],
    absoluteExpiresAt: {
      type: Date,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedReason: {
      type: String,
      default: null,
    },
    lastUsedAt: {
      type: Date,
      default: Date.now,
    },
    userAgentHint: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

// Compound query indexes & MongoDB TTL expiration
authSessionSchema.index({ userId: 1, revokedAt: 1 });
authSessionSchema.index({ sessionFamilyId: 1, revokedAt: 1 });
authSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('AuthSession', authSessionSchema);
