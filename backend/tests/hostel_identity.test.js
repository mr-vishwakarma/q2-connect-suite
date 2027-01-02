const test = require('node:test');
const assert = require('node:assert/strict');
const {
  suggestShortSlug,
  isReservedSlug,
  validateSlugFormat,
  buildAlternativeSlugs,
} = require('../src/utils/slug.util');
const {
  DEFAULT_BRAND_THEME,
  computePublicProfileCompletion,
  resolveNextPublicStatus,
  serializePublicIdentity,
  sanitizeSafeUrl,
  sanitizeHexColor,
  sanitizeVideoUrl,
  applyPublicIdentitySnapshot,
  pickEditableSnapshot,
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

test('computePublicProfileCompletion requires only core public fields and treats optional media gracefully', () => {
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
  assert.equal(c0.totalRequired, 5);
  assert.equal(c0.percentage, 60);

  const partialOrg = { ...bareOrg, tagline: 'Safe student living' };
  const c1 = computePublicProfileCompletion(partialOrg, null);
  assert.equal(c1.isReady, false);
  assert.equal(c1.derivedStatus, 'IN_PROGRESS');

  const completeOrg = {
    ...bareOrg,
    description: 'Clean rooms, nutritious daily meals, high-speed Wi-Fi, and 24/7 security for students.',
    publicPhone: '+91 98765 00001',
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

test('location check uses onboarding city & state for 100%, treats street address as optional, and stays editable in location tab', () => {
  const onboardingOnlyOrg = {
    name: 'IndEyes Q2 Girls Hostel',
    slug: 'q2-hostel',
    address: '',
    city: 'Bhopal',
    state: 'Madhya Pradesh',
    pincode: '462011',
  };
  const baseCheck = computePublicProfileCompletion(onboardingOnlyOrg, null);
  const locCheck = baseCheck.requiredChecks.find((c) => c.key === 'location');
  assert.equal(locCheck.label, 'Public city & state');
  assert.equal(locCheck.section, 'location');
  assert.equal(locCheck.completed, true);
  assert.equal(baseCheck.percentage, 60);
  assert.equal(baseCheck.derivedStatus, 'NOT_STARTED');
  assert.equal(baseCheck.optionalChecks.find((c) => c.key === 'streetAddress').completed, false);

  const missingCity = computePublicProfileCompletion(
    {
      ...onboardingOnlyOrg,
      city: '',
      description: 'Safe girls hostel with dining, high-speed Wi-Fi, study room, and round-the-clock security.',
      publicPhone: '+91 98765 00001',
    },
    null
  );
  assert.equal(missingCity.isReady, false);
  assert.equal(missingCity.completedCount, 4);
  assert.equal(missingCity.percentage, 80);

  const completedWithoutStreet = computePublicProfileCompletion(
    {
      ...onboardingOnlyOrg,
      description: 'Safe girls hostel with dining, high-speed Wi-Fi, study room, and round-the-clock security.',
      publicPhone: '+91 98765 00001',
    },
    null
  );
  assert.equal(completedWithoutStreet.isReady, true);
  assert.equal(completedWithoutStreet.completedCount, 5);
  assert.equal(completedWithoutStreet.percentage, 100);
  assert.equal(completedWithoutStreet.derivedStatus, 'READY_FOR_REVIEW');
  assert.equal(completedWithoutStreet.optionalChecks.find((c) => c.key === 'streetAddress').completed, false);

  const withStreet = computePublicProfileCompletion(
    {
      ...onboardingOnlyOrg,
      address: 'Plot 14, MP Nagar Zone II',
      description: 'Safe girls hostel with dining, high-speed Wi-Fi, study room, and round-the-clock security.',
      publicPhone: '+91 98765 00001',
    },
    null
  );
  assert.equal(withStreet.optionalChecks.find((c) => c.key === 'streetAddress').completed, true);

  const snapshot = pickEditableSnapshot({
    ...onboardingOnlyOrg,
    address: 'Plot 14, MP Nagar Zone II',
  });
  assert.equal(snapshot.address, 'Plot 14, MP Nagar Zone II');
  assert.equal(snapshot.city, 'Bhopal');
  assert.equal(snapshot.state, 'Madhya Pradesh');
  assert.equal(snapshot.pincode, '462011');
});

test('serializePublicIdentity includes editorial sections and never exposes private KYC or internal fields', () => {
  const serialized = serializePublicIdentity(
    {
      _id: 'org-1',
      name: 'Sunrise Girls Hostel',
      slug: 'sunrise',
      logo: 'https://ik.imagekit.io/demo/sunrise-logo.png',
      coverImage: 'https://ik.imagekit.io/demo/sunrise-cover.png',
      tagline: 'Warm safe campus home',
      heroHeadline: 'Graceful Living. Crafted for Students.',
      heroHighlight: { eyebrow: 'ADMISSIONS OPEN', title: '2026 Session', subtitle: 'Guided campus tours' },
      aboutHeading: 'A Thoughtful Student Residence',
      aboutImage: 'https://ik.imagekit.io/demo/sunrise-about.jpg',
      aboutVideoUrl: 'https://youtu.be/dQw4w9WgXcQ',
      highlights: [{ icon: 'shield', title: '24/7 Security', subtitle: 'Warden on campus' }],
      description: 'Modern accommodation with study halls and security.',
      amenities: ['WIFI'],
      amenitiesBgImage: 'https://ik.imagekit.io/demo/sunrise-campus.jpg',
      accommodationCards: [
        {
          title: 'Twin Sharing Suite',
          category: 'Rooms',
          description: 'Bright airy rooms with individual study desks.',
          sharingLabel: '2-Sharing',
          imageUrl: 'https://ik.imagekit.io/demo/twin.jpg',
        },
      ],
      galleryImages: [{ url: 'https://ik.imagekit.io/demo/room.jpg', caption: 'Twin Room' }],
      locationMapImage: 'https://ik.imagekit.io/demo/map.png',
      nearbyDestinations: [{ category: 'college', label: 'LNCT University', distance: '1.2 km' }],
      brandTheme: { primaryColor: '#1b3a5c', accentColor: '#c9a24b', surfaceColor: '#faf8f5' },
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

  assert.equal(serialized.heroHeadline, 'Graceful Living. Crafted for Students.');
  assert.equal(serialized.heroHighlight.title, '2026 Session');
  assert.equal(serialized.aboutVideoUrl, 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(serialized.highlights.length, 1);
  assert.equal(serialized.accommodationCards.length, 1);
  assert.equal(serialized.nearbyDestinations.length, 1);
  assert.deepEqual(serialized.brandTheme, {
    primaryColor: '#1b3a5c',
    accentColor: '#c9a24b',
    surfaceColor: '#faf8f5',
  });
  assert.equal(serialized.publicEmail, 'info@sunrise.in');
  assert.equal(serialized.publicPhone, '+91 98765 11111');
  assert.equal('contactEmail' in serialized, false);
  assert.equal('phone' in serialized, false);
  assert.equal('aadhaarNumber' in serialized, false);
  assert.equal('gstin' in serialized, false);
  assert.equal('pan' in serialized, false);
  assert.deepEqual(serialized.amenities, ['WIFI', 'CCTV_SECURITY']);
});

test('applyPublicIdentitySnapshot keeps approved content live while owner edits await Super Admin approval', () => {
  const approvedSnapshot = {
    name: 'Green Residency',
    slug: 'green-old',
    canonicalUrl: 'https://hosteliq.in/green-old',
    tagline: 'Approved live tagline',
    description: 'Approved description that must stay live.',
    amenities: ['WIFI'],
    brandTheme: { ...DEFAULT_BRAND_THEME },
  };
  const orgWithPendingEdit = {
    name: 'Green Residency',
    slug: 'green',
    tagline: 'Unapproved pending edit tagline',
    description: 'Pending draft edit awaiting review.',
    publicProfileStatus: 'PUBLISHED',
    publicProfilePublishedAt: new Date('2026-12-01'),
    hasPendingChanges: true,
    publishedSnapshot: approvedSnapshot,
  };

  const publicResult = applyPublicIdentitySnapshot(orgWithPendingEdit, []);
  assert.equal(publicResult.tagline, 'Approved live tagline');
  assert.equal(publicResult.description, 'Approved description that must stay live.');
  // Canonical slug updates immediately after authorized slug change
  assert.equal(publicResult.slug, 'green');
  assert.equal(publicResult.canonicalUrl, 'https://hosteliq.in/green');
});

test('sanitizers permit only safe URLs, valid hex colors, and embeddable video hosts', () => {
  assert.equal(sanitizeSafeUrl('https://hosteliq.in/indeyes'), 'https://hosteliq.in/indeyes');
  assert.equal(sanitizeSafeUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeSafeUrl('data:text/html,<script>'), '');

  assert.equal(sanitizeHexColor('#143D2B', '#000000'), '#143d2b');
  assert.equal(sanitizeHexColor('red; background:url(x)', '#143d2b'), '#143d2b');

  assert.equal(sanitizeVideoUrl('https://www.youtube.com/watch?v=abc123'), 'https://www.youtube.com/watch?v=abc123');
  assert.equal(sanitizeVideoUrl('https://vimeo.com/123456'), 'https://vimeo.com/123456');
  assert.equal(sanitizeVideoUrl('https://ik.imagekit.io/demo/tour.mp4'), 'https://ik.imagekit.io/demo/tour.mp4');
  assert.equal(sanitizeVideoUrl('https://evil.example.com/script'), '');
  assert.equal(sanitizeVideoUrl('javascript:alert(1)'), '');
});
