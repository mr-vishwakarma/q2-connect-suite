const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext, requireTenantContext } = require('../middleware/tenant.middleware');
const { adminOnly } = require('../middleware/admin.middleware');
const {
  upload,
  authorizeUpload,
  confirmUpload,
  getUploadAuth,
  uploadFile,
  deleteFile,
} = require('../controllers/upload.controller');

// Rate limiter for upload authorization initiation to protect against signature spam
const uploadAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  message: {
    success: false,
    message: 'Too many upload authorization requests. Please wait a few minutes before trying again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Rate limiter for upload file proxy & confirmation endpoints
const uploadFileLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 60,
  message: {
    success: false,
    message: 'Too many file upload requests. Please wait a few minutes before trying again.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// All upload routes require authentication and valid tenant context
router.use(protect, resolveTenantContext, requireTenantContext);

// Direct ImageKit Upload Lifecycle Endpoints
router.post('/authorize', uploadAuthLimiter, authorizeUpload);
router.post('/confirm', uploadFileLimiter, confirmUpload);

// Legacy endpoint restricted to admins + rate-limited
router.get('/auth', adminOnly, uploadAuthLimiter, getUploadAuth);
router.post('/file', uploadFileLimiter, upload.single('file'), uploadFile);
router.delete('/file/:fileId', adminOnly, deleteFile);

module.exports = router;
