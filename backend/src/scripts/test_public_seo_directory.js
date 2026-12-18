const path = require('path');
const http = require('http');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

process.env.NODE_ENV = 'test';
process.env.DISABLE_BACKGROUND_JOBS = 'true';
process.env.ENABLE_REDIS_CACHE = 'false';
process.env.REDIS_URL = '';
process.env.REDIS_HOST = '';
const TEST_PORT = 5097;
process.env.PORT = String(TEST_PORT);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_hosteliq_seo_2026';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test_refresh_secret_seo_2026';
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

const Organization = require('../models/Organization');
const Hostel = require('../models/Hostel');

function makeRequest(endpoint) {
  return new Promise((resolve, reject) => {
    const req = http.request(`${BASE_URL}${endpoint}`, { method: 'GET' }, (res) => {
      let raw = '';
      res.on('data', (chunk) => (raw += chunk));
      res.on('end', () => {
        let json = null;
        try {
          json = raw ? JSON.parse(raw) : null;
        } catch {
          json = null;
        }
        resolve({ status: res.statusCode, headers: res.headers, raw, body: json });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function runSeoSuite() {
  const runId = Date.now().toString(36);
  const createdOrgIds = [];
  let passed = 0;
  let failed = 0;

  function assert(condition, label, details = '') {
    if (condition) {
      console.log(`  PASS: ${label}`);
      passed++;
    } else {
      console.error(`  FAIL: ${label}${details ? ` -> ${details}` : ''}`);
      failed++;
    }
  }

  try {
    const localUri = 'mongodb://127.0.0.1:27017/hosteliq_seo_test';
    process.env.MONGODB_URI = localUri;
    await mongoose.connect(localUri, { serverSelectionTimeoutMS: 3000 });

    require('../app');
    await new Promise((resolve) => setTimeout(resolve, 400));

    const activeOrg = await Organization.create({
      name: `Active SEO Org ${runId}`,
      slug: `active-seo-${runId}`,
      contactEmail: `active_seo_${runId}@example.com`,
      status: 'ACTIVE',
      gstin: 'SECRET_GSTIN_XYZ',
    });
    createdOrgIds.push(activeOrg._id);

    const suspendedOrg = await Organization.create({
      name: `Suspended SEO Org ${runId}`,
      slug: `suspended-seo-${runId}`,
      contactEmail: `susp_seo_${runId}@example.com`,
      status: 'SUSPENDED',
    });
    createdOrgIds.push(suspendedOrg._id);

    const activeGirlsHostel = await Hostel.create({
      organizationId: activeOrg._id,
      name: `Sunrise Girls Hostel ${runId}`,
      code: `SGH_${runId.slice(-3).toUpperCase()}`,
      slug: `sunrise-girls-hostel-${runId}`,
      city: 'Kota',
      state: 'Rajasthan',
      address: 'Vigyan Nagar',
      pincode: '324005',
      genderType: 'GIRLS',
      amenities: ['WiFi', 'AC Rooms', '24x7 Security'],
      tagline: 'Safe coaching girls hostel near Allen Vigyan Nagar',
      wardenPhone: '9999999999',
      contactEmail: 'private_owner@example.com',
      capacity: 120,
      totalRooms: 40,
      status: 'ACTIVE',
    });

    await Hostel.create({
      organizationId: activeOrg._id,
      name: `Hidden Draft Hostel ${runId}`,
      code: `HDH_${runId.slice(-3).toUpperCase()}`,
      slug: `hidden-draft-hostel-${runId}`,
      city: 'Kota',
      state: 'Rajasthan',
      status: 'INACTIVE',
    });

    await Hostel.create({
      organizationId: suspendedOrg._id,
      name: `Suspended Tenant Hostel ${runId}`,
      code: `STH_${runId.slice(-3).toUpperCase()}`,
      slug: `suspended-tenant-hostel-${runId}`,
      city: 'Kota',
      state: 'Rajasthan',
      status: 'ACTIVE',
    });

    const listRes = await makeRequest('/api/public/hostels?city=Kota&genderType=GIRLS');
    assert(listRes.status === 200 && Array.isArray(listRes.body?.data), 'GET /api/public/hostels succeeds without auth');
    const items = listRes.body?.data || [];
    const found = items.find((h) => h.slug === activeGirlsHostel.slug);
    assert(Boolean(found), 'Active hostel returned in filtered public directory');
    assert(
      !items.some((h) => h.slug === `hidden-draft-hostel-${runId}`) &&
        !items.some((h) => h.slug === `suspended-tenant-hostel-${runId}`),
      'Inactive hostels and suspended organization hostels excluded from public directory'
    );
    assert(
      found &&
        found.wardenPhone === undefined &&
        found.contactEmail === undefined &&
        found.organizationId === undefined,
      'Public directory projection strips private wardenPhone, contactEmail, and organizationId'
    );

    const detailRes = await makeRequest(`/api/public/hostels/${activeGirlsHostel.slug}`);
    assert(
      detailRes.status === 200 && detailRes.body?.data?.hostel?.name === activeGirlsHostel.name,
      'GET /api/public/hostels/:slug returns public hostel profile'
    );

    const hiddenDetailRes = await makeRequest(`/api/public/hostels/hidden-draft-hostel-${runId}`);
    assert(hiddenDetailRes.status === 404, 'Inactive hostel detail returns 404');

    const sitemapRes = await makeRequest('/sitemap.xml');
    assert(
      sitemapRes.status === 200 &&
        String(sitemapRes.headers['content-type'] || '').includes('application/xml'),
      'GET /sitemap.xml serves valid XML content-type'
    );
    assert(
      sitemapRes.raw.includes('https://www.hosteliq.in/hostels') &&
        sitemapRes.raw.includes('https://www.hosteliq.in/hostel-management-system') &&
        sitemapRes.raw.includes('https://www.hosteliq.in/hostels/city/kota') &&
        sitemapRes.raw.includes(`https://www.hosteliq.in/hostels/${activeGirlsHostel.slug}`) &&
        !sitemapRes.raw.includes(`hidden-draft-hostel-${runId}`),
      'Dynamic /sitemap.xml lists core pages, All-India cities, and active hostels while excluding inactive hostels',
      `xmlPreview=${sitemapRes.raw.slice(0, 500)} tail=${sitemapRes.raw.slice(-500)}`
    );

    console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exitCode = 1;
  } catch (err) {
    console.error('SEO suite failed:', err);
    process.exitCode = 1;
  } finally {
    try {
      await Hostel.deleteMany({ organizationId: { $in: createdOrgIds } });
      await Organization.deleteMany({ _id: { $in: createdOrgIds } });
    } catch (cleanErr) {
      console.warn('Cleanup warning:', cleanErr.message);
    }
    await mongoose.disconnect();
    process.exit(process.exitCode || 0);
  }
}

runSeoSuite();
