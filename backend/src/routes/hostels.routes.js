const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');
const { adminOnly, adminOrWarden } = require('../middleware/admin.middleware');
const hostelController = require('../controllers/hostel.controller');
const hostelIdentityController = require('../controllers/hostelIdentity.controller');

// Require authentication and resolve tenant context
router.use(protect, resolveTenantContext);

// Shared Hostel Admin + Warden public identity profile completion (registered before /:id!)
router.get('/public-profile', adminOrWarden, hostelIdentityController.getOwnerPublicProfile);
router.put('/public-profile', adminOrWarden, hostelIdentityController.updateOwnerPublicProfile);
router.get('/public-profile/preview', adminOrWarden, hostelIdentityController.previewOwnerPublicProfile);

// Public to authenticated tenant users (students, staff, admins)
router.get('/', hostelController.getHostels);
router.get('/:id', hostelController.getHostelById);

// Admin-only branch management
router.post('/', adminOnly, hostelController.createHostel);
router.put('/:id', adminOnly, hostelController.updateHostel);
router.patch('/:id/status', adminOnly, hostelController.updateHostelStatus);
router.delete('/:id', adminOnly, hostelController.deleteHostel);

module.exports = router;
