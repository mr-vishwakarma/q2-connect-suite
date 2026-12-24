/**
 * Canonical Hosteliq Feature Registry (Frontend Single Source of Truth)
 *
 * Mirrored from backend/src/constants/featureRegistry.js.
 * Covers all 19 database-backed features plus suggestions, leave_management,
 * notifications, support_tickets, and visitor_management.
 */

export type FeatureCategory = 'core' | 'operations' | 'finance' | 'advanced';

export interface FeatureRegistryEntry {
  key: string;
  name: string;
  category: FeatureCategory;
  defaultEnabled: boolean;
  routePrefixes: readonly string[];
}

export const FEATURES: readonly FeatureRegistryEntry[] = [
  {
    key: 'student_management',
    name: 'Student Management',
    category: 'core',
    defaultEnabled: true,
    routePrefixes: ['/admin/students', '/admin/register-student', '/admin/alerts'],
  },
  {
    key: 'registration_form_builder',
    name: 'Dynamic Registration Form Builder',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: ['/admin/registration-form'],
  },
  {
    key: 'registration_advanced_validation',
    name: 'Advanced Registration Validation',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: [],
  },
  {
    key: 'registration_branch_overrides',
    name: 'Branch-Level Registration Overrides',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: [],
  },
  {
    key: 'registration_multi_file_upload',
    name: 'Registration Multi-File Uploads',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: [],
  },
  {
    key: 'room_management',
    name: 'Room & Bed Management',
    category: 'core',
    defaultEnabled: true,
    routePrefixes: ['/admin/rooms'],
  },
  {
    key: 'fee_management',
    name: 'Fee Collection & Matrix',
    category: 'finance',
    defaultEnabled: true,
    routePrefixes: ['/admin/fees', '/admin/payments', '/student/fee-history'],
  },
  {
    key: 'security_deposit',
    name: 'Security Deposits',
    category: 'finance',
    defaultEnabled: true,
    routePrefixes: [],
  },
  {
    key: 'expense_management',
    name: 'Expense Tracker',
    category: 'finance',
    defaultEnabled: true,
    routePrefixes: ['/admin/expenses', '/admin/cashflow'],
  },
  {
    key: 'attendance',
    name: 'Attendance & Gate Passes',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: ['/admin/attendance'],
  },
  {
    key: 'mess_management',
    name: 'Mess & Leave Requests',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: ['/student/mess-off'],
  },
  {
    key: 'laundry',
    name: 'Laundry Booking',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: ['/admin/laundry', '/student/laundry'],
  },
  {
    key: 'complaints',
    name: 'Complaints & Suggestions',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: ['/admin/complaints', '/student/complaints'],
  },
  {
    key: 'reports',
    name: 'Financial & Occupancy Reports',
    category: 'advanced',
    defaultEnabled: true,
    routePrefixes: ['/super-admin/reports'],
  },
  {
    key: 'student_help_assistant',
    name: 'Student Help Assistant',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: ['/student/dashboard'],
  },
  {
    key: 'advanced_analytics',
    name: 'Advanced Analytics & AI',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: ['/admin/analytics', '/super-admin/analytics'],
  },
  {
    key: 'custom_branding',
    name: 'White-label & Custom Branding',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: ['/admin/settings'],
  },
  {
    key: 'biometric_integration',
    name: 'Biometric Attendance Hardware',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: [],
  },
  {
    key: 'api_access',
    name: 'External API & Webhooks',
    category: 'advanced',
    defaultEnabled: false,
    routePrefixes: [],
  },
  {
    key: 'suggestions',
    name: 'Student Suggestions',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: ['/admin/suggestions', '/student/suggestions'],
  },
  {
    key: 'leave_management',
    name: 'Leave Management',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: ['/admin/leave-requests'],
  },
  {
    key: 'notifications',
    name: 'Notifications Center',
    category: 'core',
    defaultEnabled: true,
    routePrefixes: ['/admin/notifications'],
  },
  {
    key: 'support_tickets',
    name: 'Support Tickets',
    category: 'operations',
    defaultEnabled: true,
    routePrefixes: ['/admin/support', '/super-admin/support'],
  },
  {
    key: 'visitor_management',
    name: 'Visitor Management',
    category: 'operations',
    defaultEnabled: false,
    routePrefixes: ['/admin/visitors'],
  },
] as const;

export const FEATURE_REGISTRY = FEATURES;

export type CanonicalFeatureKey = (typeof FEATURES)[number]['key'];

export const FEATURE_KEYS: readonly string[] = FEATURES.map((f) => f.key);

export const FEATURE_MAP: Record<string, FeatureRegistryEntry> = FEATURES.reduce(
  (acc, feat) => {
    acc[feat.key] = feat;
    return acc;
  },
  {} as Record<string, FeatureRegistryEntry>
);

export const CORE_FEATURES: readonly string[] = [
  'student_management',
  'room_management',
  'fee_management',
  'reports',
];

export function isValidFeatureKey(key: string): boolean {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(FEATURE_MAP, key);
}

export function getFeatureDefinition(key: string): FeatureRegistryEntry | null {
  return isValidFeatureKey(key) ? FEATURE_MAP[key] : null;
}

export function resolveFeatureByRoute(pathname: string): FeatureRegistryEntry | null {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) return null;
  const cleanPath = pathname.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';

  let bestMatch: FeatureRegistryEntry | null = null;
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
