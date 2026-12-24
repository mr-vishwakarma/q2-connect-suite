/**
 * Hosteliq Auth Session Service (15m Access Token + 7-Day Absolute Refresh Sessions)
 *
 * Implements:
 * - Short-lived JWT access tokens (default 15m via JWT_ACCESS_EXPIRES_IN / JWT_EXPIRES_IN)
 * - Seven-day refresh sessions anchored to initial login (JWT_REFRESH_EXPIRES_IN=7d)
 * - Hashed server-side session storage in AuthSession (never plaintext refresh tokens)
 * - One-time refresh token rotation with token reuse detection (family revocation)
 * - HttpOnly cookie support (compatible with first-party api.hosteliq.in & controlled cross-site fallback)
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const AuthSession = require('../models/AuthSession');
const User = require('../models/User');
const { logAuditAction } = require('../middleware/audit.middleware');

const REFRESH_COOKIE_NAME = 'hosteliq_rt';
const MAX_ACTIVE_SESSIONS_PER_USER = 5;

function parseDurationMs(raw, fallbackMs) {
  if (!raw) return fallbackMs;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw * 1000;
  const s = String(raw).trim();
  const match = s.match(/^(\d+)\s*([smhd])$/i);
  if (!match) return fallbackMs;
  const val = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const mult = unit === 's' ? 1000 : unit === 'm' ? 60000 : unit === 'h' ? 3600000 : 86400000;
  return val * mult;
}

function getAccessExpiresIn() {
  return (process.env.JWT_ACCESS_EXPIRES_IN || process.env.JWT_EXPIRES_IN || '15m').trim();
}

function getRefreshExpiresIn() {
  return (process.env.JWT_REFRESH_EXPIRES_IN || '7d').trim();
}

function getRefreshTtlMs() {
  return parseDurationMs(getRefreshExpiresIn(), 7 * 24 * 60 * 60 * 1000);
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || ''), 'utf8').digest('hex');
}

function extractUserAgentHint(req) {
  const ua = req?.headers?.['user-agent'] || '';
  return String(ua).slice(0, 120);
}

function parseCookie(cookieHeader, targetName) {
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    if (key === targetName) {
      try {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      } catch {
        return pair.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

function extractRefreshTokenFromRequest(req) {
  const cookieToken = parseCookie(req?.headers?.cookie, REFRESH_COOKIE_NAME);
  const bodyToken = req?.body?.refreshToken;
  // Prefer HttpOnly cookie if present, else controlled fallback from request body
  return (cookieToken || bodyToken || '').trim() || null;
}

function getCookieOptions(req, maxAgeMs = null) {
  const isProd = process.env.NODE_ENV === 'production';
  const isHttps = isProd || req?.secure || req?.headers?.['x-forwarded-proto'] === 'https';
  const configuredDomain = (process.env.COOKIE_DOMAIN || '').trim();

  const opts = {
    httpOnly: true,
    secure: Boolean(isHttps),
    sameSite: configuredDomain ? 'lax' : isProd ? 'none' : 'lax',
    path: '/api/auth',
  };

  if (configuredDomain) {
    opts.domain = configuredDomain;
  }
  if (typeof maxAgeMs === 'number' && maxAgeMs > 0) {
    opts.maxAge = maxAgeMs;
  }
  return opts;
}

function setRefreshCookie(req, res, refreshToken, remainingMs) {
  if (!res || typeof res.cookie !== 'function') return;
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, getCookieOptions(req, remainingMs));
}

function clearRefreshCookie(req, res) {
  if (!res || typeof res.clearCookie !== 'function') return;
  const opts = getCookieOptions(req);
  delete opts.maxAge;
  res.clearCookie(REFRESH_COOKIE_NAME, opts);
}

function getJwtSecret() {
  const secret = (process.env.JWT_SECRET || '').trim();
  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }
  if (process.env.NODE_ENV === 'production' && secret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production');
  }
  return secret;
}

function getJwtRefreshSecret() {
  const secret = (process.env.JWT_REFRESH_SECRET || '').trim();
  if (!secret) {
    throw new Error('JWT_REFRESH_SECRET is not configured');
  }
  if (process.env.NODE_ENV === 'production' && secret.length < 32) {
    throw new Error('JWT_REFRESH_SECRET must be at least 32 characters in production');
  }
  return secret;
}

function signAccessToken(userOrId, tokenVersion = 0) {
  let userId = userOrId;
  let tv = Number(tokenVersion ?? 0);
  if (userOrId && typeof userOrId === 'object' && userOrId._id && (userOrId.role !== undefined || userOrId.tokenVersion !== undefined)) {
    userId = userOrId._id;
    tv = Number(userOrId.tokenVersion ?? 0);
  }
  return jwt.sign({ id: userId, tv }, getJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: getAccessExpiresIn(),
  });
}

function signRefreshToken(userId, sessionFamilyId, expiresInOverride = null) {
  const jti = crypto.randomBytes(12).toString('hex');
  return jwt.sign(
    { id: userId, sid: sessionFamilyId, jti },
    getJwtRefreshSecret(),
    {
      algorithm: 'HS256',
      expiresIn: expiresInOverride || getRefreshExpiresIn(),
    }
  );
}

/**
 * Issues a fresh 15m access token + 7-day absolute hashed AuthSession + HttpOnly cookie.
 */
async function issueLoginSession({ user, req = null, res = null }) {
  const sessionFamilyId = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
  const ttlMs = getRefreshTtlMs();
  const now = new Date();
  const absoluteExpiresAt = new Date(now.getTime() + ttlMs);

  const accessToken = signAccessToken(user._id, user.tokenVersion ?? 0);
  const refreshToken = signRefreshToken(user._id, sessionFamilyId);
  const tokenHash = hashToken(refreshToken);

  await AuthSession.create({
    userId: user._id,
    sessionFamilyId,
    currentTokenHash: tokenHash,
    previousTokenHash: null,
    rotatedTokenHashes: [],
    absoluteExpiresAt,
    expiresAt: absoluteExpiresAt,
    lastUsedAt: now,
    userAgentHint: extractUserAgentHint(req),
  });

  // Cap active sessions per user cleanly (non-blocking trim if > 5)
  const activeCount = await AuthSession.countDocuments({ userId: user._id, revokedAt: null });
  if (activeCount > MAX_ACTIVE_SESSIONS_PER_USER) {
    const oldest = await AuthSession.find({ userId: user._id, revokedAt: null })
      .sort({ createdAt: 1 })
      .limit(activeCount - MAX_ACTIVE_SESSIONS_PER_USER)
      .select('_id')
      .lean();
    if (oldest.length > 0) {
      await AuthSession.updateMany(
        { _id: { $in: oldest.map((s) => s._id) } },
        { $set: { revokedAt: now, revokedReason: 'MAX_SESSIONS_TRIMMED' } }
      );
    }
  }

  setRefreshCookie(req, res, refreshToken, ttlMs);
  return { accessToken, refreshToken, sessionFamilyId, absoluteExpiresAt };
}

/**
 * Rotates a one-time refresh token, enforcing 7-day absolute cap & token reuse detection.
 */
async function rotateRefreshSession({ rawToken, req = null, res = null }) {
  if (!rawToken) {
    const err = new Error('Refresh token required');
    err.statusCode = 401;
    throw err;
  }

  let decoded;
  try {
    decoded = jwt.verify(rawToken, getJwtRefreshSecret(), { algorithms: ['HS256'] });
  } catch (verifyErr) {
    if (verifyErr?.message?.includes('not configured') || verifyErr?.message?.includes('32 characters')) {
      throw verifyErr;
    }
    clearRefreshCookie(req, res);
    const err = new Error('Invalid or expired refresh token');
    err.statusCode = 401;
    throw err;
  }

  const user = await User.findById(decoded.id);
  if (!user || user.isActive === false || user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
    clearRefreshCookie(req, res);
    const err = new Error(!user ? 'Invalid refresh token' : 'Account is deactivated or suspended');
    err.statusCode = !user ? 401 : 403;
    throw err;
  }

  // Enforce tenant suspension before atomically consuming the refresh token
  if (user.role !== 'super_admin' && !user.isSuperAdmin) {
    const Organization = require('../models/Organization');
    const Hostel = require('../models/Hostel');

    if (user.activeOrganizationId) {
      const orgDoc = await Organization.findById(user.activeOrganizationId).select('status').lean();
      if (orgDoc && orgDoc.status === 'SUSPENDED') {
        const err = new Error('This organization account has been suspended.');
        err.statusCode = 403;
        err.code = 'TENANT_SUSPENDED';
        throw err;
      }
    }
    if (user.role !== 'admin' && user.activeHostelId) {
      const hostelDoc = await Hostel.findById(user.activeHostelId).select('status').lean();
      if (hostelDoc && ['SUSPENDED', 'INACTIVE', 'ARCHIVED'].includes(hostelDoc.status)) {
        const err = new Error('This hostel property has been suspended.');
        err.statusCode = 403;
        err.code = 'HOSTEL_SUSPENDED';
        throw err;
      }
    }
  }

  const presentedHash = hashToken(rawToken);
  const now = new Date();
  const decodedRemainingMs = decoded?.exp
    ? Math.max(1000, decoded.exp * 1000 - now.getTime())
    : getRefreshTtlMs();
  const remainingSeconds = Math.max(1, Math.floor(decodedRemainingMs / 1000));
  const newRefreshToken = signRefreshToken(
    user._id,
    decoded.sid || (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex')),
    remainingSeconds
  );
  const newTokenHash = hashToken(newRefreshToken);

  // Atomically claim and rotate the session token to eliminate concurrent double-refresh races
  const session = await AuthSession.findOneAndUpdate(
    {
      currentTokenHash: presentedHash,
      userId: user._id,
      revokedAt: null,
      absoluteExpiresAt: { $gt: now },
    },
    {
      $set: {
        previousTokenHash: presentedHash,
        currentTokenHash: newTokenHash,
        lastUsedAt: now,
        userAgentHint: extractUserAgentHint(req),
      },
      $push: {
        rotatedTokenHashes: {
          $each: [presentedHash],
          $slice: -20,
        },
      },
    },
    { new: true }
  );

  if (!session) {
    // Distinguish revoked, expired, already-rotated (reuse attack), or legacy token
    const existingSession = await AuthSession.findOne({
      $or: [
        { currentTokenHash: presentedHash },
        { previousTokenHash: presentedHash },
        { rotatedTokenHashes: presentedHash },
      ],
    });

    if (existingSession) {
      if (existingSession.currentTokenHash === presentedHash) {
        if (existingSession.revokedAt) {
          clearRefreshCookie(req, res);
          const err = new Error('Session has been revoked');
          err.statusCode = 401;
          throw err;
        }
        if (existingSession.absoluteExpiresAt && existingSession.absoluteExpiresAt <= now) {
          existingSession.revokedAt = now;
          existingSession.revokedReason = 'SESSION_EXPIRED';
          await existingSession.save();
          clearRefreshCookie(req, res);
          const err = new Error('Seven-day session expired. Please sign in again.');
          err.statusCode = 401;
          throw err;
        }
      } else {
        await AuthSession.updateMany(
          { sessionFamilyId: existingSession.sessionFamilyId, revokedAt: null },
          { $set: { revokedAt: now, revokedReason: 'TOKEN_REUSE_DETECTED' } }
        );
        if (req) {
          void logAuditAction({
            req,
            action: 'SESSION_TOKEN_REUSE_DETECTED',
            entityType: 'AuthSession',
            entityId: existingSession._id,
            actor: user,
            newValue: { sessionFamilyId: existingSession.sessionFamilyId },
          }).catch(() => {});
        }
        clearRefreshCookie(req, res);
        const err = new Error('Refresh token reuse detected. Session has been revoked for security.');
        err.statusCode = 401;
        err.code = 'REFRESH_TOKEN_REUSE_DETECTED';
        throw err;
      }
    }

    // Controlled backward-compatibility for pre-upgrade sessions stored in user.refreshTokens
    if (Array.isArray(user.refreshTokens) && user.refreshTokens.includes(rawToken)) {
      user.refreshTokens = user.refreshTokens.filter((t) => t !== rawToken);
      await user.save({ validateBeforeSave: false });
      const issued = await issueLoginSession({ user, req, res });
      return { user, ...issued };
    }

    clearRefreshCookie(req, res);
    const err = new Error('Invalid or revoked refresh token');
    err.statusCode = 401;
    throw err;
  }

  const remainingMs = Math.max(1000, new Date(session.absoluteExpiresAt).getTime() - now.getTime());
  const accessToken = signAccessToken(user._id, user.tokenVersion ?? 0);

  if (req) {
    void logAuditAction({
      req,
      action: 'SESSION_REFRESHED',
      entityType: 'AuthSession',
      entityId: session._id,
      actor: user,
      newValue: { sessionFamilyId: session.sessionFamilyId },
    }).catch(() => {});
  }

  setRefreshCookie(req, res, newRefreshToken, remainingMs);
  return { user, accessToken, refreshToken: newRefreshToken, session };
}

async function revokeSessionByToken({ rawToken = null, userId = null, req = null, res = null, reason = 'LOGOUT' }) {
  const now = new Date();
  let revokedSessionId = null;

  if (rawToken) {
    const tokenHash = hashToken(rawToken);
    const updated = await AuthSession.findOneAndUpdate(
      { currentTokenHash: tokenHash, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: reason } },
      { new: true }
    );
    revokedSessionId = updated?._id || null;

    if (userId) {
      await User.updateOne({ _id: userId }, { $pull: { refreshTokens: rawToken } }).catch(() => {});
    }
  } else if (userId) {
    await AuthSession.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: reason } }
    );
    await User.updateOne({ _id: userId }, { $set: { refreshTokens: [] } }).catch(() => {});
  }

  clearRefreshCookie(req, res);

  if (req && req.user) {
    void logAuditAction({
      req,
      action: 'SESSION_REVOKED',
      entityType: 'AuthSession',
      entityId: revokedSessionId || req.user._id,
      actor: req.user,
      newValue: { reason },
    }).catch(() => {});
  }
}

async function revokeAllUserSessions(userId, reason = 'USER_REVOKED') {
  const now = new Date();
  await Promise.all([
    AuthSession.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: reason } }
    ),
    User.updateOne(
      { _id: userId },
      { $set: { refreshTokens: [] }, $inc: { tokenVersion: 1 } }
    ),
  ]);
}

async function listUserActiveSessions(userId) {
  return await AuthSession.find({
    userId,
    revokedAt: null,
    absoluteExpiresAt: { $gt: new Date() },
  })
    .select('_id sessionFamilyId userAgentHint lastUsedAt createdAt absoluteExpiresAt')
    .sort({ lastUsedAt: -1 })
    .lean();
}

async function revokeSpecificUserSession(userId, sessionId, req = null) {
  const updated = await AuthSession.findOneAndUpdate(
    { _id: sessionId, userId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: 'USER_REVOKED' } },
    { new: true }
  );
  if (updated && req?.user) {
    void logAuditAction({
      req,
      action: 'SESSION_REVOKED',
      entityType: 'AuthSession',
      entityId: updated._id,
      actor: req.user,
      newValue: { reason: 'USER_REVOKED' },
    }).catch(() => {});
  }
  return updated;
}

module.exports = {
  REFRESH_COOKIE_NAME,
  parseDurationMs,
  getJwtSecret,
  getJwtRefreshSecret,
  getAccessExpiresIn,
  getRefreshExpiresIn,
  getRefreshTtlMs,
  hashToken,
  extractRefreshTokenFromRequest,
  setRefreshCookie,
  clearRefreshCookie,
  signAccessToken,
  signRefreshToken,
  issueLoginSession,
  rotateRefreshSession,
  revokeSessionByToken,
  revokeAllUserSessions,
  listUserActiveSessions,
  revokeSpecificUserSession,
};
