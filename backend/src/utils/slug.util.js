/**
 * Shared short-slug rules, reserved system-route guard, and alternative generator
 * for root-level Hosteliq public identity URLs (e.g. `https://hosteliq.in/indeyes`).
 */

const RESERVED_SYSTEM_SLUGS = new Set([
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
  'registerSW.js',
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

// Canonical public slug regex: 4-20 chars (lowercase alphanumeric + internal hyphens),
// allowing 3-char slugs only if explicitly chosen, preferring 4-16 chars for auto-suggestions.
const SLUG_FORMAT_REGEX = /^[a-z0-9](?:[a-z0-9-]{2,18}[a-z0-9])?$/;

function normalizeSlugInput(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isReservedSlug(raw) {
  const normalized = normalizeSlugInput(raw);
  const lower = String(raw || '').trim().toLowerCase();
  return RESERVED_SYSTEM_SLUGS.has(lower) || RESERVED_SYSTEM_SLUGS.has(normalized);
}

function validateSlugFormat(raw) {
  const slug = normalizeSlugInput(raw);
  if (!slug) {
    return { valid: false, slug: '', status: 'INVALID', message: 'Public slug is required.' };
  }
  if (isReservedSlug(raw) || isReservedSlug(slug)) {
    return {
      valid: false,
      slug,
      status: 'RESERVED',
      message: `"/${slug}" is a reserved system URL and cannot be assigned.`,
    };
  }
  if (raw !== undefined && String(raw).trim().toLowerCase() !== slug) {
    return {
      valid: false,
      slug,
      status: 'INVALID',
      message: 'Use lowercase letters, numbers, and single hyphens only (no spaces or special characters).',
    };
  }
  if (slug.length < 4 || slug.length > 20) {
    return {
      valid: false,
      slug,
      status: 'INVALID',
      message: 'Slug must be between 4 and 20 characters (prefer 4–16 characters).',
    };
  }
  if (!SLUG_FORMAT_REGEX.test(slug)) {
    return {
      valid: false,
      slug,
      status: 'INVALID',
      message: 'Slug must start and end with a letter or number.',
    };
  }
  return { valid: true, slug, status: 'AVAILABLE', message: 'Format is valid.' };
}

/**
 * Generates a short, memorable slug from the official hostel name:
 *  - "Indeyes Boys Hostel"      -> "indeyes"
 *  - "Sunrise Girls Hostel"     -> "sunrise"
 *  - "Green Residency Hostel"   -> "green"
 *  - "City Pride Boys Hostel"   -> "citypride"
 */
function suggestShortSlug(name) {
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

function buildCityCode(city) {
  const clean = String(city || '').toLowerCase().replace(/[^a-z\s]/g, ' ').trim();
  if (!clean) return '';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words[0] === 'bhopal') return 'bpl';
  if (words[0] === 'indore') return 'ind';
  if (words[0] === 'bengaluru' || words[0] === 'bangalore') return 'blr';
  if (words[0] === 'hyderabad') return 'hyd';
  if (words[0] === 'mumbai') return 'bom';
  if (words[0] === 'delhi') return 'del';
  if (words[0] === 'jaipur') return 'jpr';
  if (words[0] === 'pune') return 'pnq';
  if (words.length >= 2) {
    return (words[0][0] + words[1][0] + (words[2]?.[0] || words[1][1] || '')).slice(0, 3);
  }
  return words[0].slice(0, 3);
}

function buildAlternativeSlugs(baseSlug, city, takenSet = new Set()) {
  const base = normalizeSlugInput(baseSlug).slice(0, 14) || 'hostel';
  const cityCode = buildCityCode(city);

  const rawCandidates = [
    cityCode ? `${base}-${cityCode}` : null,
    `${base}-res`,
    `${base}-02`,
    `${base}-03`,
    `${base}-hq`,
    `${base}-stay`,
    `${base}-04`,
  ].filter(Boolean);

  const suggestions = [];
  for (const cand of rawCandidates) {
    const normalized = normalizeSlugInput(cand).slice(0, 20).replace(/-+$/g, '');
    if (
      normalized.length >= 4 &&
      normalized !== base &&
      !isReservedSlug(normalized) &&
      !takenSet.has(normalized) &&
      !suggestions.includes(normalized)
    ) {
      suggestions.push(normalized);
    }
    if (suggestions.length >= 4) break;
  }
  return suggestions;
}

module.exports = {
  RESERVED_SYSTEM_SLUGS,
  SLUG_FORMAT_REGEX,
  normalizeSlugInput,
  isReservedSlug,
  validateSlugFormat,
  suggestShortSlug,
  buildAlternativeSlugs,
};
