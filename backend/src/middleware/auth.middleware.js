const jwt = require('jsonwebtoken');
const User = require('../models/User');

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
    if (req.user && req._verifiedBearerToken === token) {
      user = req.user;
    } else {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      user = await User.findById(decoded.id).select('-password -refreshTokens').lean();
      if (!user) {
        return res.status(401).json({ success: false, message: 'User not found' });
      }
      req._jwtDecoded = decoded;
      req._verifiedBearerToken = token;
    }

    if (!user.isActive) {
      return res.status(401).json({ success: false, message: 'Account is deactivated' });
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
