const test = require('node:test');
const assert = require('node:assert/strict');
const {
  suggestShortSlug,
  isReservedSlug,
  validateSlugFormat,
  buildAlternativeSlugs,
} = require('../src/utils/slug.util');
const {
  computePublicProfileCompletion,
  resolveNextPublicStatus,
  serializePublicIdentity,
  sanitizeSafeUrl,
} = require('../src/utils/hostelIdentity.util');

test('suggestShortSlug generates short memorable slugs from official hostel names', () => {
  assert.equal(suggestShortSlug('Indeyes Boys Hostel'), 'indeyes');
  assert.equal(suggestShortSlug('Sunrise Girls Hostel'), 'sunrise');
  assert.equal(suggestShortSlug('Green Residency Hostel'), 'green');
  assert.equal(suggestShortSlug('City Pride Boys Hostel'), 'citypride');
});

test('isReservedSlug and validateSlugFormat block all reserved system routes and invalid formats', () => {
  for (const reserved of ['login', 'admin', 'student', 'super-admin', 'about', 'api', 'pricing', 'hostels', 'register', 'connect', 'contact']) {
    assert.equal(isReservedSlug(reserved), true, `Expected ${reserved} to be reserved`);
    const res = validateSlugFormat(reserved);
    assert.equal(res.valid, false);
    assert.equal(res.status, 'RESERVED');
  }

  assert.equal(validateSlugFormat('ab').valid, false);
  assert.equal(validateSlugFormat('My Hostel').valid, false);
  assert.equal(validateSlugFormat('-indeyes-').valid, false);
  assert.equal(validateSlugFormat('indeyes').valid, true);
  assert.equal(validateSlugFormat('green-bpl').valid, true);
});

test('buildAlternativeSlugs produces clean conflict alternatives skipping taken slugs', () => {
  const taken = new Set(['green', 'green-bpl']);
  const alts = buildAlternativeSlugs('green', 'Bhopal', taken);
  assert.equal(alts.includes('green'), false);
  assert.equal(alts.includes('green-bpl'), false);
  assert.equal(alts.includes('green-res'), true);
  assert.equal(alts.includes('green-02'), true);
  assert.ok(alts.length >= 2);
});

test('computePublicProfileCompletion calculates strictly from real fields and respects lifecycle', () => {
  const bareOrg = {
    name: 'Indeyes Boys Hostel',
    slug: 'indeyes',
    address: '12 Main Road',
    city: 'Bhopal',
    state: 'Madhya Pradesh',
  };
  const c0 = computePublicProfileCompletion(bareOrg, null);
  assert.equal(c0.isReady, false);
  assert.equal(c0.derivedStatus, 'NOT_STARTED');
  assert.equal(c0.completedCount, 3);
  assert.equal(c0.totalRequired, 8);
  assert.equal(c0.percentage, 38);

  const partialOrg = { ...bareOrg, tagline: 'Safe student living' };
  const c1 = computePublicProfileCompletion(partialOrg, null);
  assert.equal(c1.isReady, false);
  assert.equal(c1.derivedStatus, 'IN_PROGRESS');

  const completeOrg = {
    ...bareOrg,
    logo: 'https://ik.imagekit.io/demo/logo.png',
    coverImage: 'https://ik.imagekit.io/demo/cover.png',
    tagline: 'Safe, modern student living near major campuses',
    description: 'Clean rooms, nutritious daily meals, high-speed Wi-Fi, and 24/7 security for students.',
    amenities: ['WIFI', 'MESS_FOOD'],
  };
  const c2 = computePublicProfileCompletion(completeOrg, null);
  assert.equal(c2.isReady, true);
  assert.equal(c2.percentage, 100);
  assert.equal(c2.derivedStatus, 'READY_FOR_REVIEW');

  // Preserve Super Admin PUBLISHED / UNPUBLISHED authority on Owner saves
  assert.equal(resolveNextPublicStatus('PUBLISHED', c1), 'PUBLISHED');
  assert.equal(resolveNextPublicStatus('UNPUBLISHED', c2), 'UNPUBLISHED');
  assert.equal(resolveNextPublicStatus('IN_PROGRESS', c2), 'READY_FOR_REVIEW');
});

test('serializePublicIdentity never exposes private KYC or internal admin fields', () => {
  const serialized = serializePublicIdentity(
    {
      _id: 'org-1',
      name: 'Sunrise Girls Hostel',
      slug: 'sunrise',
      logo: 'https://ik.imagekit.io/demo/sunrise-logo.png',
      coverImage: 'https://ik.imagekit.io/demo/sunrise-cover.png',
      tagline: 'Warm safe campus home',
      description: 'Modern accommodation with study halls and security.',
      amenities: ['WIFI'],
      galleryImages: [{ url: 'https://ik.imagekit.io/demo/room.jpg', caption: 'Twin Room' }],
      contactEmail: 'private-owner@secret.com',
      phone: '9999999999',
      aadhaarNumber: '123456789012',
      gstin: '23AAAAA0000A1Z5',
      pan: 'AAAAA0000A',
      publicEmail: 'info@sunrise.in',
      publicPhone: '+91 98765 11111',
      publicProfileStatus: 'PUBLISHED',
    },
    [{ _id: 'h-1', name: 'Main Wing', city: 'Indore', state: 'MP', capacity: 80, totalRooms: 30, genderType: 'GIRLS', amenities: ['CCTV_SECURITY'] }]
  );

  assert.equal(serialized.publicEmail, 'info@sunrise.in');
  assert.equal(serialized.publicPhone, '+91 98765 11111');
  assert.equal('contactEmail' in serialized, false);
  assert.equal('phone' in serialized, false);
  assert.equal('aadhaarNumber' in serialized, false);
  assert.equal('gstin' in serialized, false);
  assert.equal('pan' in serialized, false);
  assert.deepEqual(serialized.amenities, ['WIFI', 'CCTV_SECURITY']);
});

test('sanitizeSafeUrl permits http/https only and rejects javascript/data URIs', () => {
  assert.equal(sanitizeSafeUrl('https://hosteliq.in/indeyes'), 'https://hosteliq.in/indeyes');
  assert.equal(sanitizeSafeUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeSafeUrl('data:text/html,<script>'), '');
});
