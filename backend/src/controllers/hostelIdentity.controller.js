const mongoose = require('mongoose');
const Organization = require('../models/Organization');
const Hostel = require('../models/Hostel');
const AuditLog = require('../models/AuditLog');
const cacheService = require('../services/cache.service');
const {
  validateSlugFormat,
  suggestShortSlug,
  buildAlternativeSlugs,
} = require('../utils/slug.util');
const {
  DEFAULT_BRAND_THEME,
  buildCanonicalPublicUrl,
  mergeAmenities,
  computePublicProfileCompletion,
  resolveNextPublicStatus,
  serializePublicIdentity,
  sanitizeSafeUrl,
  sanitizeVideoUrl,
  normalizeHeroHighlight,
  normalizeHighlights,
  normalizeAccommodationCards,
  normalizeNearbyDestinations,
  normalizeBrandTheme,
  pickEditableSnapshot,
  applyPublicIdentitySnapshot,
} = require('../utils/hostelIdentity.util');

const MAX_GALLERY_IMAGES = 8;
const MAX_AMENITIES = 20;

const PUBLIC_ORG_SELECT =
  'name slug slugAliases logo coverImage tagline heroHeadline heroHighlight aboutHeading aboutImage aboutVideoUrl highlights description amenities amenitiesBgImage accommodationCards galleryImages diningInfo accommodationInfo locationMapImage nearbyDestinations brandTheme address city state pincode country publicPhone publicEmail googleMapsUrl website status publicProfileStatus publishedSnapshot hasPendingChanges pendingChangesSubmittedAt publicProfileUpdatedAt publicProfilePublishedAt updatedAt';

function invalidatePublicIdentityCaches() {
  return cacheService.invalidateKeys([
    cacheService.CACHE_KEYS.publicDirectoryEligibleOrgs(),
    cacheService.CACHE_KEYS.publicDirectoryFacets(),
    cacheService.CACHE_KEYS.publicSitemapXml(),
  ]);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

async function findSlugConflict(slug, excludeOrgId = null) {
  const query = {
    isDeleted: { $ne: true },
    $or: [{ slug }, { slugAliases: slug }],
  };
  if (excludeOrgId && mongoose.isValidObjectId(excludeOrgId)) {
    query._id = { $ne: excludeOrgId };
  }
  return Organization.findOne(query).select('_id name slug slugAliases').lean();
}

async function getTakenSlugsSet(candidates, excludeOrgId = null) {
  if (!Array.isArray(candidates) || candidates.length === 0) return new Set();
  const query = {
    isDeleted: { $ne: true },
    $or: [{ slug: { $in: candidates } }, { slugAliases: { $in: candidates } }],
  };
  if (excludeOrgId && mongoose.isValidObjectId(excludeOrgId)) {
    query._id = { $ne: excludeOrgId };
  }
  const docs = await Organization.find(query).select('slug slugAliases').lean();
  const taken = new Set();
  for (const d of docs) {
    if (d.slug) taken.add(d.slug);
    if (Array.isArray(d.slugAliases)) {
      for (const a of d.slugAliases) taken.add(a);
    }
  }
  return taken;
}

async function logAudit(req, action, orgId, details = {}) {
  try {
    await AuditLog.create({
      actorId: req.user?._id || null,
      actorName: req.user?.name || req.user?.username || 'System',
      actorEmail: req.user?.email || undefined,
      actorRole: req.user?.role || 'super_admin',
      organizationId: orgId || null,
      action,
      entityType: 'ORGANIZATION',
      entityId: orgId ? String(orgId) : null,
      newValue: details,
      timestamp: new Date(),
    });
  } catch (err) {
    console.warn('[hostelIdentity] AuditLog write skipped:', err.message);
  }
}

/**
 * GET /api/public/identity/:slug
 * Public unauthenticated lookup for root-level hostel URLs (`hosteliq.in/:hostelSlug`).
 * Serves `publishedSnapshot` when available so Owner edits awaiting approval never leak live.
 */
exports.getPublicIdentityBySlug = async (req, res, next) => {
  try {
    const rawSlug = String(req.params.slug || '').trim().toLowerCase();
    const validation = validateSlugFormat(rawSlug);
    if (!validation.valid) {
      return res.status(404).json({
        success: false,
        code: 'HOSTEL_NOT_FOUND',
        message: 'Hostel page not found.',
      });
    }

    const slug = validation.slug;
    const org = await Organization.findOne({
      isDeleted: { $ne: true },
      $or: [{ slug }, { slugAliases: slug }],
    })
      .select(PUBLIC_ORG_SELECT)
      .lean();

    if (!org || org.status === 'SUSPENDED' || org.status === 'CANCELLED' || org.status === 'ARCHIVED') {
      return res.status(404).json({
        success: false,
        code: 'HOSTEL_NOT_FOUND',
        message: 'Hostel page not found.',
      });
    }

    const isAliasHit = org.slug !== slug;

    if (org.publicProfileStatus !== 'PUBLISHED') {
      const code =
        org.publicProfileStatus === 'UNPUBLISHED' ? 'HOSTEL_UNPUBLISHED' : 'HOSTEL_INCOMPLETE';
      return res.status(403).json({
        success: false,
        code,
        message:
          code === 'HOSTEL_UNPUBLISHED'
            ? 'This hostel identity page is currently unavailable.'
            : 'This hostel profile is still being completed.',
        canonicalSlug: isAliasHit ? org.slug : undefined,
        name: org.name,
      });
    }

    const activeHostels =
      org.publishedSnapshot && org.publishedSnapshot.name
        ? []
        : await Hostel.find({
            organizationId: org._id,
            status: 'ACTIVE',
            isDeleted: { $ne: true },
          })
            .select(
              'name city state pincode country address genderType capacity totalRooms amenities logo tagline settings.hasMess settings.curfewTime'
            )
            .sort({ createdAt: 1 })
            .lean();

    res.set('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=300');
    return res.status(200).json({
      success: true,
      canonicalSlug: org.slug,
      redirectToSlug: isAliasHit ? org.slug : null,
      data: applyPublicIdentitySnapshot(org, activeHostels),
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/super-admin/slug-check?slug=&name=&city=&excludeOrgId=
 */
exports.checkSlugAvailability = async (req, res, next) => {
  try {
    const rawName = String(req.query.name || '').trim();
    const rawCity = String(req.query.city || '').trim();
    const excludeOrgId = req.query.excludeOrgId ? String(req.query.excludeOrgId) : null;
    const rawSlug =
      req.query.slug !== undefined && String(req.query.slug).trim() !== ''
        ? String(req.query.slug)
        : suggestShortSlug(rawName);

    const validation = validateSlugFormat(rawSlug);
    if (!validation.valid) {
      const baseForAlts = validation.slug || suggestShortSlug(rawName) || 'hostel';
      const candidateAlts = buildAlternativeSlugs(baseForAlts, rawCity);
      const takenSet = await getTakenSlugsSet(candidateAlts, excludeOrgId);
      const suggestions = buildAlternativeSlugs(baseForAlts, rawCity, takenSet);

      return res.status(200).json({
        success: true,
        data: {
          slug: validation.slug,
          canonicalUrl: buildCanonicalPublicUrl(validation.slug),
          status: validation.status,
          message: validation.message,
          suggestions,
        },
      });
    }

    const conflict = await findSlugConflict(validation.slug, excludeOrgId);
    if (conflict) {
      const rawCandidates = [
        ...buildAlternativeSlugs(validation.slug, rawCity),
        `${validation.slug}-stay`,
        `${validation.slug}-05`,
      ];
      const takenSet = await getTakenSlugsSet(rawCandidates, excludeOrgId);
      const suggestions = buildAlternativeSlugs(validation.slug, rawCity, takenSet);

      return res.status(200).json({
        success: true,
        data: {
          slug: validation.slug,
          canonicalUrl: buildCanonicalPublicUrl(validation.slug),
          status: 'TAKEN',
          message: `"/${validation.slug}" is already in use by ${conflict.name}.`,
          suggestions,
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        slug: validation.slug,
        canonicalUrl: buildCanonicalPublicUrl(validation.slug),
        status: 'AVAILABLE',
        message: `"/${validation.slug}" is available.`,
        suggestions: [],
      },
    });
  } catch (err) {
    return next(err);
  }
};

function buildCombinedManagementPayload(org, activeHostels) {
  const primary = activeHostels[0] || null;
  const completion = computePublicProfileCompletion(org, primary);
  const publicData = serializePublicIdentity(org, activeHostels);

  return {
    organizationId: String(org._id),
    name: org.name,
    slug: org.slug,
    slugAliases: Array.isArray(org.slugAliases) ? org.slugAliases : [],
    canonicalUrl: buildCanonicalPublicUrl(org.slug),
    organizationStatus: org.status,
    publicProfileStatus: org.publicProfileStatus || completion.derivedStatus,
    hasPendingChanges: Boolean(org.hasPendingChanges),
    pendingChangesSubmittedAt: org.pendingChangesSubmittedAt || null,
    publicProfileUpdatedAt: org.publicProfileUpdatedAt || org.updatedAt || null,
    publicProfilePublishedAt: org.publicProfilePublishedAt || null,
    completion,
    onboardingSnapshot: {
      name: org.name,
      slug: org.slug,
      address: org.address || primary?.address || '',
      city: org.city || primary?.city || '',
      state: org.state || primary?.state || '',
      pincode: org.pincode || primary?.pincode || '',
      country: org.country || primary?.country || 'India',
      contactEmail: org.contactEmail || '',
      phone: org.phone || '',
      branchCount: activeHostels.length,
      primaryBranchName: primary?.name || '',
      genderType: primary?.genderType || null,
      capacity: activeHostels.reduce((sum, h) => sum + (Number(h?.capacity) || 0), 0),
      totalRooms: activeHostels.reduce((sum, h) => sum + (Number(h?.totalRooms) || 0), 0),
    },
    editableFields: {
      logo: org.logo || primary?.logo || '',
      logoFileId: org.logoFileId || '',
      coverImage: org.coverImage || '',
      coverImageFileId: org.coverImageFileId || '',
      tagline: org.tagline || primary?.tagline || '',
      heroHeadline: org.heroHeadline || '',
      heroHighlight: normalizeHeroHighlight(org.heroHighlight),
      aboutHeading: org.aboutHeading || '',
      aboutImage: org.aboutImage || '',
      aboutImageFileId: org.aboutImageFileId || '',
      aboutVideoUrl: org.aboutVideoUrl || '',
      highlights: normalizeHighlights(org.highlights),
      description: org.description || '',
      amenities: mergeAmenities(org.amenities, primary?.amenities),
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
      publicPhone: org.publicPhone || '',
      publicEmail: org.publicEmail || '',
      googleMapsUrl: org.googleMapsUrl || '',
      website: org.website || '',
    },
    publicPreview: publicData,
  };
}

/**
 * GET /api/hostels/public-profile
 */
exports.getOwnerPublicProfile = async (req, res, next) => {
  try {
    const orgId = req.tenant?.organizationId || req.user?.activeOrganizationId;
    if (!orgId || !mongoose.isValidObjectId(orgId)) {
      return res.status(400).json({ success: false, message: 'Active organization context required.' });
    }

    const org = await Organization.findOne({ _id: orgId, isDeleted: { $ne: true } }).lean();
    if (!org) {
      return res.status(404).json({ success: false, message: 'Organization not found.' });
    }

    const activeHostels = await Hostel.find({
      organizationId: org._id,
      status: 'ACTIVE',
      isDeleted: { $ne: true },
    })
      .sort({ createdAt: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: buildCombinedManagementPayload(org, activeHostels),
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * PUT /api/hostels/public-profile
 * Hostel Owner saves additional profile details.
 * Strictly forbids editing `slug`, `slugAliases`, or publishing directly.
 * If already PUBLISHED, freezes the current approved snapshot so visitors keep seeing
 * approved content until Super Admin approves the new edits.
 */
exports.updateOwnerPublicProfile = async (req, res, next) => {
  try {
    const orgId = req.tenant?.organizationId || req.user?.activeOrganizationId;
    if (!orgId || !mongoose.isValidObjectId(orgId)) {
      return res.status(400).json({ success: false, message: 'Active organization context required.' });
    }

    const org = await Organization.findOne({ _id: orgId, isDeleted: { $ne: true } });
    if (!org) {
      return res.status(404).json({ success: false, message: 'Organization not found.' });
    }

    const activeHostels = await Hostel.find({
      organizationId: org._id,
      status: 'ACTIVE',
      isDeleted: { $ne: true },
    }).sort({ createdAt: 1 });
    const activeHostelObjs = activeHostels.map((h) => h.toObject());

    const wasPublished = org.publicProfileStatus === 'PUBLISHED';
    if (wasPublished && !org.publishedSnapshot) {
      // Freeze the previously approved public view right before applying owner's pending edits
      org.publishedSnapshot = {
        ...serializePublicIdentity(org.toObject(), activeHostelObjs),
        _draftBackup: pickEditableSnapshot(org.toObject()),
      };
      org.markModified('publishedSnapshot');
    }

    const body = req.body || {};

    if (typeof body.tagline === 'string') org.tagline = body.tagline.trim().slice(0, 160);
    if (typeof body.heroHeadline === 'string') org.heroHeadline = body.heroHeadline.trim().slice(0, 140);
    if (body.heroHighlight !== undefined) {
      org.heroHighlight = normalizeHeroHighlight(body.heroHighlight) || undefined;
    }
    if (typeof body.aboutHeading === 'string') org.aboutHeading = body.aboutHeading.trim().slice(0, 120);
    if (body.aboutImage !== undefined) {
      const raw = String(body.aboutImage || '').trim();
      org.aboutImage = raw ? sanitizeSafeUrl(raw) : '';
      if (typeof body.aboutImageFileId === 'string') org.aboutImageFileId = body.aboutImageFileId.trim();
    }
    if (body.aboutVideoUrl !== undefined) {
      const raw = String(body.aboutVideoUrl || '').trim();
      const safe = sanitizeVideoUrl(raw);
      if (raw && !safe) {
        return res.status(400).json({
          success: false,
          message: 'Video URL must be a valid YouTube, Vimeo, or direct MP4/WebM https:// link.',
        });
      }
      org.aboutVideoUrl = safe;
    }
    if (Array.isArray(body.highlights)) {
      org.highlights = normalizeHighlights(body.highlights);
    }
    if (typeof body.description === 'string') org.description = body.description.trim().slice(0, 2000);
    if (typeof body.diningInfo === 'string') org.diningInfo = body.diningInfo.trim().slice(0, 600);
    if (typeof body.accommodationInfo === 'string') {
      org.accommodationInfo = body.accommodationInfo.trim().slice(0, 600);
    }

    if (typeof body.publicPhone === 'string') org.publicPhone = body.publicPhone.trim().slice(0, 24);
    if (typeof body.publicEmail === 'string') {
      const cleaned = body.publicEmail.trim().toLowerCase();
      if (cleaned && !isValidEmail(cleaned)) {
        return res.status(400).json({ success: false, message: 'Please enter a valid public email address.' });
      }
      org.publicEmail = cleaned;
    }

    if (body.googleMapsUrl !== undefined) {
      const raw = String(body.googleMapsUrl || '').trim();
      const safe = sanitizeSafeUrl(raw);
      if (raw && !safe) {
        return res.status(400).json({ success: false, message: 'Google Maps URL must start with https:// or http://.' });
      }
      org.googleMapsUrl = safe;
    }

    if (body.website !== undefined) {
      const raw = String(body.website || '').trim();
      const safe = sanitizeSafeUrl(raw);
      if (raw && !safe) {
        return res.status(400).json({ success: false, message: 'Website URL must start with https:// or http://.' });
      }
      org.website = safe;
    }

    if (body.logo !== undefined) {
      const raw = String(body.logo || '').trim();
      org.logo = raw ? sanitizeSafeUrl(raw) : '';
      if (typeof body.logoFileId === 'string') org.logoFileId = body.logoFileId.trim();
    }

    if (body.coverImage !== undefined) {
      const raw = String(body.coverImage || '').trim();
      org.coverImage = raw ? sanitizeSafeUrl(raw) : '';
      if (typeof body.coverImageFileId === 'string') org.coverImageFileId = body.coverImageFileId.trim();
    }

    if (body.amenitiesBgImage !== undefined) {
      const raw = String(body.amenitiesBgImage || '').trim();
      org.amenitiesBgImage = raw ? sanitizeSafeUrl(raw) : '';
      if (typeof body.amenitiesBgImageFileId === 'string') {
        org.amenitiesBgImageFileId = body.amenitiesBgImageFileId.trim();
      }
    }

    if (body.locationMapImage !== undefined) {
      const raw = String(body.locationMapImage || '').trim();
      org.locationMapImage = raw ? sanitizeSafeUrl(raw) : '';
      if (typeof body.locationMapImageFileId === 'string') {
        org.locationMapImageFileId = body.locationMapImageFileId.trim();
      }
    }

    if (Array.isArray(body.amenities)) {
      org.amenities = mergeAmenities(body.amenities).slice(0, MAX_AMENITIES);
    }

    if (Array.isArray(body.accommodationCards)) {
      org.accommodationCards = normalizeAccommodationCards(body.accommodationCards);
    }

    if (Array.isArray(body.nearbyDestinations)) {
      org.nearbyDestinations = normalizeNearbyDestinations(body.nearbyDestinations);
    }

    if (body.brandTheme !== undefined) {
      org.brandTheme = normalizeBrandTheme(body.brandTheme);
    }

    if (Array.isArray(body.galleryImages)) {
      org.galleryImages = body.galleryImages
        .map((g) => {
          const safeUrl = sanitizeSafeUrl(g?.url);
          if (!safeUrl) return null;
          return {
            url: safeUrl,
            fileId: typeof g?.fileId === 'string' ? g.fileId.trim() : '',
            caption: typeof g?.caption === 'string' ? g.caption.trim().slice(0, 140) : '',
          };
        })
        .filter(Boolean)
        .slice(0, MAX_GALLERY_IMAGES);
    }

    const primary = activeHostels[0] || null;
    const completion = computePublicProfileCompletion(org, primary);
    org.publicProfileStatus = resolveNextPublicStatus(org.publicProfileStatus, completion);
    org.publicProfileUpdatedAt = new Date();

    if (wasPublished) {
      org.hasPendingChanges = true;
      org.pendingChangesSubmittedAt = new Date();
    }

    await org.save();

    // Only sync branch branding immediately when NOT awaiting approval for a live published page
    if (primary && !wasPublished) {
      if (org.logo) primary.logo = org.logo;
      if (org.tagline) primary.tagline = org.tagline;
      if (Array.isArray(body.amenities)) primary.amenities = org.amenities;
      await primary.save();
    }

    await invalidatePublicIdentityCaches();
    await logAudit(req, 'UPDATE_HOSTEL_PUBLIC_PROFILE', org._id, {
      percentage: completion.percentage,
      status: org.publicProfileStatus,
      hasPendingChanges: Boolean(org.hasPendingChanges),
    });

    const freshHostels = activeHostels.map((h) => h.toObject());
    return res.status(200).json({
      success: true,
      message: wasPublished
        ? 'Changes saved for Super Admin review. Your live page continues showing the approved version.'
        : completion.isReady
          ? 'Profile saved and ready for Super Admin review.'
          : 'Hostel profile progress saved.',
      data: buildCombinedManagementPayload(org.toObject(), freshHostels),
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/hostels/public-profile/preview
 */
exports.previewOwnerPublicProfile = async (req, res, next) => {
  try {
    const orgId = req.tenant?.organizationId || req.user?.activeOrganizationId;
    if (!orgId || !mongoose.isValidObjectId(orgId)) {
      return res.status(400).json({ success: false, message: 'Active organization context required.' });
    }
    const org = await Organization.findOne({ _id: orgId, isDeleted: { $ne: true } }).lean();
    if (!org) {
      return res.status(404).json({ success: false, message: 'Organization not found.' });
    }
    const activeHostels = await Hostel.find({
      organizationId: org._id,
      status: 'ACTIVE',
      isDeleted: { $ne: true },
    })
      .sort({ createdAt: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      preview: true,
      data: serializePublicIdentity(org, activeHostels),
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/super-admin/organizations/:id/public-identity
 */
exports.getSuperAdminPublicIdentity = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid organization ID.' });
    }
    const org = await Organization.findOne({ _id: id, isDeleted: { $ne: true } }).lean();
    if (!org) {
      return res.status(404).json({ success: false, message: 'Organization not found.' });
    }
    const activeHostels = await Hostel.find({
      organizationId: org._id,
      status: 'ACTIVE',
      isDeleted: { $ne: true },
    })
      .sort({ createdAt: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: buildCombinedManagementPayload(org, activeHostels),
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/super-admin/organizations/:id/public-identity/preview
 */
exports.previewSuperAdminPublicIdentity = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid organization ID.' });
    }
    const org = await Organization.findOne({ _id: id, isDeleted: { $ne: true } }).lean();
    if (!org) {
      return res.status(404).json({ success: false, message: 'Organization not found.' });
    }
    const activeHostels = await Hostel.find({
      organizationId: org._id,
      status: 'ACTIVE',
      isDeleted: { $ne: true },
    })
      .sort({ createdAt: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      preview: true,
      data: serializePublicIdentity(org, activeHostels),
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * PATCH /api/super-admin/organizations/:id/public-identity
 * Body: { status: 'PUBLISHED' | 'UNPUBLISHED' }
 */
exports.updateSuperAdminPublicIdentityStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid organization ID.' });
    }
    const nextStatus = String(req.body?.status || '').toUpperCase();
    if (nextStatus !== 'PUBLISHED' && nextStatus !== 'UNPUBLISHED') {
      return res.status(400).json({
        success: false,
        message: 'Status must be PUBLISHED or UNPUBLISHED.',
      });
    }

    const org = await Organization.findOne({ _id: id, isDeleted: { $ne: true } });
    if (!org) {
      return res.status(404).json({ success: false, message: 'Organization not found.' });
    }

    const activeHostels = await Hostel.find({
      organizationId: org._id,
      status: 'ACTIVE',
      isDeleted: { $ne: true },
    }).sort({ createdAt: 1 });
    const activeHostelObjs = activeHostels.map((h) => h.toObject());
    const completion = computePublicProfileCompletion(org, activeHostels[0] || null);

    if (nextStatus === 'PUBLISHED' && !completion.isReady) {
      return res.status(400).json({
        success: false,
        code: 'PROFILE_INCOMPLETE',
        message: `Cannot publish an incomplete profile. Missing: ${completion.missingRequired
          .map((m) => m.label)
          .join(', ')}.`,
        missingRequired: completion.missingRequired,
      });
    }

    org.publicProfileStatus = nextStatus;
    org.publicProfileUpdatedAt = new Date();
    if (nextStatus === 'PUBLISHED') {
      org.publicProfilePublishedAt = new Date();
      org.publishedSnapshot = {
        ...serializePublicIdentity(org.toObject(), activeHostelObjs),
        _draftBackup: pickEditableSnapshot(org.toObject()),
      };
      org.markModified('publishedSnapshot');
      org.hasPendingChanges = false;
      org.pendingChangesSubmittedAt = null;
      if (activeHostels[0]) {
        if (org.logo) activeHostels[0].logo = org.logo;
        if (org.tagline) activeHostels[0].tagline = org.tagline;
        if (Array.isArray(org.amenities)) activeHostels[0].amenities = org.amenities;
        await activeHostels[0].save();
      }
    }
    await org.save();

    await invalidatePublicIdentityCaches();
    await logAudit(
      req,
      nextStatus === 'PUBLISHED' ? 'PUBLISH_HOSTEL_IDENTITY' : 'UNPUBLISH_HOSTEL_IDENTITY',
      org._id,
      {
        slug: org.slug,
        percentage: completion.percentage,
      }
    );

    return res.status(200).json({
      success: true,
      message:
        nextStatus === 'PUBLISHED'
          ? `Published at ${buildCanonicalPublicUrl(org.slug)}`
          : 'Hostel public identity page unpublished.',
      data: buildCombinedManagementPayload(org.toObject(), activeHostelObjs),
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/super-admin/organizations/:id/public-identity/approve
 * Approves pending Hostel Owner edits and promotes them into `publishedSnapshot`.
 */
exports.approvePendingPublicIdentityChanges = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid organization ID.' });
    }

    const org = await Organization.findOne({ _id: id, isDeleted: { $ne: true } });
    if (!org) {
      return res.status(404).json({ success: false, message: 'Organization not found.' });
    }

    const activeHostels = await Hostel.find({
      organizationId: org._id,
      status: 'ACTIVE',
      isDeleted: { $ne: true },
    }).sort({ createdAt: 1 });
    const activeHostelObjs = activeHostels.map((h) => h.toObject());
    const completion = computePublicProfileCompletion(org, activeHostels[0] || null);

    if (!completion.isReady) {
      return res.status(400).json({
        success: false,
        code: 'PROFILE_INCOMPLETE',
        message: `Cannot approve incomplete edits. Missing: ${completion.missingRequired
          .map((m) => m.label)
          .join(', ')}.`,
      });
    }

    org.publicProfileStatus = 'PUBLISHED';
    org.publicProfilePublishedAt = new Date();
    org.publicProfileUpdatedAt = new Date();
    org.publishedSnapshot = {
      ...serializePublicIdentity(org.toObject(), activeHostelObjs),
      _draftBackup: pickEditableSnapshot(org.toObject()),
    };
    org.markModified('publishedSnapshot');
    org.hasPendingChanges = false;
    org.pendingChangesSubmittedAt = null;
    await org.save();

    if (activeHostels[0]) {
      if (org.logo) activeHostels[0].logo = org.logo;
      if (org.tagline) activeHostels[0].tagline = org.tagline;
      if (Array.isArray(org.amenities)) activeHostels[0].amenities = org.amenities;
      await activeHostels[0].save();
    }

    await invalidatePublicIdentityCaches();
    await logAudit(req, 'APPROVE_HOSTEL_IDENTITY_CHANGES', org._id, {
      slug: org.slug,
      percentage: completion.percentage,
    });

    return res.status(200).json({
      success: true,
      message: `Approved updates are now live at ${buildCanonicalPublicUrl(org.slug)}`,
      data: buildCombinedManagementPayload(org.toObject(), activeHostelObjs),
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/super-admin/organizations/:id/public-identity/discard
 * Discards pending Owner edits and restores working fields from the approved `publishedSnapshot`.
 */
exports.discardPendingPublicIdentityChanges = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid organization ID.' });
    }

    const org = await Organization.findOne({ _id: id, isDeleted: { $ne: true } });
    if (!org) {
      return res.status(404).json({ success: false, message: 'Organization not found.' });
    }

    const backup = org.publishedSnapshot?._draftBackup;
    if (!backup || typeof backup !== 'object') {
      return res.status(400).json({
        success: false,
        message: 'No approved snapshot backup is available to restore.',
      });
    }

    Object.assign(org, {
      logo: backup.logo || '',
      logoFileId: backup.logoFileId || '',
      coverImage: backup.coverImage || '',
      coverImageFileId: backup.coverImageFileId || '',
      tagline: backup.tagline || '',
      heroHeadline: backup.heroHeadline || '',
      heroHighlight: backup.heroHighlight || undefined,
      aboutHeading: backup.aboutHeading || '',
      aboutImage: backup.aboutImage || '',
      aboutImageFileId: backup.aboutImageFileId || '',
      aboutVideoUrl: backup.aboutVideoUrl || '',
      highlights: backup.highlights || [],
      description: backup.description || '',
      amenities: backup.amenities || [],
      amenitiesBgImage: backup.amenitiesBgImage || '',
      amenitiesBgImageFileId: backup.amenitiesBgImageFileId || '',
      accommodationCards: backup.accommodationCards || [],
      galleryImages: backup.galleryImages || [],
      diningInfo: backup.diningInfo || '',
      accommodationInfo: backup.accommodationInfo || '',
      locationMapImage: backup.locationMapImage || '',
      locationMapImageFileId: backup.locationMapImageFileId || '',
      nearbyDestinations: backup.nearbyDestinations || [],
      brandTheme: backup.brandTheme || { ...DEFAULT_BRAND_THEME },
      publicPhone: backup.publicPhone || '',
      publicEmail: backup.publicEmail || '',
      googleMapsUrl: backup.googleMapsUrl || '',
      website: backup.website || '',
    });
    org.hasPendingChanges = false;
    org.pendingChangesSubmittedAt = null;
    org.publicProfileUpdatedAt = new Date();
    await org.save();

    const activeHostels = await Hostel.find({
      organizationId: org._id,
      status: 'ACTIVE',
      isDeleted: { $ne: true },
    })
      .sort({ createdAt: 1 })
      .lean();

    await logAudit(req, 'DISCARD_HOSTEL_IDENTITY_CHANGES', org._id, { slug: org.slug });

    return res.status(200).json({
      success: true,
      message: 'Pending changes discarded. Working profile restored to live approved version.',
      data: buildCombinedManagementPayload(org.toObject(), activeHostels),
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * PATCH /api/super-admin/organizations/:id/slug
 */
exports.changeOrganizationSlug = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid organization ID.' });
    }

    const validation = validateSlugFormat(req.body?.slug);
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        code: validation.status,
        message: validation.message,
      });
    }

    const newSlug = validation.slug;
    const org = await Organization.findOne({ _id: id, isDeleted: { $ne: true } });
    if (!org) {
      return res.status(404).json({ success: false, message: 'Organization not found.' });
    }

    if (org.slug === newSlug) {
      return res.status(200).json({
        success: true,
        message: 'Slug is unchanged.',
        data: {
          slug: org.slug,
          slugAliases: org.slugAliases || [],
          canonicalUrl: buildCanonicalPublicUrl(org.slug),
        },
      });
    }

    const conflict = await findSlugConflict(newSlug, org._id);
    if (conflict) {
      const takenSet = await getTakenSlugsSet(buildAlternativeSlugs(newSlug, org.city), org._id);
      return res.status(409).json({
        success: false,
        code: 'SLUG_CONFLICT',
        message: `"/${newSlug}" is already assigned to ${conflict.name}.`,
        suggestions: buildAlternativeSlugs(newSlug, org.city, takenSet),
      });
    }

    const previousSlug = org.slug;
    const aliasSet = new Set(Array.isArray(org.slugAliases) ? org.slugAliases : []);
    aliasSet.add(previousSlug);
    aliasSet.delete(newSlug);

    org.slug = newSlug;
    org.slugAliases = Array.from(aliasSet);
    if (org.publishedSnapshot && typeof org.publishedSnapshot === 'object') {
      org.publishedSnapshot = {
        ...org.publishedSnapshot,
        slug: newSlug,
        canonicalUrl: buildCanonicalPublicUrl(newSlug),
      };
      org.markModified('publishedSnapshot');
    }
    org.publicProfileUpdatedAt = new Date();
    await org.save();

    await invalidatePublicIdentityCaches();
    await logAudit(req, 'CHANGE_ORGANIZATION_SLUG', org._id, {
      previousSlug,
      newSlug,
      slugAliases: org.slugAliases,
    });

    return res.status(200).json({
      success: true,
      message: `Public URL updated to ${buildCanonicalPublicUrl(newSlug)}. Previous URL "/${previousSlug}" now redirects automatically.`,
      data: {
        slug: org.slug,
        previousSlug,
        slugAliases: org.slugAliases,
        canonicalUrl: buildCanonicalPublicUrl(org.slug),
      },
    });
  } catch (err) {
    return next(err);
  }
};
