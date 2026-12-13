const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');
const {
  getApplicablePolicies,
  acceptPolicies,
  getStudentHistory,
  viewPolicyVersion,
  viewPolicyAsset,
} = require('../controllers/hostelPolicy.controller');

// Canonical student document acceptance & history routes (exempted from policy lock gate)
router.use(protect, resolveTenantContext);

router.get('/acceptance-status', getApplicablePolicies);
router.post('/accept', acceptPolicies);
router.get('/history', getStudentHistory);
router.get('/view/:versionId', viewPolicyVersion);
router.get('/asset/:versionId/:index', viewPolicyAsset);

module.exports = router;
