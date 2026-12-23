const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { getJwtSecret } = require('../services/session.service');

const protect = async (req, res, next) => {
  try {
    let token;

    // Check Authorization header
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      return res.status(401).json({ success: false, message: 'Not authorized, no token' });
    }

    // Reuse pre-verified user from upstream verifyPolicyGate if same Bearer token
    let user = null;
    let decoded = req._jwtDecoded || null;
    if (req.user && req._verifiedBearerToken === token && decoded) {
      user = req.user;
    } else {
      decoded = jwt.verify(token, getJwtSecret());
      user = await User.findById(decoded.id).select('-password -refreshTokens').lean();
      if (!user) {
        return res.status(401).json({ success: false, message: 'User not found' });
      }
      req._jwtDecoded = decoded;
      req._verifiedBearerToken = token;
    }

    if (!user.isActive || user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      return res.status(401).json({ success: false, message: 'Account is deactivated' });
    }

    // Enforce tokenVersion revocation across access tokens
    if ((decoded?.tv ?? 0) !== (user.tokenVersion ?? 0)) {
      return res.status(401).json({
        success: false,
        code: 'TOKEN_REVOKED',
        message: 'Session has been invalidated. Please sign in again.',
      });
    }

    // Verify active ImpersonationSession when impersonation claim is present
    if (decoded?.isImpersonating) {
      if (!decoded.sessionId) {
        return res.status(401).json({ success: false, message: 'Invalid impersonation session' });
      }
      const ImpersonationSession = require('../models/ImpersonationSession');
      const impSession = await ImpersonationSession.findById(decoded.sessionId)
        .select('isActive')
        .lean();
      if (!impSession || !impSession.isActive) {
        return res.status(401).json({
          success: false,
          code: 'IMPERSONATION_ENDED',
          message: 'Impersonation session has ended or been revoked.',
        });
      }
    }

    if (user.role !== 'super_admin' && !user.isSuperAdmin && user.activeOrganizationId) {
      const Organization = require('../models/Organization');
      const org = await Organization.findById(user.activeOrganizationId).select('status').lean();
      if (org && org.status === 'SUSPENDED') {
        return res.status(403).json({
          success: false,
          code: 'TENANT_SUSPENDED',
          message: 'This organization account has been suspended. Please contact platform administration.',
        });
      }
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ success: false, message: 'Invalid token' });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Token expired' });
    }
    return res.status(500).json({ success: false, message: 'Server error during authentication' });
  }
};

const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `User role ${req.user ? req.user.role : 'unknown'} is not authorized to access this route`
      });
    }
    next();
  };
};

module.exports = { protect, authorize };
