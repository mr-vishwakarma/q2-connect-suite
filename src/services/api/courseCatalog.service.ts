import { api } from '@/lib/api';

export interface CourseCatalogItem {
  _id?: string;
  courseId: string;
  courseName: string;
  category: string;
  abbreviation?: string;
  qualificationLevel?: string;
  isActive?: boolean;
  isSystemDefault?: boolean;
  sortOrder?: number;
}

export interface CourseSelectionValue {
  courseId: string;
  courseName: string;
  category: string;
  isOther?: boolean;
  customCourseName?: string;
  displayValue: string;
}

let cachedActiveCoursesPromise: Promise<CourseCatalogItem[]> | null = null;

export const courseCatalogService = {
  async listCourses(params?: {
    search?: string;
    category?: string;
    activeOnly?: boolean;
    forceRefresh?: boolean;
  }): Promise<CourseCatalogItem[]> {
    const canUseCache =
      !params?.search &&
      !params?.category &&
      params?.activeOnly !== false &&
      !params?.forceRefresh;

    if (canUseCache && cachedActiveCoursesPromise) {
      return cachedActiveCoursesPromise;
    }

    const reqPromise = api
      .get('/course-catalog', {
        params: {
          search: params?.search,
          category: params?.category,
          activeOnly: params?.activeOnly !== false ? 'true' : 'false',
        },
      })
      .then((res) => (Array.isArray(res.data?.data) ? res.data.data : []))
      .catch((err) => {
        if (canUseCache) {
          cachedActiveCoursesPromise = null;
        }
        throw err;
      });

    if (canUseCache) {
      cachedActiveCoursesPromise = reqPromise;
    }
    return reqPromise;
  },

  clearCache() {
    cachedActiveCoursesPromise = null;
  },

  async createSystemCourse(payload: Partial<CourseCatalogItem>): Promise<CourseCatalogItem> {
    const res = await api.post('/course-catalog', payload);
    cachedActiveCoursesPromise = null;
    return res.data.data;
  },

  async updateSystemCourse(courseId: string, payload: Partial<CourseCatalogItem>): Promise<CourseCatalogItem> {
    const res = await api.put(`/course-catalog/${courseId}`, payload);
    cachedActiveCoursesPromise = null;
    return res.data.data;
  },
};
