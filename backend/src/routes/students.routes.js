const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext, requireTenantContext } = require('../middleware/tenant.middleware');
const { adminOnly, adminOrWarden } = require('../middleware/admin.middleware');
const {
  getAllStudents,
  getStudent,
  createStudent,
  updateStudent,
  deleteStudent,
  updateOwnProfile,
  getOwnProfileCompletion,
  saveOwnProfileCompletionDraft,
  submitOwnProfileCompletion,
  getAlertsCount,
  getAlertStudents,
  getPendingRegistrations,
  approveRegistration,
  approveAndRegisterStudent,
  rejectRegistration,
  resendStudentInvitation,
  forceResendUnconfirmedStudents,
} = require('../controllers/students.controller');

router.use(protect, resolveTenantContext, requireTenantContext);

router.put('/profile', updateOwnProfile); // student updating own profile
router.get('/profile-completion', getOwnProfileCompletion);
router.put('/profile-completion/draft', saveOwnProfileCompletionDraft);
router.post('/profile-completion/submit', submitOwnProfileCompletion);
router.get('/alerts/count', adminOrWarden, getAlertsCount);
router.get('/alerts', adminOrWarden, getAlertStudents);
router.get('/pending-registrations', adminOrWarden, getPendingRegistrations);
router.post('/approve-registration/:id', adminOnly, approveRegistration);
router.post('/approve-and-register/:id', adminOnly, approveAndRegisterStudent);
router.post('/reject-registration/:id', adminOnly, rejectRegistration);
router.post('/force-resend-unconfirmed', adminOnly, forceResendUnconfirmedStudents);
router.post('/:id/resend-invite', adminOnly, resendStudentInvitation);
router.get('/', adminOrWarden, getAllStudents);
router.post('/', adminOnly, createStudent);
router.post('/register', adminOnly, createStudent);
router.get('/:id', getStudent); // admin or own student
router.put('/:id', adminOnly, updateStudent);
router.delete('/:id', adminOnly, deleteStudent);

module.exports = router;
