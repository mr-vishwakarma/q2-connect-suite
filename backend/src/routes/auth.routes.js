const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { protect } = require('../middleware/auth.middleware');
const { adminOnly } = require('../middleware/admin.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');
const {
  login,
  adminLogin,
  superAdminLogin,
  verifyMfa,
  resendOtp,
  exitImpersonation,
  registerAdmin,
  refreshToken,
  logout,
  getMe,
  getActiveSessions,
  revokeActiveSession,
  checkAdminExists,
  getAdmins,
  deleteAdmin,
  requestPasswordReset,
  verifyPasswordToken,
  resetPassword,
  googleLogin,
  initiateGoogleOAuth,
  handleGoogleOAuthCallback,
  exchangeOAuthCode,
  exchangeSetupCode,
  registerStudent,
  completeGoogleSetup,
  requestGoogleRegistration,
} = require('../controllers/auth.controller');

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many authentication attempts, please try again after 15 minutes.' }
});

const superAdminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many privileged login attempts, please try again after 15 minutes.' }
});

const sessionControlLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many session control requests, please try again shortly.' }
});

const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many password reset requests. Please wait a few minutes before trying again.' }
});

router.post('/login', authLimiter, login);
router.post('/admin/login', authLimiter, adminLogin);
router.post('/super-admin/login', superAdminLimiter, superAdminLogin);
router.post('/verify-mfa', superAdminLimiter, verifyMfa);
router.post('/verify-otp', superAdminLimiter, verifyMfa);
router.post('/resend-otp', superAdminLimiter, resendOtp);
router.post('/impersonation/exit', protect, exitImpersonation);

// Google OAuth2 (Redirect code grant flow + one-time code exchange)
router.get('/google', authLimiter, initiateGoogleOAuth);
router.get('/google/callback', authLimiter, handleGoogleOAuthCallback);
router.post('/oauth/exchange', authLimiter, exchangeOAuthCode);
router.post('/oauth/setup-exchange', authLimiter, exchangeSetupCode);

// Google OAuth2 (GIS ID Token verification)
router.post('/google', authLimiter, googleLogin);
router.post('/request-google-registration', authLimiter, requestGoogleRegistration);
router.post('/complete-google-setup', authLimiter, completeGoogleSetup);
router.post('/register', authLimiter, registerStudent);
router.post('/register-admin', authLimiter, registerAdmin);
router.post('/refresh', sessionControlLimiter, refreshToken);
router.post('/logout', sessionControlLimiter, logout);
router.get('/me', protect, getMe);
router.get('/sessions', protect, getActiveSessions);
router.delete('/sessions/:sessionId', protect, revokeActiveSession);
router.get('/admin-exists', authLimiter, checkAdminExists);

// Password Reset (dedicated rate limiter)
router.get('/password/verify', passwordResetLimiter, verifyPasswordToken);
router.post('/password/forgot', passwordResetLimiter, requestPasswordReset);
router.post('/password/reset', passwordResetLimiter, resetPassword);
router.post('/request-reset', passwordResetLimiter, requestPasswordReset);
router.post('/reset-password', passwordResetLimiter, resetPassword);
router.post('/forgot-password', passwordResetLimiter, requestPasswordReset);

// Admin management (Tenant scoped & Protected)
router.get('/admins', protect, adminOnly, resolveTenantContext, getAdmins);
router.delete('/admins/:id', protect, adminOnly, resolveTenantContext, deleteAdmin);

module.exports = router;
