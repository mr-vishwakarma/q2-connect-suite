const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');
const { adminOrWarden } = require('../middleware/admin.middleware');
const {
  getComplaints,
  createComplaint,
  updateComplaint,
  getComplaintAttachmentUrl,
} = require('../controllers/complaints.controller');
const { optionalComplaintMediaUpload } = require('../services/complaintMedia.service');
const { getSuggestions, createSuggestion, updateSuggestion } = require('../controllers/suggestions.controller');

router.use('/complaints', protect, resolveTenantContext);
router.use('/suggestions', protect, resolveTenantContext);

// Complaints
router.get('/complaints', getComplaints);
router.post('/complaints', optionalComplaintMediaUpload, createComplaint);
router.get('/complaints/:id/attachments/:mediaId', getComplaintAttachmentUrl);
router.put('/complaints/:id', adminOrWarden, updateComplaint);

// Suggestions
router.get('/suggestions', getSuggestions);
router.post('/suggestions', createSuggestion);
router.put('/suggestions/:id', adminOrWarden, updateSuggestion);

module.exports = router;
