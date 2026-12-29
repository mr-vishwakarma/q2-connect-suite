const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');
const { adminOnly, adminOrWarden } = require('../middleware/admin.middleware');
const { getAllRooms, getRoomById, createRoom, updateRoom, deleteRoom, assignStudentToRoom } = require('../controllers/rooms.controller');

router.use(protect, resolveTenantContext);
router.get('/', adminOrWarden, getAllRooms);
router.get('/:id', adminOrWarden, getRoomById);
router.post('/', adminOrWarden, createRoom);
router.put('/:id', adminOrWarden, updateRoom);
router.post('/:id/assign', adminOrWarden, assignStudentToRoom);
router.delete('/:id', adminOnly, deleteRoom);

module.exports = router;

