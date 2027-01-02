'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');

const Organization = require('../src/models/Organization');
const Hostel = require('../src/models/Hostel');
const AuditLog = require('../src/models/AuditLog');
const MediaMetadata = require('../src/models/MediaMetadata');
const HostelPolicyVersion = require('../src/models/HostelPolicyVersion');
const cacheService = require('../src/services/cache.service');
const hostelsRouter = require('../src/routes/hostels.routes');
const hostelIdentityController = require('../src/controllers/hostelIdentity.controller');
const uploadController = require('../src/controllers/upload.controller');
const hostelPolicyController = require('../src/controllers/hostelPolicy.controller');
const { adminOrWarden, adminOnly } = require('../src/middleware/admin.middleware');
const {
  computePublicProfileCompletion,
  mergeBrandTheme,
  DEFAULT_BRAND_THEME,
} = require('../src/utils/hostelIdentity.util');

function stubMethod(obj, method, impl, restorers) {
  const original = obj[method];
  obj[method] = impl;
  restorers.push(() => {
    obj[method] = original;
  });
}

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    redirect(code, url) {
      this.statusCode = code;
      this.body = { redirect: url };
      return this;
    },
  };
}

function makeChainable(doc) {
  return {
    select() {
      return this;
    },
    sort() {
      return this;
    },
    lean: async () => doc,
    then(resolve, reject) {
      return Promise.resolve(doc).then(resolve, reject);
    },
  };
}

function cloneDoc(doc) {
  return doc ? JSON.parse(JSON.stringify(doc)) : doc;
}

function makeFakeOrgDoc(raw) {
  return {
    ...cloneDoc(raw),
    toObject() {
      return cloneDoc(raw);
    },
  };
}

function makeFakeHostelDoc(raw, onSave) {
  const doc = {
    ...cloneDoc(raw),
    toObject() {
      const { toObject: _t, save: _s, ...rest } = doc;
      return cloneDoc(rest);
    },
    async save() {
      if (onSave) onSave(doc);
      return doc;
    },
  };
  return doc;
}

test('hostels.routes exposes /public-profile to adminOrWarden while keeping branch writes adminOnly', () => {
  const findRoute = (routePath, method) =>
    hostelsRouter.stack.find(
      (layer) => layer.route && layer.route.path === routePath && layer.route.methods[method]
    );

  for (const [p, m] of [
    ['/public-profile', 'get'],
    ['/public-profile', 'put'],
    ['/public-profile/preview', 'get'],
  ]) {
    const layer = findRoute(p, m);
    assert.ok(layer, `Expected route ${m.toUpperCase()} ${p}`);
    const fns = layer.route.stack.map((s) => s.handle);
    assert.ok(fns.includes(adminOrWarden), `${m.toUpperCase()} ${p} must use adminOrWarden`);
    assert.equal(fns.includes(adminOnly), false, `${m.toUpperCase()} ${p} must not use adminOnly`);
  }

  for (const [p, m] of [
    ['/', 'post'],
    ['/:id', 'put'],
    ['/:id/status', 'patch'],
    ['/:id', 'delete'],
  ]) {
    const layer = findRoute(p, m);
    assert.ok(layer, `Expected route ${m.toUpperCase()} ${p}`);
    const fns = layer.route.stack.map((s) => s.handle);
    assert.ok(fns.includes(adminOnly), `${m.toUpperCase()} ${p} must remain adminOnly`);
  }
});

test('computePublicProfileCompletion handles newly touched fields, valid contact check, and cleared fields', () => {
  const baseOrg = {
    name: 'Emerald Residency',
    slug: 'emerald',
    address: '42 Lake View',
    city: 'Indore',
    state: 'Madhya Pradesh',
  };

  assert.equal(computePublicProfileCompletion(baseOrg, null).derivedStatus, 'NOT_STARTED');

  for (const patch of [
    { logo: 'https://ik.imagekit.io/demo/logo.png' },
    { amenities: ['WIFI'] },
    { highlights: [{ icon: 'shield', title: '24/7 Guard', subtitle: '' }] },
    { aboutHeading: 'A Quiet Home' },
    { aboutVideoUrl: 'https://youtu.be/dQw4w9WgXcQ' },
    { amenitiesBgImage: 'https://ik.imagekit.io/demo/bg.jpg' },
    { locationMapImage: 'https://ik.imagekit.io/demo/map.png' },
    { brandTheme: { ...DEFAULT_BRAND_THEME, primaryColor: '#123456' } },
  ]) {
    const res = computePublicProfileCompletion({ ...baseOrg, ...patch }, null);
    assert.equal(res.derivedStatus, 'IN_PROGRESS', `Expected IN_PROGRESS for ${Object.keys(patch)[0]}`);
  }

  // Garbage 1-char phone must NOT count as complete contact
  const invalidContact = computePublicProfileCompletion(
    {
      ...baseOrg,
      description: 'Comfortable student accommodation with clean rooms and fast Wi-Fi.',
      publicPhone: 'x',
    },
    null
  );
  assert.equal(invalidContact.isReady, false);
  assert.equal(invalidContact.percentage, 80);

  // Explicitly cleared logo on org must NOT resurrect primary hostel logo
  const clearedLogo = computePublicProfileCompletion(
    { ...baseOrg, logo: '' },
    { logo: 'https://ik.imagekit.io/demo/old-branch-logo.png' }
  );
  assert.equal(clearedLogo.optionalChecks.find((c) => c.key === 'logo').completed, false);

  // mergeBrandTheme preserves omitted subkeys
  const merged = mergeBrandTheme(
    { primaryColor: '#112233', accentColor: '#445566', surfaceColor: '#faf8f3' },
    { accentColor: '#aa7722' }
  );
  assert.deepEqual(merged, {
    primaryColor: '#112233',
    accentColor: '#aa7722',
    surfaceColor: '#faf8f3',
  });
});

test('getOwnerPublicProfile redacts private onboarding contact for Warden while preserving it for Admin', async () => {
  const restorers = [];
  const orgId = new mongoose.Types.ObjectId();
  const org = {
    _id: orgId,
    name: 'Emerald Residency',
    slug: 'emerald',
    address: '42 Lake View',
    city: 'Indore',
    state: 'MP',
    contactEmail: 'owner-private@emerald.test',
    phone: '+91 99999 88888',
    publicPhone: '+91 98765 43210',
    publicProfileStatus: 'IN_PROGRESS',
    publicProfileVersion: 3,
    logo: '',
    tagline: '',
    amenities: [],
  };
  const primary = {
    _id: new mongoose.Types.ObjectId(),
    organizationId: orgId,
    name: 'Main Block',
    logo: 'https://ik.imagekit.io/demo/legacy-logo.png',
    tagline: 'Legacy tagline',
    amenities: ['WIFI'],
    capacity: 60,
    totalRooms: 20,
    status: 'ACTIVE',
  };

  try {
    stubMethod(Organization, 'findOne', () => makeChainable(org), restorers);
    stubMethod(Hostel, 'find', () => makeChainable([primary]), restorers);

    // Warden sees redacted private onboarding contact & no ghost-resurrected logo/tagline/amenities
    const wardenRes = createMockRes();
    await hostelIdentityController.getOwnerPublicProfile(
      { user: { role: 'warden', activeOrganizationId: orgId }, tenant: { organizationId: orgId } },
      wardenRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(wardenRes.statusCode, 200);
    assert.equal(wardenRes.body.data.publicProfileVersion, 3);
    assert.equal(wardenRes.body.data.onboardingSnapshot.contactEmail, '');
    assert.equal(wardenRes.body.data.onboardingSnapshot.phone, '');
    assert.equal(wardenRes.body.data.editableFields.logo, '');
    assert.equal(wardenRes.body.data.editableFields.tagline, '');
    assert.deepEqual(wardenRes.body.data.editableFields.amenities, []);

    // Admin keeps private onboarding snapshot fields
    const adminRes = createMockRes();
    await hostelIdentityController.getOwnerPublicProfile(
      { user: { role: 'admin', activeOrganizationId: orgId }, tenant: { organizationId: orgId } },
      adminRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(adminRes.statusCode, 200);
    assert.equal(adminRes.body.data.onboardingSnapshot.contactEmail, 'owner-private@emerald.test');
    assert.equal(adminRes.body.data.onboardingSnapshot.phone, '+91 99999 88888');
  } finally {
    restorers.reverse().forEach((fn) => fn());
  }
});

test('updateOwnerPublicProfile enforces logo RBAC, URL validation, partial $set, concurrency 409, snapshot freeze, and branch guard', async () => {
  const restorers = [];
  const orgId = new mongoose.Types.ObjectId();
  const branchAId = new mongoose.Types.ObjectId();
  const branchBId = new mongoose.Types.ObjectId();

  let dbOrg = {
    _id: orgId,
    name: 'Emerald Residency',
    slug: 'emerald',
    address: '42 Lake View',
    city: 'Indore',
    state: 'MP',
    contactEmail: 'owner@emerald.test',
    phone: '9999999999',
    logo: 'https://ik.imagekit.io/demo/official-logo.png',
    logoFileId: 'logo-file-1',
    coverImage: 'https://ik.imagekit.io/demo/cover.jpg',
    description: 'Calm, modern hostel for engineering and medical students in Indore.',
    publicPhone: '+91 98765 43210',
    amenities: ['WIFI'],
    brandTheme: { primaryColor: '#112233', accentColor: '#445566', surfaceColor: '#faf8f3' },
    publicProfileStatus: 'IN_PROGRESS',
    publicProfileVersion: 2,
    publishedSnapshot: null,
  };
  let branchASaved = 0;
  const branchA = makeFakeHostelDoc(
    { _id: branchAId, organizationId: orgId, name: 'Branch A', code: 'BRA', status: 'ACTIVE', floors: 3 },
    () => {
      branchASaved += 1;
    }
  );
  const branchB = makeFakeHostelDoc({
    _id: branchBId,
    organizationId: orgId,
    name: 'Branch B',
    code: 'BRB',
    status: 'ACTIVE',
    floors: 2,
  });

  const capturedUpdates = [];

  try {
    stubMethod(Organization, 'findOne', () => makeChainable(makeFakeOrgDoc(dbOrg)), restorers);
    stubMethod(Organization, 'findOneAndUpdate', async (filter, update) => {
      capturedUpdates.push({ filter, update });
      if (filter.publishedSnapshot === null) {
        if (dbOrg.publishedSnapshot !== null) return null;
        dbOrg = { ...dbOrg, ...update.$set };
        return makeFakeOrgDoc(dbOrg);
      }
      if (filter.publicProfileVersion !== undefined && filter.publicProfileVersion !== dbOrg.publicProfileVersion) {
        return null;
      }
      dbOrg = {
        ...dbOrg,
        ...(update.$set || {}),
        publicProfileVersion: (dbOrg.publicProfileVersion || 1) + (update.$inc?.publicProfileVersion || 0),
      };
      return makeFakeOrgDoc(dbOrg);
    }, restorers);
    stubMethod(Hostel, 'find', () => makeChainable([branchA, branchB]), restorers);
    stubMethod(AuditLog, 'create', async () => ({}), restorers);
    stubMethod(cacheService, 'invalidateKeys', async () => true, restorers);

    // 1. Warden cannot mutate official logo
    const logoRes = createMockRes();
    await hostelIdentityController.updateOwnerPublicProfile(
      {
        user: { _id: 'w1', role: 'warden', activeOrganizationId: orgId, hostels: [String(branchBId)] },
        tenant: { organizationId: orgId, hostelAccess: [String(branchBId)] },
        body: { logo: 'https://ik.imagekit.io/demo/hacked.png' },
      },
      logoRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(logoRes.statusCode, 403);
    assert.equal(logoRes.body.code, 'ADMIN_ONLY_FIELD');

    // 2. Invalid non-empty image URL returns 400 without wiping existing coverImage
    const badUrlRes = createMockRes();
    await hostelIdentityController.updateOwnerPublicProfile(
      {
        user: { _id: 'w1', role: 'warden', activeOrganizationId: orgId, hostels: [String(branchBId)] },
        tenant: { organizationId: orgId, hostelAccess: [String(branchBId)] },
        body: { coverImage: 'javascript:alert(1)' },
      },
      badUrlRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(badUrlRes.statusCode, 400);
    assert.equal(dbOrg.coverImage, 'https://ik.imagekit.io/demo/cover.jpg');

    // 3. Branch-B Warden saves partial facilities + theme; preserves description & untouched theme keys; does NOT mutate Branch A
    const partialRes = createMockRes();
    await hostelIdentityController.updateOwnerPublicProfile(
      {
        user: { _id: 'w1', role: 'warden', activeOrganizationId: orgId, hostels: [String(branchBId)] },
        tenant: { organizationId: orgId, hostelAccess: [String(branchBId)] },
        body: {
          expectedVersion: 2,
          amenities: ['WIFI', 'LAUNDRY'],
          brandTheme: { accentColor: '#c9a24b' },
          slug: 'hacked-slug',
          publicProfileStatus: 'PUBLISHED',
        },
      },
      partialRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(partialRes.statusCode, 200);
    assert.equal(dbOrg.slug, 'emerald');
    assert.equal(dbOrg.publicProfileVersion, 3);
    assert.deepEqual(dbOrg.amenities, ['WIFI', 'LAUNDRY']);
    assert.equal(dbOrg.description, 'Calm, modern hostel for engineering and medical students in Indore.');
    assert.deepEqual(dbOrg.brandTheme, {
      primaryColor: '#112233',
      accentColor: '#c9a24b',
      surfaceColor: '#faf8f3',
    });
    assert.equal(branchASaved, 0, 'Branch-B Warden must not mutate Branch-A hostel record');

    // 4. Stale expectedVersion returns 409 PROFILE_CONFLICT
    const conflictRes = createMockRes();
    await hostelIdentityController.updateOwnerPublicProfile(
      {
        user: { _id: 'a1', role: 'admin', activeOrganizationId: orgId },
        tenant: { organizationId: orgId, hostelAccess: ['all'] },
        body: { expectedVersion: 2, tagline: 'Stale write' },
      },
      conflictRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(conflictRes.statusCode, 409);
    assert.equal(conflictRes.body.code, 'PROFILE_CONFLICT');
    assert.equal(conflictRes.body.data.publicProfileVersion, 3);

    // 5. First edit after PUBLISHED freezes publishedSnapshot atomically before applying draft changes
    dbOrg.publicProfileStatus = 'PUBLISHED';
    dbOrg.publishedSnapshot = null;
    capturedUpdates.length = 0;

    const pubEditRes = createMockRes();
    await hostelIdentityController.updateOwnerPublicProfile(
      {
        user: { _id: 'w1', role: 'warden', activeOrganizationId: orgId, hostels: ['all'] },
        tenant: { organizationId: orgId, hostelAccess: ['all'] },
        body: { expectedVersion: 3, tagline: 'New draft tagline awaiting review' },
      },
      pubEditRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(pubEditRes.statusCode, 200);
    assert.equal(capturedUpdates[0].filter.publishedSnapshot, null);
    assert.equal(dbOrg.hasPendingChanges, true);
    assert.equal(dbOrg.publicProfileStatus, 'PUBLISHED');
    assert.equal(dbOrg.tagline, 'New draft tagline awaiting review');
    assert.equal(dbOrg.publishedSnapshot._draftBackup.tagline, '');
  } finally {
    restorers.reverse().forEach((fn) => fn());
  }
});

test('upload.controller enforces category RBAC across authorize, confirm, and uploadFile', async () => {
  const restorers = [];
  const orgId = String(new mongoose.Types.ObjectId());
  const tmpFile = path.join(os.tmpdir(), `hosteliq-upload-test-${Date.now()}.png`);
  // Valid 8-byte PNG signature
  fs.writeFileSync(tmpFile, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

  try {
    stubMethod(MediaMetadata, 'findOne', () => makeChainable(null), restorers);
    stubMethod(MediaMetadata, 'create', async (doc) => ({ ...doc, confirmedAt: new Date() }), restorers);

    const makeReq = (role, category, extra = {}) => ({
      user: { _id: 'u1', role, activeOrganizationId: orgId },
      tenant: { organizationId: orgId, isSuperAdmin: false },
      body: {
        category,
        fileName: 'photo.png',
        fileSize: 100,
        mimeType: 'image/png',
        fileId: 'file_123456',
        url: `https://ik.imagekit.io/dummy_id/q2-connect/orgs/${orgId}/photo.png`,
        ...extra,
      },
    });

    // Warden blocked on ADMIN_ONLY categories across ALL 3 endpoints
    for (const cat of ['FEE_RECEIPT', 'ORGANIZATION_AADHAAR', 'ORGANIZATION_LOGO', 'HOSTEL_POLICY_ASSET']) {
      fs.writeFileSync(tmpFile, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const r1 = createMockRes();
      await uploadController.authorizeUpload(makeReq('warden', cat), r1);
      assert.equal(r1.statusCode, 403, `authorizeUpload must block warden on ${cat}`);

      const r2 = createMockRes();
      await uploadController.confirmUpload(makeReq('warden', cat), r2);
      assert.equal(r2.statusCode, 403, `confirmUpload must block warden on ${cat}`);

      const r3 = createMockRes();
      await uploadController.uploadFile(
        {
          ...makeReq('warden', cat),
          file: { path: tmpFile, originalname: 'photo.png', mimetype: 'image/png', size: 8 },
        },
        r3
      );
      assert.equal(r3.statusCode, 403, `uploadFile must block warden on ${cat}`);
    }

    // Re-create temp file (finally block in uploadFile unlinks it)
    fs.writeFileSync(tmpFile, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

    // Warden allowed on hostel photo categories
    for (const cat of ['ORGANIZATION_COVER', 'ORGANIZATION_GALLERY']) {
      const rAuth = createMockRes();
      await uploadController.authorizeUpload(makeReq('warden', cat), rAuth);
      assert.equal(rAuth.statusCode, 200, `authorizeUpload must allow warden on ${cat}`);
    }

    // Student blocked on ORGANIZATION_COVER and ORGANIZATION_GALLERY across authorize & confirm
    for (const cat of ['ORGANIZATION_COVER', 'ORGANIZATION_GALLERY']) {
      const r1 = createMockRes();
      await uploadController.authorizeUpload(makeReq('student', cat), r1);
      assert.equal(r1.statusCode, 403, `authorizeUpload must block student on ${cat}`);

      const r2 = createMockRes();
      await uploadController.confirmUpload(makeReq('student', cat), r2);
      assert.equal(r2.statusCode, 403, `confirmUpload must block student on ${cat}`);
    }
  } finally {
    restorers.reverse().forEach((fn) => fn());
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

test('hostelPolicy.controller blocks students from viewing unpublished draft versions or assets', async () => {
  const restorers = [];
  const orgId = new mongoose.Types.ObjectId();
  const versionId = new mongoose.Types.ObjectId();

  try {
    stubMethod(
      HostelPolicyVersion,
      'findById',
      () =>
        makeChainable({
          _id: versionId,
          organizationId: orgId,
          status: 'DRAFT',
          category: 'RULES_AND_REGULATIONS',
          versionNumber: 2,
          originalAssetReferences: [{ fileName: 'draft.jpg', mimeType: 'image/jpeg', url: 'https://ik.imagekit.io/demo/d.jpg' }],
        }),
      restorers
    );

    const viewRes = createMockRes();
    await hostelPolicyController.viewPolicyVersion(
      {
        params: { versionId: String(versionId) },
        user: { _id: 's1', role: 'student', activeOrganizationId: orgId },
        tenant: { organizationId: orgId },
      },
      viewRes
    );
    assert.equal(viewRes.statusCode, 403);

    const assetRes = createMockRes();
    await hostelPolicyController.viewPolicyAsset(
      {
        params: { versionId: String(versionId), index: '0' },
        query: { format: 'json' },
        user: { _id: 's1', role: 'student', activeOrganizationId: orgId },
        tenant: { organizationId: orgId },
      },
      assetRes
    );
    assert.equal(assetRes.statusCode, 403);
  } finally {
    restorers.reverse().forEach((fn) => fn());
  }
});

test('updateOwnerPublicProfile saves location fields to reach 100%, approve syncs primary branch, and discard handles legacy backups safely', async () => {
  const restorers = [];
  const orgId = new mongoose.Types.ObjectId();
  const branchId = new mongoose.Types.ObjectId();

  let dbOrg = {
    _id: orgId,
    name: 'IndEyes Q2 Girls Hostel',
    slug: 'q2-hostel',
    address: '',
    city: 'Bhopal',
    state: 'Madhya Pradesh',
    pincode: '',
    description: 'Safe girls hostel with spacious rooms, daily meals, Wi-Fi, and 24/7 security.',
    publicPhone: '+91 98765 43210',
    publicProfileStatus: 'IN_PROGRESS',
    publicProfileVersion: 1,
    publishedSnapshot: null,
  };

  let primarySaved = 0;
  const primary = makeFakeHostelDoc(
    {
      _id: branchId,
      organizationId: orgId,
      name: 'Main Campus',
      address: '',
      city: 'Bhopal',
      state: 'Madhya Pradesh',
      pincode: '',
      status: 'ACTIVE',
      floors: 3,
      totalRooms: 30,
    },
    () => {
      primarySaved += 1;
    }
  );

  try {
    stubMethod(Organization, 'findOne', () => makeChainable(makeFakeOrgDoc(dbOrg)), restorers);
    stubMethod(
      Organization,
      'findOneAndUpdate',
      async (filter, update) => {
        if (filter.publicProfileVersion !== undefined && filter.publicProfileVersion !== dbOrg.publicProfileVersion) {
          return null;
        }
        dbOrg = {
          ...dbOrg,
          ...(update.$set || {}),
          publicProfileVersion: (dbOrg.publicProfileVersion || 1) + (update.$inc?.publicProfileVersion || 0),
        };
        return makeFakeOrgDoc(dbOrg);
      },
      restorers
    );
    stubMethod(Hostel, 'find', () => makeChainable([primary]), restorers);
    stubMethod(AuditLog, 'create', async () => ({}), restorers);
    stubMethod(cacheService, 'invalidateKeys', async () => true, restorers);

    // 1. Section 'location' save completes 80% -> 100% READY_FOR_REVIEW and syncs primary branch
    const saveRes = createMockRes();
    await hostelIdentityController.updateOwnerPublicProfile(
      {
        user: { _id: 'a1', role: 'admin', activeOrganizationId: orgId },
        tenant: { organizationId: orgId, hostelAccess: ['all'] },
        body: {
          expectedVersion: 1,
          section: 'location',
          address: 'Plot 14, MP Nagar Zone II',
          city: 'Bhopal',
          state: 'Madhya Pradesh',
          pincode: '462011abc',
        },
      },
      saveRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(saveRes.statusCode, 200);
    assert.equal(dbOrg.address, 'Plot 14, MP Nagar Zone II');
    assert.equal(dbOrg.pincode, '462011');
    assert.equal(dbOrg.publicProfileStatus, 'READY_FOR_REVIEW');
    assert.equal(saveRes.body.data.completion.percentage, 100);
    assert.equal(saveRes.body.data.completion.isReady, true);
    assert.equal(primarySaved, 1);
    assert.equal(primary.address, 'Plot 14, MP Nagar Zone II');
    assert.equal(primary.pincode, '462011');

    // 2. Super Admin approve syncs updated org address fields to activeHostels[0]
    let approveOrgSaved = false;
    const approveOrgDoc = {
      ...dbOrg,
      address: 'New Approved Street 99',
      city: 'Indore',
      state: 'Madhya Pradesh',
      pincode: '452001',
      hasPendingChanges: true,
      toObject() {
        const { toObject: _t, save: _s, markModified: _m, ...rest } = approveOrgDoc;
        return cloneDoc(rest);
      },
      markModified() {},
      async save() {
        approveOrgSaved = true;
        dbOrg = approveOrgDoc.toObject();
        return approveOrgDoc;
      },
    };
    stubMethod(Organization, 'findOne', () => makeChainable(approveOrgDoc), restorers);
    const approveRes = createMockRes();
    await hostelIdentityController.approvePendingPublicIdentityChanges(
      {
        params: { id: String(orgId) },
        user: { _id: 'sa1', role: 'super_admin' },
      },
      approveRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(approveRes.statusCode, 200);
    assert.equal(approveOrgSaved, true);
    assert.equal(primary.address, 'New Approved Street 99');
    assert.equal(primary.city, 'Indore');
    assert.equal(primary.pincode, '452001');

    // 3. Discarding against a legacy _draftBackup without address keys preserves existing address fields
    const legacyDiscardDoc = {
      ...dbOrg,
      address: 'Plot 14, MP Nagar Zone II',
      city: 'Bhopal',
      state: 'Madhya Pradesh',
      pincode: '462011',
      hasPendingChanges: true,
      publishedSnapshot: {
        _draftBackup: {
          tagline: 'Legacy approved tagline',
          description: dbOrg.description,
          publicPhone: dbOrg.publicPhone,
        },
      },
      toObject() {
        const { toObject: _t, save: _s, ...rest } = legacyDiscardDoc;
        return cloneDoc(rest);
      },
      async save() {
        dbOrg = legacyDiscardDoc.toObject();
        return legacyDiscardDoc;
      },
    };
    stubMethod(Organization, 'findOne', () => makeChainable(legacyDiscardDoc), restorers);
    const discardRes = createMockRes();
    await hostelIdentityController.discardPendingPublicIdentityChanges(
      {
        params: { id: String(orgId) },
        user: { _id: 'sa1', role: 'super_admin' },
      },
      discardRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(discardRes.statusCode, 200);
    assert.equal(legacyDiscardDoc.tagline, 'Legacy approved tagline');
    assert.equal(legacyDiscardDoc.address, 'Plot 14, MP Nagar Zone II');
    assert.equal(legacyDiscardDoc.city, 'Bhopal');
    assert.equal(legacyDiscardDoc.state, 'Madhya Pradesh');
    assert.equal(legacyDiscardDoc.pincode, '462011');
  } finally {
    restorers.reverse().forEach((fn) => fn());
  }
});

test('existing hostel with onboarding city & state (no street address) reflects 100% READY_FOR_REVIEW and can be published by Super Admin', async () => {
  const restorers = [];
  const orgId = new mongoose.Types.ObjectId();
  const branchId = new mongoose.Types.ObjectId();

  const existingOrg = {
    _id: orgId,
    name: 'IndEyes Q2 Girls Hostel',
    slug: 'q2-hostel',
    address: '',
    city: 'Bhopal',
    state: 'Madhya Pradesh',
    pincode: '',
    description: 'Safe girls hostel with spacious rooms, daily meals, Wi-Fi, and 24/7 security.',
    publicPhone: '+91 98765 43210',
    publicProfileStatus: 'IN_PROGRESS',
    publicProfileVersion: 2,
    publishedSnapshot: null,
  };
  const primary = makeFakeHostelDoc({
    _id: branchId,
    organizationId: orgId,
    name: 'Main Campus',
    address: '',
    city: 'Bhopal',
    state: 'Madhya Pradesh',
    status: 'ACTIVE',
    totalRooms: 30,
  });

  try {
    stubMethod(Organization, 'findOne', () => makeChainable(existingOrg), restorers);
    stubMethod(Hostel, 'find', () => makeChainable([primary]), restorers);
    stubMethod(AuditLog, 'create', async () => ({}), restorers);
    stubMethod(cacheService, 'invalidateKeys', async () => true, restorers);

    // 1. Super Admin read immediately reflects 100% & READY_FOR_REVIEW despite stale IN_PROGRESS in DB
    const getRes = createMockRes();
    await hostelIdentityController.getSuperAdminPublicIdentity(
      { params: { id: String(orgId) }, user: { _id: 'sa1', role: 'super_admin' } },
      getRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.body.data.completion.percentage, 100);
    assert.equal(getRes.body.data.completion.isReady, true);
    assert.equal(getRes.body.data.publicProfileStatus, 'READY_FOR_REVIEW');

    // 2. Super Admin publish succeeds without requiring street address
    const publishDoc = {
      ...existingOrg,
      toObject() {
        const { toObject: _t, save: _s, markModified: _m, ...rest } = publishDoc;
        return cloneDoc(rest);
      },
      markModified() {},
      async save() {
        return publishDoc;
      },
    };
    stubMethod(Organization, 'findOne', () => makeChainable(publishDoc), restorers);
    const pubRes = createMockRes();
    await hostelIdentityController.updateSuperAdminPublicIdentityStatus(
      {
        params: { id: String(orgId) },
        body: { status: 'PUBLISHED' },
        user: { _id: 'sa1', role: 'super_admin' },
      },
      pubRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(pubRes.statusCode, 200);
    assert.equal(publishDoc.publicProfileStatus, 'PUBLISHED');
    assert.equal(pubRes.body.data.publicProfileStatus, 'PUBLISHED');

    // 3. Publish is still rejected with 400 PROFILE_INCOMPLETE if city or state is missing
    const incompleteDoc = {
      ...existingOrg,
      city: '',
      toObject() {
        const { toObject: _t, save: _s, markModified: _m, ...rest } = incompleteDoc;
        return cloneDoc(rest);
      },
      markModified() {},
      async save() {
        return incompleteDoc;
      },
    };
    const incompleteBranch = makeFakeHostelDoc({
      _id: branchId,
      organizationId: orgId,
      name: 'Main Campus',
      city: '',
      state: 'Madhya Pradesh',
      status: 'ACTIVE',
    });
    stubMethod(Organization, 'findOne', () => makeChainable(incompleteDoc), restorers);
    stubMethod(Hostel, 'find', () => makeChainable([incompleteBranch]), restorers);
    const blockedRes = createMockRes();
    await hostelIdentityController.updateSuperAdminPublicIdentityStatus(
      {
        params: { id: String(orgId) },
        body: { status: 'PUBLISHED' },
        user: { _id: 'sa1', role: 'super_admin' },
      },
      blockedRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(blockedRes.statusCode, 400);
    assert.equal(blockedRes.body.code, 'PROFILE_INCOMPLETE');
  } finally {
    restorers.reverse().forEach((fn) => fn());
  }
});
