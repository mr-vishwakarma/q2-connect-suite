const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext, requireTenantContext } = require('../middleware/tenant.middleware');
const { adminOnly, adminOrWarden } = require('../middleware/admin.middleware');
const controller = require('../controllers/registrationForm.controller');

router.use(protect, resolveTenantContext);

// Hostel Admin / Warden / Student: view active published form for student registration
router.get('/effective', requireTenantContext, controller.getEffectiveForm);

// Hostel Admin / Student (tenant-scoped): signed URL for student custom uploaded registration documents
router.get('/signed-file/:studentId/:fileId', controller.viewStudentCustomFile);

// Hostel Admin / Warden: field library, standard section templates & plan entitlement summary
router.get('/metadata', requireTenantContext, adminOrWarden, controller.getFormMetadata);

// Hostel Admin Self-Service Level 1 Builder (Draft, Publish, Versions, Reset Override)
router.get('/workspace', requireTenantContext, adminOnly, controller.getBuilderWorkspace);
router.put('/draft', requireTenantContext, adminOnly, controller.saveDraftForm);
router.post('/publish', requireTenantContext, adminOnly, controller.publishForm);
router.post('/branch-override/reset', requireTenantContext, adminOnly, controller.resetBranchOverride);
router.get('/versions/:versionId', requireTenantContext, adminOnly, controller.getFormVersionById);

module.exports = router;
