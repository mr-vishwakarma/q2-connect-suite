const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const Student = require('../models/Student');
const AuthSession = require('../models/AuthSession');
const PlatformSetting = require('../models/PlatformSetting');
const {
  sendPasswordResetEmail,
  sendLoginMfaOtpEmail,
  isRoutableEmail,
  maskEmail,
  getTrustedFrontendUrl,
} = require('../utils/email');
const { getBackendBaseUrl } = require('../config/domains');
const { PORTALS, normalizePortal, isRoleAllowedForPortal } = require('../utils/portalAccess');
const { escapeRegex } = require('../utils/escapeRegex');
const { redactOrganizationForNonAdmin } = require('../utils/wardenRedaction');
const { logAuditAction } = require('../middleware/audit.middleware');
const { impersonationService } = require('../services/impersonation.service');
const {
  getJwtSecret,
  getJwtRefreshSecret,
  hashToken,
  issueLoginSession,
  rotateRefreshSession,
  revokeSessionByToken,
  revokeAllUserSessions,
  extractRefreshTokenFromRequest,
  listUserActiveSessions,
  revokeSpecificUserSession,
  signAccessToken,
  signRefreshToken,
} = require('../services/session.service');

// Helper: generate tokens (backward-compatible wrapper preserving 15m / 7d defaults)
const generateTokens = (userId, tokenVersion = 0) => {
  const accessToken = signAccessToken(userId, tokenVersion);
  const sid = crypto.randomBytes(8).toString('hex');
  const refreshToken = signRefreshToken(userId, sid);
  return { accessToken, refreshToken };
};

function parseCookieValue(cookieHeader, targetName) {
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    if (pair.slice(0, idx).trim() === targetName) {
      try {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      } catch {
        return pair.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

function getOAuthCookieOptions(req) {
  const isProd = process.env.NODE_ENV === 'production';
  const isHttps = isProd || req?.secure || req?.headers?.['x-forwarded-proto'] === 'https';
  return {
    httpOnly: true,
    secure: Boolean(isHttps),
    sameSite: 'lax',
    path: '/',
    maxAge: 15 * 60 * 1000,
  };
}

/**
 * Resolves active organization and enabled features for any user (including students without Membership rows).
 */
const resolveUserFeaturesAndOrg = async (userId, fallbackOrganizationId = null) => {
  const Membership = require('../models/Membership');
  const Organization = require('../models/Organization');
  const OrganizationFeature = require('../models/OrganizationFeature');
  const { checkFeatureEntitlement } = require('../services/assistantEntitlement.service');

  let featuresMap = {};
  let organization = null;
  let isPrimaryMembership = false;

  try {
    const membership = await Membership.findOne({ userId, status: 'ACTIVE' })
      .populate('organizationId')
      .lean();

    if (membership && membership.organizationId) {
      organization = membership.organizationId;
      isPrimaryMembership = membership.role === 'ORGANIZATION_OWNER';
    } else if (fallbackOrganizationId) {
      organization = await Organization.findById(fallbackOrganizationId).lean();
    } else {
      const studentDoc = await Student.findOne({ userId }).select('organizationId').lean();
      if (studentDoc?.organizationId) {
        organization = await Organization.findById(studentDoc.organizationId).lean();
      }
    }

    if (organization?._id) {
      const [orgFeatures, assistantEntitled] = await Promise.all([
        OrganizationFeature.find({ organizationId: organization._id, enabled: true })
          .select('featureKey')
          .lean(),
        checkFeatureEntitlement(organization._id, 'student_help_assistant').catch(() => false),
      ]);
      orgFeatures.forEach((f) => {
        featuresMap[f.featureKey] = true;
      });
      if (assistantEntitled) {
        featuresMap.student_help_assistant = true;
      } else {
        delete featuresMap.student_help_assistant;
      }
    }
  } catch (err) {
    console.error('Error resolving user features and organization:', err);
  }

  return { organization, features: featuresMap, isPrimaryMembership };
};

/**
 * Authoritative Google ID Token verification.
 * Strictly verifies signature, issuer, audience, and expiry with Google's public keys.
 * Fails closed if token is invalid or if GOOGLE_CLIENT_ID is unconfigured.
 * NEVER falls back to unverified base64 decoding.
 */
const verifyGoogleCredential = async (credential) => {
  if (!credential || typeof credential !== 'string') {
    const error = new Error('Google credential token is required');
    error.statusCode = 400;
    throw error;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId || !clientId.trim()) {
    console.error('[SECURITY AUDIT] Google OAuth rejected: GOOGLE_CLIENT_ID is not configured on the server.');
    const error = new Error('Google authentication is not configured on this server.');
    error.statusCode = 503;
    throw error;
  }

  const client = new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({
    idToken: credential,
    audience: clientId,
  });

  const payload = ticket.getPayload();
  if (!payload || !payload.email) {
    const error = new Error('Google token does not contain an email address');
    error.statusCode = 400;
    throw error;
  }

  if (payload.email_verified !== true) {
    const error = new Error('Google email address is not verified. Please verify your email with Google before signing in.');
    error.statusCode = 403;
    error.code = 'GOOGLE_EMAIL_UNVERIFIED';
    throw error;
  }

  return payload;
};

/**
 * Shared authentication eligibility check enforced across password, Google One Tap,
 * OAuth redirect callback, OAuth code exchange, and Google setup completion flows.
 */
const assertUserCanAuthenticate = async (user, portal = null, { checkTenant = true } = {}) => {
  if (!user) {
    return { ok: false, status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid credentials' };
  }

  if (user.isActive === false || user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
    return {
      ok: false,
      status: 403,
      code: 'ACCOUNT_DEACTIVATED',
      message: 'Account is deactivated or suspended. Please contact administration.',
    };
  }

  if (user.status === 'INVITED' && user.mustChangePassword) {
    return {
      ok: false,
      status: 403,
      code: 'ACCOUNT_ACTIVATION_REQUIRED',
      mustChangePassword: true,
      message: 'Account activation is required. Please set your password using the activation link sent to your email.',
    };
  }

  if (portal && !isRoleAllowedForPortal(user, portal)) {
    return {
      ok: false,
      status: 403,
      code: 'PORTAL_ACCESS_DENIED',
      auditAction: 'PORTAL_ACCESS_DENIED',
      message: 'You are not authorized to access this portal.',
    };
  }

  if (checkTenant && user.role !== 'super_admin' && !user.isSuperAdmin) {
    const Organization = require('../models/Organization');
    const Hostel = require('../models/Hostel');

    const [orgDoc, hostelDoc] = await Promise.all([
      user.activeOrganizationId
        ? Organization.findById(user.activeOrganizationId).select('status name').lean()
        : Promise.resolve(null),
      user.role !== 'admin' && user.activeHostelId
        ? Hostel.findById(user.activeHostelId).select('status name').lean()
        : Promise.resolve(null),
    ]);

    if (orgDoc && orgDoc.status === 'SUSPENDED') {
      return {
        ok: false,
        status: 403,
        code: 'TENANT_SUSPENDED',
        message: 'This organization account has been suspended. Please contact platform administration.',
      };
    }

    if (hostelDoc && ['SUSPENDED', 'INACTIVE', 'ARCHIVED'].includes(hostelDoc.status)) {
      return {
        ok: false,
        status: 403,
        code: 'HOSTEL_SUSPENDED',
        message: 'This hostel property has been deactivated or suspended. Please contact administration.',
      };
    }
  }

  return { ok: true };
};

/**
 * Safely checks or binds a verified Google `sub` to an existing User document.
 * Prevents account takeover via email collision or unverified Google emails.
 */
const assertAndBindGoogleAccount = ({ user, googleId, payload, req = null }) => {
  if (!googleId) {
    return { ok: false, status: 400, code: 'GOOGLE_ID_MISSING', message: 'Google account identifier missing' };
  }

  if (user.googleId && String(user.googleId) !== String(googleId)) {
    if (req) {
      void logAuditAction({
        req,
        action: 'GOOGLE_ACCOUNT_MISMATCH',
        entityType: 'User',
        entityId: user._id,
        actor: user,
        newValue: { email: user.email },
      }).catch(() => {});
    }
    return {
      ok: false,
      status: 409,
      code: 'GOOGLE_ACCOUNT_MISMATCH',
      message: 'This account is already linked to a different Google account. Please contact administration.',
    };
  }

  let linkedNow = false;
  if (!user.googleId) {
    if (payload?.email_verified !== true) {
      return {
        ok: false,
        status: 403,
        code: 'GOOGLE_EMAIL_UNVERIFIED',
        message: 'Google email address must be verified before linking your account.',
      };
    }
    user.googleId = googleId;
    user.authProvider = user.password ? 'both' : 'google';
    linkedNow = true;
    if (req) {
      void logAuditAction({
        req,
        action: 'GOOGLE_ACCOUNT_LINKED',
        entityType: 'User',
        entityId: user._id,
        actor: user,
        newValue: { email: user.email },
      }).catch(() => {});
    }
  }

  return { ok: true, linkedNow };
};

/**
 * Enforces PlatformSetting `enforce_mfa` across password and Google authentication flows.
 * Returns an MFA challenge JSON payload when required, or null to proceed with session issuance.
 */
const maybeIssueMfaChallenge = async ({ user, requestedPortal, req = null, loginMethod = 'password' }) => {
  const requiresMfaRole =
    requestedPortal === PORTALS.SUPER_ADMIN ||
    requestedPortal === PORTALS.ADMIN ||
    user.role === 'super_admin' ||
    user.isSuperAdmin === true ||
    user.role === 'admin';

  if (!requiresMfaRole) {
    return null;
  }

  let mfaSetting = null;
  try {
    mfaSetting = await PlatformSetting.findOne({ key: 'enforce_mfa' })
      .select('value')
      .lean();
  } catch {
    mfaSetting = null;
  }

  if (mfaSetting?.value !== true) {
    return null;
  }

  const mfaSessionId = crypto.randomUUID
    ? crypto.randomUUID()
    : crypto.randomBytes(16).toString('hex');
  const rawOtp = String(crypto.randomInt(100000, 1000000));
  const otpHash = crypto
    .createHash('sha256')
    .update(`${mfaSessionId}:${rawOtp}`)
    .digest('hex');
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

  await AuthSession.create({
    userId: user._id,
    sessionFamilyId: `mfa:${mfaSessionId}`,
    currentTokenHash: `mfa:${mfaSessionId}`,
    previousTokenHash: otpHash,
    rotatedTokenHashes: [],
    absoluteExpiresAt: expiresAt,
    expiresAt,
    lastUsedAt: new Date(),
    userAgentHint: requestedPortal,
  });

  await sendLoginMfaOtpEmail({
    to: user.email,
    name: user.name,
    otp: rawOtp,
    portal: requestedPortal,
    expiresInMinutes: 5,
    correlationId: req?.requestId || `mfa-${user._id}-${Date.now()}`,
  });

  const mfaToken = jwt.sign(
    {
      purpose: 'login_mfa',
      id: user._id,
      portal: requestedPortal,
      mfaSessionId,
      loginMethod,
    },
    getJwtSecret(),
    { algorithm: 'HS256', expiresIn: '5m' }
  );

  const emailMasked = maskEmail(user.email);
  return {
    success: true,
    mfaRequired: true,
    requiresMfa: true,
    code: 'MFA_REQUIRED',
    mfaToken,
    emailMasked,
    destinationMasked: emailMasked,
    cooldownSeconds: 60,
    message: 'Two-factor verification code sent to your registered email address.',
  };
};

/**
 * Unified authoritative login handler with strict portal-role boundary enforcement.
 * Checks valid credentials, then strictly verifies user.role matches requested portal.
 */
const handleUnifiedLogin = async (req, res, defaultPortal) => {
  try {
    const rawIdentifier = (req.body.username || req.body.email || req.body.identifier || '').trim();
    const { password } = req.body;
    if (!rawIdentifier || !password) {
      return res.status(400).json({ success: false, message: 'Username/Email and password are required' });
    }

    // Determine authoritative portal for this endpoint (defaultPortal takes precedence to prevent client-side spoofing)
    const requestedPortal = defaultPortal || normalizePortal(req.body.portal) || PORTALS.STUDENT;
    const lowerIdentifier = rawIdentifier.toLowerCase();

    // Fast indexed lookup via usernameLower / email / exact username first
    let user = await User.findOne({
      $or: [
        { usernameLower: lowerIdentifier },
        { email: lowerIdentifier },
        { username: rawIdentifier },
      ],
    });

    // Legacy fallback only for older accounts created before usernameLower existed
    if (!user) {
      const escaped = escapeRegex(rawIdentifier);
      if (escaped) {
        user = await User.findOne({
          username: new RegExp('^' + escaped + '$', 'i'),
        });
      }
    }

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    // Check account lockout
    if (user.isLocked()) {
      const minutesLeft = Math.ceil((user.lockUntil.getTime() - Date.now()) / (60 * 1000));
      return res.status(423).json({
        success: false,
        isLocked: true,
        lockMinutes: minutesLeft,
        message: `Account is temporarily locked due to multiple failed login attempts. Please try again in ${minutesLeft} minute${minutesLeft === 1 ? '' : 's'}, reset your password, or log in with Google.`
      });
    }

    if (user.isActive === false || user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_DEACTIVATED',
        message: 'Account is deactivated or suspended. Please contact administration.',
      });
    }

    // Authenticate: Check password
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      // Atomic $inc on failedLoginAttempts to prevent concurrent brute-force race conditions
      const updatedUser = await User.findOneAndUpdate(
        { _id: user._id },
        { $inc: { failedLoginAttempts: 1 } },
        { new: true }
      );
      const attempts = updatedUser?.failedLoginAttempts ?? ((user.failedLoginAttempts || 0) + 1);
      if (attempts >= 5) {
        await User.updateOne(
          { _id: user._id, failedLoginAttempts: { $gte: 5 } },
          { $set: { lockUntil: new Date(Date.now() + 15 * 60 * 1000) } }
        );
        return res.status(423).json({
          success: false,
          isLocked: true,
          lockMinutes: 15,
          message: 'Account has been locked for 15 minutes due to 5 consecutive failed login attempts. You may reset your password or sign in with Google.'
        });
      }
      const remaining = Math.max(0, 5 - attempts);
      return res.status(401).json({
        success: false,
        remainingAttempts: remaining,
        message: `Invalid credentials. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining before temporary account lock.`
      });
    }

    // Authorize: account activation, portal boundary, and tenant/hostel status
    const authCheck = await assertUserCanAuthenticate(user, requestedPortal);
    if (!authCheck.ok) {
      if (authCheck.auditAction === 'PORTAL_ACCESS_DENIED') {
        console.warn(`[SECURITY AUDIT] Portal access denied: user "${user.username || user.email}" with role "${user.role}" attempted unauthorized access to portal "${requestedPortal}"`);
        await logAuditAction({
          req,
          action: 'PORTAL_ACCESS_DENIED',
          entityType: 'PORTAL',
          entityId: requestedPortal,
          actor: user,
          newValue: {
            requestedPortal,
            actualRole: user.role,
            isSuperAdmin: Boolean(user.isSuperAdmin),
            email: user.email,
          },
        });
      }
      return res.status(authCheck.status).json({
        success: false,
        code: authCheck.code,
        ...(authCheck.mustChangePassword ? { mustChangePassword: true } : {}),
        message: authCheck.message,
      });
    }

    // Reset lockout & sync normalized username index if needed
    let shouldSaveUser = false;
    if (user.failedLoginAttempts > 0 || user.lockUntil) {
      user.failedLoginAttempts = 0;
      user.lockUntil = null;
      shouldSaveUser = true;
    }
    if (user.username && !user.usernameLower) {
      user.usernameLower = user.username.trim().toLowerCase();
      shouldSaveUser = true;
    }

    // Run independent org features, student profile, and primary-admin resolution in parallel
    const { isUserPrimaryAdmin } = require('./adminManagement.controller');

    const [resolvedOrgFeatures, studentProfile, isPrimary] = await Promise.all([
      resolveUserFeaturesAndOrg(user._id, user.activeOrganizationId),
      user.role === 'student' && user.studentId ? Student.findById(user.studentId).lean() : Promise.resolve(null),
      isUserPrimaryAdmin(user, user.activeOrganizationId),
    ]);

    // Email-OTP MFA enforcement for Admin / Super Admin ONLY when PlatformSetting enforce_mfa === true
    const mfaChallenge = await maybeIssueMfaChallenge({
      user,
      requestedPortal,
      req,
      loginMethod: 'password',
    });
    if (mfaChallenge) {
      if (shouldSaveUser) {
        await user.save({ validateBeforeSave: false });
      }
      return res.status(200).json(mfaChallenge);
    }

    // Track last login non-blockingly
    user.lastLoginAt = new Date();
    user.lastLoginMethod = 'password';

    // Issue 15m access token + 7-day hashed AuthSession + HttpOnly cookie (plus persist user updates non-blockingly)
    const [{ accessToken, refreshToken }, policyStatus] = await Promise.all([
      issueLoginSession({ user, req, res }),
      user.role === 'student'
        ? require('../services/hostelPolicy.service')
            .getStudentPolicyStatus(user, studentProfile, { light: true })
            .catch(() => null)
        : Promise.resolve(null),
      Promise.resolve(user.save({ validateBeforeSave: false })).catch(() => {}),
    ]);

    // Non-blocking audit log so login latency is not penalized by log persistence
    void logAuditAction({
      req,
      action: 'LOGIN_SUCCESS',
      entityType: 'PORTAL',
      entityId: requestedPortal,
      actor: user,
      newValue: { portal: requestedPortal, role: user.role },
    }).catch(() => {});

    const userPayload = user.toJSON();
    userPayload.isPrimaryAdmin = isPrimary;
    userPayload.is_primary = isPrimary;
    userPayload.mustChangePassword = Boolean(user.mustChangePassword);

    return res.status(200).json({
      success: true,
      portal: requestedPortal,
      accessToken,
      refreshToken,
      mustChangePassword: Boolean(user.mustChangePassword),
      user: userPayload,
      student: studentProfile,
      organization: redactOrganizationForNonAdmin(resolvedOrgFeatures.organization, user),
      features: resolvedOrgFeatures.features,
      policyStatus,
    });
  } catch (error) {
    console.error('Unified login error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Student portal login
// @route   POST /api/auth/login
// @access  Public
const login = async (req, res) => handleUnifiedLogin(req, res, PORTALS.STUDENT);

// @desc    Admin portal login
// @route   POST /api/auth/admin/login
// @access  Public
const adminLogin = async (req, res) => handleUnifiedLogin(req, res, PORTALS.ADMIN);

// @desc    Super Admin portal login
// @route   POST /api/auth/super-admin/login
// @access  Public
const superAdminLogin = async (req, res) => handleUnifiedLogin(req, res, PORTALS.SUPER_ADMIN);

/**
 * Safely sanitizes return destination to prevent open redirects.
 * Only allows relative paths starting with a single '/' (e.g. /student/dashboard).
 */
const sanitizeReturnTo = (returnTo) => {
  if (!returnTo || typeof returnTo !== 'string') return null;
  const trimmed = returnTo.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) {
    return trimmed;
  }
  return null;
};

/**
 * Signs OAuth state payload with HMAC-SHA256 to protect against CSRF & state tampering.
 */
const signOAuthState = (payloadObj) => {
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const secret = getJwtSecret();
  const sig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
};

/**
 * Verifies signed OAuth state token and enforces 15-minute validity window.
 */
const verifyOAuthState = (stateParam) => {
  if (!stateParam || typeof stateParam !== 'string') return { valid: false };
  const parts = stateParam.split('.');
  const payloadB64 = parts[0];
  const sig = parts[1] || null;
  if (!payloadB64 || !sig) return { valid: false };

  let secret;
  try {
    secret = getJwtSecret();
  } catch {
    return { valid: false };
  }

  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed.ts || Date.now() - Number(parsed.ts) > 15 * 60 * 1000) {
      return { valid: false, expired: true };
    }
    return { valid: true, payload: parsed };
  } catch {
    return { valid: false };
  }
};

/**
 * Resolves the Google OAuth callback URI configured on the backend.
 * Intended canonical Render URI: https://q2-connect-api.onrender.com/api/auth/google/callback
 */
const getGoogleCallbackUrl = () => {
  if (process.env.GOOGLE_CALLBACK_URL && process.env.GOOGLE_CALLBACK_URL.trim()) {
    return process.env.GOOGLE_CALLBACK_URL.trim();
  }
  return `${getBackendBaseUrl()}/api/auth/google/callback`;
};

// @desc    Initiate Google OAuth2 authorization redirect flow
// @route   GET /api/auth/google (or /auth/google)
// @access  Public
const initiateGoogleOAuth = async (req, res) => {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      return res.status(503).json({
        success: false,
        message: 'Google OAuth is not configured on this server (missing GOOGLE_CLIENT_ID).',
      });
    }

    const callbackUrl = getGoogleCallbackUrl();
    const client = new OAuth2Client(
      clientId,
      process.env.GOOGLE_CLIENT_SECRET,
      callbackUrl
    );

    const requestedPortal = normalizePortal(req.query.portal) || PORTALS.STUDENT;
    const returnTo = sanitizeReturnTo(req.query.returnTo);
    const stateNonce = crypto.randomBytes(16).toString('hex');
    const oidcNonce = crypto.randomBytes(16).toString('base64url');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

    const signedCookie = signOAuthState({
      stateNonce,
      oidcNonce,
      codeVerifier,
      ts: Date.now(),
    });

    if (typeof res.cookie === 'function') {
      res.cookie('oauth_state_nonce', signedCookie, getOAuthCookieOptions(req));
    }

    const state = signOAuthState({
      portal: requestedPortal,
      returnTo,
      nonce: stateNonce,
      ts: Date.now(),
    });

    const authUrl = client.generateAuthUrl({
      prompt: 'select_account',
      scope: ['openid', 'profile', 'email'],
      state,
      nonce: oidcNonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      redirect_uri: callbackUrl,
    });

    return res.redirect(authUrl);
  } catch (error) {
    console.error('[Google OAuth] Error generating authorization URL:', error);
    const frontendUrl = getTrustedFrontendUrl(req);
    return res.redirect(`${frontendUrl}/login?error=oauth_initiation_failed`);
  }
};

// @desc    Handle Google OAuth2 callback
// @route   GET /api/auth/google/callback (or /auth/google/callback)
// @access  Public
const handleGoogleOAuthCallback = async (req, res) => {
  const frontendUrl = getTrustedFrontendUrl(req);
  const clearNonceCookie = () => {
    if (typeof res.clearCookie === 'function') {
      const opts = getOAuthCookieOptions(req);
      delete opts.maxAge;
      res.clearCookie('oauth_state_nonce', opts);
    }
  };

  try {
    // 1. Handle error returned by Google
    if (req.query.error) {
      clearNonceCookie();
      const errorMsg = req.query.error_description || req.query.error;
      console.warn('[Google OAuth] Google returned error on callback:', errorMsg);
      return res.redirect(`${frontendUrl}/login?error=${encodeURIComponent(errorMsg)}`);
    }

    const { code, state } = req.query;
    if (!code) {
      clearNonceCookie();
      return res.redirect(`${frontendUrl}/login?error=missing_authorization_code`);
    }

    // 2. Verify signed OAuth state parameter and HMAC-signed HttpOnly nonce + PKCE cookie binding
    const rawNonceCookie = parseCookieValue(req?.headers?.cookie, 'oauth_state_nonce');
    clearNonceCookie();

    const stateCheck = verifyOAuthState(state);
    const cookieCheck = verifyOAuthState(rawNonceCookie);
    if (!stateCheck.valid || !cookieCheck.valid) {
      console.warn('[SECURITY AUDIT] Rejected Google OAuth callback with invalid or expired state/cookie');
      return res.redirect(`${frontendUrl}/login?error=invalid_oauth_state`);
    }
    const parsedState = stateCheck.payload || {};
    const parsedCookie = cookieCheck.payload || {};
    const stateNonce = parsedState.nonce;
    const cookieStateNonce = parsedCookie.stateNonce;
    const oidcNonce = parsedCookie.oidcNonce;
    const codeVerifier = parsedCookie.codeVerifier;

    let nonceMatches = false;
    if (
      cookieStateNonce &&
      stateNonce &&
      typeof cookieStateNonce === 'string' &&
      typeof stateNonce === 'string'
    ) {
      const a = Buffer.from(cookieStateNonce, 'utf8');
      const b = Buffer.from(stateNonce, 'utf8');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        nonceMatches = true;
      }
    }
    if (!nonceMatches || !oidcNonce || typeof oidcNonce !== 'string' || !codeVerifier || typeof codeVerifier !== 'string') {
      console.warn('[SECURITY AUDIT] Rejected Google OAuth callback due to missing or mismatched state/PKCE cookie');
      return res.redirect(`${frontendUrl}/login?error=invalid_oauth_state`);
    }

    const requestedPortal = normalizePortal(parsedState.portal) || PORTALS.STUDENT;
    const returnTo = sanitizeReturnTo(parsedState.returnTo);

    // 3. Exchange authorization code for tokens with PKCE codeVerifier
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const callbackUrl = getGoogleCallbackUrl();

    const client = new OAuth2Client(clientId, clientSecret, callbackUrl);
    const { tokens } = await client.getToken({
      code,
      codeVerifier,
      redirect_uri: callbackUrl,
    });

    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: clientId,
    });
    const payload = ticket.getPayload();

    if (!payload || !payload.email) {
      return res.redirect(`${frontendUrl}/login?error=invalid_google_account`);
    }

    // Verify OIDC nonce with constant-time comparison to defeat replay/CSRF attacks
    const idTokenNonce = typeof payload.nonce === 'string' ? payload.nonce : '';
    const nonceBufA = Buffer.from(idTokenNonce, 'utf8');
    const nonceBufB = Buffer.from(oidcNonce, 'utf8');
    if (
      nonceBufA.length === 0 ||
      nonceBufA.length !== nonceBufB.length ||
      !crypto.timingSafeEqual(nonceBufA, nonceBufB)
    ) {
      console.warn('[SECURITY AUDIT] Rejected Google OAuth callback due to invalid or missing OIDC nonce');
      return res.redirect(`${frontendUrl}/login?error=invalid_oauth_nonce`);
    }

    // Enforce verified Google email address
    if (payload.email_verified !== true) {
      return res.redirect(
        `${frontendUrl}/login?error=${encodeURIComponent('Google email address is not verified.')}&code=GOOGLE_EMAIL_UNVERIFIED`
      );
    }

    const { sub: googleId, email, picture } = payload;
    const normalizedEmail = email.toLowerCase().trim();

    // 4. Lookup user in database
    let user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.redirect(
        `${frontendUrl}/login?error=${encodeURIComponent('Public registration disabled. Please contact hostel front desk.')}&unregistered=true`
      );
    }

    // Enforce account status, activation, and tenant/hostel suspension checks
    const accountCheck = await assertUserCanAuthenticate(user, null);
    if (!accountCheck.ok) {
      return res.redirect(
        `${frontendUrl}/login?error=${encodeURIComponent(accountCheck.message)}&code=${encodeURIComponent(accountCheck.code)}`
      );
    }

    // Prevent linking/hijacking if account is already bound to a different Google sub
    const bindCheck = assertAndBindGoogleAccount({ user, googleId, payload, req });
    if (!bindCheck.ok) {
      return res.redirect(
        `${frontendUrl}/login?error=${encodeURIComponent(bindCheck.message)}&code=${encodeURIComponent(bindCheck.code)}`
      );
    }

    if (user.registrationStatus === 'pending_approval') {
      return res.redirect(`${frontendUrl}/login?status=pending_approval`);
    }

    if (user.registrationStatus === 'rejected') {
      const reason = user.registrationDetails?.rejectionReason || 'Please contact hostel administration.';
      return res.redirect(`${frontendUrl}/login?status=rejected&reason=${encodeURIComponent(reason)}`);
    }

    if (user.registrationStatus === 'approved') {
      // Issue short-lived single-use opaque setupCode (SHA-256 hashed in DB) instead of putting a 1h JWT in the URL
      const setupCode = crypto.randomBytes(32).toString('base64url');
      const setupExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
      await AuthSession.create({
        userId: user._id,
        sessionFamilyId: `oauth_setup:${crypto.randomBytes(8).toString('hex')}`,
        currentTokenHash: `oauth_setup:${hashToken(setupCode)}`,
        previousTokenHash: null,
        rotatedTokenHashes: [],
        absoluteExpiresAt: setupExpiresAt,
        expiresAt: setupExpiresAt,
        lastUsedAt: new Date(),
        userAgentHint: JSON.stringify({
          googleId: user.googleId || googleId,
          picture: picture || user.registrationDetails?.picture || '',
        }).slice(0, 500),
      });
      return res.redirect(
        `${frontendUrl}/login?status=approved&setupCode=${encodeURIComponent(setupCode)}&email=${encodeURIComponent(user.email)}`
      );
    }

    // Portal role authorization check
    if (!isRoleAllowedForPortal(user, requestedPortal)) {
      console.warn(`[SECURITY AUDIT] Google OAuth callback portal access denied: user "${user.username || user.email}" with role "${user.role}" attempted unauthorized access to portal "${requestedPortal}"`);
      return res.redirect(`${frontendUrl}/login?error=${encodeURIComponent('You are not authorized to access this portal.')}`);
    }

    // Reset lockout & defer session/MFA issuance to POST /api/auth/oauth/exchange
    user.failedLoginAttempts = 0;
    user.lockUntil = null;

    const oauthCode = crypto.randomBytes(32).toString('hex');
    const codeExpiresAt = new Date(Date.now() + 2 * 60 * 1000);
    try {
      await Promise.all([
        user.save({ validateBeforeSave: false }),
        AuthSession.create({
          userId: user._id,
          sessionFamilyId: `oauth_code:${crypto.randomBytes(8).toString('hex')}`,
          currentTokenHash: `oauth_code:${hashToken(oauthCode)}`,
          previousTokenHash: null,
          rotatedTokenHashes: [],
          absoluteExpiresAt: codeExpiresAt,
          expiresAt: codeExpiresAt,
          lastUsedAt: new Date(),
          userAgentHint: requestedPortal,
        }),
      ]);
    } catch (saveErr) {
      if (saveErr?.code === 11000) {
        return res.redirect(
          `${frontendUrl}/login?error=${encodeURIComponent('This Google account is already linked to another user.')}&code=GOOGLE_ACCOUNT_MISMATCH`
        );
      }
      throw saveErr;
    }

    const params = new URLSearchParams({
      oauth_code: oauthCode,
      authMethod: 'google',
    });
    if (returnTo) {
      params.append('returnTo', returnTo);
    }

    return res.redirect(`${frontendUrl}/login?${params.toString()}`);
  } catch (error) {
    clearNonceCookie();
    console.error('[Google OAuth] Callback exchange error:', error);
    return res.redirect(`${frontendUrl}/login?error=${encodeURIComponent('Google authentication failed. Please try again.')}`);
  }
};

// @desc    Exchange one-time OAuth code for session tokens
// @route   POST /api/auth/oauth/exchange
// @access  Public
const exchangeOAuthCode = async (req, res) => {
  try {
    const rawCode = req.body?.code || req.body?.oauth_code;
    if (!rawCode || typeof rawCode !== 'string' || !rawCode.trim()) {
      return res.status(400).json({ success: false, message: 'OAuth authorization code is required' });
    }

    const now = new Date();
    const codeRecord = await AuthSession.findOneAndUpdate(
      {
        currentTokenHash: `oauth_code:${hashToken(rawCode.trim())}`,
        revokedAt: null,
        expiresAt: { $gt: now },
      },
      {
        $set: { revokedAt: now, revokedReason: 'OAUTH_CODE_EXCHANGED' },
      },
      { new: true }
    );

    if (!codeRecord) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_OAUTH_CODE',
        message: 'Invalid or expired OAuth exchange code. Please sign in with Google again.',
      });
    }

    const user = await User.findById(codeRecord.userId);
    const requestedPortal = normalizePortal(codeRecord.userAgentHint) || PORTALS.STUDENT;
    const authCheck = await assertUserCanAuthenticate(user, requestedPortal);
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({
        success: false,
        code: authCheck.code,
        ...(authCheck.mustChangePassword ? { mustChangePassword: true } : {}),
        message: authCheck.message,
      });
    }

    // Enforce MFA policy on Google OAuth redirect logins before creating an AuthSession
    const mfaChallenge = await maybeIssueMfaChallenge({
      user,
      requestedPortal,
      req,
      loginMethod: 'google',
    });
    if (mfaChallenge) {
      return res.status(200).json(mfaChallenge);
    }

    const { isUserPrimaryAdmin } = require('./adminManagement.controller');

    const [resolvedOrgFeatures, studentProfile, isPrimary] = await Promise.all([
      resolveUserFeaturesAndOrg(user._id, user.activeOrganizationId),
      user.role === 'student' && user.studentId ? Student.findById(user.studentId).lean() : Promise.resolve(null),
      isUserPrimaryAdmin(user, user.activeOrganizationId),
    ]);

    user.lastLoginAt = new Date();
    user.lastLoginMethod = 'google';

    const [{ accessToken, refreshToken }, policyStatus] = await Promise.all([
      issueLoginSession({ user, req, res }),
      user.role === 'student'
        ? require('../services/hostelPolicy.service')
            .getStudentPolicyStatus(user, studentProfile, { light: true })
            .catch(() => null)
        : Promise.resolve(null),
      Promise.resolve(user.save({ validateBeforeSave: false })).catch(() => {}),
    ]);

    const userPayload = user.toJSON();
    userPayload.isPrimaryAdmin = isPrimary;
    userPayload.is_primary = isPrimary;
    userPayload.mustChangePassword = Boolean(user.mustChangePassword);

    return res.status(200).json({
      success: true,
      portal: requestedPortal,
      accessToken,
      refreshToken,
      mustChangePassword: Boolean(user.mustChangePassword),
      user: userPayload,
      student: studentProfile,
      organization: redactOrganizationForNonAdmin(resolvedOrgFeatures.organization, user),
      features: resolvedOrgFeatures.features,
      policyStatus,
    });
  } catch (error) {
    console.error('[Google OAuth] Code exchange error:', error);
    return res.status(500).json({ success: false, message: 'Failed to exchange OAuth code' });
  }
};

// @desc    Exchange single-use hashed Google setup code for a short-lived setupToken JWT
// @route   POST /api/auth/oauth/setup-exchange
// @access  Public
const exchangeSetupCode = async (req, res) => {
  try {
    const rawCode = req.body?.code || req.body?.setupCode;
    if (!rawCode || typeof rawCode !== 'string' || !rawCode.trim()) {
      return res.status(400).json({ success: false, message: 'Setup exchange code is required' });
    }

    const now = new Date();
    const codeRecord = await AuthSession.findOneAndUpdate(
      {
        currentTokenHash: `oauth_setup:${hashToken(rawCode.trim())}`,
        revokedAt: null,
        expiresAt: { $gt: now },
      },
      {
        $set: { revokedAt: now, revokedReason: 'OAUTH_SETUP_CODE_EXCHANGED' },
      },
      { new: true }
    );

    if (!codeRecord) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_SETUP_CODE',
        message: 'Setup link has expired or already been used. Please sign in with Google again.',
      });
    }

    const user = await User.findById(codeRecord.userId);
    const authCheck = await assertUserCanAuthenticate(user, null);
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({
        success: false,
        code: authCheck.code,
        message: authCheck.message,
      });
    }

    if (user.registrationStatus !== 'approved') {
      return res.status(403).json({
        success: false,
        message: 'This account is not awaiting setup completion.',
      });
    }

    let meta = {};
    try {
      meta = JSON.parse(codeRecord.userAgentHint || '{}') || {};
    } catch {
      meta = {};
    }

    const setupToken = jwt.sign(
      {
        purpose: 'google_setup',
        userId: user._id,
        email: user.email,
        googleId: user.googleId || meta.googleId || null,
        name: user.name,
        picture: meta.picture || user.registrationDetails?.picture || '',
      },
      getJwtSecret(),
      { algorithm: 'HS256', expiresIn: '15m' }
    );

    const suggestedUsername = (user.username || user.email.split('@')[0] || 'resident').replace(/[^a-zA-Z0-9_]/g, '');
    return res.status(200).json({
      success: true,
      status: 'approved',
      canCompleteSetup: true,
      setupToken,
      googleProfile: {
        email: user.email,
        name: user.name,
        phone: user.registrationDetails?.phone || '',
        hostel: user.registrationDetails?.hostel || user.hostels?.[0] || 'Q2',
        picture: meta.picture || user.registrationDetails?.picture || '',
        suggestedUsername,
      },
    });
  } catch (error) {
    console.error('[Google OAuth] Setup code exchange error:', error);
    return res.status(500).json({ success: false, message: 'Failed to exchange setup code' });
  }
};

// @desc    Verify email-OTP MFA challenge for Admin/SuperAdmin login
// @route   POST /api/auth/verify-mfa (and /api/auth/verify-otp)
// @access  Public (Requires signed mfaToken)
const verifyMfa = async (req, res) => {
  try {
    const { mfaToken, otp } = req.body || {};
    if (!mfaToken || !otp) {
      return res.status(400).json({ success: false, message: 'mfaToken and verification OTP are required' });
    }

    let decoded;
    try {
      decoded = jwt.verify(mfaToken, getJwtSecret(), { algorithms: ['HS256'] });
    } catch {
      return res.status(401).json({ success: false, message: 'MFA challenge expired or invalid. Please sign in again.' });
    }

    if (decoded?.purpose !== 'login_mfa' || !decoded.mfaSessionId || !decoded.id) {
      return res.status(401).json({ success: false, message: 'Invalid MFA challenge token' });
    }

    const now = new Date();
    const session = await AuthSession.findOne({
      currentTokenHash: `mfa:${decoded.mfaSessionId}`,
      userId: decoded.id,
      revokedAt: null,
      expiresAt: { $gt: now },
    });

    if (!session) {
      return res.status(401).json({ success: false, message: 'Verification code expired or already used' });
    }

    const attempts = Array.isArray(session.rotatedTokenHashes) ? session.rotatedTokenHashes.length : 0;
    if (attempts >= 5) {
      session.revokedAt = now;
      session.revokedReason = 'MFA_MAX_ATTEMPTS';
      await session.save();
      return res.status(429).json({ success: false, message: 'Too many invalid attempts. Please sign in again.' });
    }

    const submittedHash = crypto
      .createHash('sha256')
      .update(`${decoded.mfaSessionId}:${String(otp).trim()}`)
      .digest('hex');

    const a = Buffer.from(submittedHash, 'hex');
    const b = Buffer.from(session.previousTokenHash || '', 'hex');
    const isMatch = a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);

    if (!isMatch) {
      const nextAttempts = [...(session.rotatedTokenHashes || []), String(Date.now())];
      session.rotatedTokenHashes = nextAttempts;
      if (nextAttempts.length >= 5) {
        session.revokedAt = now;
        session.revokedReason = 'MFA_MAX_ATTEMPTS';
      }
      await session.save();
      const remaining = Math.max(0, 5 - nextAttempts.length);
      return res.status(400).json({
        success: false,
        message: `Invalid verification code. ${remaining} attempt(s) remaining.`,
        attemptsRemaining: remaining,
      });
    }

    const consumed = await AuthSession.findOneAndUpdate(
      { _id: session._id, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: 'MFA_VERIFIED' } },
      { new: true }
    );
    if (!consumed) {
      return res.status(401).json({ success: false, message: 'Verification code already used' });
    }

    const user = await User.findById(decoded.id);
    const requestedPortal = normalizePortal(decoded.portal) || PORTALS.ADMIN;
    const authCheck = await assertUserCanAuthenticate(user, requestedPortal);
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({
        success: false,
        code: authCheck.code,
        ...(authCheck.mustChangePassword ? { mustChangePassword: true } : {}),
        message: authCheck.message,
      });
    }

    user.lastLoginAt = new Date();
    user.lastLoginMethod = decoded.loginMethod === 'google' ? 'google' : 'password';

    const { isUserPrimaryAdmin } = require('./adminManagement.controller');
    const [{ accessToken, refreshToken }, resolvedOrgFeatures, isPrimary] = await Promise.all([
      issueLoginSession({ user, req, res }),
      resolveUserFeaturesAndOrg(user._id, user.activeOrganizationId),
      isUserPrimaryAdmin(user, user.activeOrganizationId),
      Promise.resolve(user.save({ validateBeforeSave: false })).catch(() => {}),
    ]);

    void logAuditAction({
      req,
      action: 'LOGIN_MFA_SUCCESS',
      entityType: 'PORTAL',
      entityId: requestedPortal,
      actor: user,
      newValue: { portal: requestedPortal, role: user.role },
    }).catch(() => {});

    const userPayload = user.toJSON();
    userPayload.isPrimaryAdmin = isPrimary;
    userPayload.is_primary = isPrimary;
    userPayload.mustChangePassword = Boolean(user.mustChangePassword);

    return res.status(200).json({
      success: true,
      portal: requestedPortal,
      accessToken,
      refreshToken,
      mustChangePassword: Boolean(user.mustChangePassword),
      user: userPayload,
      student: null,
      organization: redactOrganizationForNonAdmin(resolvedOrgFeatures.organization, user),
      features: resolvedOrgFeatures.features,
      policyStatus: null,
    });
  } catch (error) {
    console.error('[MFA] Verification error:', error);
    return res.status(500).json({ success: false, message: 'MFA verification failed' });
  }
};

// @desc    Resend email-OTP for an active login MFA challenge (with 60s cooldown)
// @route   POST /api/auth/resend-otp
// @access  Public (Requires active signed login_mfa mfaToken)
const resendOtp = async (req, res) => {
  try {
    const { mfaToken } = req.body || {};
    if (!mfaToken || typeof mfaToken !== 'string') {
      return res.status(400).json({ success: false, message: 'Active MFA token is required' });
    }

    let decoded;
    try {
      decoded = jwt.verify(mfaToken, getJwtSecret(), { algorithms: ['HS256'] });
    } catch {
      return res.status(401).json({
        success: false,
        message: 'MFA challenge expired or invalid. Please sign in again.',
      });
    }

    if (decoded?.purpose !== 'login_mfa' || !decoded.mfaSessionId || !decoded.id) {
      return res.status(401).json({ success: false, message: 'Invalid MFA challenge token' });
    }

    const now = new Date();
    const COOLDOWN_MS = 60 * 1000;
    const existingSession = await AuthSession.findOne({
      currentTokenHash: `mfa:${decoded.mfaSessionId}`,
      userId: decoded.id,
      revokedAt: null,
      expiresAt: { $gt: now },
    });

    if (!existingSession) {
      return res.status(401).json({
        success: false,
        message: 'MFA session expired or already completed. Please sign in again.',
      });
    }

    const user = await User.findById(decoded.id);
    const requestedPortal = normalizePortal(decoded.portal) || PORTALS.ADMIN;
    const authCheck = await assertUserCanAuthenticate(user, requestedPortal);
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({
        success: false,
        code: authCheck.code,
        message: authCheck.message,
      });
    }

    const lastSentMs = existingSession.lastUsedAt ? new Date(existingSession.lastUsedAt).getTime() : 0;
    const elapsedMs = now.getTime() - lastSentMs;
    if (elapsedMs < COOLDOWN_MS) {
      const retryAfterSeconds = Math.ceil((COOLDOWN_MS - elapsedMs) / 1000);
      return res.status(429).json({
        success: false,
        retryAfterSeconds,
        message: `Please wait ${retryAfterSeconds} seconds before requesting a new verification code.`,
      });
    }

    const rawOtp = String(crypto.randomInt(100000, 1000000));
    const otpHash = crypto
      .createHash('sha256')
      .update(`${decoded.mfaSessionId}:${rawOtp}`)
      .digest('hex');
    const newExpiresAt = new Date(now.getTime() + 5 * 60 * 1000);
    const cooldownThreshold = new Date(now.getTime() - COOLDOWN_MS);

    const updatedSession = await AuthSession.findOneAndUpdate(
      {
        _id: existingSession._id,
        revokedAt: null,
        expiresAt: { $gt: now },
        lastUsedAt: { $lte: cooldownThreshold },
      },
      {
        $set: {
          previousTokenHash: otpHash,
          lastUsedAt: now,
          expiresAt: newExpiresAt,
          absoluteExpiresAt: newExpiresAt,
          rotatedTokenHashes: [],
        },
      },
      { new: true }
    );

    if (!updatedSession) {
      return res.status(429).json({
        success: false,
        retryAfterSeconds: 60,
        message: 'A verification code was just dispatched. Please wait before resending.',
      });
    }

    await sendLoginMfaOtpEmail({
      to: user.email,
      name: user.name,
      otp: rawOtp,
      portal: requestedPortal,
      expiresInMinutes: 5,
      correlationId: req.requestId || `mfa-resend-${user._id}-${Date.now()}`,
    });

    const refreshedMfaToken = jwt.sign(
      {
        purpose: 'login_mfa',
        id: user._id,
        portal: requestedPortal,
        mfaSessionId: decoded.mfaSessionId,
        loginMethod: decoded.loginMethod === 'google' ? 'google' : 'password',
      },
      getJwtSecret(),
      { algorithm: 'HS256', expiresIn: '5m' }
    );

    const emailMasked = maskEmail(user.email);
    return res.status(200).json({
      success: true,
      mfaToken: refreshedMfaToken,
      emailMasked,
      destinationMasked: emailMasked,
      cooldownSeconds: 60,
      message: 'A new verification code has been sent to your registered email address.',
    });
  } catch (error) {
    console.error('[MFA] Resend OTP error:', error);
    return res.status(500).json({ success: false, message: 'Failed to resend verification code' });
  }
};

// @desc    End active Super Admin impersonation session
// @route   POST /api/auth/impersonation/exit
// @access  Private
const exitImpersonation = async (req, res) => {
  try {
    const decoded = req._jwtDecoded;
    const sessionId =
      (decoded?.isImpersonating && decoded?.sessionId) ||
      ((req.user?.isSuperAdmin || req.user?.role === 'super_admin') ? req.body?.sessionId : null);

    if (sessionId) {
      await impersonationService.endImpersonationSession(sessionId);
      await logAuditAction({
        req,
        action: 'END_IMPERSONATION',
        entityType: 'ImpersonationSession',
        entityId: String(sessionId),
      }).catch(() => {});
    }

    return res.status(200).json({
      success: true,
      message: 'Impersonation session ended successfully',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Google OAuth login & unified account linking
// @route   POST /api/auth/google
// @access  Public
const googleLogin = async (req, res) => {
  try {
    const { credential } = req.body;
    let payload;
    try {
      payload = await verifyGoogleCredential(credential);
    } catch (verifyError) {
      const statusCode = verifyError.statusCode || 401;
      return res.status(statusCode).json({
        success: false,
        ...(verifyError.code ? { code: verifyError.code } : {}),
        message: verifyError.message || 'Invalid or expired Google token',
      });
    }

    const { sub: googleId, email, picture } = payload;
    const normalizedEmail = email.toLowerCase().trim();

    // 1. Check if user exists by email
    let user = await User.findOne({ email: normalizedEmail });

    if (user) {
      // Enforce account active/suspended/deactivated, activation required, and tenant/hostel status
      const accountCheck = await assertUserCanAuthenticate(user, null);
      if (!accountCheck.ok) {
        return res.status(accountCheck.status).json({
          success: false,
          code: accountCheck.code,
          ...(accountCheck.mustChangePassword ? { mustChangePassword: true } : {}),
          message: accountCheck.message,
        });
      }

      // Safe googleId binding: reject 409 on sub mismatch; only bind unlinked email when email_verified === true
      const bindCheck = assertAndBindGoogleAccount({ user, googleId, payload, req });
      if (!bindCheck.ok) {
        return res.status(bindCheck.status).json({
          success: false,
          code: bindCheck.code,
          message: bindCheck.message,
        });
      }

      // Check registration approval status
      if (user.registrationStatus === 'pending_approval') {
        return res.status(200).json({
          success: false,
          status: 'pending_approval',
          message: 'Your registration request is pending admin approval. You will be able to complete setup once verified by the hostel administration.',
          user: {
            name: user.name,
            email: user.email,
            hostel: user.registrationDetails?.hostel || user.hostels?.[0] || 'Q2',
            phone: user.registrationDetails?.phone || '',
            submittedAt: user.registrationDetails?.submittedAt || user.createdAt,
          },
        });
      }

      if (user.registrationStatus === 'rejected') {
        return res.status(403).json({
          success: false,
          status: 'rejected',
          message: `Your registration request was not approved: ${user.registrationDetails?.rejectionReason || 'Please contact hostel administration.'}`,
        });
      }

      if (user.registrationStatus === 'approved') {
        // User was approved by admin! Return short-lived setupToken in POST JSON response body (never URL)
        const setupToken = jwt.sign(
          {
            purpose: 'google_setup',
            userId: user._id,
            email: user.email,
            googleId: user.googleId || googleId,
            name: user.name,
            picture: picture || user.registrationDetails?.picture || '',
          },
          getJwtSecret(),
          { algorithm: 'HS256', expiresIn: '15m' }
        );

        const suggestedUsername = (user.username || user.email.split('@')[0] || 'resident').replace(/[^a-zA-Z0-9_]/g, '');

        return res.status(200).json({
          success: true,
          status: 'approved',
          canCompleteSetup: true,
          setupToken,
          googleProfile: {
            email: user.email,
            name: user.name,
            phone: user.registrationDetails?.phone || '',
            hostel: user.registrationDetails?.hostel || user.hostels?.[0] || 'Q2',
            picture: picture || user.registrationDetails?.picture || '',
            suggestedUsername,
          },
        });
      }

      // Authorize: check portal access for Google authentication
      const requestedPortal = normalizePortal(req.body.portal) || PORTALS.STUDENT;
      if (!isRoleAllowedForPortal(user, requestedPortal)) {
        console.warn(`[SECURITY AUDIT] Google login portal access denied: user "${user.username || user.email}" with role "${user.role}" attempted unauthorized access to portal "${requestedPortal}"`);
        await logAuditAction({
          req,
          action: 'PORTAL_ACCESS_DENIED_GOOGLE',
          entityType: 'PORTAL',
          entityId: requestedPortal,
          actor: user,
          newValue: { requestedPortal, actualRole: user.role, email: user.email },
        });

        return res.status(403).json({
          success: false,
          code: 'PORTAL_ACCESS_DENIED',
          message: 'You are not authorized to access this portal.',
        });
      }

      // Reset lockout counters now that Google identity is verified
      user.failedLoginAttempts = 0;
      user.lockUntil = null;

      // Enforce PlatformSetting enforce_mfa BEFORE creating a login AuthSession
      const mfaChallenge = await maybeIssueMfaChallenge({
        user,
        requestedPortal,
        req,
        loginMethod: 'google',
      });
      if (mfaChallenge) {
        if (bindCheck.linkedNow) {
          try {
            await user.save({ validateBeforeSave: false });
          } catch (saveErr) {
            if (saveErr?.code === 11000) {
              return res.status(409).json({
                success: false,
                code: 'GOOGLE_ACCOUNT_MISMATCH',
                message: 'This Google account is already linked to another user.',
              });
            }
          }
        }
        return res.status(200).json(mfaChallenge);
      }

      // Track last login non-blockingly
      user.lastLoginAt = new Date();
      user.lastLoginMethod = 'google';

      const { isUserPrimaryAdmin } = require('./adminManagement.controller');
      const [{ accessToken, refreshToken }, resolvedOrgFeatures, studentProfile, isPrimary] = await Promise.all([
        issueLoginSession({ user, req, res }),
        resolveUserFeaturesAndOrg(user._id, user.activeOrganizationId),
        user.role === 'student' && user.studentId ? Student.findById(user.studentId).lean() : Promise.resolve(null),
        isUserPrimaryAdmin(user, user.activeOrganizationId),
        Promise.resolve(user.save({ validateBeforeSave: false })).catch((saveErr) => {
          if (saveErr?.code === 11000) {
            console.warn('[SECURITY AUDIT] Duplicate googleId race suppressed on save');
          }
        }),
      ]);

      let policyStatus = null;
      if (user.role === 'student') {
        try {
          const { getStudentPolicyStatus } = require('../services/hostelPolicy.service');
          policyStatus = await getStudentPolicyStatus(user, studentProfile, { light: true });
        } catch {}
      }

      const userPayload = user.toJSON();
      userPayload.isPrimaryAdmin = isPrimary;
      userPayload.is_primary = isPrimary;
      userPayload.mustChangePassword = Boolean(user.mustChangePassword);

      return res.status(200).json({
        success: true,
        status: 'active',
        requiresProfileSetup: false,
        accessToken,
        refreshToken,
        user: userPayload,
        student: studentProfile,
        organization: redactOrganizationForNonAdmin(resolvedOrgFeatures.organization, user),
        features: resolvedOrgFeatures.features,
        policyStatus,
      });
    }

    // 2. User does NOT exist in DB -> Public self-registration disabled (Admin enrollment required)
    return res.status(403).json({
      success: false,
      code: 'SELF_REGISTRATION_DISABLED',
      message: 'Public student self-registration is disabled. Please visit the hostel office for front desk enrollment. Once registered by admin, you can log in.',
    });
  } catch (error) {
    console.error('Google Auth error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Google authentication failed' });
  }
};

// @desc    Submit new resident registration request via Google Auth (Pending Admin Approval - Deprecated)
// @route   POST /api/auth/request-google-registration
// @access  Public
const requestGoogleRegistration = async (req, res) => {
  return res.status(403).json({
    success: false,
    code: 'SELF_REGISTRATION_DISABLED',
    message: 'Public student self-registration is disabled. Student enrollment is supervised directly by hostel administrators at the front desk.',
  });
};

// @desc    Complete Google OAuth Step 2 (Choose username, password) after Admin approval
// @route   POST /api/auth/complete-google-setup
// @access  Public
const completeGoogleSetup = async (req, res) => {
  try {
    const { setupToken, username, password } = req.body;
    if (!setupToken) {
      return res.status(400).json({ success: false, message: 'Setup token is required' });
    }
    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Username and password are required' });
    }
    if (password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters long' });
    }

    // Verify setupToken (strict purpose check + explicit HS256 algorithm)
    let decoded;
    try {
      decoded = jwt.verify(setupToken, getJwtSecret(), { algorithms: ['HS256'] });
      if (!decoded || decoded.purpose !== 'google_setup') {
        throw new Error('Invalid token purpose');
      }
    } catch (err) {
      return res.status(401).json({ success: false, message: 'Setup session expired. Please sign in with Google again.' });
    }

    const { userId, email, googleId, picture } = decoded;
    const normalizedEmail = String(email || '').toLowerCase().trim();
    const normalizedUsername = String(username || '').trim();
    const lowerUsername = normalizedUsername.toLowerCase();

    // Check username uniqueness case-insensitively via usernameLower
    const existingUserWithUsername = await User.findOne({
      $or: [
        { usernameLower: lowerUsername },
        { username: normalizedUsername },
      ],
    });
    if (existingUserWithUsername && existingUserWithUsername.email !== normalizedEmail) {
      return res.status(409).json({ success: false, message: 'This username is already taken. Please choose another.' });
    }

    // Find the approved user
    let user = await User.findOne({
      $or: [
        { _id: userId },
        { email: normalizedEmail },
      ],
    });

    if (!user) {
      return res.status(404).json({ success: false, message: 'Resident application not found. Please contact administration.' });
    }

    const accountCheck = await assertUserCanAuthenticate(user, null);
    if (!accountCheck.ok) {
      return res.status(accountCheck.status).json({
        success: false,
        code: accountCheck.code,
        message: accountCheck.message,
      });
    }

    if (user.googleId && googleId && String(user.googleId) !== String(googleId)) {
      return res.status(409).json({
        success: false,
        code: 'GOOGLE_ACCOUNT_MISMATCH',
        message: 'This account is already linked to a different Google account.',
      });
    }

    if (user.registrationStatus !== 'approved' && user.registrationStatus !== 'active') {
      return res.status(403).json({ success: false, message: 'This account has not been approved by administration yet.' });
    }

    // Update user credentials & status
    user.username = normalizedUsername;
    user.usernameLower = lowerUsername;
    user.password = password; // pre-save will hash
    user.authProvider = 'both';
    user.registrationStatus = 'active';
    user.lastLoginAt = new Date();
    user.lastLoginMethod = 'google';
    if (googleId && !user.googleId) user.googleId = googleId;

    const hostel = user.registrationDetails?.hostel || user.hostels?.[0] || 'Q2';
    const phone = user.registrationDetails?.phone || '';
    const userOrgId = user.activeOrganizationId || null;

    // Create or update Student profile strictly scoped to user's organization
    let student = user.studentId
      ? await Student.findOne({
          _id: user.studentId,
          ...(userOrgId ? { organizationId: userOrgId } : {}),
        })
      : null;
    if (!student && userOrgId) {
      student = await Student.findOne({ email: normalizedEmail, organizationId: userOrgId });
    }
    if (!student) {
      student = await Student.findOne({ userId: user._id });
    }

    if (student) {
      student.userId = user._id;
      student.username = normalizedUsername;
      if (phone) student.phone = phone;
      if (hostel) student.hostel = hostel;
      if (userOrgId && !student.organizationId) student.organizationId = userOrgId;
      await student.save();
      user.studentId = student._id;
    } else {
      student = await Student.create({
        userId: user._id,
        organizationId: userOrgId,
        hostelId: user.activeHostelId || null,
        name: user.name,
        username: normalizedUsername,
        email: normalizedEmail,
        phone,
        hostel,
        profilePhoto: picture || user.registrationDetails?.picture || '',
        fees: 0,
      });
      user.studentId = student._id;
    }

    await user.save();

    // Notify Admins strictly scoped to the resident's organization
    try {
      const Notification = require('../models/Notification');
      const adminFilter = userOrgId
        ? {
            isActive: true,
            $or: [
              { role: 'admin', activeOrganizationId: userOrgId },
              { role: 'super_admin' },
            ],
          }
        : { role: 'super_admin', isActive: true };
      const admins = await User.find(adminFilter).select('_id').lean();
      const notifications = admins.map((admin) => ({
        userId: admin._id,
        organizationId: userOrgId,
        hostel,
        title: 'Resident Registration Completed',
        message: `Resident ${user.name} (${user.email}) has completed account setup with username "${user.username}". Resident profile is now active.`,
        type: 'success',
      }));
      if (notifications.length > 0) {
        await Notification.insertMany(notifications, { ordered: false });
      }
    } catch (notifErr) {
      console.error('Error notifying admin of resident setup completion:', notifErr);
    }

    const [{ accessToken, refreshToken }, resolvedOrgFeatures] = await Promise.all([
      issueLoginSession({ user, req, res }),
      resolveUserFeaturesAndOrg(user._id),
    ]);

    let policyStatus = null;
    if (user.role === 'student') {
      try {
        const { getStudentPolicyStatus } = require('../services/hostelPolicy.service');
        policyStatus = await getStudentPolicyStatus(user, student, { light: true });
      } catch {}
    }

    return res.status(201).json({
      success: true,
      message: 'Account configured and profile linked successfully!',
      accessToken,
      refreshToken,
      user: user.toJSON(),
      student,
      organization: redactOrganizationForNonAdmin(resolvedOrgFeatures.organization, user),
      features: resolvedOrgFeatures.features,
      policyStatus,
    });
  } catch (error) {
    console.error('Complete Google Setup error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Setup completion failed' });
  }
};

// @desc    Student self-registration
// @route   POST /api/auth/register
// @access  Public (Deprecated - Supervised Admin Registration Enforced)
const registerStudent = async (req, res) => {
  return res.status(403).json({
    success: false,
    message: 'Public self-registration is disabled. Student enrollment is supervised directly by hostel administrators at the front desk.',
  });
};



// @desc    Register admin (first-time bootstrap setup or authenticated admin staff creation)
// @route   POST /api/auth/register-admin
// @access  Public with mandatory secret OR Authenticated Admin/SuperAdmin
const registerAdmin = async (req, res) => {
  try {
    const { name, username, email, password, adminSecret, hostels } = req.body;

    // Determine caller authorization:
    // 1. Authenticated Super Admin (via Bearer token) — regular tenant admins are strictly rejected
    // 2. Caller providing valid constant-time ADMIN_REGISTRATION_SECRET
    let isAuthorizedCaller = false;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      try {
        const token = req.headers.authorization.split(' ')[1];
        const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
        const caller = await User.findById(decoded.id).select('role isSuperAdmin isActive status tokenVersion');
        if (
          caller &&
          caller.isActive !== false &&
          caller.status !== 'SUSPENDED' &&
          caller.status !== 'DEACTIVATED' &&
          (decoded.tv ?? 0) === (caller.tokenVersion ?? 0) &&
          (caller.role === 'super_admin' || caller.isSuperAdmin === true)
        ) {
          isAuthorizedCaller = true;
        }
      } catch (authErr) {
        // Token invalid or expired: fall through to secret verification
      }
    }

    if (!isAuthorizedCaller) {
      const serverAdminSecret = process.env.ADMIN_REGISTRATION_SECRET;

      // Fail closed: If server has no secret configured, public bootstrap registration is disabled
      if (!serverAdminSecret || !serverAdminSecret.trim()) {
        return res.status(503).json({
          success: false,
          message: 'Public administrator registration is disabled.',
        });
      }

      // Mandatory constant-time adminSecret validation
      const submittedSecret = typeof adminSecret === 'string' ? adminSecret.trim() : '';
      const expectedSecret = serverAdminSecret.trim();
      const submittedDigest = crypto.createHash('sha256').update(submittedSecret, 'utf8').digest();
      const expectedDigest = crypto.createHash('sha256').update(expectedSecret, 'utf8').digest();
      if (!submittedSecret || !crypto.timingSafeEqual(submittedDigest, expectedDigest)) {
        return res.status(403).json({
          success: false,
          message: 'Only Super Admins or callers with a valid administrator registration secret may register an administrator.',
        });
      }
    }

    if (!name || !username || !email || !password) {
      return res.status(400).json({ success: false, message: 'Name, username, email, and password are required' });
    }

    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters long' });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const trimmedUsername = String(username).trim();
    const lowerUsername = trimmedUsername.toLowerCase();

    const existing = await User.findOne({
      $or: [
        { email: normalizedEmail },
        { usernameLower: lowerUsername },
        { username: trimmedUsername },
      ],
    });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Email or username already registered' });
    }

    const user = await User.create({
      name: String(name).trim(),
      username: trimmedUsername,
      usernameLower: lowerUsername,
      email: normalizedEmail,
      password,
      role: 'admin',
      hostels: hostels || ['Q2', 'Q2.0', 'Q2.1'] // default to all if not provided
    });
    const { accessToken, refreshToken } = await issueLoginSession({ user, req, res });

    return res.status(201).json({
      success: true,
      accessToken,
      refreshToken,
      user: user.toJSON(),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Refresh access token (one-time rotation, 7-day absolute session cap, reuse detection)
// @route   POST /api/auth/refresh
// @access  Public (Cookie or Refresh Token)
const refreshToken = async (req, res) => {
  try {
    const rawToken = extractRefreshTokenFromRequest(req);
    const { user, accessToken, refreshToken: newRefreshToken } = await rotateRefreshSession({
      rawToken,
      req,
      res,
    });

    let policyStatus = null;
    if (user.role === 'student') {
      try {
        const { getStudentPolicyStatus } = require('../services/hostelPolicy.service');
        policyStatus = await getStudentPolicyStatus(user, null, { light: true });
      } catch {}
    }

    return res.status(200).json({
      success: true,
      accessToken,
      refreshToken: newRefreshToken,
      policyStatus,
    });
  } catch (error) {
    return res.status(error.statusCode || 401).json({
      success: false,
      code: error.code,
      message: error.message || 'Invalid or expired refresh token',
    });
  }
};

// @desc    Logout & revoke server-side session
// @route   POST /api/auth/logout
// @access  Public/Private (Works cleanly even if 15m accessToken has expired)
const logout = async (req, res) => {
  try {
    const rawToken = extractRefreshTokenFromRequest(req);
    let userId = req.user?._id || null;

    if (!userId && req.headers.authorization?.startsWith('Bearer ')) {
      try {
        const decoded = jwt.verify(req.headers.authorization.split(' ')[1], getJwtSecret(), {
          algorithms: ['HS256'],
          ignoreExpiration: true,
        });
        userId = decoded?.id || null;
      } catch {}
    }
    if (!userId && rawToken) {
      try {
        const decoded = jwt.verify(rawToken, getJwtRefreshSecret(), {
          algorithms: ['HS256'],
          ignoreExpiration: true,
        });
        userId = decoded?.id || null;
      } catch {}
    }

    await revokeSessionByToken({ rawToken, userId, req, res, reason: 'LOGOUT' });
    return res.status(200).json({ success: true, message: 'Logged out successfully' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get active sessions for authenticated user
// @route   GET /api/auth/sessions
// @access  Private
const getActiveSessions = async (req, res) => {
  try {
    const sessions = await listUserActiveSessions(req.user._id);
    return res.status(200).json({ success: true, data: sessions });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Revoke a specific session for authenticated user
// @route   DELETE /api/auth/sessions/:sessionId
// @access  Private
const revokeActiveSession = async (req, res) => {
  try {
    const revoked = await revokeSpecificUserSession(req.user._id, req.params.sessionId, req);
    if (!revoked) {
      return res.status(404).json({ success: false, message: 'Active session not found' });
    }
    return res.status(200).json({ success: true, message: 'Session revoked successfully' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get current logged-in user
// @route   GET /api/auth/me
// @access  Private
const getMe = async (req, res) => {
  try {
    const Organization = require('../models/Organization');
    const Hostel = require('../models/Hostel');
    const { isUserPrimaryAdmin } = require('./adminManagement.controller');

    const checkHostel =
      req.user.role !== 'super_admin' && !req.user.isSuperAdmin && req.user.role !== 'admin' && req.user.activeHostelId
        ? Hostel.findById(req.user.activeHostelId).select('status').lean()
        : Promise.resolve(null);

    const checkOrg =
      req.user.role !== 'super_admin' && !req.user.isSuperAdmin && req.user.activeOrganizationId
        ? Organization.findById(req.user.activeOrganizationId).select('status').lean()
        : Promise.resolve(null);

    const [orgDoc, hostelDoc, studentProfile, resolvedOrgFeatures, isPrimary] = await Promise.all([
      checkOrg,
      checkHostel,
      req.user.role === 'student' && req.user.studentId ? Student.findById(req.user.studentId).lean() : Promise.resolve(null),
      resolveUserFeaturesAndOrg(req.user._id, req.user.activeOrganizationId),
      isUserPrimaryAdmin(req.user, req.user.activeOrganizationId),
    ]);

    if (orgDoc && orgDoc.status === 'SUSPENDED') {
      return res.status(403).json({
        success: false,
        code: 'TENANT_SUSPENDED',
        message: 'This organization account has been suspended.',
      });
    }

    if (hostelDoc && ['SUSPENDED', 'INACTIVE', 'ARCHIVED'].includes(hostelDoc.status)) {
      return res.status(403).json({
        success: false,
        code: 'HOSTEL_SUSPENDED',
        message: 'This hostel property has been suspended.',
      });
    }

    const userPayload = req.user.toJSON ? req.user.toJSON() : req.user.toObject ? req.user.toObject() : { ...req.user };
    userPayload.isPrimaryAdmin = isPrimary;
    userPayload.is_primary = isPrimary;

    let policyStatus = null;
    if (req.user.role === 'student') {
      try {
        const { getStudentPolicyStatus } = require('../services/hostelPolicy.service');
        policyStatus = await getStudentPolicyStatus(req.user, studentProfile, { light: true });
      } catch {}
    }

    const { redactOrganizationForNonAdmin } = require('../utils/wardenRedaction');
    return res.status(200).json({
      success: true,
      user: userPayload,
      student: studentProfile,
      organization: redactOrganizationForNonAdmin(resolvedOrgFeatures.organization, req.user),
      features: resolvedOrgFeatures.features,
      policyStatus,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Check if any admin exists in the database
// @route   GET /api/auth/admin-exists
// @access  Public
const checkAdminExists = async (req, res) => {
  try {
    const adminCount = await User.countDocuments({ role: 'admin' });
    return res.status(200).json({ success: true, exists: adminCount > 0 });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get all admins (Tenant scoped & Primary status resolved)
// @route   GET /api/auth/admins
// @access  Private (Admin only)
const getAdmins = async (req, res) => {
  const { getAdmins: getTenantAdmins } = require('./adminManagement.controller');
  return getTenantAdmins(req, res);
};

// @desc    Delete/Deactivate an admin (Requires Primary Admin OTP)
// @route   DELETE /api/auth/admins/:id
// @access  Private (Primary Admin only)
const deleteAdmin = async (req, res) => {
  const otp = req.headers['x-admin-otp'] || req.body?.otp;
  if (!otp) {
    return res.status(403).json({
      success: false,
      code: 'OTP_VERIFICATION_REQUIRED',
      message: 'Email OTP verification of the Primary Admin is required to delete or deactivate an administrator account.',
    });
  }

  const { verifyDeleteAdmin } = require('./adminManagement.controller');
  req.body = { ...req.body, otp, targetAdminId: req.params.id };
  return verifyDeleteAdmin(req, res);
};

// @desc    Request password reset email
// @route   POST /api/auth/password/forgot (or /api/auth/request-reset)
// @access  Public
const requestPasswordReset = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, message: 'Email or User ID is required' });

    const trimmedKey = String(email).trim();
    const searchKey = trimmedKey.toLowerCase();
    // Generic public response to prevent account enumeration
    const genericResponse = 'If an account matches that email address, password-reset instructions will be sent.';

    // Exact indexed lookup on email / usernameLower / username (prevents COLLSCAN & ReDoS)
    let user = await User.findOne({
      $or: [
        { email: searchKey },
        { usernameLower: searchKey },
        { username: trimmedKey },
      ],
    });

    let studentDoc = null;
    if (!user) {
      const Student = require('../models/Student');
      studentDoc = await Student.findOne({
        $or: [
          { studentCode: trimmedKey.toUpperCase() },
          { studentCode: trimmedKey },
          { email: searchKey },
          { username: searchKey },
          { username: trimmedKey },
        ],
      });
      if (studentDoc && studentDoc.userId) {
        user = await User.findById(studentDoc.userId);
      }
    } else if (user.role === 'student') {
      const Student = require('../models/Student');
      studentDoc = await Student.findOne({ userId: user._id });
    }

    // Generic success response if no matching user found
    if (!user) {
      return res.status(200).json({ success: true, message: genericResponse });
    }

    // Resolve most reliable, routable recipient email
    let recipientEmail = user.email ? user.email.toLowerCase().trim() : null;
    if (studentDoc && studentDoc.email) {
      const studentEmail = studentDoc.email.toLowerCase().trim();
      if (!recipientEmail || !isRoutableEmail(recipientEmail) || recipientEmail.endsWith('.local') || recipientEmail.endsWith('@q2connect.com')) {
        recipientEmail = studentEmail;
      }
    }

    if (!recipientEmail || !isRoutableEmail(recipientEmail)) {
      console.warn(`[auth.controller] Password reset requested for unroutable or missing email for user ${user._id}`);
      return res.status(200).json({ success: true, message: genericResponse });
    }

    // Never generate reset tokens for suspended or deactivated accounts
    if (user.status === 'SUSPENDED' || user.status === 'DEACTIVATED' || user.isActive === false) {
      console.warn(`[auth.controller] Password reset requested for inactive/suspended account: ${user._id}`);
      return res.status(200).json({ success: true, message: genericResponse });
    }

    // Generate cryptographically secure random token
    const resetToken = crypto.randomBytes(32).toString('hex');
    
    // Hash it and save to DB atomically with 2 hours expiry (no risk of email unique index collision)
    const hashedResetToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    const resetExpires = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 hours

    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          resetPasswordToken: hashedResetToken,
          resetPasswordExpires: resetExpires,
        },
        $push: {
          activeResetTokens: {
            $each: [{ token: hashedResetToken, expires: resetExpires }],
            $slice: -10, // Retain up to 10 active recent tokens so recent emails remain valid
          },
        },
      }
    );

    // Create reset URL using explicit trusted frontend URL
    const frontendUrl = getTrustedFrontendUrl(req);
    const resetLink = `${frontendUrl}/reset-password?token=${resetToken}`;
    const correlationId = req.requestId || `pwd-reset-${user._id}-${Date.now()}`;

    // Dispatch Password Reset Email
    // Direct SMTP with bounded wait ensures fast HTTP response to prevent frontend timeouts,
    // while guaranteeing asynchronous completion in the background.
    const emailDispatchPromise = (async () => {
      try {
        await sendPasswordResetEmail({
          to: recipientEmail,
          name: user.name || studentDoc?.name || null,
          resetLink,
          correlationId,
        });
        console.log(`[auth.controller] Password reset email dispatched directly via SMTP for user ${user._id} to ${recipientEmail}`);
      } catch (directErr) {
        console.warn(`[auth.controller] Direct reset email dispatch failed (${directErr.message}). Falling back to queue...`);
        try {
          const { addEmailJob } = require('../queues/queueManager');
          await addEmailJob(
            'PASSWORD_RESET',
            { to: recipientEmail, resetLink, correlationId },
            { jobId: `pwd-reset-${user._id}-${Date.now()}` }
          );
        } catch (queueErr) {
          console.error(`[auth.controller] Both direct SMTP and queue fallback failed for user ${user._id}: ${queueErr.message}`);
        }
      }
    })();

    // Wait up to 5 seconds for direct delivery, while guaranteeing fast response
    await Promise.race([
      emailDispatchPromise,
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);

    return res.status(200).json({ success: true, message: genericResponse });
  } catch (error) {
    console.error('requestPasswordReset error:', error);
    return res.status(500).json({ success: false, message: 'An internal error occurred. Please try again.' });
  }
};

// @desc    Reset password using token (or activate account using single-use activation token)
// @route   POST /api/auth/password/reset (or /api/auth/reset-password)
// @desc    Verify reset or account activation token before displaying password form
// @route   GET /api/auth/password/verify
// @access  Public
const verifyPasswordToken = async (req, res) => {
  try {
    const rawToken = req.query?.token;
    if (!rawToken || typeof rawToken !== 'string') {
      return res.status(400).json({
        success: false,
        valid: false,
        message: 'Missing verification token.',
      });
    }

    let cleanToken = String(rawToken).trim();
    try {
      cleanToken = decodeURIComponent(cleanToken).trim();
    } catch (e) {
      // Ignore decode error
    }
    cleanToken = cleanToken.replace(/[.,;/>\s]+$/, '');
    const hashedToken = crypto.createHash('sha256').update(cleanToken).digest('hex');

    const user = await User.findOne({
      $or: [
        { resetPasswordToken: hashedToken },
        { resetPasswordToken: cleanToken },
        { activationToken: hashedToken },
        { activationToken: cleanToken },
        { 'activeResetTokens.token': hashedToken },
        { 'activeResetTokens.token': cleanToken },
      ],
    }).select('name username email role status resetPasswordToken resetPasswordExpires activationToken activationExpires activeResetTokens');

    if (!user) {
      return res.status(400).json({
        success: false,
        valid: false,
        message: 'Invalid or already used link. If you have already set your password, please sign in.',
      });
    }

    if (user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      return res.status(403).json({
        success: false,
        valid: false,
        message: 'This account is currently suspended or deactivated.',
      });
    }

    const GRACE_BUFFER_MS = 15 * 60 * 1000;
    const nowWithGrace = new Date(Date.now() - GRACE_BUFFER_MS);

    let tokenExpiry = null;
    let isActivation = false;

    if (user.resetPasswordToken === hashedToken || user.resetPasswordToken === cleanToken) {
      tokenExpiry = user.resetPasswordExpires;
    } else if (user.activationToken === hashedToken || user.activationToken === cleanToken) {
      tokenExpiry = user.activationExpires;
      isActivation = true;
    } else if (Array.isArray(user.activeResetTokens)) {
      const match = user.activeResetTokens.find(
        (t) => t.token === hashedToken || t.token === cleanToken
      );
      if (match) tokenExpiry = match.expires;
    }

    const parsedExpiry = tokenExpiry ? new Date(tokenExpiry) : null;
    const isExpired = !parsedExpiry || Number.isNaN(parsedExpiry.getTime()) || parsedExpiry < nowWithGrace;
    if (isExpired) {
      return res.status(400).json({
        success: false,
        valid: false,
        expired: true,
        isActivation,
        message: isActivation
          ? 'This activation invitation link has expired. Please contact your Super Admin or Hostel Administrator to resend a fresh invitation.'
          : 'This password reset link has expired. Please request a fresh reset link.',
      });
    }

    const emailStr = String(user.email || '');
    const [localPart, domainPart] = emailStr.split('@');
    const emailMasked = domainPart
      ? `${(localPart || '').slice(0, 2)}***@${domainPart}`
      : '';

    return res.status(200).json({
      success: true,
      valid: true,
      expired: false,
      isActivation,
      role: user.role,
      username: user.username || null,
      name: user.name || null,
      emailMasked,
    });
  } catch (error) {
    console.error('verifyPasswordToken error:', error);
    return res.status(500).json({ success: false, valid: false, message: 'Failed to verify link.' });
  }
};

// @access  Public
const resetPassword = async (req, res) => {
  try {
    const { token, confirmPassword } = req.body;
    const effectivePassword = req.body.newPassword || req.body.password;

    if (!token || !effectivePassword) {
      return res.status(400).json({ success: false, message: 'Token and new password are required' });
    }

    if (confirmPassword && effectivePassword !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'Passwords do not match' });
    }

    if (typeof effectivePassword !== 'string' || effectivePassword.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters long' });
    }

    let cleanToken = String(token).trim();
    try {
      cleanToken = decodeURIComponent(cleanToken).trim();
    } catch (e) {
      // Ignore decode error
    }
    // Strip trailing punctuation often appended by email clients (., ;, /, >, whitespace)
    cleanToken = cleanToken.replace(/[.,;/>\s]+$/, '');
    const hashedToken = crypto.createHash('sha256').update(cleanToken).digest('hex');

    // 1. Identify user by token across active, current, or activation tokens (without strict expiry check first)
    const user = await User.findOne({
      $or: [
        { resetPasswordToken: hashedToken },
        { resetPasswordToken: cleanToken },
        { activationToken: hashedToken },
        { activationToken: cleanToken },
        { 'activeResetTokens.token': hashedToken },
        { 'activeResetTokens.token': cleanToken },
      ],
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or already used password reset link. If you have already reset your password, please sign in. Otherwise, please request a fresh reset link.',
      });
    }

    const now = new Date();
    // 15-minute grace tolerance for clock skew and form completion
    const GRACE_BUFFER_MS = 15 * 60 * 1000;
    const nowWithGrace = new Date(now.getTime() - GRACE_BUFFER_MS);

    // Determine specific expiry for the matched token (null/missing expiry => expired)
    let tokenExpiry = null;
    let isActivation = false;

    if (user.resetPasswordToken === hashedToken || user.resetPasswordToken === cleanToken) {
      tokenExpiry = user.resetPasswordExpires;
    } else if (user.activationToken === hashedToken || user.activationToken === cleanToken) {
      tokenExpiry = user.activationExpires;
      isActivation = true;
    } else if (Array.isArray(user.activeResetTokens)) {
      const match = user.activeResetTokens.find(
        (t) => t.token === hashedToken || t.token === cleanToken
      );
      if (match) {
        tokenExpiry = match.expires;
      }
    }

    const parsedExpiry = tokenExpiry ? new Date(tokenExpiry) : null;
    const isExpired = !parsedExpiry || Number.isNaN(parsedExpiry.getTime()) || parsedExpiry < nowWithGrace;

    if (user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      return res.status(403).json({
        success: false,
        message: 'This account is currently suspended or deactivated.',
      });
    }

    if (isExpired) {
      if (isActivation) {
        return res.status(400).json({
          success: false,
          expired: true,
          isActivation: true,
          message: 'This activation invitation link has expired. Please contact your Super Admin or Hostel Administrator to resend a fresh invitation.',
        });
      }

      // Auto-dispatch a brand-new reset email for self-service password resets
      try {
        const freshResetToken = crypto.randomBytes(32).toString('hex');
        const freshHashedToken = crypto.createHash('sha256').update(freshResetToken).digest('hex');
        const freshExpires = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 hours

        await User.updateOne(
          { _id: user._id },
          {
            $set: {
              resetPasswordToken: freshHashedToken,
              resetPasswordExpires: freshExpires,
            },
            $push: {
              activeResetTokens: {
                $each: [{ token: freshHashedToken, expires: freshExpires }],
                $slice: -10,
              },
            },
          }
        );

        const frontendUrl = getTrustedFrontendUrl(req);
        const resetLink = `${frontendUrl}/reset-password?token=${freshResetToken}`;

        sendPasswordResetEmail({
          to: user.email,
          name: user.name,
          resetLink,
          correlationId: `auto-refresh-${user._id}-${Date.now()}`,
        }).catch((err) => console.error('[auth.controller] Auto-refresh reset email failed:', err.message));
      } catch (autoErr) {
        console.error('[auth.controller] Failed to auto-dispatch fresh token on expiry:', autoErr.message);
      }

      return res.status(400).json({
        success: false,
        expired: true,
        message: 'This reset link has expired. We have automatically sent a brand-new reset link to your email. Please check your inbox for the latest email.',
      });
    }

    // Set new password (the pre-save hook handles the hashing)
    user.password = effectivePassword;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    user.activationToken = undefined;
    user.activationExpires = undefined;
    user.activeResetTokens = [];
    user.mustChangePassword = false;
    user.isEmailVerified = true;

    // Do NOT automatically reactivate suspended or deactivated accounts
    if (user.status !== 'SUSPENDED' && user.status !== 'DEACTIVATED') {
      user.status = 'ACTIVE';
      user.isActive = true;
    }
    
    user.refreshTokens = [];
    await user.save();

    // Invalidate all active AuthSessions and bump tokenVersion on password reset
    await revokeAllUserSessions(user._id, 'PASSWORD_RESET');

    if (user.role === 'student') {
      const Student = require('../models/Student');
      await Student.updateOne(
        { userId: user._id },
        { $set: { status: 'ACTIVE', isActive: true } }
      ).catch(() => {});
    }

    // Log security audit event
    try {
      await logAuditAction({
        req,
        action: 'PASSWORD_RESET_SUCCESS',
        entityType: 'User',
        entityId: user._id,
        details: { email: user.email, role: user.role },
      });
    } catch (auditErr) {
      // Non-fatal
    }

    const portalRole = ['admin', 'warden', 'staff', 'accountant'].includes(user.role)
      ? 'admin'
      : user.role === 'super_admin'
      ? 'super_admin'
      : 'student';

    return res.status(200).json({ 
      success: true, 
      message: isActivation ? 'Account activated and password set successfully' : 'Password updated successfully',
      data: {
        role: user.role,
        portalRole,
      },
    });
  } catch (error) {
    console.error('resetPassword error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  login, adminLogin, superAdminLogin, verifyMfa, resendOtp, exitImpersonation, registerAdmin, refreshToken, logout, getMe,
  getActiveSessions, revokeActiveSession,
  checkAdminExists, getAdmins, deleteAdmin, requestPasswordReset, verifyPasswordToken, resetPassword,
  googleLogin, initiateGoogleOAuth, handleGoogleOAuthCallback, exchangeOAuthCode, exchangeSetupCode, registerStudent, completeGoogleSetup, requestGoogleRegistration,
  sanitizeReturnTo, getGoogleCallbackUrl, signOAuthState, verifyOAuthState,
  assertUserCanAuthenticate, maybeIssueMfaChallenge
};

