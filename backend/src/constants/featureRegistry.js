/**
 * Canonical Hosteliq Feature Registry (Backend Single Source of Truth)
 *
 * Covers all 19 database-backed features from feature.service.js plus
 * 5 operational/platform modules: suggestions, leave_management,
 * notifications, support_tickets, and visitor_management.
 */

const FEATURES = Object.freeze([
  Object.freeze({
    key: 'student_management',
    name: 'Student Management',
    category: 'core',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/admin/students', '/admin/register-student', '/admin/alerts']),
  }),
  Object.freeze({
    key: 'registration_form_builder',
    name: 'Dynamic Registration Form Builder',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/admin/registration-form']),
  }),
  Object.freeze({
    key: 'registration_advanced_validation',
    name: 'Advanced Registration Validation',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: Object.freeze([]),
  }),
  Object.freeze({
    key: 'registration_branch_overrides',
    name: 'Branch-Level Registration Overrides',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: Object.freeze([]),
  }),
  Object.freeze({
    key: 'registration_multi_file_upload',
    name: 'Registration Multi-File Uploads',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: Object.freeze([]),
  }),
  Object.freeze({
    key: 'room_management',
    name: 'Room & Bed Management',
    category: 'core',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/admin/rooms']),
  }),
  Object.freeze({
    key: 'fee_management',
    name: 'Fee Collection & Matrix',
    category: 'finance',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/admin/fees', '/admin/payments', '/student/fee-history']),
  }),
  Object.freeze({
    key: 'security_deposit',
    name: 'Security Deposits',
    category: 'finance',
    defaultEnabled: true,
    routePrefixes: Object.freeze([]),
  }),
  Object.freeze({
    key: 'expense_management',
    name: 'Expense Tracker',
    category: 'finance',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/admin/expenses', '/admin/cashflow']),
  }),
  Object.freeze({
    key: 'attendance',
    name: 'Attendance & Gate Passes',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/admin/attendance']),
  }),
  Object.freeze({
    key: 'mess_management',
    name: 'Mess & Leave Requests',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/student/mess-off']),
  }),
  Object.freeze({
    key: 'laundry',
    name: 'Laundry Booking',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/admin/laundry', '/student/laundry']),
  }),
  Object.freeze({
    key: 'complaints',
    name: 'Complaints & Suggestions',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/admin/complaints', '/student/complaints']),
  }),
  Object.freeze({
    key: 'reports',
    name: 'Financial & Occupancy Reports',
    category: 'advanced',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/super-admin/reports']),
  }),
  Object.freeze({
    key: 'student_help_assistant',
    name: 'Student Help Assistant',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: Object.freeze(['/student/dashboard']),
  }),
  Object.freeze({
    key: 'advanced_analytics',
    name: 'Advanced Analytics & AI',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: Object.freeze(['/admin/analytics', '/super-admin/analytics']),
  }),
  Object.freeze({
    key: 'custom_branding',
    name: 'White-label & Custom Branding',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: Object.freeze(['/admin/settings']),
  }),
  Object.freeze({
    key: 'biometric_integration',
    name: 'Biometric Attendance Hardware',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: Object.freeze([]),
  }),
  Object.freeze({
    key: 'api_access',
    name: 'External API & Webhooks',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: Object.freeze([]),
  }),
  Object.freeze({
    key: 'suggestions',
    name: 'Student Suggestions',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/admin/suggestions', '/student/suggestions']),
  }),
  Object.freeze({
    key: 'leave_management',
    name: 'Leave Management',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/admin/leave-requests']),
  }),
  Object.freeze({
    key: 'notifications',
    name: 'Notifications Center',
    category: 'core',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/admin/notifications']),
  }),
  Object.freeze({
    key: 'support_tickets',
    name: 'Support Tickets',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: Object.freeze(['/admin/support', '/super-admin/support']),
  }),
  Object.freeze({
    key: 'visitor_management',
    name: 'Visitor Management',
    category: 'operations',
    defaultEnabled: false,
    routePrefixes: Object.freeze(['/admin/visitors']),
  }),
]);

const FEATURE_KEYS = Object.freeze(FEATURES.map((f) => f.key));

const FEATURE_MAP = Object.freeze(
  FEATURES.reduce((acc, feat) => {
    acc[feat.key] = feat;
    return acc;
  }, {})
);

const CORE_FEATURES = Object.freeze([
  'student_management',
  'room_management',
  'fee_management',
  'reports',
]);

function isValidFeatureKey(key) {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(FEATURE_MAP, key);
}

function getFeatureDefinition(key) {
  if (!isValidFeatureKey(key)) return null;
  return FEATURE_MAP[key];
}

function resolveFeatureByRoute(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) return null;
  const cleanPath = pathname.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';

  let bestMatch = null;
  let bestLen = 0;

  for (const feat of FEATURES) {
    for (const prefix of feat.routePrefixes) {
      if (cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)) {
        if (prefix.length > bestLen) {
          bestLen = prefix.length;
          bestMatch = feat;
        }
      }
    }
  }

  return bestMatch;
}

module.exports = {
  FEATURES,
  FEATURE_REGISTRY: FEATURES,
  FEATURE_KEYS,
  FEATURE_MAP,
  CORE_FEATURES,
  isValidFeatureKey,
  getFeatureDefinition,
  resolveFeatureByRoute,
};
