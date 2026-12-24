const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Student = require('../models/Student');
const { getStudentPolicyStatus } = require('../services/hostelPolicy.service');
const { getJwtSecret } = require('../services/session.service');

/**
 * Routes that students are permitted to access even when policy acceptance is pending.
 */
const WHITELISTED_PATH_PATTERNS = [
  /^\/api\/policies\/(applicable|accept|student-status|view|history|asset)/i,
  /^\/api\/student\/documents\/(acceptance-status|accept|history|view|asset)/i,
  /^\/api\/auth\//i,
  /^\/auth\//i,
  /^\/api\/health/i,
  /^\/health/i,
];

/**
 * Backend Policy Acceptance Gate Middleware
 * Strictly blocks authenticated student requests to protected features
 * until all applicable mandatory hostel policies are accepted.
 *
 * Freshness guarantee: ALWAYS bypasses L1/Redis policy metadata cache so
 * newly published policies take effect immediately across all server instances.
 */
const verifyPolicyGate = async (req, res, next) => {
  try {
    if (req._policyGateVerified) {
      return next();
    }

    const rawPath = req.originalUrl || req.path || '';
    const cleanPath = rawPath.split('?')[0];

    // 1. Check if path is whitelisted for the acceptance workflow
    const isWhitelisted = WHITELISTED_PATH_PATTERNS.some((pattern) => pattern.test(cleanPath));
    if (isWhitelisted) {
      return next();
    }

    let user = req.user;

    // 2. If req.user is not yet bound, resolve from Bearer token if present
    if (!user && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      const token = req.headers.authorization.split(' ')[1];
      if (token) {
        try {
          const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
          user = await User.findById(decoded.id).select('-password -refreshTokens').lean();
          if (user) {
            req.user = user;
            req._jwtDecoded = decoded;
            req._verifiedBearerToken = token;
          }
        } catch {
          // Token is invalid/expired; pass through to downstream auth middleware (protect) to return 401
          return next();
        }
      }
    }

    // 3. Unauthenticated or inactive user requests are handled cleanly by protect middleware
    if (!user || user.isActive === false) {
      return next();
    }

    // 4. Only enforce for student residents (Admins, SuperAdmins, Wardens pass through)
    if (user.role !== 'student') {
      req._policyGateVerified = true;
      return next();
    }

    // 5. Resolve student once and cache on req._resolvedStudent for downstream middleware
    let student = req._resolvedStudent;
    if (student === undefined) {
      student = await Student.findOne({ userId: user._id })
        .select('_id userId organizationId hostelId hostel')
        .lean();
      req._resolvedStudent = student || null;
    }

    if (!student) {
      req._policyGateVerified = true;
      return next();
    }

    // 6. Authoritatively check MongoDB published versions vs student acceptances (NO L1/Redis cache)
    const status = await getStudentPolicyStatus(user, student, {
      light: true,
      bypassCache: true,
    });

    // 7. If not ready or all accepted, allow access (prevents trapping students on unconfigured hostels)
    if (status.notReadyBypass || status.allAccepted) {
      req._policyGateVerified = true;
      return next();
    }

    // 8. Deny access to protected student resource with machine-readable code
    return res.status(403).json({
      success: false,
      code: 'POLICY_ACCEPTANCE_REQUIRED',
      message: 'Mandatory hostel policy acceptance required before accessing student portal features.',
      pendingCategories: status.pendingCategories,
      readiness: status.readiness,
    });
  } catch (error) {
    console.error('[POLICY GATE ERROR]', error);
    return res.status(500).json({
      success: false,
      message: 'Error verifying hostel policy acceptance status.',
    });
  }
};

module.exports = {
  verifyPolicyGate,
  WHITELISTED_PATH_PATTERNS,
};
