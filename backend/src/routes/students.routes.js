const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext, requireTenantContext } = require('../middleware/tenant.middleware');
const { adminOnly, adminOrWarden } = require('../middleware/admin.middleware');
const {
  getAllStudents,
  getStudent,
  getStudentDetail,
  getStudentPolicyAcceptances,
  getStudentActivity,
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

const adminOrWardenOrStudentSelf = (req, res, next) => {
  if (req.user?.role === 'student') return next();
  return adminOrWarden(req, res, next);
};

router.use(protect, resolveTenantContext, requireTenantContext);

router.put('/profile', updateOwnProfile); // student updating own profile
router.get('/profile-completion', getOwnProfileCompletion);
router.put('/profile-completion/draft', saveOwnProfileCompletionDraft);
router.post('/profile-completion/submit', submitOwnProfileCompletion);
router.get('/me', getStudent); // student self-profile
router.get('/alerts/count', adminOrWarden, getAlertsCount);
router.get('/alerts', adminOrWarden, getAlertStudents);
router.get('/pending-registrations', adminOrWarden, getPendingRegistrations);
router.post('/approve-registration/:id', adminOrWarden, approveRegistration);
router.post('/approve-and-register/:id', adminOrWarden, approveAndRegisterStudent);
router.post('/reject-registration/:id', adminOrWarden, rejectRegistration);
router.post('/force-resend-unconfirmed', adminOnly, forceResendUnconfirmedStudents);
router.post('/:id/resend-invite', adminOnly, resendStudentInvitation);
router.get('/:id/detail', adminOrWarden, getStudentDetail);
router.get('/:id/policy-acceptances', adminOrWarden, getStudentPolicyAcceptances);
router.get('/:id/activity', adminOrWarden, getStudentActivity);
router.get('/', adminOrWarden, getAllStudents);
router.post('/', adminOrWarden, createStudent);
router.post('/register', adminOrWarden, createStudent);
router.get('/:id', adminOrWardenOrStudentSelf, getStudent); // admin/warden (branch-scoped) or own student
router.put('/:id', adminOnly, updateStudent);
router.delete('/:id', adminOnly, deleteStudent);

module.exports = router;
