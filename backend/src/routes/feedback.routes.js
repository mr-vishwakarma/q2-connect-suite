const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');
const { adminOrWarden } = require('../middleware/admin.middleware');
const { getComplaints, createComplaint, updateComplaint } = require('../controllers/complaints.controller');
const { getSuggestions, createSuggestion, updateSuggestion } = require('../controllers/suggestions.controller');

router.use('/complaints', protect, resolveTenantContext);
router.use('/suggestions', protect, resolveTenantContext);

// Complaints
router.get('/complaints', getComplaints);
router.post('/complaints', createComplaint);
router.put('/complaints/:id', adminOrWarden, updateComplaint);

// Suggestions
router.get('/suggestions', getSuggestions);
router.post('/suggestions', createSuggestion);
router.put('/suggestions/:id', adminOrWarden, updateSuggestion);

module.exports = router;
