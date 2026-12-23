import { api } from '@/lib/api';
import { ApiResponse } from '@/types';

export interface HostelSettingsData {
  hostel?: string;
  lateFeePerDay?: number;
  gracePeriodDays?: number;
  securityDeposit?: number;
  curfewTime?: string;
  weeklyLaundrySlots?: number;
  laundrySlotsPerWeek?: number;
  monthlyRentDueDay?: number;
  hasMess?: boolean;
  messOffNoticeHours?: number;
  messRebatePerDay?: number;
  parentConsentRequired?: boolean;
  [key: string]: unknown;
}

const settingsCache = new Map<string, { data: ApiResponse<HostelSettingsData | null>; timestamp: number }>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes cache for non-sensitive hostel config
const MAX_CACHE_ENTRIES = 100;

function resolveOrgScope(organizationId?: string | null): string {
  if (organizationId) return organizationId;
  try {
    return (
      sessionStorage.getItem('selectedOrganizationId') ||
      localStorage.getItem('selectedOrganizationId') ||
      'default'
    );
  } catch {
    return 'default';
  }
}

function buildCacheKey(hostel: string, organizationId?: string | null): string {
  return `${resolveOrgScope(organizationId)}::${hostel}`;
}

function setBoundedCacheEntry(
  key: string,
  entry: { data: ApiResponse<HostelSettingsData | null>; timestamp: number }
): void {
  if (settingsCache.has(key)) {
    settingsCache.delete(key);
  }
  settingsCache.set(key, entry);
  while (settingsCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = settingsCache.keys().next().value;
    if (oldestKey === undefined) break;
    settingsCache.delete(oldestKey);
  }
}

export const settingsService = {
  async getHostelSettings(
    hostel: string,
    forceRefresh = false,
    options?: { organizationId?: string | null; signal?: AbortSignal }
  ): Promise<ApiResponse<HostelSettingsData | null>> {
    const cacheKey = buildCacheKey(hostel, options?.organizationId);
    const cached = settingsCache.get(cacheKey);
    if (!forceRefresh && cached) {
      if (Date.now() - cached.timestamp < CACHE_TTL_MS) {
        // Refresh LRU position
        settingsCache.delete(cacheKey);
        settingsCache.set(cacheKey, cached);
        return cached.data;
      }
      settingsCache.delete(cacheKey);
    }

    const res = await api.get(`/settings/${hostel}`, {
      signal: options?.signal,
    });
    if (res.data?.success) {
      setBoundedCacheEntry(cacheKey, { data: res.data, timestamp: Date.now() });
    }
    return res.data;
  },

  async updateHostelSettings(
    hostel: string,
    payload: Partial<HostelSettingsData>,
    options?: { organizationId?: string | null }
  ): Promise<ApiResponse<HostelSettingsData>> {
    const res = await api.put(`/settings/${hostel}`, payload);
    // Invalidate stale cache upon modification
    this.clearCache(hostel, options?.organizationId);
    return res.data;
  },

  clearCache(hostel?: string, organizationId?: string | null) {
    if (!hostel) {
      settingsCache.clear();
      return;
    }
    if (organizationId) {
      settingsCache.delete(buildCacheKey(hostel, organizationId));
      return;
    }
    const suffix = `::${hostel}`;
    for (const key of Array.from(settingsCache.keys())) {
      if (key.endsWith(suffix)) {
        settingsCache.delete(key);
      }
    }
  },
};
