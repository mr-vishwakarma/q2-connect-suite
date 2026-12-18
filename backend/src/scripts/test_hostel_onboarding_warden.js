/**
 * Hosteliq — Hostel Onboarding, Warden Account Provisioning, Direct Emails,
 * Activation Token Security & Warden RBAC Integration Test Suite
 *
 * Runs against isolated local MongoDB (mongodb://127.0.0.1:27017/hosteliq_onboarding_test)
 * with in-memory email transport interception (never hits external email or Atlas).
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.PORT = '5096';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/hosteliq_onboarding_test';
process.env.REDIS_URL = '';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_onboarding_suite_2026_secure_key';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test_refresh_secret_onboarding_2026';
process.env.FRONTEND_URL = 'https://www.hosteliq.in';
process.env.INVITATION_TOKEN_EXPIRY_HOURS = '168';

const TEST_PORT = 5094;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

// Capture simulated test emails deterministically inside automated test mode
const sentEmails = [];
let forceFailRecipient = null;
global.__HOSTELIQ_TEST_EMAIL_HOOK__ = async (mailOptions) => {
  const toAddr = String(mailOptions.to || '').toLowerCase();
  if (forceFailRecipient && toAddr === String(forceFailRecipient).toLowerCase()) {
    return { throwError: 'Simulated email transport failure for partial failure isolation test' };
  }
  sentEmails.push({
    to: mailOptions.to,
    subject: mailOptions.subject,
    html: mailOptions.html,
    text: mailOptions.text,
    purpose: mailOptions.purpose,
  });
  return true;
};

const app = require('../app');
const User = require('../models/User');
const Organization = require('../models/Organization');
const Hostel = require('../models/Hostel');
const Membership = require('../models/Membership');
const Subscription = require('../models/Subscription');
const Plan = require('../models/Plan');
const Student = require('../models/Student');
const Complaint = require('../models/Complaint');
const Room = require('../models/Room');

function makeRequest(method, endpoint, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    let payload = '';
    const reqHeaders = { ...headers };

    if (body && typeof body === 'object') {
      payload = JSON.stringify(body);
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(`${BASE_URL}${endpoint}`, { method, headers: reqHeaders }, (res) => {
      let raw = '';
      res.on('data', (c) => (raw += c));
      res.on('end', () => {
        let json = null;
        try {
          json = raw ? JSON.parse(raw) : null;
        } catch {
          json = { raw };
        }
        resolve({ status: res.statusCode, body: json, raw });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function extractTokenFromEmail(emailObj) {
  const haystack = `${emailObj.text || ''}\n${emailObj.html || ''}`;
  const match = haystack.match(/reset-password\?token=([a-f0-9]{32,128})/i);
  return match ? match[1] : null;
}

const stats = { passed: 0, failed: 0 };

async function runCase(name, fn) {
  try {
    await fn();
    stats.passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    stats.failed += 1;
    console.error(`  [FAIL] ${name}: ${err.message}`);
    if (err.stack) console.error(err.stack.split('\n').slice(0, 4).join('\n'));
  }
}

async function main() {
  let server = null;
  try {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(process.env.MONGODB_URI);
    }
    await mongoose.connection.dropDatabase();

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(TEST_PORT, '127.0.0.1', resolve));

    console.log('\n=== Hosteliq Hostel Onboarding & Warden Activation Test Suite ===\n');

    // Seed Super Admin + Published Plan + Second Org for isolation checks
    const superAdmin = await User.create({
      name: 'Platform Super Admin',
      email: 'superadmin@hosteliq.in',
      username: 'super.admin.test',
      password: 'SuperPassword123!',
      role: 'super_admin',
      isSuperAdmin: true,
      status: 'ACTIVE',
      isActive: true,
    });

    const plan = await Plan.create({
      name: 'Growth Hostel Plan',
      code: 'GROWTH_TEST',
      description: 'Test published growth plan',
      priceMonthly: 4999,
      priceYearly: 49990,
      currency: 'INR',
      allowedBillingCycles: ['MONTHLY', 'YEARLY'],
      limits: { maxHostels: 5, maxStudents: 500, maxAdmins: 5 },
      includedFeatures: ['student_management', 'attendance', 'complaints', 'laundry', 'mess_management', 'notifications'],
      isActive: true,
      isPublished: true,
      trialEligible: true,
      trialDays: 14,
    });

    const saLoginRes = await makeRequest('POST', '/api/auth/super-admin/login', {
      identifier: 'superadmin@hosteliq.in',
      password: 'SuperPassword123!',
    });
    assert.strictEqual(saLoginRes.status, 200, 'Super Admin login should succeed');
    const saHeaders = { Authorization: `Bearer ${saLoginRes.body.accessToken}` };

    // Shared artifacts across scenarios
    let onboardedResult = null;
    let adminActivationToken = null;
    let wardenActivationToken = null;
    let wardenAuthHeaders = null;
    let adminAuthHeaders = null;

    // 1. Validation Tests
    await runCase('1. Validation rejects missing Warden Name/Email/Username/Phone cleanly', async () => {
      const orgCountBefore = await Organization.countDocuments();
      const userCountBefore = await User.countDocuments();

      const badCases = [
        { label: 'missing wardenName', patch: { wardenName: '' } },
        { label: 'invalid wardenEmail', patch: { wardenEmail: 'not-an-email' } },
        { label: 'missing wardenUsername', patch: { wardenUsername: '' } },
        { label: 'invalid wardenPhone', patch: { wardenPhone: '123' } },
        {
          label: 'admin == warden email conflict',
          patch: { adminEmail: 'same@alpha.in', wardenEmail: 'same@alpha.in' },
        },
        {
          label: 'admin == warden username conflict',
          patch: { adminUsername: 'sameuser', wardenUsername: 'SameUser' },
        },
      ];

      for (const bc of badCases) {
        const res = await makeRequest(
          'POST',
          '/api/super-admin/organizations',
          {
            name: `Alpha Bad ${bc.label}`,
            contactEmail: 'contact@alpha.in',
            planId: plan._id.toString(),
            billingCycle: 'MONTHLY',
            branchName: 'Alpha Main',
            branchCode: 'ALPHA',
            adminName: 'Admin One',
            adminEmail: 'admin.bad@alpha.in',
            adminUsername: 'admin.bad',
            wardenName: 'Warden One',
            wardenEmail: 'warden.bad@alpha.in',
            wardenUsername: 'warden.bad',
            wardenPhone: '+91 9876543210',
            ...bc.patch,
          },
          saHeaders
        );
        assert.ok(res.status >= 400 && res.status < 500, `${bc.label} expected 4xx, got ${res.status}`);
      }

      assert.strictEqual(await Organization.countDocuments(), orgCountBefore, 'No orphan orgs created');
      assert.strictEqual(await User.countDocuments(), userCountBefore, 'No orphan users created');
    });

    // 2. Onboarding + Availability + Direct Emails + Idempotency
    await runCase('2. Live availability check, Onboarding creates Org/Hostel/Admin/Warden, dispatches separate emails directly', async () => {
      const availRes = await makeRequest(
        'GET',
        '/api/super-admin/users/check-availability?username=lakshmi.warden&email=lakshmi@sunrise.in&secondUsername=rajesh.admin&secondEmail=rajesh@sunrise.in',
        null,
        saHeaders
      );
      assert.strictEqual(availRes.status, 200);
      assert.strictEqual(availRes.body.data.username.available, true);
      assert.strictEqual(availRes.body.data.secondEmail.available, true);

      const idemKey = `test-idem-${Date.now()}`;
      sentEmails.length = 0;

      const onboardRes = await makeRequest(
        'POST',
        '/api/super-admin/organizations',
        {
          idempotencyKey: idemKey,
          name: 'Sunrise Living',
          contactEmail: 'office@sunrise.in',
          planId: plan._id.toString(),
          billingCycle: 'MONTHLY',
          activationMode: 'FREE_TRIAL',
          branchName: 'Sunrise Girls Hostel',
          branchCode: 'SUN1',
          adminName: 'Rajesh Sharma',
          adminEmail: 'rajesh@sunrise.in',
          adminUsername: 'rajesh.admin',
          adminPhone: '+91 9811122233',
          wardenName: 'Lakshmi Rao',
          wardenEmail: 'lakshmi@sunrise.in',
          wardenUsername: 'lakshmi.warden',
          wardenPhone: '+91 9844455566',
        },
        saHeaders
      );

      assert.strictEqual(onboardRes.status, 201, `Expected 201, got ${onboardRes.status}: ${onboardRes.raw}`);
      onboardedResult = onboardRes.body.data;

      assert.strictEqual(onboardedResult.adminAccount.role, 'admin');
      assert.strictEqual(onboardedResult.adminAccount.status, 'INVITED');
      assert.strictEqual(onboardedResult.adminAccount.username, 'rajesh.admin');
      assert.strictEqual(onboardedResult.adminAccount.invitationEmailStatus, 'sent');

      assert.strictEqual(onboardedResult.wardenAccount.role, 'warden');
      assert.strictEqual(onboardedResult.wardenAccount.status, 'INVITED');
      assert.strictEqual(onboardedResult.wardenAccount.username, 'lakshmi.warden');
      assert.strictEqual(onboardedResult.wardenAccount.email, 'lakshmi@sunrise.in');
      assert.strictEqual(onboardedResult.wardenAccount.invitationEmailStatus, 'sent');

      // Check Memberships
      const wardenMembership = await Membership.findOne({ userId: onboardedResult.wardenAccount.id });
      assert.ok(wardenMembership, 'Warden membership must exist');
      assert.strictEqual(wardenMembership.role, 'WARDEN');
      assert.ok(!wardenMembership.hostelAccess.includes('all'), 'Warden must NOT have organization-wide "all" branch access');
      assert.ok(wardenMembership.hostelAccess.includes('SUN1'), 'Warden must be scoped to SUN1 branch');

      // Check separate direct emails
      assert.strictEqual(sentEmails.length, 2, 'Two separate onboarding emails must be dispatched');
      const adminMail = sentEmails.find((m) => m.to === 'rajesh@sunrise.in');
      const wardenMail = sentEmails.find((m) => m.to === 'lakshmi@sunrise.in');
      assert.ok(adminMail, 'Hostel Admin must receive welcome email directly');
      assert.ok(wardenMail, 'Warden must receive welcome email DIRECTLY (not forwarded to Admin)');
      assert.strictEqual(adminMail.subject, 'Welcome to Hosteliq – Your Hostel Admin Account Is Ready');
      assert.strictEqual(wardenMail.subject, 'Welcome to Hosteliq – Your Warden Account Is Ready');
      assert.ok(adminMail.text.includes('rajesh.admin'), 'Admin email contains username');
      assert.ok(wardenMail.text.includes('lakshmi.warden'), 'Warden email contains username');
      assert.ok(!wardenMail.html.includes('Password:'), 'Warden email must never expose plaintext password');
      assert.ok(!adminMail.html.includes('Password:'), 'Admin email must never expose plaintext password');

      adminActivationToken = extractTokenFromEmail(adminMail);
      wardenActivationToken = extractTokenFromEmail(wardenMail);
      assert.ok(adminActivationToken && wardenActivationToken, 'Distinct activation tokens extracted');
      assert.notStrictEqual(adminActivationToken, wardenActivationToken, 'Admin and Warden tokens must differ');

      // Idempotency retry check
      const retryRes = await makeRequest(
        'POST',
        '/api/super-admin/organizations',
        {
          idempotencyKey: idemKey,
          name: 'Sunrise Living',
          contactEmail: 'office@sunrise.in',
          planId: plan._id.toString(),
          billingCycle: 'MONTHLY',
          adminName: 'Rajesh Sharma',
          adminEmail: 'rajesh@sunrise.in',
          adminUsername: 'rajesh.admin',
          wardenName: 'Lakshmi Rao',
          wardenEmail: 'lakshmi@sunrise.in',
          wardenUsername: 'lakshmi.warden',
          wardenPhone: '+91 9844455566',
        },
        saHeaders
      );
      assert.strictEqual(retryRes.status, 200);
      assert.strictEqual(retryRes.body.data.idempotentReplay, true);
      assert.strictEqual(sentEmails.length, 2, 'Idempotent retry must not send duplicate emails');
    });

    await runCase('3. Availability & onboarding reject existing Admin/Warden username or email cleanly', async () => {
      const availTaken = await makeRequest(
        'GET',
        '/api/super-admin/users/check-availability?username=LAKSHMI.WARDEN&email=rajesh@sunrise.in',
        null,
        saHeaders
      );
      assert.strictEqual(availTaken.status, 200);
      assert.strictEqual(availTaken.body.data.username.available, false);
      assert.strictEqual(availTaken.body.data.email.available, false);

      const dupRes = await makeRequest(
        'POST',
        '/api/super-admin/organizations',
        {
          name: 'Duplicate Check Hostel',
          contactEmail: 'dup@hostel.in',
          planId: plan._id.toString(),
          billingCycle: 'MONTHLY',
          adminName: 'Dup Admin',
          adminEmail: 'newadmin@dup.in',
          adminUsername: 'new.dup.admin',
          wardenName: 'Dup Warden',
          wardenEmail: 'lakshmi@sunrise.in',
          wardenUsername: 'lakshmi.warden',
          wardenPhone: '+91 9998887776',
        },
        saHeaders
      );
      assert.strictEqual(dupRes.status, 409);
      assert.strictEqual(await Organization.countDocuments({ name: 'Duplicate Check Hostel' }), 0);
    });

    // 4. Activation & Token Security Tests
    await runCase('4. Token verify, Warden & Admin set password, one-time consumption, expiry & cross-account checks', async () => {
      // Invalid token check
      const badVerify = await makeRequest('GET', '/api/auth/password/verify?token=invalid_token_12345');
      assert.strictEqual(badVerify.status, 400);
      assert.strictEqual(badVerify.body.valid, false);

      // Valid Warden verify
      const wVerify = await makeRequest('GET', `/api/auth/password/verify?token=${wardenActivationToken}`);
      assert.strictEqual(wVerify.status, 200);
      assert.strictEqual(wVerify.body.valid, true);
      assert.strictEqual(wVerify.body.isActivation, true);
      assert.strictEqual(wVerify.body.role, 'warden');
      assert.strictEqual(wVerify.body.username, 'lakshmi.warden');

      // Warden sets password
      const wSet = await makeRequest('POST', '/api/auth/password/reset', {
        token: wardenActivationToken,
        newPassword: 'WardenSecret@2026',
        confirmPassword: 'WardenSecret@2026',
      });
      assert.strictEqual(wSet.status, 200);
      assert.strictEqual(wSet.body.data.portalRole, 'admin');

      // Reuse of Warden token MUST fail
      const reuseRes = await makeRequest('POST', '/api/auth/password/reset', {
        token: wardenActivationToken,
        newPassword: 'HackedPassword@999',
        confirmPassword: 'HackedPassword@999',
      });
      assert.strictEqual(reuseRes.status, 400);

      // Admin sets password
      const aSet = await makeRequest('POST', '/api/auth/password/reset', {
        token: adminActivationToken,
        newPassword: 'AdminSecret@2026',
        confirmPassword: 'AdminSecret@2026',
      });
      assert.strictEqual(aSet.status, 200);

      // Login both Warden (by username) and Admin (by username)
      const wLogin = await makeRequest('POST', '/api/auth/admin/login', {
        identifier: 'lakshmi.warden',
        password: 'WardenSecret@2026',
      });
      assert.strictEqual(wLogin.status, 200, `Warden login failed: ${wLogin.raw}`);
      assert.strictEqual(wLogin.body.user.role, 'warden');
      wardenAuthHeaders = { Authorization: `Bearer ${wLogin.body.accessToken}` };

      const aLogin = await makeRequest('POST', '/api/auth/admin/login', {
        identifier: 'rajesh.admin',
        password: 'AdminSecret@2026',
      });
      assert.strictEqual(aLogin.status, 200);
      assert.strictEqual(aLogin.body.user.role, 'admin');
      adminAuthHeaders = { Authorization: `Bearer ${aLogin.body.accessToken}` };
    });

    // 5. Partial Email Failure + Resend + Expired Activation Link
    await runCase('5. Partial email failure keeps tenant intact, allows Resend Invitation, and expired activation links reject cleanly', async () => {
      sentEmails.length = 0;
      forceFailRecipient = 'warden.partial@beta.in';

      const partialRes = await makeRequest(
        'POST',
        '/api/super-admin/organizations',
        {
          name: 'Beta Hostel Partial',
          contactEmail: 'contact@beta.in',
          planId: plan._id.toString(),
          billingCycle: 'MONTHLY',
          branchName: 'Beta Branch',
          branchCode: 'BETA1',
          adminName: 'Beta Admin',
          adminEmail: 'admin.partial@beta.in',
          adminUsername: 'beta.admin',
          wardenName: 'Beta Warden',
          wardenEmail: 'warden.partial@beta.in',
          wardenUsername: 'beta.warden',
          wardenPhone: '+91 9000011111',
        },
        saHeaders
      );
      forceFailRecipient = null;

      assert.strictEqual(partialRes.status, 201, 'Onboarding should succeed even if one invitation email fails');
      assert.strictEqual(partialRes.body.data.adminAccount.invitationEmailStatus, 'sent');
      assert.strictEqual(partialRes.body.data.wardenAccount.invitationEmailStatus, 'failed');

      const wardenId = partialRes.body.data.wardenAccount.id;

      // Force token expiration on DB record & verify expired error
      const rawExpired = crypto.randomBytes(32).toString('hex');
      const hashedExpired = crypto.createHash('sha256').update(rawExpired).digest('hex');
      await User.updateOne(
        { _id: wardenId },
        {
          $set: {
            activationToken: hashedExpired,
            activationExpires: new Date(Date.now() - 3600 * 1000),
          },
        }
      );

      const expVerify = await makeRequest('GET', `/api/auth/password/verify?token=${rawExpired}`);
      assert.strictEqual(expVerify.status, 400);
      assert.strictEqual(expVerify.body.expired, true);
      assert.strictEqual(expVerify.body.isActivation, true);

      const expReset = await makeRequest('POST', '/api/auth/password/reset', {
        token: rawExpired,
        newPassword: 'BetaPassword@123',
        confirmPassword: 'BetaPassword@123',
      });
      assert.strictEqual(expReset.status, 400);
      assert.strictEqual(expReset.body.expired, true);

      // Super Admin resends Warden invitation -> fresh token works directly to Warden email
      const resendRes = await makeRequest('POST', `/api/super-admin/users/${wardenId}/resend-invitation`, null, saHeaders);
      assert.strictEqual(resendRes.status, 200);
      assert.strictEqual(resendRes.body.data.emailSent, true);
      assert.strictEqual(resendRes.body.data.user.invitationEmailStatus, 'sent');

      const resentMail = sentEmails.find((m) => m.to === 'warden.partial@beta.in');
      assert.ok(resentMail, 'Resent Warden email must go directly to Warden email');
      const freshToken = extractTokenFromEmail(resentMail);
      assert.ok(freshToken, 'Resent email includes fresh activation token');

      const verifyFresh = await makeRequest('GET', `/api/auth/password/verify?token=${freshToken}`);
      assert.strictEqual(verifyFresh.status, 200);
      assert.strictEqual(verifyFresh.body.valid, true);
    });

    // 6. Warden Authorization & Tenant/Branch Isolation
    await runCase('6. Warden authorization allows branch operations and denies Admin/SuperAdmin/Foreign tenant access', async () => {
      const orgId = onboardedResult.organization._id;
      const hostel = onboardedResult.hostel;

      // Seed Branch 1 room + student + complaint and Foreign Branch complaint
      const room1 = await Room.create({
        organizationId: orgId,
        hostelId: hostel._id,
        hostel: 'SUN1',
        roomNumber: '101',
        capacity: 2,
        occupiedCount: 1,
      });

      const studentUser1 = await User.create({
        name: 'Asha Student',
        email: 'asha.student@sunrise.in',
        username: 'asha.sun1',
        password: 'StudentPassword123!',
        role: 'student',
        activeOrganizationId: orgId,
        activeHostelId: hostel._id,
        hostels: ['SUN1'],
        status: 'ACTIVE',
        isActive: true,
      });

      const student1 = await Student.create({
        userId: studentUser1._id,
        organizationId: orgId,
        hostelId: hostel._id,
        hostel: 'SUN1',
        name: 'Asha Student',
        email: 'asha.student@sunrise.in',
        username: 'asha.sun1',
        roomId: room1._id,
        roomNo: '101',
        fees: 6000,
        status: 'ACTIVE',
      });

      const branch1Complaint = await Complaint.create({
        userId: studentUser1._id,
        studentId: student1._id,
        organizationId: orgId,
        hostelId: hostel._id,
        hostel: 'SUN1',
        title: 'Fan noise',
        description: 'Ceiling fan rattling',
      });

      // Second branch inside same org that Warden is NOT assigned to
      const branch2 = await Hostel.create({
        organizationId: orgId,
        name: 'Sunrise Branch 2',
        code: 'SUN2',
        capacity: 50,
        status: 'ACTIVE',
      });
      const branch2Complaint = await Complaint.create({
        userId: studentUser1._id,
        studentId: student1._id,
        organizationId: orgId,
        hostelId: branch2._id,
        hostel: 'SUN2',
        title: 'Branch 2 Wi-Fi',
        description: 'Router issue',
      });

      // Permitted Warden endpoints
      assert.strictEqual((await makeRequest('GET', '/api/dashboard/admin', null, wardenAuthHeaders)).status, 200);
      assert.strictEqual((await makeRequest('GET', '/api/students', null, wardenAuthHeaders)).status, 200);
      assert.strictEqual((await makeRequest('GET', '/api/students/alerts', null, wardenAuthHeaders)).status, 200);
      assert.strictEqual(
        (
          await makeRequest(
            'POST',
            '/api/attendance',
            { userId: studentUser1._id, date: '2026-12-17', status: 'present' },
            wardenAuthHeaders
          )
        ).status,
        200
      );
      assert.strictEqual(
        (
          await makeRequest(
            'PUT',
            `/api/complaints/${branch1Complaint._id}`,
            { status: 'resolved', adminReply: 'Fixed by technician' },
            wardenAuthHeaders
          )
        ).status,
        200
      );

      // Denied Admin-only endpoints (403)
      assert.strictEqual((await makeRequest('GET', '/api/auth/admins', null, wardenAuthHeaders)).status, 403);
      assert.strictEqual((await makeRequest('POST', '/api/students', { name: 'Blocked' }, wardenAuthHeaders)).status, 403);
      assert.strictEqual((await makeRequest('DELETE', `/api/students/${student1._id}`, null, wardenAuthHeaders)).status, 403);
      assert.strictEqual((await makeRequest('GET', '/api/expenses', null, wardenAuthHeaders)).status, 403);
      assert.strictEqual((await makeRequest('PUT', '/api/settings/SUN1', {}, wardenAuthHeaders)).status, 403);
      assert.strictEqual((await makeRequest('GET', '/api/billing/subscription', null, wardenAuthHeaders)).status, 403);

      // Denied Super Admin endpoints (403)
      assert.strictEqual((await makeRequest('GET', '/api/super-admin/organizations', null, wardenAuthHeaders)).status, 403);

      // Denied cross-branch complaint update inside same organization (404 due to branch filter)
      const crossBranchRes = await makeRequest(
        'PUT',
        `/api/complaints/${branch2Complaint._id}`,
        { status: 'resolved' },
        wardenAuthHeaders
      );
      assert.ok(crossBranchRes.status === 403 || crossBranchRes.status === 404, `Cross-branch complaint mutation blocked (${crossBranchRes.status})`);

      // Meanwhile Hostel Admin CAN access Admin-only settings/admins/expenses
      assert.strictEqual((await makeRequest('GET', '/api/auth/admins', null, adminAuthHeaders)).status, 200);
      assert.strictEqual((await makeRequest('GET', '/api/expenses', null, adminAuthHeaders)).status, 200);

      // Cross-organization access attempt by Warden via spoofed header must be rejected (403 TENANT_ACCESS_DENIED)
      const secondOrg = await Organization.create({
        name: 'Foreign Org',
        slug: 'foreign-org-isolation',
        contactEmail: 'foreign@org.in',
      });
      const crossOrgRes = await makeRequest(
        'GET',
        '/api/students',
        null,
        { ...wardenAuthHeaders, 'x-organization-id': secondOrg._id.toString() }
      );
      assert.strictEqual(crossOrgRes.status, 403, 'Warden cross-org spoofed header must be rejected with 403');
    });

    // 7. Regression: Standard student login still succeeds & forgot-password email flow intact
    await runCase('7. Regression: Student portal login & self-service forgot-password remain intact', async () => {
      const sLogin = await makeRequest('POST', '/api/auth/login', {
        identifier: 'asha.sun1',
        password: 'StudentPassword123!',
      });
      assert.strictEqual(sLogin.status, 200);
      assert.strictEqual(sLogin.body.user.role, 'student');

      const forgotRes = await makeRequest('POST', '/api/auth/password/forgot', {
        email: 'rajesh@sunrise.in',
      });
      assert.strictEqual(forgotRes.status, 200);
    });

    // 8. Standalone rollback/compensation integrity when mid-onboarding DB failure occurs
    await runCase('8. Mid-onboarding persistence failure cleans up partially created tenant/subscription/hostel/users cleanly', async () => {
      const orgsBefore = await Organization.countDocuments();
      const subsBefore = await Subscription.countDocuments();
      const hostelsBefore = await Hostel.countDocuments();
      const usersBefore = await User.countDocuments();
      const membershipsBefore = await Membership.countDocuments();

      const origMembershipCreate = Membership.create.bind(Membership);
      Membership.create = async () => {
        throw new Error('Simulated DB failure midway through onboarding');
      };

      try {
        const failRes = await makeRequest(
          'POST',
          '/api/super-admin/organizations',
          {
            name: 'Rollback Test Hostel',
            contactEmail: 'rollback@test.in',
            planId: plan._id.toString(),
            billingCycle: 'MONTHLY',
            branchName: 'Rollback Branch',
            branchCode: 'ROLL1',
            adminName: 'Roll Admin',
            adminEmail: 'roll.admin@test.in',
            adminUsername: 'roll.admin',
            wardenName: 'Roll Warden',
            wardenEmail: 'roll.warden@test.in',
            wardenUsername: 'roll.warden',
            wardenPhone: '+91 9876543211',
          },
          saHeaders
        );
        assert.ok(failRes.status >= 400, 'Expected onboarding error when DB failure occurs mid-flow');
      } finally {
        Membership.create = origMembershipCreate;
      }

      assert.strictEqual(await Organization.countDocuments(), orgsBefore, 'Zero orphan organizations after rollback');
      assert.strictEqual(await Subscription.countDocuments(), subsBefore, 'Zero orphan subscriptions after rollback');
      assert.strictEqual(await Hostel.countDocuments(), hostelsBefore, 'Zero orphan hostels after rollback');
      assert.strictEqual(await User.countDocuments(), usersBefore, 'Zero orphan users after rollback');
      assert.strictEqual(await Membership.countDocuments(), membershipsBefore, 'Zero orphan memberships after rollback');
    });

    console.log(`\nSUMMARY: ${stats.passed} passed, ${stats.failed} failed\n`);
    if (stats.failed > 0) process.exitCode = 1;
  } finally {
    delete global.__HOSTELIQ_TEST_EMAIL_HOOK__;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase().catch(() => {});
      await mongoose.disconnect();
    }
    process.exit(stats.failed > 0 ? 1 : 0);
  }
}

main().catch((err) => {
  console.error('Fatal suite error:', err);
  process.exit(1);
});
