/**
 * Shared short-slug rules and explicit reserved system routes
 * mirroring `backend/src/utils/slug.util.js`.
 */

export const PUBLIC_HOSTEL_BASE_URL = 'https://hosteliq.in';

export const RESERVED_SYSTEM_ROUTES = new Set([
  // Platform & API routes
  'api',
  'auth',
  'health',
  'status',
  'uploads',
  'assets',
  'static',
  'public',
  'images',
  'sitemap',
  'sitemap.xml',
  'robots',
  'robots.txt',
  'favicon.ico',
  'manifest.webmanifest',
  'sw.js',
  'registersw.js',
  'www',
  // Auth & onboarding routes
  'login',
  'logout',
  'signin',
  'signup',
  'register',
  'register-admin',
  'forgot-password',
  'reset-password',
  'oauth',
  'unauthorized',
  // Public site & SEO routes
  'about',
  'contact',
  'our-team',
  'connect',
  'pricing',
  'plans',
  'features',
  'platform',
  'solutions',
  'hostels',
  'hostel-management-system',
  'verify-receipt',
  'receipts',
  'blog',
  'docs',
  'help',
  'support',
  'privacy',
  'terms',
  'legal',
  'home',
  'index',
  'app',
  'portal',
  // Protected panel roots
  'student',
  'students',
  'admin',
  'admins',
  'super-admin',
  'superadmin',
  'dashboard',
  'settings',
  'profile',
  'billing',
]);

const GENERIC_HOSTEL_WORDS = new Set([
  'boys',
  'boy',
  'girls',
  'girl',
  'coed',
  'co',
  'ed',
  'mens',
  'men',
  'womens',
  'women',
  'ladies',
  'gents',
  'hostel',
  'hostels',
  'residency',
  'residence',
  'pg',
  'accommodation',
  'accommodations',
  'living',
  'coliving',
  'suites',
  'suite',
  'campus',
  'house',
  'home',
  'homes',
  'student',
  'students',
  'housing',
  'trust',
  'chain',
  'group',
  'main',
  'branch',
  'the',
  'and',
  'of',
  'for',
  'private',
  'limited',
  'pvt',
  'ltd',
]);

const SLUG_FORMAT_REGEX = /^[a-z0-9](?:[a-z0-9-]{2,18}[a-z0-9])?$/;

export function normalizeSlugInput(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isReservedSlug(raw: string | null | undefined): boolean {
  if (!raw) return true;
  const lower = String(raw).trim().toLowerCase();
  const normalized = normalizeSlugInput(lower);
  return RESERVED_SYSTEM_ROUTES.has(lower) || RESERVED_SYSTEM_ROUTES.has(normalized);
}

export function isValidSlugCandidate(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const lower = String(raw).trim().toLowerCase();
  if (isReservedSlug(lower)) return false;
  return lower.length >= 4 && lower.length <= 20 && SLUG_FORMAT_REGEX.test(lower);
}

/**
 * Generates a short, memorable slug from the official hostel name:
 *  - "Indeyes Boys Hostel"    -> "indeyes"
 *  - "Sunrise Girls Hostel"   -> "sunrise"
 *  - "Green Residency Hostel" -> "green"
 *  - "City Pride Boys Hostel" -> "citypride"
 */
export function suggestShortSlug(name: string): string {
  const rawTokens = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (rawTokens.length === 0) return '';

  const coreTokens = rawTokens.filter((t) => !GENERIC_HOSTEL_WORDS.has(t));
  const pool = coreTokens.length > 0 ? coreTokens : rawTokens;

  let candidate = '';
  if (pool.length === 1) {
    candidate = pool[0];
  } else {
    const joined = pool.slice(0, 2).join('');
    if (joined.length <= 12) {
      candidate = joined;
    } else {
      candidate = pool[0].length >= 4 ? pool[0] : `${pool[0]}-${pool[1]}`;
    }
  }

  candidate = normalizeSlugInput(candidate).slice(0, 16).replace(/-+$/g, '');
  if (candidate.length < 4 && pool.length > 1) {
    candidate = normalizeSlugInput(pool.join('')).slice(0, 16).replace(/-+$/g, '');
  }
  if (isReservedSlug(candidate) && pool.length >= 1) {
    candidate = `${candidate}-hq`.slice(0, 16).replace(/-+$/g, '');
  }
  return candidate;
}

export function buildHostelPublicUrl(slug: string): string {
  const clean = normalizeSlugInput(slug);
  return clean ? `${PUBLIC_HOSTEL_BASE_URL}/${clean}` : PUBLIC_HOSTEL_BASE_URL;
}
