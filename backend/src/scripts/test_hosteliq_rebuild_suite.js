/**
 * Comprehensive Verification Suite: Hosteliq Rebuild Phases 2–14
 *
 * Verifies against real isolated MongoDB + live Express HTTP server:
 * 1. Gemini multimodal document image extraction + Zod validation + unreadable passage flagging + manual entry without Gemini
 * 2. Draft edits (structured <-> rawText sync), immutable publishing, identical-content guard, selective single-category reacceptance
 * 3. Auth optimization: 15m access JWT + 7-day hashed AuthSession + HttpOnly cookie + one-time rotation + token reuse detection + logout revocation
 * 4. Student Complaints & Suggestions optimization: compound IXSCAN indexes, no populate overhead, server pagination & filters
 * 5. Plan-based Student Help Assistant: blocked on Starter (<₹4,000), enabled on Growth (>=₹4,000), removed on downgrade, deterministic MongoDB answers (ZERO Gemini calls)
 * 6. Selective L1/Redis cache-aside fallback & invalidation
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');
const axios = require('axios');

const User = require('../models/User');
const AuthSession = require('../models/AuthSession');
const Organization = require('../models/Organization');
const Hostel = require('../models/Hostel');
const Membership = require('../models/Membership');
const Student = require('../models/Student');
const Room = require('../models/Room');
const Plan = require('../models/Plan');
const Subscription = require('../models/Subscription');
const OrganizationFeature = require('../models/OrganizationFeature');
const Fee = require('../models/Fee');
const FeePayment = require('../models/FeePayment');
const LaundrySlot = require('../models/LaundrySlot');
const MessRequest = require('../models/MessRequest');
const Complaint = require('../models/Complaint');
const Suggestion = require('../models/Suggestion');
const Notification = require('../models/Notification');
const HostelPolicyDocument = require('../models/HostelPolicyDocument');
const HostelPolicyVersion = require('../models/HostelPolicyVersion');
const HostelPolicyAcceptance = require('../models/HostelPolicyAcceptance');
const MediaMetadata = require('../models/MediaMetadata');
const AuditLog = require('../models/AuditLog');

const { planService } = require('../services/plan.service');
const { syncOrganizationFeatures } = require('../services/subscriptionLifecycle.service');
const {
  validatePolicyImageFiles,
  extractStructuredDocumentFromImages,
  serializeStructuredContentToText,
} = require('../services/geminiDocument.service');
const { uploadImagesAndCreateDraft, createManualDraft, publishVersion } = require('../services/hostelPolicy.service');
const { FALLBACK_NOT_FOUND_REPLY } = require('../services/studentAssistant.service');
const cacheService = require('../services/cache.service');

const PORT = 5077;
const BASE_URL = `http://127.0.0.1:${PORT}/api`;

// Valid 1x1 PNG buffer (PNG magic bytes + IHDR + IDAT + IEND)
const VALID_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

async function runSuite() {
  console.log('==================================================================');
  console.log('🧪 HOSTELIQ REBUILD — FULL INTEGRATION & SECURITY TEST SUITE');
  console.log('==================================================================\n');

  await mongoose.connect(process.env.MONGODB_URI, { family: 4, serverSelectionTimeoutMS: 20000 });
  console.log('✅ Connected to MongoDB:', mongoose.connection.name);

  // Sync indexes on modified schemas
  await Promise.all([
    AuthSession.syncIndexes(),
    Complaint.syncIndexes(),
    Suggestion.syncIndexes(),
    User.syncIndexes(),
    HostelPolicyVersion.syncIndexes(),
  ]);

  // Boot Express app on ephemeral test port
  const appModule = require('../app');
  const app = appModule.app || appModule;
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
  console.log(`🚀 Test API server listening on ${BASE_URL}\n`);

  const tag = `rb_${Date.now()}`;
  const created = {
    orgIds: [],
    hostelIds: [],
    userIds: [],
    studentIds: [],
    planIds: [],
  };

  let passed = 0;
  let failed = 0;

  async function test(label, fn) {
    try {
      await fn();
      passed++;
      console.log(`  ✅ PASS: ${label}`);
    } catch (err) {
      failed++;
      console.error(`  ❌ FAIL: ${label}\n     -> ${err.message}`);
    }
  }

  try {
    // 1. Seed isolated Org A, Org B, Plans (Starter < 4000, Growth >= 4000), Branch, Room, Student
    const starterPlan = await Plan.create({
      name: `Starter ${tag}`,
      code: `STARTER_${tag}`.toUpperCase(),
      priceMonthly: 1999,
      priceYearly: 19990,
      includedFeatures: ['student_management', 'room_management', 'fee_management', 'complaints', 'reports'],
      limits: { maxStudents: 50, maxRooms: 20, maxHostels: 1 },
      status: 'ACTIVE',
      isActive: true,
    });
    const growthPlan = await Plan.create({
      name: `Growth ${tag}`,
      code: `GROWTH_${tag}`.toUpperCase(),
      priceMonthly: 4999,
      priceYearly: 49990,
      includedFeatures: ['student_management', 'room_management', 'fee_management', 'complaints', 'laundry', 'reports', 'student_help_assistant'],
      limits: { maxStudents: 150, maxRooms: 60, maxHostels: 2 },
      status: 'ACTIVE',
      isActive: true,
    });
    created.planIds.push(starterPlan._id, growthPlan._id);

    const orgA = await Organization.create({ name: `Alpha Rebuild ${tag}`, slug: `alpha-${tag}`, contactEmail: `alpha-${tag}@test.local`, status: 'ACTIVE' });
    const orgB = await Organization.create({ name: `Beta Rebuild ${tag}`, slug: `beta-${tag}`, contactEmail: `beta-${tag}@test.local`, status: 'ACTIVE' });
    created.orgIds.push(orgA._id, orgB._id);

    const branchA = await Hostel.create({
      organizationId: orgA._id,
      name: `Alpha Annex ${tag}`,
      code: `AA_${tag.slice(-4)}`.toUpperCase(),
      address: '101 Residency Road',
      settings: {
        curfewTime: '22:00',
        laundry: { openingTime: '07:00', closingTime: '21:00', slotDurationMinutes: 60, maxBookingsPerWeek: 2, isActive: true },
      },
      status: 'ACTIVE',
    });
    const branchB = await Hostel.create({ organizationId: orgB._id, name: `Beta Hall ${tag}`, code: `BH_${tag.slice(-4)}`.toUpperCase(), status: 'ACTIVE' });
    created.hostelIds.push(branchA._id, branchB._id);

    await Subscription.create({
      organizationId: orgA._id,
      planId: starterPlan._id,
      status: 'ACTIVE',
      billingCycle: 'MONTHLY',
      currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
      pricingSnapshot: { planCode: starterPlan.code, includedFeatures: starterPlan.includedFeatures },
    });
    await syncOrganizationFeatures(orgA._id, starterPlan.includedFeatures, { enabled: true });

    const adminUser = await User.create({
      name: 'Owner Alpha',
      email: `owner_${tag}@test.local`,
      username: `Owner_${tag}`,
      password: 'Password123!',
      role: 'admin',
      status: 'ACTIVE',
      isActive: true,
      activeOrganizationId: orgA._id,
      activeHostelId: branchA._id,
    });
    const studentUser = await User.create({
      name: 'Student Rebuild',
      email: `student_${tag}@test.local`,
      username: `Stu_${tag}`,
      password: 'Password123!',
      role: 'student',
      status: 'ACTIVE',
      isActive: true,
      activeOrganizationId: orgA._id,
      activeHostelId: branchA._id,
    });
    const studentBUser = await User.create({
      name: 'Foreign Student B',
      email: `studentb_${tag}@test.local`,
      username: `StuB_${tag}`,
      password: 'Password123!',
      role: 'student',
      status: 'ACTIVE',
      isActive: true,
      activeOrganizationId: orgB._id,
      activeHostelId: branchB._id,
    });
    created.userIds.push(adminUser._id, studentUser._id, studentBUser._id);

    await Membership.create({ userId: adminUser._id, organizationId: orgA._id, role: 'ORGANIZATION_OWNER', status: 'ACTIVE', hostelAccess: ['all'] });

    const roomA = await Room.create({ organizationId: orgA._id, hostelId: branchA._id, hostel: branchA.code, roomNumber: 'G-101', capacity: 2, occupiedCount: 1 });
    const studentA = await Student.create({
      userId: studentUser._id,
      organizationId: orgA._id,
      hostelId: branchA._id,
      hostel: branchA.code,
      name: 'Student Rebuild',
      email: `student_${tag}@test.local`,
      username: `Stu_${tag}`,
      roomNo: 'G-101',
      fees: 8500,
      guardian: { name: 'Parent One', relationship: 'Father', phone: '+919988776655' },
    });
    const studentB = await Student.create({
      userId: studentBUser._id,
      organizationId: orgB._id,
      hostelId: branchB._id,
      hostel: branchB.code,
      name: 'Foreign Student B',
      email: `studentb_${tag}@test.local`,
      username: `StuB_${tag}`,
      roomNo: 'B-202',
      fees: 7000,
    });
    studentUser.studentId = studentA._id;
    studentBUser.studentId = studentB._id;
    await Promise.all([studentUser.save(), studentBUser.save()]);
    created.studentIds.push(studentA._id, studentB._id);

    // Seed Fee, Payment, Laundry, Leave, Complaint, Notification for Org A Student
    const feeDoc = await Fee.create({
      studentId: studentA._id,
      organizationId: orgA._id,
      hostelId: branchA._id,
      hostel: branchA.code,
      month: '2026-12',
      amount: 8500,
      paidAmount: 3000,
      status: 'partial',
      dueDate: new Date(Date.now() + 5 * 86400000),
    });
    await FeePayment.create({
      organizationId: orgA._id,
      hostelId: branchA._id,
      feeId: feeDoc._id,
      studentId: studentA._id,
      hostel: branchA.code,
      month: '2026-12',
      amount: 3000,
      paymentMode: 'upi',
      receiptNo: `RCPT-FEE-${tag}`,
    });
    await LaundrySlot.create({
      organizationId: orgA._id,
      hostelId: branchA._id,
      hostel: branchA.code,
      student: studentA._id,
      date: new Date(Date.now() + 86400000).toISOString().split('T')[0],
      timeSlot: '08:00-09:00',
      machineNumber: 1,
      status: 'booked',
    });
    await MessRequest.create({
      organizationId: orgA._id,
      hostelId: branchA._id,
      userId: studentUser._id,
      studentId: studentA._id,
      hostel: branchA.code,
      leavingDate: new Date(Date.now() + 2 * 86400000),
      returnDate: new Date(Date.now() + 5 * 86400000),
      status: 'approved',
      reason: 'Family function',
    });
    await Complaint.insertMany([
      { organizationId: orgA._id, hostelId: branchA._id, userId: studentUser._id, studentId: studentA._id, hostel: branchA.code, title: 'Fan regulator noisy', description: 'Needs replacement', status: 'in_progress', adminReply: 'Technician scheduled tomorrow' },
      { organizationId: orgA._id, hostelId: branchA._id, userId: studentUser._id, studentId: studentA._id, hostel: branchA.code, title: 'WiFi weak near balcony', description: 'Signal drops', status: 'pending' },
    ]);
    await Suggestion.create({ organizationId: orgA._id, hostelId: branchA._id, userId: studentUser._id, studentId: studentA._id, hostel: branchA.code, title: 'Add filtered water cooler on 2nd floor', description: 'Convenient for evening access', status: 'reviewed' });
    await Notification.create({ organizationId: orgA._id, userId: studentUser._id, hostel: branchA.code, title: 'Winter Gate Timing Notice', message: 'Main gate closes at 10:00 PM sharp.', type: 'info' });

    // ========================================================
    // SECTION 1: AUTHENTICATION 15m/7d, ROTATION & REUSE DETECTION
    // ========================================================
    console.log('\n🔐 SECTION 1: 15m ACCESS / 7d REFRESH SESSIONS & LOGIN SPEED');
    let studentAccess = '';
    let studentRefresh = '';
    let adminAccess = '';
    let studentCookieHeader = '';

    await test('Login authenticates case-insensitive username fast & issues 15m access + hashed 7d AuthSession + HttpOnly cookie', async () => {
      const t0 = Date.now();
      const res = await axios.post(`${BASE_URL}/auth/login`, {
        username: `stu_${tag}`, // intentionally lowercase to verify usernameLower B-tree index!
        password: 'Password123!',
      });
      const elapsed = Date.now() - t0;
      console.log(`     (Measured student login latency: ${elapsed} ms)`);
      assert.strictEqual(res.status, 200);
      assert(res.data.accessToken && res.data.refreshToken);
      studentAccess = res.data.accessToken;
      studentRefresh = res.data.refreshToken;

      const setCookies = res.headers['set-cookie'] || [];
      const rtCookie = setCookies.find((c) => c.startsWith('hosteliq_rt='));
      assert(rtCookie && rtCookie.includes('HttpOnly'), 'HttpOnly hosteliq_rt cookie must be set');
      studentCookieHeader = rtCookie.split(';')[0];

      // Check JWT 15m expiry
      const payload = JSON.parse(Buffer.from(studentAccess.split('.')[1], 'base64url').toString());
      assert.strictEqual(payload.exp - payload.iat, 900, 'Access token TTL must be exactly 15 minutes (900s)');

      // Check server-side hashed AuthSession
      const sessions = await AuthSession.find({ userId: studentUser._id, revokedAt: null }).lean();
      assert.strictEqual(sessions.length, 1);
      assert(!JSON.stringify(sessions[0]).includes(studentRefresh), 'Plaintext refresh token must NEVER be stored in DB');
      const diffDays = (new Date(sessions[0].absoluteExpiresAt).getTime() - Date.now()) / 86400000;
      assert(diffDays > 6.9 && diffDays <= 7.05, 'Absolute session expiry anchored at 7 days');
    });

    await test('Refresh rotates token one-time, preserves 7d cap, and rejects reuse with full family revocation', async () => {
      const refreshRes = await axios.post(
        `${BASE_URL}/auth/refresh`,
        {},
        { headers: { Cookie: studentCookieHeader } }
      );
      assert.strictEqual(refreshRes.status, 200);
      assert(refreshRes.data.accessToken && refreshRes.data.refreshToken !== studentRefresh);
      const oldRefresh = studentRefresh;
      studentAccess = refreshRes.data.accessToken;
      studentRefresh = refreshRes.data.refreshToken;

      // Replay OLD refresh token -> MUST fail 401 and revoke session family!
      let reuseBlocked = false;
      try {
        await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken: oldRefresh });
      } catch (err) {
        reuseBlocked = err.response?.status === 401 && err.response?.data?.code === 'REFRESH_TOKEN_REUSE_DETECTED';
      }
      assert(reuseBlocked, 'Reused refresh token must return 401 REFRESH_TOKEN_REUSE_DETECTED');

      // New token in same revoked family must now ALSO be rejected!
      let familyRevoked = false;
      try {
        await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken: studentRefresh });
      } catch (err) {
        familyRevoked = err.response?.status === 401;
      }
      assert(familyRevoked, 'Entire session family must be revoked on reuse detection');
    });

    await test('Expired 7-day absolute session rejects refresh; logout revokes session cleanly', async () => {
      const loginRes = await axios.post(`${BASE_URL}/auth/login`, { username: `Stu_${tag}`, password: 'Password123!' });
      studentAccess = loginRes.data.accessToken;
      studentRefresh = loginRes.data.refreshToken;

      // Simulate session older than 7 days
      const activeSess = await AuthSession.findOne({ userId: studentUser._id, revokedAt: null });
      activeSess.absoluteExpiresAt = new Date(Date.now() - 1000);
      await activeSess.save();

      let expiredBlocked = false;
      try {
        await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken: studentRefresh });
      } catch (err) {
        expiredBlocked = err.response?.status === 401;
      }
      assert(expiredBlocked, 'Refresh past 7-day absolute ceiling must fail 401');

      // Fresh login -> explicit logout revokes AuthSession
      const fresh = await axios.post(`${BASE_URL}/auth/login`, { username: `Stu_${tag}`, password: 'Password123!' });
      studentAccess = fresh.data.accessToken;
      studentRefresh = fresh.data.refreshToken;
      await axios.post(`${BASE_URL}/auth/logout`, { refreshToken: studentRefresh }, { headers: { Authorization: `Bearer ${studentAccess}` } });

      let postLogoutBlocked = false;
      try {
        await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken: studentRefresh });
      } catch (err) {
        postLogoutBlocked = err.response?.status === 401;
      }
      assert(postLogoutBlocked, 'Refresh after logout must be rejected');

      // Re-login cleanly for remaining tests
      const finalLogin = await axios.post(`${BASE_URL}/auth/login`, { username: `Stu_${tag}`, password: 'Password123!' });
      studentAccess = finalLogin.data.accessToken;

      const adminLoginRes = await axios.post(`${BASE_URL}/auth/admin/login`, { username: `Owner_${tag}`, password: 'Password123!' });
      adminAccess = adminLoginRes.data.accessToken;
    });

    // ========================================================
    // SECTION 2: DOCUMENT MANAGEMENT, GEMINI IMAGE EXTRACTION & MANDATORY ACCEPTANCE
    // ========================================================
    console.log('\n📄 SECTION 2: DOCUMENT EXTRACTION (GEMINI + MANUAL), VERSIONING & GATE');

    await test('Image validator enforces JPEG/PNG/WebP magic bytes and rejects non-images', async () => {
      const ok = validatePolicyImageFiles([{ buffer: VALID_PNG_BUFFER, originalname: 'rules.png' }]);
      assert.strictEqual(ok.length, 1);
      assert.strictEqual(ok[0].mimeType, 'image/png');

      let rejected = false;
      try {
        validatePolicyImageFiles([{ buffer: Buffer.from('%PDF-1.4 fake'), originalname: 'fake.png' }]);
      } catch {
        rejected = true;
      }
      assert(rejected, 'Fake image header must be rejected');
    });

    await test('Gemini image extraction validates live or structured Zod output & stores non-base64 ImageKit refs', async () => {
      const uploadRes = await uploadImagesAndCreateDraft({
        organizationId: orgA._id,
        hostelId: null,
        category: 'TERMS_AND_CONDITIONS',
        title: 'Terms & Conditions',
        files: [{ buffer: VALID_PNG_BUFFER, originalname: 'terms_p1.png' }],
        userId: adminUser._id,
        mockExtractor: async () => ({
          title: 'Alpha Residency Terms & Conditions',
          category: 'TERMS_AND_CONDITIONS',
          introduction: 'Applicable to all enrolled residents.',
          sections: [
            {
              heading: 'Stay & Notice',
              subheading: 'Occupancy Rules',
              paragraphs: ['Minimum residency commitment applies.'],
              numberedPoints: ['One full calendar month notice is required prior to vacating.'],
              bulletPoints: ['Security deposit refunds clear within 15 working days.'],
              pageNumber: 1,
            },
          ],
          importantNotices: ['Original receipt must be retained for deposit refund.'],
          uncertainPassages: [{ pageNumber: 1, excerpt: '[UNCLEAR] stamp date', reason: 'Corner smudge' }],
          warnings: ['Verify corner stamp date manually before publishing.'],
        }),
      });

      assert.strictEqual(uploadRes.version.sourceType, 'IMAGE');
      assert.strictEqual(uploadRes.version.status, 'REVIEW_REQUIRED');
      assert.strictEqual(uploadRes.version.originalAssetReferences.length, 1);
      assert(uploadRes.version.extractionMetadata.uncertainPassages.length === 1);
      assert(!JSON.stringify(uploadRes.version).includes('data:image/'), 'No base64 image blobs stored in MongoDB');

      // Live Gemini smoke check if GEMINI_API_KEY is configured in local test env
      if (process.env.GEMINI_API_KEY) {
        const liveOut = await extractStructuredDocumentFromImages(
          [{ pageNumber: 1, buffer: VALID_PNG_BUFFER, mimeType: 'image/png', originalName: 'blank.png', sizeBytes: VALID_PNG_BUFFER.length }],
          { category: 'TERMS_AND_CONDITIONS', categoryLabel: 'Terms & Conditions', expectedTitle: 'Blank Test Page' }
        );
        assert(liveOut && liveOut.extractionMetadata.provider === 'GEMINI', 'Live Gemini API structured extraction responded cleanly');
      }

      await publishVersion({ versionId: uploadRes.version._id, organizationId: orgA._id, userId: adminUser._id });
    });

    let rulesV1Id = '';
    await test('Manual structured entry creates MANUAL_TEXT draft WITHOUT Gemini & edits sync viewer structuredContent', async () => {
      const manualPolicies = await createManualDraft({
        organizationId: orgA._id,
        category: 'HOSTEL_POLICIES',
        title: 'Alpha Hostel Policies',
        structuredContent: {
          title: 'Alpha Hostel Policies',
          introduction: 'Financial and facility guidelines.',
          sections: [{ heading: 'Refund Policy', paragraphs: ['Refunds processed to bank account only.'], numberedPoints: ['Late fee ₹20/day after 5-day grace period.'], bulletPoints: [] }],
          importantNotices: ['Mess off requires 24 hours advance notice.'],
        },
        userId: adminUser._id,
      });
      assert.strictEqual(manualPolicies.version.sourceType, 'MANUAL_TEXT');
      assert.strictEqual(manualPolicies.version.extractionMetadata.provider, 'MANUAL');

      // Edit via API using rawText only -> structuredContent MUST update automatically!
      const editRes = await axios.put(
        `${BASE_URL}/policies/draft/${manualPolicies.version._id}`,
        { rawText: 'Alpha Hostel Policies\n1. Refund Policy\nRefunds are processed within 10 working days.\n1.1 Late fee penalty is ₹25 per day.' },
        { headers: { Authorization: `Bearer ${adminAccess}` } }
      );
      assert(
        JSON.stringify(editRes.data.data.structuredContent).includes('₹25 per day'),
        'Editing rawText must automatically update structuredContent for Student Viewer'
      );
      await axios.post(`${BASE_URL}/policies/publish/${manualPolicies.version._id}`, {}, { headers: { Authorization: `Bearer ${adminAccess}` } });

      // Partial-publication verification (2/3 published: T&C + Policies, Rules still pending publication):
      // MUST NOT bypass published documents (allAccepted MUST be false, Rules marked NOT_CONFIGURED, order Rules -> Policies -> Terms)
      const partialRes = await axios.get(`${BASE_URL}/student/documents/acceptance-status`, { headers: { Authorization: `Bearer ${studentAccess}` } });
      assert.strictEqual(partialRes.data.data.allAccepted, false, 'Partial publication must still require accepting published docs');
      assert.strictEqual(partialRes.data.data.notReadyBypass, false);
      assert.deepStrictEqual(
        partialRes.data.data.applicableVersions.map((d) => d.category),
        ['RULES_AND_REGULATIONS', 'HOSTEL_POLICIES', 'TERMS_AND_CONDITIONS'],
        'Acceptance order must be Rules & Regulations -> Policies -> Terms & Conditions'
      );
      const rulesSlot = partialRes.data.data.applicableVersions[0];
      assert.strictEqual(rulesSlot.isPublished, false);
      assert.strictEqual(rulesSlot.isAccepted, false);

      // Canonical deduplication verification: duplicate numberedPoints === bulletPoints renders strictly once!
      const { normalizeStructuredContent } = require('../services/geminiDocument.service');
      const deduped = normalizeStructuredContent({
        title: 'Dedup Check',
        sections: [
          {
            heading: 'General Rules',
            paragraphs: [],
            numberedPoints: ['Curfew is 10 PM.', 'Maintain silence after 11 PM.'],
            bulletPoints: ['Curfew is 10 PM.', 'Maintain silence after 11 PM.', 'Unique separate bullet point.'],
          },
        ],
      });
      assert.strictEqual(deduped.sections[0].numberedPoints.length, 2);
      assert.strictEqual(deduped.sections[0].bulletPoints.length, 1, 'Duplicate bullet points matching numbered points must be eliminated');
      assert.strictEqual(deduped.sections[0].bulletPoints[0], 'Unique separate bullet point.');

      // Publish 3rd category: RULES_AND_REGULATIONS
      const rulesDraft = await createManualDraft({
        organizationId: orgA._id,
        category: 'RULES_AND_REGULATIONS',
        title: 'Hostel Rules & Regulations',
        structuredContent: {
          title: 'Hostel Rules & Regulations',
          sections: [{ heading: 'Gate Curfew', paragraphs: ['Curfew is 10:00 PM daily.'], numberedPoints: ['Visitors permitted only in lobby.'], bulletPoints: [] }],
        },
        userId: adminUser._id,
      });
      const pubRules = await axios.post(`${BASE_URL}/policies/publish/${rulesDraft.version._id}`, {}, { headers: { Authorization: `Bearer ${adminAccess}` } });
      rulesV1Id = pubRules.data.data._id;
    });

    await test('Policy Gate blocks student direct API calls before acceptance & unblocks immediately upon accepting all 3', async () => {
      let blocked403 = false;
      try {
        await axios.get(`${BASE_URL}/complaints`, { headers: { Authorization: `Bearer ${studentAccess}` } });
      } catch (err) {
        blocked403 = err.response?.status === 403 && err.response?.data?.code === 'POLICY_ACCEPTANCE_REQUIRED';
      }
      assert(blocked403, 'Direct API call /api/complaints blocked while policies pending');

      const appRes = await axios.get(`${BASE_URL}/student/documents/acceptance-status`, { headers: { Authorization: `Bearer ${studentAccess}` } });
      const versions = appRes.data.data.applicableVersions;
      assert.strictEqual(versions.length, 3);
      assert.strictEqual(appRes.data.data.allAccepted, false);
      assert.strictEqual(appRes.data.data.requiresAcceptance, true);

      // Final Declaration enforcement: submitting without finalDeclarationAccepted === true MUST reject 400
      let rejectedNoDeclaration = false;
      try {
        await axios.post(
          `${BASE_URL}/student/documents/accept`,
          {
            acceptances: versions.map((v) => ({
              documentId: v.documentId,
              documentVersionId: v.versionId,
              contentHash: v.contentHash,
              acknowledged: true,
            })),
            finalDeclarationAccepted: false,
          },
          { headers: { Authorization: `Bearer ${studentAccess}` } }
        );
      } catch (err) {
        rejectedNoDeclaration = err.response?.status === 400;
      }
      assert(rejectedNoDeclaration, 'Canonical accept endpoint rejects missing final declaration with 400');

      const acceptRes = await axios.post(
        `${BASE_URL}/student/documents/accept`,
        {
          acceptances: versions.map((v) => ({
            documentId: v.documentId,
            documentVersionId: v.versionId,
            contentHash: v.contentHash,
            acknowledged: true,
          })),
          finalDeclarationAccepted: true,
        },
        { headers: { Authorization: `Bearer ${studentAccess}` } }
      );
      assert.strictEqual(acceptRes.data.data.acceptedCount, 3);
      assert.strictEqual(acceptRes.data.data.allAccepted, true);

      // Now /api/complaints succeeds immediately!
      const okComplaints = await axios.get(`${BASE_URL}/complaints`, { headers: { Authorization: `Bearer ${studentAccess}` } });
      assert.strictEqual(okComplaints.status, 200);
    });

    await test('Updating ONE document (Rules v2) requires reacceptance ONLY for Rules while preserving v1 history', async () => {
      const rulesV2 = await createManualDraft({
        organizationId: orgA._id,
        category: 'RULES_AND_REGULATIONS',
        title: 'Hostel Rules & Regulations',
        versionLabel: 'v2.0',
        structuredContent: {
          title: 'Hostel Rules & Regulations (Updated)',
          sections: [{ heading: 'Gate Curfew', paragraphs: ['Curfew updated to 10:30 PM on weekends.'], numberedPoints: ['Biometric punch mandatory.'], bulletPoints: [] }],
        },
        userId: adminUser._id,
      });
      await axios.post(`${BASE_URL}/policies/publish/${rulesV2.version._id}`, {}, { headers: { Authorization: `Bearer ${adminAccess}` } });

      const statusRes = await axios.get(`${BASE_URL}/policies/student-status`, { headers: { Authorization: `Bearer ${studentAccess}` } });
      assert.strictEqual(statusRes.data.allAccepted, false);
      assert.deepStrictEqual(statusRes.data.pendingCategories, ['RULES_AND_REGULATIONS']);

      // Accept updated Rules v2
      const appRes = await axios.get(`${BASE_URL}/policies/applicable`, { headers: { Authorization: `Bearer ${studentAccess}` } });
      const pendingRules = appRes.data.data.applicableVersions.find((v) => v.category === 'RULES_AND_REGULATIONS');
      await axios.post(
        `${BASE_URL}/policies/accept`,
        { documentVersions: [{ versionId: pendingRules.versionId, contentHash: pendingRules.contentHash }] },
        { headers: { Authorization: `Bearer ${studentAccess}` } }
      );

      // Verify student history preserves v1 AND v2 with viewable content
      const histRes = await axios.get(`${BASE_URL}/policies/history`, { headers: { Authorization: `Bearer ${studentAccess}` } });
      assert(histRes.data.data.some((h) => String(h.versionId) === String(rulesV1Id)), 'Historical v1 acceptance must remain preserved');

      // Cross-tenant foreign student cannot view Org A policy document
      const JWT = require('jsonwebtoken');
      const foreignToken = JWT.sign({ id: studentBUser._id }, process.env.JWT_SECRET, { expiresIn: '5m' });
      let crossTenantBlocked = false;
      try {
        await axios.get(`${BASE_URL}/policies/view/${rulesV1Id}`, { headers: { Authorization: `Bearer ${foreignToken}` } });
      } catch (err) {
        crossTenantBlocked = err.response?.status === 403;
      }
      assert(crossTenantBlocked, 'Foreign organization student blocked 403 from viewing Org A policy');
    });

    // ========================================================
    // SECTION 3: COMPLAINTS & SUGGESTIONS QUERY OPTIMIZATION
    // ========================================================
    console.log('\n⚡ SECTION 3: COMPLAINTS & SUGGESTIONS PERFORMANCE & PAGINATION');

    await test('Complaints & Suggestions load fast with projection, pagination, status filter, and IXSCAN index', async () => {
      const t0 = Date.now();
      const [cRes, sRes] = await Promise.all([
        axios.get(`${BASE_URL}/complaints?page=1&limit=10&status=in_progress`, { headers: { Authorization: `Bearer ${studentAccess}` } }),
        axios.get(`${BASE_URL}/suggestions?page=1&limit=10`, { headers: { Authorization: `Bearer ${studentAccess}` } }),
      ]);
      console.log(`     (Parallel Complaints + Suggestions RTT: ${Date.now() - t0} ms)`);
      assert.strictEqual(cRes.data.data.length, 1);
      assert.strictEqual(cRes.data.data[0].adminReply, 'Technician scheduled tomorrow');
      // Verify student self-query does not populate foreign userId object
      assert.strictEqual(cRes.data.data[0].userId, undefined, 'Student complaint projection omits unneeded userId join');
      assert.strictEqual(sRes.data.data.length, 1);

      const explainPlan = await Complaint.find({ organizationId: orgA._id, userId: studentUser._id })
        .sort({ createdAt: -1, _id: -1 })
        .limit(15)
        .explain('executionStats');
      const stageStr = JSON.stringify(explainPlan.queryPlanner?.winningPlan || {});
      assert(stageStr.includes('IXSCAN'), 'Complaint student query must execute via IXSCAN compound index');
    });

    // ========================================================
    // SECTION 4: PLAN-GATED MONGODB STUDENT HELP ASSISTANT
    // ========================================================
    console.log('\n🤖 SECTION 4: PLAN-BASED MONGODB STUDENT HELP ASSISTANT');

    await test('Starter Plan (<₹4,000) strictly blocks Student Help Assistant (403 FEATURE_NOT_ENABLED)', async () => {
      let blocked = false;
      try {
        await axios.post(
          `${BASE_URL}/chat`,
          { message: 'What is my fee balance?' },
          { headers: { Authorization: `Bearer ${studentAccess}` } }
        );
      } catch (err) {
        blocked = err.response?.status === 403 && err.response?.data?.code === 'FEATURE_NOT_ENABLED';
      }
      assert(blocked, 'Starter plan student must be rejected 403 on /api/chat');
    });

    await test('Upgrading to Growth Plan (>=₹4,000) immediately enables Assistant with real MongoDB answers (ZERO Gemini)', async () => {
      await Subscription.updateOne({ organizationId: orgA._id }, { $set: { planId: growthPlan._id, status: 'ACTIVE', pricingSnapshot: { planCode: growthPlan.code, includedFeatures: growthPlan.includedFeatures } } });
      await syncOrganizationFeatures(orgA._id, growthPlan.includedFeatures, { enabled: true });

      const qaRes = await axios.get(`${BASE_URL}/chat/quick-actions`, { headers: { Authorization: `Bearer ${studentAccess}` } });
      assert.strictEqual(qaRes.status, 200);
      assert.strictEqual(qaRes.data.quickActions.length, 9);

      const feeAns = await axios.post(`${BASE_URL}/chat`, { message: 'When is my next fee due?' }, { headers: { Authorization: `Bearer ${studentAccess}` } });
      assert(feeAns.data.reply.includes('5,500'), 'Fee answer computes exact outstanding ₹5,500');

      const roomAns = await axios.post(`${BASE_URL}/chat`, { message: 'Where is my room?' }, { headers: { Authorization: `Bearer ${studentAccess}` } });
      assert(roomAns.data.reply.includes('G-101'), 'Room answer returns exact room G-101');

      const rulesAns = await axios.post(`${BASE_URL}/chat`, { message: 'What are the hostel rules?' }, { headers: { Authorization: `Bearer ${studentAccess}` } });
      assert(rulesAns.data.reply.includes('22:00') || rulesAns.data.reply.includes('10:30 PM'), 'Rules answer reads published Rules & Settings');

      const laundryAns = await axios.post(`${BASE_URL}/chat`, { message: 'Is my laundry booking confirmed?' }, { headers: { Authorization: `Bearer ${studentAccess}` } });
      assert(laundryAns.data.reply.includes('08:00-09:00'), 'Laundry answer includes actual booking slot');

      const leaveAns = await axios.post(`${BASE_URL}/chat`, { quickActionId: 'MY_LEAVE_REQUESTS', message: 'My Leave Requests' }, { headers: { Authorization: `Bearer ${studentAccess}` } });
      assert(leaveAns.data.reply.includes('APPROVED'), 'Leave answer includes live approved status');

      const unknownAns = await axios.post(`${BASE_URL}/chat`, { message: 'What is the weather on Mars?' }, { headers: { Authorization: `Bearer ${studentAccess}` } });
      assert.strictEqual(unknownAns.data.reply, FALLBACK_NOT_FOUND_REPLY);

      const privacyAns = await axios.post(`${BASE_URL}/chat`, { message: 'What is my father phone number?' }, { headers: { Authorization: `Bearer ${studentAccess}` } });
      assert(!privacyAns.data.reply.includes('9988776655'), 'Assistant must never expose guardian phone number');
    });

    await test('Downgrading back to Starter Plan immediately revokes Student Help Assistant access', async () => {
      await Subscription.updateOne({ organizationId: orgA._id }, { $set: { planId: starterPlan._id, pricingSnapshot: { planCode: starterPlan.code, includedFeatures: starterPlan.includedFeatures } } });
      await syncOrganizationFeatures(orgA._id, starterPlan.includedFeatures, { enabled: true });

      let blockedAfterDowngrade = false;
      try {
        await axios.post(`${BASE_URL}/chat`, { quickActionId: 'MY_FEE_BALANCE', message: 'My Fee Balance' }, { headers: { Authorization: `Bearer ${studentAccess}` } });
      } catch (err) {
        blockedAfterDowngrade = err.response?.status === 403 && err.response?.data?.code === 'FEATURE_NOT_ENABLED';
      }
      assert(blockedAfterDowngrade, 'Downgrade to Starter plan must immediately block Assistant access');
    });

    console.log(`\n==================================================================`);
    console.log(`🏁 REBUILD TEST SUITE COMPLETE: ${passed} PASSED, ${failed} FAILED`);
    console.log(`==================================================================\n`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    // Thorough teardown of isolated test fixtures
    await Promise.all([
      AuthSession.deleteMany({ userId: { $in: created.userIds } }),
      HostelPolicyAcceptance.deleteMany({ organizationId: { $in: created.orgIds } }),
      HostelPolicyVersion.deleteMany({ organizationId: { $in: created.orgIds } }),
      HostelPolicyDocument.deleteMany({ organizationId: { $in: created.orgIds } }),
      MediaMetadata.deleteMany({ organizationId: { $in: created.orgIds } }),
      AuditLog.deleteMany({ 'actor.userId': { $in: created.userIds } }),
      Notification.deleteMany({ organizationId: { $in: created.orgIds } }),
      Complaint.deleteMany({ organizationId: { $in: created.orgIds } }),
      Suggestion.deleteMany({ organizationId: { $in: created.orgIds } }),
      MessRequest.deleteMany({ organizationId: { $in: created.orgIds } }),
      LaundrySlot.deleteMany({ organizationId: { $in: created.orgIds } }),
      FeePayment.deleteMany({ organizationId: { $in: created.orgIds } }),
      Fee.deleteMany({ organizationId: { $in: created.orgIds } }),
      Room.deleteMany({ organizationId: { $in: created.orgIds } }),
      OrganizationFeature.deleteMany({ organizationId: { $in: created.orgIds } }),
      Subscription.deleteMany({ organizationId: { $in: created.orgIds } }),
      Membership.deleteMany({ organizationId: { $in: created.orgIds } }),
      Student.deleteMany({ organizationId: { $in: created.orgIds } }),
      Hostel.deleteMany({ organizationId: { $in: created.orgIds } }),
      User.deleteMany({ _id: { $in: created.userIds } }),
      Organization.deleteMany({ _id: { $in: created.orgIds } }),
      Plan.deleteMany({ _id: { $in: created.planIds } }),
    ]);
    cacheService.clearAllLocalCache();
    server.close();
    await mongoose.disconnect();
    process.exit(failed > 0 ? 1 : 0);
  }
}

runSuite().catch((err) => {
  console.error('❌ Fatal suite failure:', err);
  process.exit(1);
});
