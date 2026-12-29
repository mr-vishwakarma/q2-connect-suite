const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');
const { adminOrWarden } = require('../middleware/admin.middleware');
const {
  getComplaints,
  getCommunitySummary,
  getCommunityIssues,
  getCommunityIssueDetail,
  checkDuplicateIssues,
  confirmCommunityIssue,
  withdrawCommunityIssueConfirmation,
  createComplaint,
  publishComplaintToCommunity,
  unpublishCommunityIssue,
  linkDuplicateComplaint,
  addAdminUpdate,
  getLinkedReports,
  updateComplaint,
  getComplaintAttachmentUrl,
} = require('../controllers/complaints.controller');
const { optionalComplaintMediaUpload } = require('../services/complaintMedia.service');
const { getSuggestions, createSuggestion, updateSuggestion } = require('../controllers/suggestions.controller');

router.use('/complaints', protect, resolveTenantContext);
router.use('/suggestions', protect, resolveTenantContext);

// Community Issues Board routes (strictly before /:id routes!)
router.get('/complaints/community/summary', getCommunitySummary);
router.post('/complaints/community/check-duplicates', checkDuplicateIssues);
router.get('/complaints/community', getCommunityIssues);
router.get('/complaints/community/:id', getCommunityIssueDetail);
router.post('/complaints/community/:id/confirm', confirmCommunityIssue);
router.delete('/complaints/community/:id/confirm', withdrawCommunityIssueConfirmation);

// Individual & Staff Complaint routes
router.get('/complaints', getComplaints);
router.post('/complaints', optionalComplaintMediaUpload, createComplaint);
router.get('/complaints/:id/attachments/:mediaId', getComplaintAttachmentUrl);
router.get('/complaints/:id/linked-reports', adminOrWarden, getLinkedReports);
router.post('/complaints/:id/publish', adminOrWarden, publishComplaintToCommunity);
router.post('/complaints/:id/unpublish', adminOrWarden, unpublishCommunityIssue);
router.post('/complaints/:id/link', adminOrWarden, linkDuplicateComplaint);
router.post('/complaints/:id/updates', adminOrWarden, addAdminUpdate);
router.put('/complaints/:id', adminOrWarden, updateComplaint);

// Suggestions
router.get('/suggestions', getSuggestions);
router.post('/suggestions', createSuggestion);
router.put('/suggestions/:id', adminOrWarden, updateSuggestion);

module.exports = router;
