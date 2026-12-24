const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const User = require('../src/models/User');
const AuthSession = require('../src/models/AuthSession');
const PlatformSetting = require('../src/models/PlatformSetting');
const Student = require('../src/models/Student');
const Membership = require('../src/models/Membership');
const Organization = require('../src/models/Organization');
const OrganizationFeature = require('../src/models/OrganizationFeature');
const Hostel = require('../src/models/Hostel');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    cookies: [],
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    setHeader(k, v) {
      this.headers[k] = v;
    },
    cookie(name, value, opts) {
      this.cookies.push({ name, value, opts });
      return this;
    },
    clearCookie() {
      return this;
    },
  };
}

function stubMethod(target, prop, replacement) {
  const hadOwn = Object.prototype.hasOwnProperty.call(target, prop);
  const original = target[prop];
  target[prop] = replacement;
  return () => {
    if (hadOwn) target[prop] = original;
    else delete target[prop];
  };
}

function saveEnv(keys) {
  const snapshot = {};
  for (const k of keys) {
    snapshot[k] = Object.prototype.hasOwnProperty.call(process.env, k) ? process.env[k] : undefined;
  }
  return () => {
    for (const k of keys) {
      if (snapshot[k] === undefined) delete process.env[k];
      else process.env[k] = snapshot[k];
    }
  };
}

function createChainableQuery(resolver) {
  const q = {
    populate() {
      return q;
    },
    select() {
      return q;
    },
    sort() {
      return q;
    },
    skip() {
      return q;
    },
    limit() {
      return q;
    },
    lean() {
      return q;
    },
    exec() {
      return Promise.resolve(typeof resolver === 'function' ? resolver() : resolver);
    },
    then(onFulfilled, onRejected) {
      return q.exec().then(onFulfilled, onRejected);
    },
  };
  return q;
}

function loadAuthControllerWithGooglePayload(payload) {
  const googleAuthPath = require.resolve('google-auth-library');
  const authCtrlPath = require.resolve('../src/controllers/auth.controller');
  const cachedGoogle = require.cache[googleAuthPath];
  const cachedAuthCtrl = require.cache[authCtrlPath];

  class MockOAuth2Client {
    async verifyIdToken() {
      return {
        getPayload: () => payload,
      };
    }
  }

  require.cache[googleAuthPath] = {
    id: googleAuthPath,
    filename: googleAuthPath,
    loaded: true,
    exports: { OAuth2Client: MockOAuth2Client },
  };
  delete require.cache[authCtrlPath];
  const authCtrl = require('../src/controllers/auth.controller');

  return {
    authCtrl,
    restore() {
      delete require.cache[authCtrlPath];
      delete require.cache[googleAuthPath];
      if (cachedGoogle) require.cache[googleAuthPath] = cachedGoogle;
      if (cachedAuthCtrl) require.cache[authCtrlPath] = cachedAuthCtrl;
    },
  };
}

function makeUserDoc(overrides = {}) {
  return {
    _id: new mongoose.Types.ObjectId(),
    name: 'Test User',
    email: 'user@example.com',
    username: 'testuser',
    role: 'student',
    isActive: true,
    isSuperAdmin: false,
    isPrimaryAdmin: false,
    status: 'ACTIVE',
    mustChangePassword: false,
    registrationStatus: 'active',
    tokenVersion: 0,
    failedLoginAttempts: 0,
    lockUntil: null,
    password: '$2a$12$hashedpasswordplaceholder0000000000000000000000000000',
    activeOrganizationId: new mongoose.Types.ObjectId(),
    async save() {
      return this;
    },
    toJSON() {
      return {
        _id: this._id,
        name: this.name,
        email: this.email,
        role: this.role,
        status: this.status,
      };
    },
    ...overrides,
  };
}

describe('OAuth, Identity & Session Security (Failing-First TDD)', () => {
  test('googleLogin: rejects email_verified: false with 403', async () => {
    const restoreEnv = saveEnv(['GOOGLE_CLIENT_ID', 'JWT_SECRET', 'JWT_REFRESH_SECRET']);
    const restorers = [];
    const loaded = loadAuthControllerWithGooglePayload({
      sub: 'google-sub-unverified',
      email: 'unverified@example.com',
      email_verified: false,
      name: 'Unverified User',
    });

    try {
      process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
      process.env.JWT_SECRET = 'test_jwt_secret_at_least_32_characters_long';
      process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_at_least_32_chars_long';

      restorers.push(stubMethod(User, 'findOne', async () => makeUserDoc({ email: 'unverified@example.com' })));
      restorers.push(stubMethod(AuthSession, 'create', async () => ({})));
      restorers.push(stubMethod(AuthSession, 'countDocuments', async () => 1));
      restorers.push(stubMethod(Membership, 'findOne', () => createChainableQuery(null)));
      restorers.push(stubMethod(Organization, 'findById', () => createChainableQuery(null)));
      restorers.push(stubMethod(OrganizationFeature, 'find', () => createChainableQuery([])));
      restorers.push(stubMethod(Student, 'findOne', () => createChainableQuery(null)));
      restorers.push(stubMethod(Student, 'findById', () => createChainableQuery(null)));

      const res = createMockRes();
      await loaded.authCtrl.googleLogin({ body: { credential: 'fake-id-token', portal: 'STUDENT' }, headers: {} }, res);

      assert.equal(res.statusCode, 403, `Expected 403 for email_verified: false, got ${res.statusCode}`);
      assert.equal(res.body?.accessToken, undefined, 'Must not issue accessToken for unverified Google email');
    } finally {
      while (restorers.length) restorers.pop()();
      loaded.restore();
      restoreEnv();
    }
  });

  test('googleLogin: rejects googleId mismatch with 409', async () => {
    const restoreEnv = saveEnv(['GOOGLE_CLIENT_ID', 'JWT_SECRET', 'JWT_REFRESH_SECRET']);
    const restorers = [];
    const loaded = loadAuthControllerWithGooglePayload({
      sub: 'google-sub-attacker',
      email: 'victim@example.com',
      email_verified: true,
      name: 'Victim',
    });

    try {
      process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
      process.env.JWT_SECRET = 'test_jwt_secret_at_least_32_characters_long';
      process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_at_least_32_chars_long';

      restorers.push(
        stubMethod(User, 'findOne', async () =>
          makeUserDoc({
            email: 'victim@example.com',
            googleId: 'google-sub-legit-owner',
          })
        )
      );
      restorers.push(stubMethod(AuthSession, 'create', async () => ({})));
      restorers.push(stubMethod(AuthSession, 'countDocuments', async () => 1));
      restorers.push(stubMethod(Membership, 'findOne', () => createChainableQuery(null)));
      restorers.push(stubMethod(Organization, 'findById', () => createChainableQuery(null)));
      restorers.push(stubMethod(OrganizationFeature, 'find', () => createChainableQuery([])));
      restorers.push(stubMethod(Student, 'findOne', () => createChainableQuery(null)));

      const res = createMockRes();
      await loaded.authCtrl.googleLogin({ body: { credential: 'fake-id-token', portal: 'STUDENT' }, headers: {} }, res);

      assert.equal(res.statusCode, 409, `Expected 409 for googleId mismatch, got ${res.statusCode}`);
      assert.equal(res.body?.accessToken, undefined, 'Must not issue accessToken on googleId mismatch');
    } finally {
      while (restorers.length) restorers.pop()();
      loaded.restore();
      restoreEnv();
    }
  });

  test('googleLogin: blocks INVITED account with mustChangePassword: true (403)', async () => {
    const restoreEnv = saveEnv(['GOOGLE_CLIENT_ID', 'JWT_SECRET', 'JWT_REFRESH_SECRET']);
    const restorers = [];
    const loaded = loadAuthControllerWithGooglePayload({
      sub: 'google-sub-invited',
      email: 'invited@example.com',
      email_verified: true,
      name: 'Invited Admin',
    });

    try {
      process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
      process.env.JWT_SECRET = 'test_jwt_secret_at_least_32_characters_long';
      process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_at_least_32_chars_long';

      restorers.push(
        stubMethod(User, 'findOne', async () =>
          makeUserDoc({
            email: 'invited@example.com',
            role: 'admin',
            status: 'INVITED',
            isActive: true,
            mustChangePassword: true,
          })
        )
      );
      restorers.push(stubMethod(AuthSession, 'create', async () => ({})));
      restorers.push(stubMethod(AuthSession, 'countDocuments', async () => 1));
      restorers.push(stubMethod(Membership, 'findOne', () => createChainableQuery(null)));
      restorers.push(stubMethod(Organization, 'findById', () => createChainableQuery(null)));
      restorers.push(stubMethod(OrganizationFeature, 'find', () => createChainableQuery([])));

      const res = createMockRes();
      await loaded.authCtrl.googleLogin({ body: { credential: 'fake-id-token', portal: 'ADMIN' }, headers: {} }, res);

      assert.equal(res.statusCode, 403, `Expected 403 for INVITED + mustChangePassword, got ${res.statusCode}`);
      assert.equal(res.body?.accessToken, undefined, 'Must not issue accessToken for unactivated INVITED account');
    } finally {
      while (restorers.length) restorers.pop()();
      loaded.restore();
      restoreEnv();
    }
  });

  test('googleLogin: blocks SUSPENDED and DEACTIVATED status with 403 even if isActive is true', async () => {
    const restoreEnv = saveEnv(['GOOGLE_CLIENT_ID', 'JWT_SECRET', 'JWT_REFRESH_SECRET']);
    const loaded = loadAuthControllerWithGooglePayload({
      sub: 'google-sub-blocked',
      email: 'blocked@example.com',
      email_verified: true,
      name: 'Blocked User',
    });

    try {
      process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
      process.env.JWT_SECRET = 'test_jwt_secret_at_least_32_characters_long';
      process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_at_least_32_chars_long';

      for (const blockedStatus of ['SUSPENDED', 'DEACTIVATED']) {
        const restorers = [];
        try {
          restorers.push(
            stubMethod(User, 'findOne', async () =>
              makeUserDoc({
                email: 'blocked@example.com',
                status: blockedStatus,
                isActive: true,
              })
            )
          );
          restorers.push(stubMethod(AuthSession, 'create', async () => ({})));
          restorers.push(stubMethod(AuthSession, 'countDocuments', async () => 1));
          restorers.push(stubMethod(Membership, 'findOne', () => createChainableQuery(null)));
          restorers.push(stubMethod(Organization, 'findById', () => createChainableQuery(null)));
          restorers.push(stubMethod(OrganizationFeature, 'find', () => createChainableQuery([])));
          restorers.push(stubMethod(Student, 'findOne', () => createChainableQuery(null)));

          const res = createMockRes();
          await loaded.authCtrl.googleLogin({ body: { credential: 'fake-id-token', portal: 'STUDENT' }, headers: {} }, res);

          assert.equal(res.statusCode, 403, `Expected 403 for status=${blockedStatus}, got ${res.statusCode}`);
          assert.equal(res.body?.accessToken, undefined, `Must not issue accessToken for status=${blockedStatus}`);
        } finally {
          while (restorers.length) restorers.pop()();
        }
      }
    } finally {
      loaded.restore();
      restoreEnv();
    }
  });

  test('googleLogin: enforces enforce_mfa challenge for super_admin without issuing tokens', async () => {
    const restoreEnv = saveEnv(['GOOGLE_CLIENT_ID', 'JWT_SECRET', 'JWT_REFRESH_SECRET']);
    const restorers = [];
    const emailPath = require.resolve('../src/utils/email');
    const cachedEmail = require.cache[emailPath];
    const emailMod = require('../src/utils/email');
    restorers.push(stubMethod(emailMod, 'sendLoginMfaOtpEmail', async () => ({ id: 'mock-mfa' })));

    const loaded = loadAuthControllerWithGooglePayload({
      sub: 'google-sub-sa',
      email: 'owner@hosteliq.in',
      email_verified: true,
      name: 'Super Admin',
    });

    try {
      process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
      process.env.JWT_SECRET = 'test_jwt_secret_at_least_32_characters_long';
      process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_at_least_32_chars_long';

      restorers.push(
        stubMethod(User, 'findOne', async () =>
          makeUserDoc({
            email: 'owner@hosteliq.in',
            role: 'super_admin',
            isSuperAdmin: true,
            activeOrganizationId: null,
          })
        )
      );
      restorers.push(stubMethod(PlatformSetting, 'findOne', () => createChainableQuery({ key: 'enforce_mfa', value: true })));
      restorers.push(stubMethod(AuthSession, 'create', async () => ({})));
      restorers.push(stubMethod(AuthSession, 'countDocuments', async () => 1));
      restorers.push(stubMethod(Membership, 'findOne', () => createChainableQuery(null)));
      restorers.push(stubMethod(Organization, 'findById', () => createChainableQuery(null)));
      restorers.push(stubMethod(OrganizationFeature, 'find', () => createChainableQuery([])));
      restorers.push(stubMethod(Student, 'findOne', () => createChainableQuery(null)));
      restorers.push(stubMethod(Student, 'findById', () => createChainableQuery(null)));
      restorers.push(stubMethod(Hostel, 'findById', () => createChainableQuery(null)));

      const res = createMockRes();
      await loaded.authCtrl.googleLogin({ body: { credential: 'fake-id-token', portal: 'SUPER_ADMIN' }, headers: {} }, res);

      assert.equal(res.statusCode, 200);
      assert.equal(
        Boolean(res.body?.mfaRequired || res.body?.requiresMfa),
        true,
        `Expected mfaRequired/requiresMfa challenge when enforce_mfa is enabled, got ${JSON.stringify(res.body)}`
      );
      assert.equal(res.body?.accessToken, undefined, 'Must NOT issue accessToken before MFA verification');
      assert.equal(res.body?.refreshToken, undefined, 'Must NOT issue refreshToken before MFA verification');
    } finally {
      while (restorers.length) restorers.pop()();
      loaded.restore();
      if (cachedEmail) require.cache[emailPath] = cachedEmail;
      restoreEnv();
    }
  });

  test('portalAccess.js: rejects spoofed superadmin@q2connect.com email when role !== super_admin and !isSuperAdmin', () => {
    const { isRoleAllowedForPortal, PORTALS } = require('../src/utils/portalAccess');

    assert.equal(
      isRoleAllowedForPortal(
        { role: 'student', email: 'superadmin@q2connect.com', isSuperAdmin: false },
        PORTALS.SUPER_ADMIN
      ),
      false,
      'Spoofed email must NOT grant SUPER_ADMIN portal access to student'
    );
    assert.equal(
      isRoleAllowedForPortal(
        { role: 'admin', email: 'superadmin@q2connect.com', isSuperAdmin: false },
        PORTALS.SUPER_ADMIN
      ),
      false,
      'Spoofed email must NOT grant SUPER_ADMIN portal access to tenant admin'
    );
    assert.equal(
      isRoleAllowedForPortal(
        { role: 'super_admin', email: 'legit@hosteliq.in', isSuperAdmin: true },
        PORTALS.SUPER_ADMIN
      ),
      true
    );
  });

  test('adminManagement.controller.js: does NOT treat abhi1006@q2connect.com as Primary Admin unless isPrimaryAdmin === true', async () => {
    const restorers = [];
    const orgA = new mongoose.Types.ObjectId();

    try {
      restorers.push(stubMethod(Membership, 'findOne', () => createChainableQuery(null)));
      const { isUserPrimaryAdmin } = require('../src/controllers/adminManagement.controller');

      const spoofed = await isUserPrimaryAdmin(
        {
          _id: new mongoose.Types.ObjectId(),
          email: 'abhi1006@q2connect.com',
          username: 'abhi1006',
          role: 'admin',
          isPrimaryAdmin: false,
          isSuperAdmin: false,
        },
        orgA
      );
      assert.equal(spoofed, false, 'Hardcoded abhi1006 email/username MUST NOT grant Primary Admin privileges');

      const genuine = await isUserPrimaryAdmin(
        {
          _id: new mongoose.Types.ObjectId(),
          email: 'owner@tenant.in',
          role: 'admin',
          isPrimaryAdmin: true,
          isSuperAdmin: false,
        },
        orgA
      );
      assert.equal(genuine, true);
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('auth.routes.js: has NO duplicate /auth/google/callback route and defines POST /resend-otp', () => {
    const authRouter = require('../src/routes/auth.routes');
    const routes = authRouter.stack
      .filter((layer) => layer.route)
      .map((layer) => ({
        path: layer.route.path,
        methods: layer.route.methods,
      }));

    const duplicateCallback = routes.find((r) => r.path === '/auth/google/callback');
    assert.equal(
      duplicateCallback,
      undefined,
      'auth.routes.js MUST NOT register duplicate /auth/google/callback route'
    );

    const resendOtp = routes.find((r) => r.path === '/resend-otp' && r.methods.post);
    assert.ok(resendOtp, 'auth.routes.js MUST define POST /resend-otp');
  });

  test('auth.controller.js (registerAdmin): rejects regular tenant admin without super_admin or valid ADMIN_REGISTRATION_SECRET with 403', async () => {
    const restoreEnv = saveEnv(['JWT_SECRET', 'ADMIN_REGISTRATION_SECRET']);
    const restorers = [];

    try {
      process.env.JWT_SECRET = 'test_jwt_secret_at_least_32_characters_long';
      process.env.ADMIN_REGISTRATION_SECRET = 'super_secret_bootstrap_value';

      const regularAdminId = new mongoose.Types.ObjectId();
      const token = jwt.sign({ id: regularAdminId.toString(), tv: 0 }, process.env.JWT_SECRET);

      restorers.push(
        stubMethod(User, 'findById', () =>
          createChainableQuery({
            _id: regularAdminId,
            role: 'admin',
            isSuperAdmin: false,
            isActive: true,
            tokenVersion: 0,
          })
        )
      );
      restorers.push(stubMethod(User, 'findOne', async () => null));
      restorers.push(stubMethod(User, 'create', async (doc) => makeUserDoc({ ...doc })));
      restorers.push(stubMethod(AuthSession, 'create', async () => ({})));
      restorers.push(stubMethod(AuthSession, 'countDocuments', async () => 1));

      const { registerAdmin } = require('../src/controllers/auth.controller');
      const res = createMockRes();
      await registerAdmin(
        {
          headers: { authorization: `Bearer ${token}` },
          body: {
            name: 'New Admin',
            username: 'newadmin1',
            email: 'newadmin1@example.com',
            password: 'Password@123',
          },
        },
        res
      );

      assert.equal(res.statusCode, 403, `Regular tenant admin must be rejected with 403, got ${res.statusCode}`);
    } finally {
      while (restorers.length) restorers.pop()();
      restoreEnv();
    }
  });

  test('User.js schema & toJSON(): defines unique sparse googleId index, lastLoginAt, and strips sensitive fields', () => {
    const googleIdPath = User.schema.path('googleId');
    assert.ok(googleIdPath, 'User schema must have googleId field');

    const indexes = User.schema.indexes();
    const hasUniqueSparseGoogleId =
      (googleIdPath.options?.unique === true && googleIdPath.options?.sparse === true) ||
      indexes.some(([keys, opts]) => keys?.googleId === 1 && opts?.unique === true && opts?.sparse === true);
    assert.equal(
      hasUniqueSparseGoogleId,
      true,
      'User.schema googleId MUST have a unique sparse index'
    );

    assert.ok(User.schema.path('lastLoginAt'), 'User schema MUST define lastLoginAt field');

    const doc = new User({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password@123',
      resetPasswordToken: 'secret-reset',
      activationToken: 'secret-activation',
      activeResetTokens: [{ token: 'secret-active-reset', expires: new Date() }],
      googleId: 'google-secret-sub',
      failedLoginAttempts: 3,
      lockUntil: new Date(Date.now() + 60000),
      refreshTokens: ['rt-secret'],
    });

    const json = doc.toJSON();
    for (const field of [
      'password',
      'refreshTokens',
      'resetPasswordToken',
      'activationToken',
      'activeResetTokens',
      'googleId',
      'failedLoginAttempts',
      'lockUntil',
    ]) {
      assert.equal(json[field], undefined, `User.toJSON() MUST strip ${field}`);
    }
  });

  test('session.service.js (rotateRefreshSession): uses atomic findOneAndUpdate on currentTokenHash and blocks SUSPENDED/DEACTIVATED', async () => {
    const restoreEnv = saveEnv(['JWT_SECRET', 'JWT_REFRESH_SECRET']);
    const { rotateRefreshSession, hashToken } = require('../src/services/session.service');

    try {
      process.env.JWT_SECRET = 'test_jwt_secret_at_least_32_characters_long';
      process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_at_least_32_chars_long';

      const userId = new mongoose.Types.ObjectId();
      const rawToken = jwt.sign(
        { id: userId.toString(), sid: 'family-1', jti: 'jti-1' },
        process.env.JWT_REFRESH_SECRET,
        { expiresIn: '7d' }
      );
      const presentedHash = hashToken(rawToken);

      // 1. Check SUSPENDED / DEACTIVATED status rejected even when isActive: true
      for (const badStatus of ['SUSPENDED', 'DEACTIVATED']) {
        const restorers = [];
        try {
          restorers.push(
            stubMethod(User, 'findById', async () =>
              makeUserDoc({ _id: userId, isActive: true, status: badStatus })
            )
          );
          restorers.push(stubMethod(AuthSession, 'findOne', async () => null));
          restorers.push(stubMethod(AuthSession, 'updateMany', async () => ({ modifiedCount: 0 })));
          restorers.push(stubMethod(Organization, 'findById', () => createChainableQuery(null)));
          restorers.push(stubMethod(Hostel, 'findById', () => createChainableQuery(null)));
          await assert.rejects(
            () => rotateRefreshSession({ rawToken }),
            (err) => err && (err.statusCode === 401 || err.statusCode === 403),
            `rotateRefreshSession MUST reject status=${badStatus}`
          );
        } finally {
          while (restorers.length) restorers.pop()();
        }
      }

      // 2. Check atomic findOneAndUpdate on currentTokenHash
      const restorers = [];
      let atomicFilter = null;
      try {
        restorers.push(
          stubMethod(User, 'findById', async () =>
            makeUserDoc({ _id: userId, isActive: true, status: 'ACTIVE', activeOrganizationId: null })
          )
        );
        restorers.push(stubMethod(AuthSession, 'findOne', async () => null));
        restorers.push(
          stubMethod(AuthSession, 'findOneAndUpdate', async (filter) => {
            atomicFilter = filter;
            return {
              _id: new mongoose.Types.ObjectId(),
              sessionFamilyId: 'family-1',
              currentTokenHash: 'new-hash',
              absoluteExpiresAt: new Date(Date.now() + 3600000),
              revokedAt: null,
            };
          })
        );
        restorers.push(stubMethod(Hostel, 'findById', () => createChainableQuery(null)));

        await rotateRefreshSession({ rawToken });
        assert.ok(atomicFilter, 'rotateRefreshSession MUST use atomic AuthSession.findOneAndUpdate');
        assert.equal(
          atomicFilter.currentTokenHash,
          presentedHash,
          'Atomic findOneAndUpdate MUST filter on currentTokenHash'
        );
      } finally {
        while (restorers.length) restorers.pop()();
      }
    } finally {
      restoreEnv();
    }
  });

  test('Login.tsx and OAuthCallback.tsx: no legacy accessToken / refreshToken URL query param acceptance', () => {
    const repoRoot = path.resolve(__dirname, '..', '..');
    const loginSrc = fs.readFileSync(path.join(repoRoot, 'src', 'pages', 'Login.tsx'), 'utf8');
    const callbackSrc = fs.readFileSync(path.join(repoRoot, 'src', 'pages', 'OAuthCallback.tsx'), 'utf8');

    const legacyParamPattern = /searchParams\.get\(\s*['"](?:accessToken|refreshToken)['"]\s*\)/;
    assert.equal(
      legacyParamPattern.test(loginSrc),
      false,
      'Login.tsx MUST NOT accept legacy accessToken / refreshToken URL query params'
    );
    assert.equal(
      legacyParamPattern.test(callbackSrc),
      false,
      'OAuthCallback.tsx MUST NOT accept legacy accessToken / refreshToken URL query params'
    );
  });
});
