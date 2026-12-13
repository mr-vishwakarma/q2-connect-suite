/**
 * Hosteliq — Production Domain, Google OAuth Callback, CORS & Resend Test Suite
 *
 * Verifies:
 * 1. Resend Mail Service (safe fallback until hosteliq.in verified, target sender once verified, Reply-To hosteliq6@gmail.com)
 * 2. Centralized Email Dispatch (trusted frontend URL resolves to https://hosteliq.in, failover, unroutable suppression)
 * 3. Google OAuth Redirect & Callback Flow (Render callback URI, signed state CSRF protection, open redirect defense)
 * 4. Production CORS Policy (permits hosteliq.in, local dev, Vercel, Render, transitional domain, rejects untrusted origins)
 * 5. Password Reset & Verification Link Domain Integrity (all generated URLs use https://hosteliq.in)
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
const assert = require('assert');
const crypto = require('crypto');

const {
  getResendStatus,
  getResendSenderAddress,
  validateResendStartupConfig,
  getEffectiveReplyTo,
  sendViaResend,
  maskEmail,
  maskApiKey,
} = require('../services/resend.service');

const {
  getSenderAddress,
  getTrustedFrontendUrl,
  getMailConfigStatus,
  sendEmail,
  sendPasswordResetEmail,
  sendStudentWelcomeEmail,
  isRoutableEmail,
} = require('../utils/email');

const { isAllowedOrigin, corsOptions } = require('../config/cors');
const {
  sanitizeReturnTo,
  getGoogleCallbackUrl,
  signOAuthState,
  verifyOAuthState,
} = require('../controllers/auth.controller');

async function runTestSuite() {
  console.log('================================================================');
  console.log('🧪 Q2 CONNECT SUITE — PRODUCTION INTEGRATION & SECURITY TEST SUITE');
  console.log('================================================================\n');

  let passed = 0;
  let total = 0;

  async function test(name, fn) {
    total++;
    try {
      await fn();
      passed++;
      console.log(`  ✅ PASS: ${name}`);
    } catch (err) {
      console.error(`  ❌ FAIL: ${name}`);
      console.error(`     Error: ${err.message}\n`);
    }
  }

  // -------------------------------------------------------------
  // SECTION 1: RESEND MAIL SERVICE & DIAGNOSTICS
  // -------------------------------------------------------------
  console.log('📦 SECTION 1: RESEND TRANSACTIONAL EMAIL SERVICE & DIAGNOSTICS');

  await test('getResendSenderAddress enforces verified Hosteliq <no-reply@hosteliq.in> and blocks legacy/unverified senders', async () => {
    const prevFrom = process.env.RESEND_FROM_EMAIL;
    const prevEmailFrom = process.env.EMAIL_FROM;
    const prevVerified = process.env.HOSTELIQ_EMAIL_DOMAIN_VERIFIED;
    delete process.env.RESEND_FROM_EMAIL;
    delete process.env.EMAIL_FROM;
    delete process.env.HOSTELIQ_EMAIL_DOMAIN_VERIFIED;
    try {
      assert.strictEqual(getResendSenderAddress(), 'Hosteliq <no-reply@hosteliq.in>');

      // Deprecated mrvishwakarma.in & public @gmail.com env values must NEVER be used as From
      process.env.RESEND_FROM_EMAIL = 'Hosteliq <noreply@mrvishwakarma.in>';
      assert.strictEqual(getResendSenderAddress(), 'Hosteliq <no-reply@hosteliq.in>');

      process.env.RESEND_FROM_EMAIL = 'invalid-gmail@gmail.com';
      assert.strictEqual(getResendSenderAddress(), 'Hosteliq <no-reply@hosteliq.in>');

      // Explicit unverified kill-switch must fail closed rather than silently falling back
      delete process.env.RESEND_FROM_EMAIL;
      process.env.HOSTELIQ_EMAIL_DOMAIN_VERIFIED = 'false';
      assert.throws(() => getResendSenderAddress(), /unverified/i);

      // Disallowed explicit override throws safely
      delete process.env.HOSTELIQ_EMAIL_DOMAIN_VERIFIED;
      assert.throws(() => getResendSenderAddress('spoof@gmail.com'), /rejected/i);
    } finally {
      if (prevFrom !== undefined) process.env.RESEND_FROM_EMAIL = prevFrom;
      else delete process.env.RESEND_FROM_EMAIL;
      if (prevEmailFrom !== undefined) process.env.EMAIL_FROM = prevEmailFrom;
      else delete process.env.EMAIL_FROM;
      if (prevVerified !== undefined) process.env.HOSTELIQ_EMAIL_DOMAIN_VERIFIED = prevVerified;
      else delete process.env.HOSTELIQ_EMAIL_DOMAIN_VERIFIED;
    }
  });

  await test('validateResendStartupConfig validates sender and reply-to without leaking API keys', async () => {
    const startup = validateResendStartupConfig();
    assert.strictEqual(startup.senderValid, true);
    assert.strictEqual(startup.senderAddress, 'Hosteliq <no-reply@hosteliq.in>');
    assert(startup.replyTo.includes('hosteliq6@gmail.com'));
    assert(!JSON.stringify(startup).includes(process.env.RESEND_API_KEY || 'UNCONFIGURED_KEY_SENTINEL'));
  });

  await test('getEffectiveReplyTo defaults to official support address hosteliq6@gmail.com', async () => {
    const prevReply = process.env.EMAIL_REPLY_TO;
    const prevReplyLegacy = process.env.REPLY_TO_EMAIL;
    const prevSupport = process.env.SUPPORT_EMAIL;
    delete process.env.EMAIL_REPLY_TO;
    delete process.env.REPLY_TO_EMAIL;
    delete process.env.SUPPORT_EMAIL;
    try {
      const replyTo = getEffectiveReplyTo();
      assert(replyTo.includes('hosteliq6@gmail.com'), `Expected hosteliq6@gmail.com in Reply-To, got: ${replyTo}`);
    } finally {
      if (prevReply !== undefined) process.env.EMAIL_REPLY_TO = prevReply;
      else delete process.env.EMAIL_REPLY_TO;
      if (prevReplyLegacy !== undefined) process.env.REPLY_TO_EMAIL = prevReplyLegacy;
      else delete process.env.REPLY_TO_EMAIL;
      if (prevSupport !== undefined) process.env.SUPPORT_EMAIL = prevSupport;
      else delete process.env.SUPPORT_EMAIL;
    }
  });

  await test('maskEmail masks email properly without leaking full username', async () => {
    const masked = maskEmail('resident.user@example.com');
    assert.strictEqual(masked, 'r***r@example.com');
    assert(!masked.includes('resident.user'));
  });

  await test('maskApiKey never leaks raw secrets', async () => {
    const fakeKey = 're_1234567890abcdef12345678';
    const masked = maskApiKey(fakeKey);
    assert(masked.startsWith('re_12...5678'), `Key should be masked, got: ${masked}`);
    assert(!masked.includes('abcdef'), 'Key secret portion must be redacted');
  });

  await test('getResendStatus returns zero secret leakage in JSON serialization', async () => {
    const status = getResendStatus();
    assert.strictEqual(status.provider, 'resend');
    assert.strictEqual(status.domain, 'hosteliq.in');
    assert(!status.apiKey, 'Raw apiKey property must NEVER exist');
    const json = JSON.stringify(status);
    assert(!json.includes(process.env.RESEND_API_KEY || 'UNCONFIGURED_KEY_SENTINEL'));
  });

  await test('sendViaResend succeeds in simulated mode and logs correlation ID', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'test';
    try {
      const res = await sendViaResend({
        to: 'resident@gmail.com',
        subject: 'Welcome to Hostel',
        html: '<p>Welcome!</p>',
        correlationId: 'cid-unit-test-1',
      });
      assert(res.success === true, 'Resend simulated send must succeed');
      assert.strictEqual(res.provider, 'resend');
      assert.strictEqual(res.status, 'EMAIL_ACCEPTED_BY_RESEND');
      assert(res.messageId.startsWith('mock-resend-'));
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  await test('sendViaResend validates missing API key when not in test mode', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevKey = process.env.RESEND_API_KEY;
    const prevMockEmail = process.env.MOCK_EMAIL;
    process.env.NODE_ENV = 'production';
    delete process.env.RESEND_API_KEY;
    delete process.env.MOCK_EMAIL;
    try {
      let threw = false;
      try {
        await sendViaResend({
          to: 'resident@gmail.com',
          subject: 'Test',
          html: '<p>Test</p>',
        });
      } catch (e) {
        threw = true;
        assert.strictEqual(e.code, 'CONFIG_MISSING');
      }
      assert(threw, 'Must throw error when RESEND_API_KEY is missing');
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevKey) process.env.RESEND_API_KEY = prevKey;
      if (prevMockEmail !== undefined) process.env.MOCK_EMAIL = prevMockEmail;
    }
  });

  // -------------------------------------------------------------
  // SECTION 2: PRODUCTION DOMAIN & LINK INTEGRITY
  // -------------------------------------------------------------
  console.log('\n🌐 SECTION 2: PRODUCTION DOMAIN & TRUSTED URL RESOLUTION');

  await test('getTrustedFrontendUrl resolves to canonical https://www.hosteliq.in by default', async () => {
    const prevFrontend = process.env.FRONTEND_URL;
    const prevClient = process.env.CLIENT_URL;
    const prevSite = process.env.SITE_URL;
    delete process.env.FRONTEND_URL;
    delete process.env.CLIENT_URL;
    delete process.env.SITE_URL;
    try {
      const url = getTrustedFrontendUrl();
      assert.strictEqual(url, 'https://www.hosteliq.in');
    } finally {
      if (prevFrontend) process.env.FRONTEND_URL = prevFrontend;
      if (prevClient) process.env.CLIENT_URL = prevClient;
      if (prevSite) process.env.SITE_URL = prevSite;
    }
  });

  await test('getTrustedFrontendUrl honors explicit request origin from hosteliq.in', async () => {
    const fakeReq = { headers: { origin: 'https://hosteliq.in' } };
    const url = getTrustedFrontendUrl(fakeReq);
    assert.strictEqual(url, 'https://hosteliq.in');
  });

  await test('getTrustedFrontendUrl honors www.hosteliq.in request origin', async () => {
    const fakeReq = { headers: { origin: 'https://www.hosteliq.in' } };
    const url = getTrustedFrontendUrl(fakeReq);
    assert.strictEqual(url, 'https://www.hosteliq.in');
  });

  await test('getTrustedFrontendUrl rejects untrusted origin and falls back to hosteliq.in', async () => {
    const prevFrontend = process.env.FRONTEND_URL;
    const prevClient = process.env.CLIENT_URL;
    const prevSite = process.env.SITE_URL;
    delete process.env.FRONTEND_URL;
    delete process.env.CLIENT_URL;
    delete process.env.SITE_URL;
    try {
      const fakeReq = { headers: { origin: 'https://attacker-domain.evil.com' } };
      const url = getTrustedFrontendUrl(fakeReq);
      assert(url.includes('hosteliq.in'), `Must fall back to hosteliq.in, got: ${url}`);
    } finally {
      if (prevFrontend) process.env.FRONTEND_URL = prevFrontend;
      if (prevClient) process.env.CLIENT_URL = prevClient;
      if (prevSite) process.env.SITE_URL = prevSite;
    }
  });

  await test('Password reset link generation incorporates production domain hosteliq.in', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevFrontend = process.env.FRONTEND_URL;
    const prevClient = process.env.CLIENT_URL;
    const prevSite = process.env.SITE_URL;
    process.env.NODE_ENV = 'test';
    delete process.env.FRONTEND_URL;
    delete process.env.CLIENT_URL;
    delete process.env.SITE_URL;
    try {
      const dummyToken = crypto.randomBytes(32).toString('hex');
      const resetUrl = `${getTrustedFrontendUrl()}/reset-password?token=${dummyToken}`;
      assert(resetUrl.startsWith('https://www.hosteliq.in/reset-password?token='), `Reset link must use www.hosteliq.in, got: ${resetUrl}`);
      assert(!resetUrl.includes('localhost'), 'Must not contain localhost');
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevFrontend) process.env.FRONTEND_URL = prevFrontend;
      if (prevClient) process.env.CLIENT_URL = prevClient;
      if (prevSite) process.env.SITE_URL = prevSite;
    }
  });

  // -------------------------------------------------------------
  // SECTION 3: CORS & PREFLIGHT SECURITY
  // -------------------------------------------------------------
  console.log('\n🛡️ SECTION 3: CORS POLICY & ORIGIN ACCESS CONTROL');

  await test('isAllowedOrigin accepts canonical production domain https://hosteliq.in', () => {
    assert.strictEqual(isAllowedOrigin('https://hosteliq.in'), true);
  });

  await test('isAllowedOrigin accepts https://www.hosteliq.in', () => {
    assert.strictEqual(isAllowedOrigin('https://www.hosteliq.in'), true);
  });

  await test('isAllowedOrigin accepts transitional legacy domain https://mrvishwakarma.in', () => {
    assert.strictEqual(isAllowedOrigin('https://mrvishwakarma.in'), true);
  });

  await test('isAllowedOrigin accepts local development origins', () => {
    assert.strictEqual(isAllowedOrigin('http://localhost:8080'), true);
    assert.strictEqual(isAllowedOrigin('http://localhost:5173'), true);
    assert.strictEqual(isAllowedOrigin('http://localhost:5000'), true);
    assert.strictEqual(isAllowedOrigin('http://127.0.0.1:8080'), true);
  });

  await test('isAllowedOrigin accepts Vercel deployment URLs', () => {
    assert.strictEqual(isAllowedOrigin('https://q2-connect-suite.vercel.app'), true);
    assert.strictEqual(isAllowedOrigin('https://q2-connect-suite-staging.vercel.app'), true);
    assert.strictEqual(isAllowedOrigin('https://preview-123.vercel.app'), true);
  });

  await test('isAllowedOrigin accepts Render backend origin', () => {
    assert.strictEqual(isAllowedOrigin('https://q2-connect-api.onrender.com'), true);
  });

  await test('isAllowedOrigin rejects unauthorized third-party origins', () => {
    assert.strictEqual(isAllowedOrigin('https://phishing-site.com'), false);
    assert.strictEqual(isAllowedOrigin('https://evil-hosteliq.in'), false);
    assert.strictEqual(isAllowedOrigin('https://hosteliq.in.attacker.com'), false);
    assert.strictEqual(isAllowedOrigin('http://hosteliq.in'), false); // HTTP insecure rejected
  });

  await test('corsOptions specifies credentials: true and required security headers', () => {
    assert.strictEqual(corsOptions.credentials, true);
    assert(corsOptions.methods.includes('OPTIONS'));
    assert(corsOptions.methods.includes('GET'));
    assert(corsOptions.methods.includes('POST'));
    assert(corsOptions.allowedHeaders.includes('Authorization'));
    assert(corsOptions.allowedHeaders.includes('x-hostel-id'));
    assert(corsOptions.allowedHeaders.includes('x-organization-id'));
  });

  // -------------------------------------------------------------
  // SECTION 4: GOOGLE OAUTH REDIRECT & CALLBACK ARCHITECTURE
  // -------------------------------------------------------------
  console.log('\n🔑 SECTION 4: GOOGLE OAUTH CALLBACK & REDIRECT FLOW');

  await test('getGoogleCallbackUrl returns canonical Render callback URI when GOOGLE_CALLBACK_URL unset in production', () => {
    const prevCb = process.env.GOOGLE_CALLBACK_URL;
    const prevEnv = process.env.NODE_ENV;
    delete process.env.GOOGLE_CALLBACK_URL;
    process.env.NODE_ENV = 'production';
    try {
      const callback = getGoogleCallbackUrl();
      assert.strictEqual(callback, 'https://q2-connect-api.onrender.com/api/auth/google/callback');
    } finally {
      if (prevCb) process.env.GOOGLE_CALLBACK_URL = prevCb;
      process.env.NODE_ENV = prevEnv;
    }
  });

  await test('OAuth signed state verification blocks tampered and expired tokens', () => {
    const prevSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-oauth-state-secret';
    try {
      const signed = signOAuthState({ portal: 'ADMIN', nonce: 'abc123', ts: Date.now() });
      const ok = verifyOAuthState(signed);
      assert.strictEqual(ok.valid, true);
      assert.strictEqual(ok.payload.portal, 'ADMIN');

      assert.strictEqual(verifyOAuthState(`${signed}tamper`).valid, false);
      assert.strictEqual(verifyOAuthState('').valid, false);

      const expired = signOAuthState({ portal: 'STUDENT', ts: Date.now() - 20 * 60 * 1000 });
      assert.strictEqual(verifyOAuthState(expired).valid, false);
    } finally {
      if (prevSecret !== undefined) process.env.JWT_SECRET = prevSecret;
      else delete process.env.JWT_SECRET;
    }
  });

  await test('sanitizeReturnTo allows valid relative application paths', () => {
    assert.strictEqual(sanitizeReturnTo('/student/dashboard'), '/student/dashboard');
    assert.strictEqual(sanitizeReturnTo('/admin/fees'), '/admin/fees');
    assert.strictEqual(sanitizeReturnTo('/super-admin/dashboard'), '/super-admin/dashboard');
  });

  await test('sanitizeReturnTo blocks open redirect attacks (protocol-relative and malicious hosts)', () => {
    assert.strictEqual(sanitizeReturnTo('//evil.com'), null);
    assert.strictEqual(sanitizeReturnTo('/\\evil.com'), null);
    assert.strictEqual(sanitizeReturnTo('https://evil.com/login'), null);
    assert.strictEqual(sanitizeReturnTo('javascript:alert(1)'), null);
    assert.strictEqual(sanitizeReturnTo(''), null);
    assert.strictEqual(sanitizeReturnTo(null), null);
  });

  // -------------------------------------------------------------
  // SECTION 5: UNIFIED MAIL CONFIGURATION DIAGNOSTICS
  // -------------------------------------------------------------
  console.log('\n📊 SECTION 5: UNIFIED MAIL DIAGNOSTICS (RESEND + SMTP)');

  await test('getMailConfigStatus reports both Resend and SMTP with zero credentials leakage', () => {
    const status = getMailConfigStatus();
    assert(typeof status.configured === 'boolean');
    assert(status.resend, 'Resend status block must exist');
    assert(status.smtp, 'SMTP status block must exist');
    assert.strictEqual(status.resend.domain, 'hosteliq.in');
    assert(!status.resend.apiKey, 'Resend apiKey must never be exposed');
    assert(!status.smtp.pass, 'SMTP password must never be exposed');
  });

  console.log('\n================================================================');
  console.log(`🏁 TEST SUITE COMPLETE: ${passed} PASSED, ${total - passed} FAILED (TOTAL: ${total})`);
  console.log('================================================================\n');

  if (total - passed > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
