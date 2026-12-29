const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext, requireTenantContext } = require('../middleware/tenant.middleware');
const { adminOnly, adminOrWarden } = require('../middleware/admin.middleware');

const {
  getFees,
  createFee,
  updateFee,
  generateMonthlyFees,
  getFeePayments,
  getSecurityDeposits,
  getFeeManagementDashboard,
  collectPayment,
  calculatePayableFeeEndpoint,
  getStudentFeeSummary,
  sendFeeReminderEmail,
} = require('../controllers/fees.controller');

router.use(protect, resolveTenantContext, requireTenantContext);

// Dashboard & Calculations
router.get('/dashboard', adminOrWarden, getFeeManagementDashboard);
router.get('/calculate', adminOrWarden, calculatePayableFeeEndpoint);
router.get('/student-summary', getStudentFeeSummary);

// Collect payment (atomic operation)
router.post('/collect', adminOrWarden, collectPayment);

// Send fee statement/reminder email
router.post('/send-reminder/:studentId', adminOrWarden, sendFeeReminderEmail);

// Fees
router.get('/', getFees);
router.post('/', adminOnly, createFee);
router.put('/:id', adminOnly, updateFee);
router.post('/generate-monthly', adminOnly, generateMonthlyFees);

// Fee Payments & Security Deposits
router.get('/payments', getFeePayments);
router.get('/deposits', getSecurityDeposits);

module.exports = router;
