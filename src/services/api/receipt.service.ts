import { api } from '@/lib/api';
import type { FeeReceiptSnapshot } from '@/types/receipt';

/**
 * Fetches the single authoritative, tenant-branded receipt snapshot from the backend.
 * Works identically for both monthly fee receipts and standalone security deposit receipts
 * across Student and Hostel Admin portals.
 */
export async function fetchAuthoritativeReceiptSnapshot(
  receiptNo?: string | null
): Promise<FeeReceiptSnapshot | null> {
  const clean = String(receiptNo || '').trim();
  if (!clean) return null;
  try {
    const res = await api.get(`/receipts/${encodeURIComponent(clean)}`);
    if (res.data?.success && res.data?.data) {
      return res.data.data as FeeReceiptSnapshot;
    }
    return null;
  } catch {
    return null;
  }
}
