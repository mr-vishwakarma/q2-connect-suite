/**
 * Real-data completion calculator, draft/published snapshot helpers,
 * and public-profile serializer for the multi-tenant editorial
 * Hostel Identity Page system (`hosteliq.in/:hostelSlug`).
 */

const { validateSlugFormat } = require('./slug.util');

const PUBLIC_PROFILE_STATUSES = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'READY_FOR_REVIEW',
  'PUBLISHED',
  'UNPUBLISHED',
];

const DEFAULT_BRAND_THEME = Object.freeze({
  primaryColor: '#143d2b',
  accentColor: '#b89b5e',
  surfaceColor: '#faf8f3',
});

const CANONICAL_PUBLIC_BASE_URL = (
  process.env.SITE_URL ||
  process.env.FRONTEND_URL ||
  'https://hosteliq.in'
)
  .replace(/\/+$/, '')
  .replace('://www.hosteliq.in', '://hosteliq.in');

const ALLOWED_HIGHLIGHT_ICONS = new Set([
  'shield',
  'sparkles',
  'users',
  'book',
  'utensils',
  'home',
  'leaf',
  'award',
  'clock',
  'heart',
]);

const ALLOWED_NEARBY_CATEGORIES = new Set([
  'college',
  'hospital',
  'bus',
  'railway',
  'market',
  'pharmacy',
  'shopping',
  'landmark',
  'park',
]);

function buildCanonicalPublicUrl(slug) {
  if (!slug) return CANONICAL_PUBLIC_BASE_URL;
  return `${CANONICAL_PUBLIC_BASE_URL}/${slug}`;
}

function sanitizeSafeUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizeHexColor(raw, fallback = '') {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

/**
 * Validates and parses YouTube, Vimeo, or direct MP4/WebM video URLs.
 * Returns normalized safe URL or '' when unsupported/unsafe.
 */
function sanitizeVideoUrl(raw) {
  const safe = sanitizeSafeUrl(raw);
  if (!safe) return '';
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname;
    if (
      host === 'youtu.be' ||
      host.endsWith('youtube.com') ||
      host.endsWith('youtube-nocookie.com') ||
      host.endsWith('vimeo.com')
    ) {
      return safe;
    }
    if (/\.(mp4|webm|ogg)$/i.test(path)) {
      return safe;
    }
    return '';
  } catch {
    return '';
  }
}

function mergeAmenities(orgAmenities, hostelAmenities) {
  const seen = new Set();
  const merged = [];
  for (const source of [orgAmenities || [], hostelAmenities || []]) {
    for (const item of source) {
      const trimmed = String(item || '').trim();
      const key = trimmed.toUpperCase();
      if (trimmed && !seen.has(key)) {
        seen.add(key);
        merged.push(trimmed);
      }
    }
  }
  return merged.slice(0, 20);
}

function normalizeHeroHighlight(input) {
  if (!input || typeof input !== 'object') return null;
  const eyebrow = String(input.eyebrow || '').trim().slice(0, 40);
  const title = String(input.title || '').trim().slice(0, 60);
  const subtitle = String(input.subtitle || '').trim().slice(0, 160);
  if (!title) return null;
  return { eyebrow, title, subtitle };
}

function normalizeHighlights(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const title = String(item.title || '').trim().slice(0, 60);
      if (!title) return null;
      const rawIcon = String(item.icon || 'shield').trim().toLowerCase();
      return {
        icon: ALLOWED_HIGHLIGHT_ICONS.has(rawIcon) ? rawIcon : 'shield',
        title,
        subtitle: String(item.subtitle || '').trim().slice(0, 120),
      };
    })
    .filter(Boolean)
    .slice(0, 4);
}

function normalizeAccommodationCards(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const title = String(item.title || '').trim().slice(0, 80);
      if (!title) return null;
      const safeImage = sanitizeSafeUrl(item.imageUrl);
      return {
        title,
        category: String(item.category || 'Rooms').trim().slice(0, 40) || 'Rooms',
        description: String(item.description || '').trim().slice(0, 320),
        sharingLabel: String(item.sharingLabel || '').trim().slice(0, 50),
        imageUrl: safeImage,
        imageFileId: typeof item.imageFileId === 'string' ? item.imageFileId.trim() : '',
      };
    })
    .filter(Boolean)
    .slice(0, 9);
}

function normalizeNearbyDestinations(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const label = String(item.label || '').trim().slice(0, 80);
      if (!label) return null;
      const rawCat = String(item.category || 'landmark').trim().toLowerCase();
      return {
        category: ALLOWED_NEARBY_CATEGORIES.has(rawCat) ? rawCat : 'landmark',
        label,
        distance: String(item.distance || '').trim().slice(0, 40),
      };
    })
    .filter(Boolean)
    .slice(0, 12);
}

function isValidPublicEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function isValidPublicContact(publicPhone, publicEmail) {
  const phoneDigits = String(publicPhone || '').replace(/\D/g, '');
  const email = String(publicEmail || '').trim();
  return phoneDigits.length >= 7 || isValidPublicEmail(email);
}

const HOSTEL_PROFILE_SECTION_FIELDS = Object.freeze({
  identity: [
    'logo',
    'logoFileId',
    'coverImage',
    'coverImageFileId',
    'tagline',
    'heroHeadline',
    'heroHighlight',
    'aboutHeading',
    'aboutImage',
    'aboutImageFileId',
    'aboutVideoUrl',
    'highlights',
    'description',
    'diningInfo',
    'accommodationInfo',
  ],
  spaces: ['accommodationCards', 'galleryImages'],
  facilities: ['amenities', 'amenitiesBgImage', 'amenitiesBgImageFileId'],
  location: [
    'address',
    'city',
    'state',
    'pincode',
    'publicPhone',
    'publicEmail',
    'googleMapsUrl',
    'website',
    'nearbyDestinations',
    'locationMapImage',
    'locationMapImageFileId',
  ],
  theme: ['brandTheme'],
});

const WARDEN_RESTRICTED_PROFILE_FIELDS = Object.freeze(['logo', 'logoFileId']);

function mergeBrandTheme(existing, patch) {
  const base = normalizeBrandTheme(existing);
  if (!patch || typeof patch !== 'object') {
    return base;
  }
  return {
    primaryColor:
      patch.primaryColor !== undefined
        ? sanitizeHexColor(patch.primaryColor, base.primaryColor)
        : base.primaryColor,
    accentColor:
      patch.accentColor !== undefined
        ? sanitizeHexColor(patch.accentColor, base.accentColor)
        : base.accentColor,
    surfaceColor:
      patch.surfaceColor !== undefined
        ? sanitizeHexColor(patch.surfaceColor, base.surfaceColor)
        : base.surfaceColor,
  };
}

function normalizeBrandTheme(theme) {
  if (!theme || typeof theme !== 'object') {
    return { ...DEFAULT_BRAND_THEME };
  }
  return {
    primaryColor: sanitizeHexColor(theme.primaryColor, DEFAULT_BRAND_THEME.primaryColor),
    accentColor: sanitizeHexColor(theme.accentColor, DEFAULT_BRAND_THEME.accentColor),
    surfaceColor: sanitizeHexColor(theme.surfaceColor, DEFAULT_BRAND_THEME.surfaceColor),
  };
}

/**
 * Computes completion percentage strictly from real combined Organization + primary Hostel fields.
 * Per editorial publication rules, core identity + address + description + public contact are required,
 * while logo/cover/tagline/amenities/about/spaces/nearby remain optional with tasteful fallbacks.
 */
function computePublicProfileCompletion(org, primaryHostel = null) {
  const name = String(org?.name || '').trim();
  const slugValid = validateSlugFormat(org?.slug || '').valid;
  const address = String(org?.address || primaryHostel?.address || '').trim();
  const city = String(org?.city || primaryHostel?.city || '').trim();
  const state = String(org?.state || primaryHostel?.state || '').trim();
  const description = String(org?.description || '').trim();
  const publicPhone = String(org?.publicPhone || '').trim();
  const publicEmail = String(org?.publicEmail || '').trim();

  const logo = String(org?.logo !== undefined ? org.logo : (primaryHostel?.logo || '')).trim();
  const coverImage = String(org?.coverImage || '').trim();
  const tagline = String(org?.tagline !== undefined ? org.tagline : (primaryHostel?.tagline || '')).trim();
  const amenities =
    org?.publicProfileStatus && org.publicProfileStatus !== 'NOT_STARTED' && Array.isArray(org?.amenities)
      ? mergeAmenities(org.amenities)
      : mergeAmenities(org?.amenities, primaryHostel?.amenities);

  const requiredChecks = [
    { key: 'name', label: 'Official hostel name', section: 'onboarding', completed: name.length >= 2 },
    { key: 'slug', label: 'Approved public slug', section: 'onboarding', completed: slugValid },
    {
      key: 'location',
      label: 'Public city & state',
      section: 'location',
      completed: Boolean(city && state),
    },
    {
      key: 'description',
      label: 'Public description (min 20 chars)',
      section: 'identity',
      completed: description.length >= 20,
    },
    {
      key: 'publicContact',
      label: 'At least one public contact (phone or email)',
      section: 'contact',
      completed: isValidPublicContact(publicPhone, publicEmail),
    },
  ];

  const optionalChecks = [
    { key: 'logo', label: 'Hostel logo', completed: Boolean(logo) },
    { key: 'coverImage', label: 'Hero cover image', completed: Boolean(coverImage) },
    { key: 'tagline', label: 'Hostel tagline', completed: tagline.length >= 4 },
    { key: 'aboutImage', label: 'About section photo', completed: Boolean(String(org?.aboutImage || '').trim()) },
    { key: 'amenities', label: 'Facilities & amenities', completed: amenities.length >= 1 },
    {
      key: 'accommodationCards',
      label: 'Accommodation & space cards',
      completed: Array.isArray(org?.accommodationCards) && org.accommodationCards.length > 0,
    },
    {
      key: 'nearbyDestinations',
      label: 'Nearby destinations',
      completed: Array.isArray(org?.nearbyDestinations) && org.nearbyDestinations.length > 0,
    },
    {
      key: 'galleryImages',
      label: 'Photo gallery',
      completed: Array.isArray(org?.galleryImages) && org.galleryImages.length > 0,
    },
    { key: 'googleMapsUrl', label: 'Google Maps link', completed: Boolean(String(org?.googleMapsUrl || '').trim()) },
    { key: 'streetAddress', label: 'Street address & landmark', completed: Boolean(address) },
    { key: 'aboutVideoUrl', label: 'Hostel video URL', completed: Boolean(sanitizeVideoUrl(org?.aboutVideoUrl)) },
    { key: 'diningInfo', label: 'Dining / meal information', completed: Boolean(String(org?.diningInfo || '').trim()) },
  ];

  const completedRequired = requiredChecks.filter((c) => c.completed);
  const missingRequired = requiredChecks.filter((c) => !c.completed);
  const percentage = Math.round((completedRequired.length / requiredChecks.length) * 100);
  const isReady = missingRequired.length === 0;

  const normalizedTheme = normalizeBrandTheme(org?.brandTheme);
  const hasCustomTheme =
    normalizedTheme.primaryColor !== DEFAULT_BRAND_THEME.primaryColor ||
    normalizedTheme.accentColor !== DEFAULT_BRAND_THEME.accentColor ||
    normalizedTheme.surfaceColor !== DEFAULT_BRAND_THEME.surfaceColor;

  const ownerFieldsTouched =
    Boolean(logo) ||
    Boolean(coverImage) ||
    Boolean(tagline) ||
    Boolean(description) ||
    Boolean(publicPhone) ||
    Boolean(publicEmail) ||
    Boolean(String(org?.aboutHeading || '').trim()) ||
    Boolean(String(org?.aboutImage || '').trim()) ||
    Boolean(sanitizeVideoUrl(org?.aboutVideoUrl)) ||
    Boolean(String(org?.heroHeadline || '').trim()) ||
    Boolean(normalizeHeroHighlight(org?.heroHighlight)) ||
    (Array.isArray(org?.highlights) && org.highlights.length > 0) ||
    amenities.length > 0 ||
    Boolean(String(org?.amenitiesBgImage || '').trim()) ||
    (Array.isArray(org?.accommodationCards) && org.accommodationCards.length > 0) ||
    (Array.isArray(org?.nearbyDestinations) && org.nearbyDestinations.length > 0) ||
    (Array.isArray(org?.galleryImages) && org.galleryImages.length > 0) ||
    Boolean(String(org?.diningInfo || '').trim()) ||
    Boolean(String(org?.accommodationInfo || '').trim()) ||
    Boolean(String(org?.locationMapImage || '').trim()) ||
    Boolean(String(org?.googleMapsUrl || '').trim()) ||
    Boolean(String(org?.website || '').trim()) ||
    hasCustomTheme;

  let derivedStatus = 'NOT_STARTED';
  if (isReady) {
    derivedStatus = 'READY_FOR_REVIEW';
  } else if (ownerFieldsTouched) {
    derivedStatus = 'IN_PROGRESS';
  }

  return {
    percentage,
    completedCount: completedRequired.length,
    totalRequired: requiredChecks.length,
    isReady,
    requiredChecks,
    missingRequired: missingRequired.map((c) => ({ key: c.key, label: c.label, section: c.section })),
    optionalChecks,
    derivedStatus,
  };
}

/**
 * Resolves the next publication lifecycle status when the Hostel Owner saves profile edits.
 * Preserves Super Admin's explicit PUBLISHED / UNPUBLISHED authority.
 */
function resolveNextPublicStatus(currentStatus, completion) {
  if (currentStatus === 'PUBLISHED') return 'PUBLISHED';
  if (currentStatus === 'UNPUBLISHED') return 'UNPUBLISHED';
  return completion.derivedStatus;
}

/**
 * Strictly public-safe serializer — NEVER exposes KYC/Aadhaar/GST/PAN/private admin email or warden phone.
 */
function serializePublicIdentity(org, activeHostels = []) {
  const primary = activeHostels[0] || null;
  const amenities = mergeAmenities(org?.amenities, primary?.amenities);
  const totalCapacity = activeHostels.reduce((sum, h) => sum + (Number(h?.capacity) || 0), 0);
  const totalRooms = activeHostels.reduce((sum, h) => sum + (Number(h?.totalRooms) || 0), 0);
  const hasMess = activeHostels.some((h) => h?.settings?.hasMess !== false);

  const safeBranches = activeHostels.map((h) => ({
    id: String(h._id),
    name: h.name || '',
    city: h.city || org?.city || '',
    state: h.state || org?.state || '',
    address: h.address || '',
    genderType: h.genderType || 'GIRLS',
    capacity: Number(h.capacity) || 0,
    totalRooms: Number(h.totalRooms) || 0,
  }));

  const galleryImages = Array.isArray(org?.galleryImages)
    ? org.galleryImages
        .filter((img) => img && typeof img.url === 'string' && sanitizeSafeUrl(img.url))
        .map((img) => ({
          url: sanitizeSafeUrl(img.url),
          caption: img.caption || '',
        }))
    : [];

  const accommodationCards = normalizeAccommodationCards(org?.accommodationCards).map(
    ({ title, category, description, sharingLabel, imageUrl }) => ({
      title,
      category,
      description,
      sharingLabel,
      imageUrl: imageUrl || null,
    })
  );

  return {
    name: org.name,
    slug: org.slug,
    canonicalUrl: buildCanonicalPublicUrl(org.slug),
    logo: sanitizeSafeUrl(org.logo || primary?.logo || '') || null,
    coverImage: sanitizeSafeUrl(org.coverImage || '') || null,
    tagline: org.tagline || primary?.tagline || null,
    heroHeadline: org.heroHeadline || null,
    heroHighlight: normalizeHeroHighlight(org.heroHighlight),
    aboutHeading: org.aboutHeading || null,
    aboutImage: sanitizeSafeUrl(org.aboutImage || '') || null,
    aboutVideoUrl: sanitizeVideoUrl(org.aboutVideoUrl) || null,
    highlights: normalizeHighlights(org.highlights),
    description: org.description || null,
    amenities,
    amenitiesBgImage: sanitizeSafeUrl(org.amenitiesBgImage || '') || null,
    accommodationCards,
    galleryImages,
    diningInfo: org.diningInfo || null,
    accommodationInfo: org.accommodationInfo || null,
    locationMapImage: sanitizeSafeUrl(org.locationMapImage || '') || null,
    nearbyDestinations: normalizeNearbyDestinations(org.nearbyDestinations),
    brandTheme: normalizeBrandTheme(org.brandTheme),
    address: org.address || primary?.address || null,
    city: org.city || primary?.city || null,
    state: org.state || primary?.state || null,
    pincode: org.pincode || primary?.pincode || null,
    country: org.country || primary?.country || 'India',
    publicPhone: org.publicPhone || null,
    publicEmail: org.publicEmail || null,
    googleMapsUrl: sanitizeSafeUrl(org.googleMapsUrl || '') || null,
    website: sanitizeSafeUrl(org.website || '') || null,
    genderType: primary?.genderType || null,
    capacity: totalCapacity || null,
    totalRooms: totalRooms || null,
    hasMess: activeHostels.length > 0 ? hasMess : null,
    curfewTime: primary?.settings?.curfewTime || null,
    branches: safeBranches,
    publicProfileStatus: org.publicProfileStatus || 'NOT_STARTED',
    updatedAt: org.publicProfileUpdatedAt || org.updatedAt || null,
    publishedAt: org.publicProfilePublishedAt || null,
  };
}

/**
 * Extracts raw working-draft public fields to freeze inside `publishedSnapshot`
 * (or restore back to working fields if Super Admin discards pending edits).
 */
function pickEditableSnapshot(org) {
  return {
    logo: org.logo || '',
    logoFileId: org.logoFileId || '',
    coverImage: org.coverImage || '',
    coverImageFileId: org.coverImageFileId || '',
    tagline: org.tagline || '',
    heroHeadline: org.heroHeadline || '',
    heroHighlight: normalizeHeroHighlight(org.heroHighlight) || undefined,
    aboutHeading: org.aboutHeading || '',
    aboutImage: org.aboutImage || '',
    aboutImageFileId: org.aboutImageFileId || '',
    aboutVideoUrl: org.aboutVideoUrl || '',
    highlights: normalizeHighlights(org.highlights),
    description: org.description || '',
    amenities: Array.isArray(org.amenities) ? [...org.amenities] : [],
    amenitiesBgImage: org.amenitiesBgImage || '',
    amenitiesBgImageFileId: org.amenitiesBgImageFileId || '',
    accommodationCards: normalizeAccommodationCards(org.accommodationCards),
    galleryImages: Array.isArray(org.galleryImages)
      ? org.galleryImages.map((g) => ({
          url: g.url || '',
          fileId: g.fileId || '',
          caption: g.caption || '',
        }))
      : [],
    diningInfo: org.diningInfo || '',
    accommodationInfo: org.accommodationInfo || '',
    locationMapImage: org.locationMapImage || '',
    locationMapImageFileId: org.locationMapImageFileId || '',
    nearbyDestinations: normalizeNearbyDestinations(org.nearbyDestinations),
    brandTheme: normalizeBrandTheme(org.brandTheme),
    address: org.address || '',
    city: org.city || '',
    state: org.state || '',
    pincode: org.pincode || '',
    publicPhone: org.publicPhone || '',
    publicEmail: org.publicEmail || '',
    googleMapsUrl: org.googleMapsUrl || '',
    website: org.website || '',
  };
}

function applyPublicIdentitySnapshot(org, activeHostels = []) {
  const snap = org.publishedSnapshot;
  if (snap && typeof snap === 'object' && snap.name) {
    const { _draftBackup: _omit, ...publicSnap } = snap;
    return {
      ...publicSnap,
      slug: org.slug,
      canonicalUrl: buildCanonicalPublicUrl(org.slug),
      publicProfileStatus: org.publicProfileStatus || 'PUBLISHED',
      publishedAt: org.publicProfilePublishedAt || snap.publishedAt || null,
    };
  }
  return serializePublicIdentity(org, activeHostels);
}

module.exports = {
  PUBLIC_PROFILE_STATUSES,
  DEFAULT_BRAND_THEME,
  HOSTEL_PROFILE_SECTION_FIELDS,
  WARDEN_RESTRICTED_PROFILE_FIELDS,
  CANONICAL_PUBLIC_BASE_URL,
  buildCanonicalPublicUrl,
  mergeAmenities,
  isValidPublicContact,
  computePublicProfileCompletion,
  resolveNextPublicStatus,
  serializePublicIdentity,
  sanitizeSafeUrl,
  sanitizeHexColor,
  sanitizeVideoUrl,
  normalizeHeroHighlight,
  normalizeHighlights,
  normalizeAccommodationCards,
  normalizeNearbyDestinations,
  normalizeBrandTheme,
  mergeBrandTheme,
  pickEditableSnapshot,
  applyPublicIdentitySnapshot,
};
