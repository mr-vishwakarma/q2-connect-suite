export const MASKED_FINANCIAL_VALUE = '****';

export interface RoleLikeUser {
  role?: string | null;
  isSuperAdmin?: boolean | null;
}

/**
 * Returns true when the current user is strictly a Warden (not Hostel Admin or Super Admin).
 * Used strictly for UI display masking — never replaces backend authorization checks.
 */
export function isWardenOnlyRole(
  user: RoleLikeUser | null | undefined,
  isAdmin = false,
  isWarden = false
): boolean {
  const isSuperAdmin = Boolean(user?.isSuperAdmin || user?.role === 'super_admin');
  if (isSuperAdmin || isAdmin || user?.role === 'admin') return false;
  return Boolean(isWarden || user?.role === 'warden');
}

/**
 * Masks any monetary/financial numerical value with "****" for Wardens,
 * leaving Hostel Admin and Super Admin values completely untouched.
 */
export function maskFinancialDisplay(
  masked: boolean,
  formattedValue: string
): string {
  return masked ? MASKED_FINANCIAL_VALUE : formattedValue;
}

/**
 * Formats an INR monetary figure, returning "****" when masked.
 * Never returns "₹0" or "₹****" when masked.
 */
export function formatINRWithMask(
  value: number | null | undefined,
  masked: boolean,
  emptyFallback = '₹0'
): string {
  if (masked) return MASKED_FINANCIAL_VALUE;
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return emptyFallback;
  }
  return `₹${Number(value).toLocaleString('en-IN')}`;
}

/**
 * Formats a financial percentage value, returning "****" when masked.
 */
export function formatPercentWithMask(
  value: number | null | undefined,
  masked: boolean
): string {
  if (masked) return MASKED_FINANCIAL_VALUE;
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0%';
  return `${num}%`;
}
