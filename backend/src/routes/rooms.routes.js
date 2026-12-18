const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');
const { adminOnly, adminOrWarden } = require('../middleware/admin.middleware');
const { getAllRooms, getRoomById, createRoom, updateRoom, deleteRoom } = require('../controllers/rooms.controller');

router.use(protect, resolveTenantContext);
router.get('/', adminOrWarden, getAllRooms);
router.get('/:id', adminOrWarden, getRoomById);
router.post('/', adminOnly, createRoom);
router.put('/:id', adminOnly, updateRoom);
router.delete('/:id', adminOnly, deleteRoom);

module.exports = router;

