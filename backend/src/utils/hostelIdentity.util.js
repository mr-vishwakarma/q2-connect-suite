/**
 * Real-data completion calculator and public-profile serializer
 * for the multi-tenant Hostel Identity Page system (`hosteliq.in/:hostelSlug`).
 */

const { validateSlugFormat } = require('./slug.util');

const PUBLIC_PROFILE_STATUSES = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'READY_FOR_REVIEW',
  'PUBLISHED',
  'UNPUBLISHED',
];

const CANONICAL_PUBLIC_BASE_URL = (
  process.env.SITE_URL ||
  process.env.FRONTEND_URL ||
  'https://hosteliq.in'
)
  .replace(/\/+$/, '')
  .replace('://www.hosteliq.in', '://hosteliq.in');

function buildCanonicalPublicUrl(slug) {
  if (!slug) return CANONICAL_PUBLIC_BASE_URL;
  return `${CANONICAL_PUBLIC_BASE_URL}/${slug}`;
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
  return merged.slice(0, 16);
}

/**
 * Computes completion percentage strictly from real combined Organization + primary Hostel fields.
 * Never hardcodes completion.
 */
function computePublicProfileCompletion(org, primaryHostel = null) {
  const name = String(org?.name || '').trim();
  const slugValid = validateSlugFormat(org?.slug || '').valid;
  const address = String(org?.address || primaryHostel?.address || '').trim();
  const city = String(org?.city || primaryHostel?.city || '').trim();
  const state = String(org?.state || primaryHostel?.state || '').trim();
  const logo = String(org?.logo || primaryHostel?.logo || '').trim();
  const tagline = String(org?.tagline || primaryHostel?.tagline || '').trim();
  const description = String(org?.description || '').trim();
  const coverImage = String(org?.coverImage || '').trim();
  const amenities = mergeAmenities(org?.amenities, primaryHostel?.amenities);

  const requiredChecks = [
    { key: 'name', label: 'Official hostel name', section: 'onboarding', completed: name.length >= 2 },
    { key: 'slug', label: 'Approved public slug', section: 'onboarding', completed: slugValid },
    {
      key: 'location',
      label: 'Address, city & state',
      section: 'onboarding',
      completed: Boolean(address && city && state),
    },
    { key: 'logo', label: 'Hostel logo', section: 'branding', completed: Boolean(logo) },
    { key: 'coverImage', label: 'Cover image', section: 'branding', completed: Boolean(coverImage) },
    { key: 'tagline', label: 'Hostel tagline', section: 'identity', completed: tagline.length >= 4 },
    {
      key: 'description',
      label: 'Short description (min 20 chars)',
      section: 'identity',
      completed: description.length >= 20,
    },
    {
      key: 'amenities',
      label: 'At least one facility / amenity',
      section: 'facilities',
      completed: amenities.length >= 1,
    },
  ];

  const optionalChecks = [
    {
      key: 'galleryImages',
      label: 'Additional photographs',
      completed: Array.isArray(org?.galleryImages) && org.galleryImages.length > 0,
    },
    { key: 'diningInfo', label: 'Dining / meal information', completed: Boolean(String(org?.diningInfo || '').trim()) },
    {
      key: 'accommodationInfo',
      label: 'Accommodation details',
      completed: Boolean(String(org?.accommodationInfo || '').trim()),
    },
    { key: 'publicPhone', label: 'Public reception phone', completed: Boolean(String(org?.publicPhone || '').trim()) },
    { key: 'publicEmail', label: 'Public contact email', completed: Boolean(String(org?.publicEmail || '').trim()) },
    { key: 'googleMapsUrl', label: 'Google Maps link', completed: Boolean(String(org?.googleMapsUrl || '').trim()) },
    { key: 'website', label: 'Website link', completed: Boolean(String(org?.website || '').trim()) },
  ];

  const completedRequired = requiredChecks.filter((c) => c.completed);
  const missingRequired = requiredChecks.filter((c) => !c.completed);
  const percentage = Math.round((completedRequired.length / requiredChecks.length) * 100);
  const isReady = missingRequired.length === 0;

  // Owner-contributed signals determine NOT_STARTED vs IN_PROGRESS
  const ownerFieldsTouched =
    Boolean(coverImage) ||
    Boolean(tagline) ||
    Boolean(description) ||
    (Array.isArray(org?.galleryImages) && org.galleryImages.length > 0) ||
    Boolean(String(org?.diningInfo || '').trim()) ||
    Boolean(String(org?.accommodationInfo || '').trim()) ||
    Boolean(String(org?.publicPhone || '').trim()) ||
    Boolean(String(org?.publicEmail || '').trim()) ||
    Boolean(String(org?.googleMapsUrl || '').trim()) ||
    Boolean(String(org?.website || '').trim());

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
        .filter((img) => img && typeof img.url === 'string' && /^https?:\/\//i.test(img.url))
        .map((img) => ({
          url: img.url,
          caption: img.caption || '',
        }))
    : [];

  return {
    name: org.name,
    slug: org.slug,
    canonicalUrl: buildCanonicalPublicUrl(org.slug),
    logo: org.logo || primary?.logo || null,
    coverImage: org.coverImage || null,
    tagline: org.tagline || primary?.tagline || null,
    description: org.description || null,
    amenities,
    galleryImages,
    diningInfo: org.diningInfo || null,
    accommodationInfo: org.accommodationInfo || null,
    address: org.address || primary?.address || null,
    city: org.city || primary?.city || null,
    state: org.state || primary?.state || null,
    pincode: org.pincode || primary?.pincode || null,
    country: org.country || primary?.country || 'India',
    publicPhone: org.publicPhone || null,
    publicEmail: org.publicEmail || null,
    googleMapsUrl: org.googleMapsUrl || null,
    website: org.website || null,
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

module.exports = {
  PUBLIC_PROFILE_STATUSES,
  CANONICAL_PUBLIC_BASE_URL,
  buildCanonicalPublicUrl,
  mergeAmenities,
  computePublicProfileCompletion,
  resolveNextPublicStatus,
  serializePublicIdentity,
  sanitizeSafeUrl,
};
