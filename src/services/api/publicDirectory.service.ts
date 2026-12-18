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
const listCache = new Map<string, CacheEntry<PublicHostelsListResponse>>();
const inflightList = new Map<string, Promise<PublicHostelsListResponse>>();
const detailCache = new Map<string, CacheEntry<{ hostel: PublicHostelItem; relatedHostels: PublicHostelItem[] }>>();
const inflightDetail = new Map<string, Promise<{ hostel: PublicHostelItem; relatedHostels: PublicHostelItem[] }>>();

export const publicDirectoryService = {
  async listHostels(params?: {
    search?: string;
    city?: string;
    state?: string;
    genderType?: 'ALL' | 'GIRLS' | 'BOYS' | 'COED';
    page?: number;
    limit?: number;
  }): Promise<PublicHostelsListResponse> {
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
    const cached = listCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const existingPromise = inflightList.get(cacheKey);
    if (existingPromise) {
      return existingPromise;
    }

    const reqPromise = api
      .get('/public/hostels', { params: cleanParams })
      .then((res) => {
        const result: PublicHostelsListResponse = {
          hostels: Array.isArray(res.data?.data) ? res.data.data : [],
          pagination: res.data?.pagination || { page: 1, limit: 24, total: 0, totalPages: 1 },
          facets: res.data?.facets || { cities: [], states: [] },
        };
        listCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: result });
        return result;
      })
      .finally(() => {
        inflightList.delete(cacheKey);
      });

    inflightList.set(cacheKey, reqPromise);
    return reqPromise;
  },

  async getHostelDetail(slug: string): Promise<{
    hostel: PublicHostelItem;
    relatedHostels: PublicHostelItem[];
  }> {
    const key = slug.toLowerCase().trim();
    const cached = detailCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const existingPromise = inflightDetail.get(key);
    if (existingPromise) {
      return existingPromise;
    }

    const reqPromise = api
      .get(`/public/hostels/${encodeURIComponent(slug)}`)
      .then((res) => {
        const data = res.data.data as {
          hostel: PublicHostelItem;
          relatedHostels: PublicHostelItem[];
        };
        detailCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
        return data;
      })
      .finally(() => {
        inflightDetail.delete(key);
      });

    inflightDetail.set(key, reqPromise);
    return reqPromise;
  },
};
