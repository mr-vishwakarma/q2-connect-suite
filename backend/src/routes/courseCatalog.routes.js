const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');
const { requireSuperAdmin } = require('../middleware/rbac.middleware');
const controller = require('../controllers/courseCatalog.controller');

router.use(protect, resolveTenantContext);

// Any authenticated Hosteliq user (Admin, Warden, Student, Super Admin) can query active courses
router.get('/', controller.getCourseCatalog);

// System default catalogue updates are restricted strictly to Super Admin
router.post('/', requireSuperAdmin, controller.upsertSystemCourse);
router.put('/:courseId', requireSuperAdmin, controller.upsertSystemCourse);

module.exports = router;
