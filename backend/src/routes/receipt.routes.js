const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext, requireTenantContext } = require('../middleware/tenant.middleware');
const {
  getReceiptDetails,
  verifyReceiptPublic,
} = require('../controllers/receipt.controller');

const receiptVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many receipt verification attempts. Please try again later.',
  },
});

// Public verification endpoint (rate-limited, accessible by QR scanners)
router.get('/verify/:receiptNo', receiptVerifyLimiter, verifyReceiptPublic);

// Authenticated receipt retrieval (Admin or Student)
router.get('/:receiptNo', protect, resolveTenantContext, requireTenantContext, getReceiptDetails);

module.exports = router;
