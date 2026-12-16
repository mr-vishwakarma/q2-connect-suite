const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext, requireTenantContext } = require('../middleware/tenant.middleware');
const { adminOnly } = require('../middleware/admin.middleware');
const controller = require('../controllers/customizationRequest.controller');

router.use(protect, resolveTenantContext, requireTenantContext, adminOnly);

router.get('/', controller.listOrgRequests);
router.post('/', controller.createOrgRequest);
router.put('/:id', controller.updateOrgRequest);

module.exports = router;
