const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');
const { adminOnly } = require('../middleware/admin.middleware');
const {
  ingestFeatureUsageEvents,
  getTenantFeatureUsageSummary,
  getSuperAdminFeatureUsageSummary,
} = require('../controllers/featureUsage.controller');

const featureUsageIngestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many analytics events submitted. Please try again later.',
  },
});

router.use(protect, resolveTenantContext);
router.post('/events', featureUsageIngestLimiter, ingestFeatureUsageEvents);
router.get('/summary', adminOnly, getTenantFeatureUsageSummary);

module.exports = router;
module.exports.getSuperAdminFeatureUsageSummary = getSuperAdminFeatureUsageSummary;
module.exports.featureUsageIngestLimiter = featureUsageIngestLimiter;
