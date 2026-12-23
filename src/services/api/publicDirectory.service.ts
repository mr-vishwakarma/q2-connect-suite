import { api } from '@/lib/api';

export interface PublicHostelItem {
  id: string;
  name: string;
  slug: string;
  city: string;
  state: string;
  country: string;
  pincode?: string;
  address?: string;
  genderType: 'GIRLS' | 'BOYS' | 'COED';
  amenities: string[];
  tagline?: string;
  logo?: string;
  totalRooms: number;
  capacity: number;
  hasMess: boolean;
  curfewTime?: string;
  updatedAt?: string | null;
}

export interface PublicHostelsListResponse {
  hostels: PublicHostelItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  facets: {
    cities: string[];
    states: string[];
  };
}

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const CACHE_TTL_MS = 2 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;
const listCache = new Map<string, CacheEntry<PublicHostelsListResponse>>();
const inflightList = new Map<string, Promise<PublicHostelsListResponse>>();
const detailCache = new Map<string, CacheEntry<{ hostel: PublicHostelItem; relatedHostels: PublicHostelItem[] }>>();
const inflightDetail = new Map<string, Promise<{ hostel: PublicHostelItem; relatedHostels: PublicHostelItem[] }>>();

function getCachedEntry<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const cached = cache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  // Refresh LRU order
  cache.delete(key);
  cache.set(key, cached);
  return cached.data;
}

function setCachedEntry<T>(cache: Map<string, CacheEntry<T>>, key: string, data: T): void {
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

export const publicDirectoryService = {
  async listHostels(
    params?: {
      search?: string;
      city?: string;
      state?: string;
      genderType?: 'ALL' | 'GIRLS' | 'BOYS' | 'COED';
      page?: number;
      limit?: number;
    },
    options?: { signal?: AbortSignal }
  ): Promise<PublicHostelsListResponse> {
    const cleanParams = {
      search: params?.search || undefined,
      city: params?.city && params.city !== 'All' ? params.city : undefined,
      state: params?.state && params.state !== 'All' ? params.state : undefined,
      genderType:
        params?.genderType && params.genderType !== 'ALL' ? params.genderType : undefined,
      page: params?.page || 1,
      limit: params?.limit || 24,
    };

    const cacheKey = JSON.stringify(cleanParams);
    const cached = getCachedEntry(listCache, cacheKey);
    if (cached) {
      return cached;
    }

    const fetchList = () =>
      api
        .get('/public/hostels', { params: cleanParams, signal: options?.signal })
        .then((res) => {
          const result: PublicHostelsListResponse = {
            hostels: Array.isArray(res.data?.data) ? res.data.data : [],
            pagination: res.data?.pagination || { page: 1, limit: 24, total: 0, totalPages: 1 },
            facets: res.data?.facets || { cities: [], states: [] },
          };
          setCachedEntry(listCache, cacheKey, result);
          return result;
        });

    // Avoid sharing an abortable request promise across independent callers
    if (options?.signal) {
      return fetchList();
    }

    const existingPromise = inflightList.get(cacheKey);
    if (existingPromise) {
      return existingPromise;
    }

    const reqPromise = fetchList().finally(() => {
      inflightList.delete(cacheKey);
    });

    inflightList.set(cacheKey, reqPromise);
    return reqPromise;
  },

  async getHostelDetail(
    slug: string,
    options?: { signal?: AbortSignal }
  ): Promise<{
    hostel: PublicHostelItem;
    relatedHostels: PublicHostelItem[];
  }> {
    const key = slug.toLowerCase().trim();
    const cached = getCachedEntry(detailCache, key);
    if (cached) {
      return cached;
    }

    const fetchDetail = () =>
      api
        .get(`/public/hostels/${encodeURIComponent(slug)}`, { signal: options?.signal })
        .then((res) => {
          const data = res.data.data as {
            hostel: PublicHostelItem;
            relatedHostels: PublicHostelItem[];
          };
          setCachedEntry(detailCache, key, data);
          return data;
        });

    // Avoid sharing an abortable request promise across independent callers
    if (options?.signal) {
      return fetchDetail();
    }

    const existingPromise = inflightDetail.get(key);
    if (existingPromise) {
      return existingPromise;
    }

    const reqPromise = fetchDetail().finally(() => {
      inflightDetail.delete(key);
    });

    inflightDetail.set(key, reqPromise);
    return reqPromise;
  },
};
