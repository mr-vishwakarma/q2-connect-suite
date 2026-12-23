const mongoose = require('mongoose');
const Hostel = require('../models/Hostel');
const Organization = require('../models/Organization');
const cacheService = require('../services/cache.service');

const rawSiteUrl = (process.env.PUBLIC_CANONICAL_SITE_URL || process.env.SITE_URL || '').trim();
const CANONICAL_SITE_URL = (
  rawSiteUrl && rawSiteUrl.includes('hosteliq.in') && !rawSiteUrl.includes('localhost') && !rawSiteUrl.includes('127.0.0.1')
    ? rawSiteUrl
    : 'https://www.hosteliq.in'
).replace(/\/+$/, '');

const ALL_INDIA_CITY_SLUGS = [
  'delhi',
  'bengaluru',
  'mumbai',
  'pune',
  'hyderabad',
  'kota',
  'jaipur',
  'chennai',
  'ahmedabad',
  'chandigarh',
  'indore',
  'lucknow',
  'kolkata',
  'patna',
  'bhubaneswar',
];

function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function serializePublicHostel(doc) {
  return {
    id: String(doc._id),
    name: doc.name,
    slug: doc.slug || String(doc._id),
    city: doc.city || '',
    state: doc.state || '',
    country: doc.country || 'India',
    pincode: doc.pincode || '',
    address: doc.address || '',
    genderType: doc.genderType || 'COED',
    amenities: Array.isArray(doc.amenities) ? doc.amenities.slice(0, 12) : [],
    tagline: doc.tagline || '',
    logo: doc.logo || '',
    totalRooms: Number(doc.totalRooms || 0),
    capacity: Number(doc.capacity || 0),
    hasMess: doc.settings?.hasMess !== false,
    curfewTime: doc.settings?.curfewTime || '',
    updatedAt: doc.updatedAt || doc.createdAt || null,
  };
}

async function getEligibleOrganizationIds() {
  return cacheService.getOrSet(
    cacheService.CACHE_KEYS.publicDirectoryEligibleOrgs(),
    120,
    async () => {
      const ids = await Organization.distinct('_id', {
        status: { $in: ['ACTIVE', 'TRIAL'] },
        isDeleted: { $ne: true },
      });
      return ids.map((id) => String(id));
    }
  );
}

async function getDirectoryFacets(eligibleOrgIds) {
  return cacheService.getOrSet(
    cacheService.CACHE_KEYS.publicDirectoryFacets(),
    300,
    async () => {
      const baseFilter = {
        organizationId: { $in: eligibleOrgIds },
        status: 'ACTIVE',
        isDeleted: { $ne: true },
      };
      const [availableCities, availableStates] = await Promise.all([
        Hostel.distinct('city', { ...baseFilter, city: { $nin: ['', null] } }),
        Hostel.distinct('state', { ...baseFilter, state: { $nin: ['', null] } }),
      ]);
      return {
        cities: (availableCities || []).filter(Boolean).sort(),
        states: (availableStates || []).filter(Boolean).sort(),
      };
    }
  );
}

// @desc    List verified public hostels across India (strict non-sensitive public projection)
// @route   GET /api/public/hostels
// @access  Public
const listPublicHostels = async (req, res) => {
  try {
    const { search, city, state, genderType } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(48, Math.max(1, parseInt(req.query.limit, 10) || 24));
    const skip = (page - 1) * limit;

    const eligibleOrgIds = await getEligibleOrganizationIds();
    const baseFilter = {
      organizationId: { $in: eligibleOrgIds },
      status: 'ACTIVE',
      isDeleted: { $ne: true },
    };

    const query = { ...baseFilter };

    if (city && String(city).trim() && String(city).toLowerCase() !== 'all') {
      const cleanCity = String(city).replace(/-/g, ' ').trim();
      query.city = new RegExp(`^${escapeRegex(cleanCity)}`, 'i');
    }

    if (state && String(state).trim() && String(state).toLowerCase() !== 'all') {
      query.state = new RegExp(`^${escapeRegex(String(state).trim())}`, 'i');
    }

    if (genderType && ['GIRLS', 'BOYS', 'COED'].includes(String(genderType).toUpperCase().trim())) {
      query.genderType = String(genderType).toUpperCase().trim();
    }

    if (search && String(search).trim()) {
      const safeRx = new RegExp(escapeRegex(String(search).trim()), 'i');
      query.$or = [
        { name: safeRx },
        { city: safeRx },
        { state: safeRx },
        { address: safeRx },
        { tagline: safeRx },
        { pincode: safeRx },
        { amenities: safeRx },
      ];
    }

    const [hostels, total, facets] = await Promise.all([
      Hostel.find(query)
        .select('name slug city state country pincode address genderType amenities tagline logo totalRooms capacity settings.hasMess settings.curfewTime updatedAt createdAt')
        .sort({ capacity: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Hostel.countDocuments(query),
      getDirectoryFacets(eligibleOrgIds),
    ]);

    res.setHeader('Cache-Control', 'public, max-age=120, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).json({
      success: true,
      data: hostels.map(serializePublicHostel),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      facets,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to load hostels directory' });
  }
};

// @desc    Get public verified hostel details by slug or id
// @route   GET /api/public/hostels/:slug
// @access  Public
const getPublicHostelDetail = async (req, res) => {
  try {
    const rawSlug = String(req.params.slug || '').trim().toLowerCase();
    if (!rawSlug) {
      return res.status(400).json({ success: false, message: 'Hostel slug is required' });
    }

    const eligibleOrgIds = await getEligibleOrganizationIds();
    const orConditions = [{ slug: rawSlug }];
    if (mongoose.Types.ObjectId.isValid(rawSlug)) {
      orConditions.push({ _id: rawSlug });
    }

    const hostel = await Hostel.findOne({
      organizationId: { $in: eligibleOrgIds },
      status: 'ACTIVE',
      isDeleted: { $ne: true },
      $or: orConditions,
    })
      .select('name slug city state country pincode address genderType amenities tagline logo totalRooms capacity settings.hasMess settings.curfewTime updatedAt createdAt')
      .lean();

    if (!hostel) {
      return res.status(404).json({ success: false, message: 'Hostel listing not found' });
    }

    const relatedFilter = {
      organizationId: { $in: eligibleOrgIds },
      status: 'ACTIVE',
      isDeleted: { $ne: true },
      _id: { $ne: hostel._id },
    };
    if (hostel.city) {
      relatedFilter.city = new RegExp(`^${escapeRegex(hostel.city)}`, 'i');
    }

    const relatedHostels = await Hostel.find(relatedFilter)
      .select('name slug city state country pincode address genderType amenities tagline logo totalRooms capacity settings.hasMess settings.curfewTime updatedAt createdAt')
      .sort({ capacity: -1 })
      .limit(4)
      .lean();

    res.setHeader('Cache-Control', 'public, max-age=120, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).json({
      success: true,
      data: {
        hostel: serializePublicHostel(hostel),
        relatedHostels: relatedHostels.map(serializePublicHostel),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to load hostel details' });
  }
};

// @desc    Generate dynamic SEO XML sitemap including active public hostels and All-India city routes
// @route   GET /sitemap.xml | /api/public/sitemap.xml
// @access  Public
const getDynamicSitemapXml = async (req, res) => {
  try {
    const xml = await cacheService.getOrSet(
      cacheService.CACHE_KEYS.publicSitemapXml(),
      600,
      async () => {
        const todayIso = new Date().toISOString().split('T')[0];
        const urls = [
          { loc: `${CANONICAL_SITE_URL}/`, lastmod: todayIso, changefreq: 'daily', priority: '1.0' },
          { loc: `${CANONICAL_SITE_URL}/hostels`, lastmod: todayIso, changefreq: 'daily', priority: '0.95' },
          { loc: `${CANONICAL_SITE_URL}/hostel-management-system`, lastmod: todayIso, changefreq: 'weekly', priority: '0.95' },
          { loc: `${CANONICAL_SITE_URL}/connect`, lastmod: todayIso, changefreq: 'monthly', priority: '0.85' },
          { loc: `${CANONICAL_SITE_URL}/about`, lastmod: todayIso, changefreq: 'monthly', priority: '0.80' },
          { loc: `${CANONICAL_SITE_URL}/contact`, lastmod: todayIso, changefreq: 'monthly', priority: '0.75' },
          { loc: `${CANONICAL_SITE_URL}/our-team`, lastmod: todayIso, changefreq: 'monthly', priority: '0.65' },
          ...ALL_INDIA_CITY_SLUGS.map((citySlug) => ({
            loc: `${CANONICAL_SITE_URL}/hostels/city/${citySlug}`,
            lastmod: todayIso,
            changefreq: 'weekly',
            priority: '0.85',
          })),
        ];

        try {
          const eligibleOrgIds = await getEligibleOrganizationIds();
          const publicHostels = await Hostel.find({
            organizationId: { $in: eligibleOrgIds },
            status: 'ACTIVE',
            isDeleted: { $ne: true },
            slug: { $nin: ['', null] },
          })
            .select('slug updatedAt createdAt')
            .sort({ updatedAt: -1 })
            .limit(1000)
            .lean();

          const seenSlugs = new Set();
          for (const h of publicHostels) {
            if (!h.slug || seenSlugs.has(h.slug)) continue;
            seenSlugs.add(h.slug);
            const modDate = h.updatedAt || h.createdAt;
            urls.push({
              loc: `${CANONICAL_SITE_URL}/hostels/${encodeURIComponent(h.slug)}`,
              lastmod: modDate ? new Date(modDate).toISOString().split('T')[0] : todayIso,
              changefreq: 'weekly',
              priority: '0.80',
            });
          }
        } catch {
          // Fallback cleanly to core static & city URLs if DB query hiccups
        }

        return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
          .map(
            (u) =>
              `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>\n    <changefreq>${escapeXml(u.changefreq)}</changefreq>\n    <priority>${escapeXml(u.priority)}</priority>\n  </url>`
          )
          .join('\n')}\n</urlset>`;
      }
    );

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=1800, s-maxage=3600');
    return res.status(200).send(xml);
  } catch (error) {
    return res.status(500).type('text/plain').send('Error generating sitemap');
  }
};

module.exports = {
  listPublicHostels,
  getPublicHostelDetail,
  getDynamicSitemapXml,
};
