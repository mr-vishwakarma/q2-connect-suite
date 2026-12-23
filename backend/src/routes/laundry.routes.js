const express = require('express');
const router = express.Router();
const { 
  getAvailableSlots, 
  bookSlot, 
  cancelBooking, 
  getMyBookings,
  adminBlockSlot,
  getLaundryConfig,
  updateLaundryConfig,
} = require('../controllers/laundry.controller');
const { protect, authorize } = require('../middleware/auth.middleware');
const { resolveTenantContext, requireTenantContext } = require('../middleware/tenant.middleware');

// All routes require authentication & valid tenant context
router.use(protect, resolveTenantContext, requireTenantContext);

// Config routes
router.get('/config', getLaundryConfig);
router.put('/config', authorize('admin', 'super_admin', 'warden'), updateLaundryConfig);

// Student routes
router.post('/book', authorize('student'), bookSlot);
router.get('/my-bookings', authorize('student'), getMyBookings);

// Admin & Student routes
router.get('/slots', getAvailableSlots);
router.delete('/cancel/:id', cancelBooking);
router.post('/admin/block', authorize('admin', 'super_admin', 'warden'), adminBlockSlot);

module.exports = router;
