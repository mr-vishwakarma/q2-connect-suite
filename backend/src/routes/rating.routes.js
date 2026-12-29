const express = require('express');
const router = express.Router();
const { submitRating, getAnalytics } = require('../controllers/rating.controller');
const { protect, authorize } = require('../middleware/auth.middleware');
const { adminOrWarden } = require('../middleware/admin.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');

router.use(protect, resolveTenantContext);


// Student submits rating
router.post('/submit', authorize('student'), submitRating);

// Admin, Warden, or Super Admin fetches menu rating analytics (non-financial)
router.get('/analytics', adminOrWarden, getAnalytics);

module.exports = router;
