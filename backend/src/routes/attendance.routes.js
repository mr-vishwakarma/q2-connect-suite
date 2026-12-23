const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');
const { adminOrWarden } = require('../middleware/admin.middleware');
const { getAttendance, markAttendance, bulkMarkAttendance, updateAttendance } = require('../controllers/attendance.controller');

router.use(protect, resolveTenantContext);
router.get('/', getAttendance);
router.post('/bulk', adminOrWarden, bulkMarkAttendance);
router.post('/', adminOrWarden, markAttendance);
router.put('/:id', adminOrWarden, updateAttendance);

module.exports = router;
