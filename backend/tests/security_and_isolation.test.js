const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const User = require('../src/models/User');
const Student = require('../src/models/Student');
const Membership = require('../src/models/Membership');
const Hostel = require('../src/models/Hostel');
const Payment = require('../src/models/Payment');
const Organization = require('../src/models/Organization');
const OrganizationFeature = require('../src/models/OrganizationFeature');
const LaundrySlot = require('../src/models/LaundrySlot');
const EmailLog = require('../src/models/EmailLog');
const EmailSuppression = require('../src/models/EmailSuppression');
const AuditLog = require('../src/models/AuditLog');
const Voucher = require('../src/models/Voucher');
const Room = require('../src/models/Room');
const MediaMetadata = require('../src/models/MediaMetadata');

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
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
  };
  return res;
}

function stubMethod(target, prop, replacement) {
  const hadOwn = Object.prototype.hasOwnProperty.call(target, prop);
  const original = target[prop];
  target[prop] = replacement;
  return () => {
    if (hadOwn) {
      target[prop] = original;
    } else {
      delete target[prop];
    }
  };
}

function saveEnv(keys) {
  const snapshot = {};
  for (const k of keys) {
    snapshot[k] = Object.prototype.hasOwnProperty.call(process.env, k) ? process.env[k] : undefined;
  }
  return () => {
    for (const k of keys) {
      if (snapshot[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = snapshot[k];
      }
    }
  };
}

function createChainableQuery(resolver) {
  const state = {
    populates: [],
    selects: [],
    sortSpec: null,
    skipVal: null,
    limitVal: null,
    isLean: false,
  };
  const q = {
    populate(field, select) {
      state.populates.push({ field, select });
      return q;
    },
    select(sel) {
      state.selects.push(sel);
      return q;
    },
    sort(spec) {
      state.sortSpec = spec;
      return q;
    },
    skip(n) {
      state.skipVal = n;
      return q;
    },
    limit(n) {
      state.limitVal = n;
      return q;
    },
    lean() {
      state.isLean = true;
      return q;
    },
    exec() {
      return Promise.resolve(typeof resolver === 'function' ? resolver(state) : resolver);
    },
    then(onFulfilled, onRejected) {
      return q.exec().then(onFulfilled, onRejected);
    },
  };
  return q;
}

function assertEscapedRegex(regexVal, rawInput) {
  assert.ok(regexVal !== undefined && regexVal !== null, 'Expected $regex query value');
  const compiled = regexVal instanceof RegExp ? regexVal : new RegExp(String(regexVal), 'i');
  assert.equal(
    compiled.test(rawInput),
    true,
    `Escaped regex should match literal input ${rawInput}`
  );
  assert.equal(
    compiled.test('fooXXXXbar'),
    false,
    `Regex metacharacters in ${rawInput} must be escaped so wildcards do not match arbitrary strings`
  );
}

describe('Security & Multi-Tenant Isolation (Failing-First TDD)', () => {
  test('razorpay.js: fail-closed in production when RAZORPAY_WEBHOOK_SECRET and RAZORPAY_KEY_SECRET are empty', () => {
    const restoreEnv = saveEnv(['NODE_ENV', 'RAZORPAY_WEBHOOK_SECRET', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_KEY_ID']);
    const razorpayPath = require.resolve('../src/config/razorpay');
    const cachedRazorpay = require.cache[razorpayPath];

    try {
      process.env.NODE_ENV = 'production';
      process.env.RAZORPAY_WEBHOOK_SECRET = '';
      process.env.RAZORPAY_KEY_SECRET = '';
      delete require.cache[razorpayPath];

      const razorpay = require('../src/config/razorpay');
      const rawBody = JSON.stringify({ event: 'payment.captured' });

      const dummyWebhookSig = crypto
        .createHmac('sha256', 'dummy_webhook_secret_123456')
        .update(rawBody)
        .digest('hex');

      const dummyPaymentSig = crypto
        .createHmac('sha256', 'dummy_key_secret_123456')
        .update('order_123|pay_456')
        .digest('hex');

      assert.equal(
        razorpay.verifyWebhookSignature({ rawBody, signature: dummyWebhookSig }),
        false,
        'verifyWebhookSignature MUST return false in production when RAZORPAY_WEBHOOK_SECRET is empty'
      );
      assert.equal(
        razorpay.verifyPaymentSignature({
          orderId: 'order_123',
          paymentId: 'pay_456',
          signature: dummyPaymentSig,
        }),
        false,
        'verifyPaymentSignature MUST return false in production when RAZORPAY_KEY_SECRET is empty'
      );
    } finally {
      delete require.cache[razorpayPath];
      if (cachedRazorpay) require.cache[razorpayPath] = cachedRazorpay;
      restoreEnv();
    }
  });

  test('resendWebhook.controller.js: fail-closed in production when RESEND_WEBHOOK_SECRET is unset without suppressing emails', async () => {
    const restoreEnv = saveEnv(['NODE_ENV', 'RESEND_WEBHOOK_SECRET', 'RESEND_SIGNING_SECRET']);
    const restorers = [];
    let suppressionWrites = 0;

    try {
      process.env.NODE_ENV = 'production';
      delete process.env.RESEND_WEBHOOK_SECRET;
      delete process.env.RESEND_SIGNING_SECRET;

      restorers.push(stubMethod(EmailLog, 'updateMany', async () => ({ modifiedCount: 0 })));
      restorers.push(
        stubMethod(EmailSuppression, 'findOneAndUpdate', async () => {
          suppressionWrites++;
          return {};
        })
      );
      restorers.push(stubMethod(Student, 'updateMany', async () => ({ modifiedCount: 0 })));

      const { handleResendWebhook } = require('../src/controllers/resendWebhook.controller');
      const req = {
        headers: {},
        body: {
          type: 'email.bounced',
          data: {
            email_id: 'msg_probe_1',
            to: ['victim@example.com'],
            bounce: { message: 'Forged unsigned bounce' },
          },
        },
      };
      const res = createMockRes();

      await handleResendWebhook(req, res);

      assert.ok(
        res.statusCode === 401 || res.statusCode === 503,
        `Expected 401 or 503 when RESEND_WEBHOOK_SECRET is unset in production, got ${res.statusCode}`
      );
      assert.equal(suppressionWrites, 0, 'EmailSuppression MUST NOT be written on unverified webhook');
    } finally {
      while (restorers.length) restorers.pop()();
      restoreEnv();
    }
  });

  test('cors.js: production rejects arbitrary .vercel.app and .onrender.com origins while allowing https://www.hosteliq.in', () => {
    const restoreEnv = saveEnv([
      'NODE_ENV',
      'FRONTEND_URL',
      'CLIENT_URL',
      'CORS_ORIGIN',
      'CORS_ORIGINS',
      'ALLOWED_ORIGINS',
      'SITE_URL',
    ]);
    const corsPath = require.resolve('../src/config/cors');
    const domainsPath = require.resolve('../src/config/domains');
    const cachedCors = require.cache[corsPath];
    const cachedDomains = require.cache[domainsPath];

    try {
      process.env.NODE_ENV = 'production';
      delete process.env.CORS_ORIGIN;
      delete process.env.CORS_ORIGINS;
      delete process.env.ALLOWED_ORIGINS;
      delete require.cache[corsPath];
      delete require.cache[domainsPath];

      const { isAllowedOrigin } = require('../src/config/cors');

      assert.equal(isAllowedOrigin('https://www.hosteliq.in'), true);
      assert.equal(
        isAllowedOrigin('https://evil-attacker.vercel.app'),
        false,
        'Arbitrary *.vercel.app origins MUST NOT be allowed in production'
      );
      assert.equal(
        isAllowedOrigin('https://phish.onrender.com'),
        false,
        'Arbitrary *.onrender.com origins MUST NOT be allowed in production'
      );
    } finally {
      delete require.cache[corsPath];
      delete require.cache[domainsPath];
      if (cachedDomains) require.cache[domainsPath] = cachedDomains;
      if (cachedCors) require.cache[corsPath] = cachedCors;
      restoreEnv();
    }
  });

  test('email.js: getTrustedFrontendUrl ignores spoofed Origin header and returns canonical URL', () => {
    const restoreEnv = saveEnv(['NODE_ENV', 'FRONTEND_URL', 'CLIENT_URL', 'SITE_URL']);
    const emailPath = require.resolve('../src/utils/email');
    const cachedEmail = require.cache[emailPath];

    try {
      process.env.NODE_ENV = 'production';
      delete process.env.FRONTEND_URL;
      delete process.env.CLIENT_URL;
      delete process.env.SITE_URL;
      delete require.cache[emailPath];

      const { getTrustedFrontendUrl } = require('../src/utils/email');
      const result = getTrustedFrontendUrl({
        headers: { origin: 'https://evil-phish.vercel.app' },
      });

      assert.equal(
        result,
        'https://www.hosteliq.in',
        `Spoofed origin must be ignored; expected https://www.hosteliq.in, got ${result}`
      );
    } finally {
      delete require.cache[emailPath];
      if (cachedEmail) require.cache[emailPath] = cachedEmail;
      restoreEnv();
    }
  });

  test('students.controller.js (forceResendUnconfirmedStudents): scopes User.find / Student.find to req.organizationId', async () => {
    const restorers = [];
    const userFindFilters = [];
    const studentFindFilters = [];
    const studentFindOneFilters = [];
    const orgA = new mongoose.Types.ObjectId();

    try {
      restorers.push(
        stubMethod(User, 'find', (filter) => {
          userFindFilters.push(filter);
          return createChainableQuery([]);
        })
      );
      restorers.push(
        stubMethod(Student, 'find', (filter) => {
          studentFindFilters.push(filter);
          return createChainableQuery([]);
        })
      );
      restorers.push(
        stubMethod(Student, 'findOne', (filter) => {
          studentFindOneFilters.push(filter);
          return createChainableQuery(null);
        })
      );

      const { forceResendUnconfirmedStudents } = require('../src/controllers/students.controller');
      const req = {
        organizationId: orgA,
        tenant: { organizationId: orgA, isSuperAdmin: false },
        user: { _id: new mongoose.Types.ObjectId(), role: 'admin', activeOrganizationId: orgA },
        headers: {},
      };
      const res = createMockRes();

      await forceResendUnconfirmedStudents(req, res);

      const hasOrgA = (f) =>
        Boolean(f) &&
        (String(f.organizationId || '') === String(orgA) ||
          String(f.activeOrganizationId || '') === String(orgA));

      const hasScopedListQuery =
        userFindFilters.some(hasOrgA) || studentFindFilters.some(hasOrgA);
      const allStudentLookupsScoped = studentFindOneFilters.every(
        (f) => f && String(f.organizationId || '') === String(orgA)
      );

      assert.ok(
        hasScopedListQuery && allStudentLookupsScoped,
        `Expected User.find/Student.find filter to scope to orgA (${orgA}), got User.find=${JSON.stringify(userFindFilters)}, Student.find=${JSON.stringify(studentFindFilters)}`
      );
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('adminManagement.controller.js (resendAdminInvitation): rejects cross-tenant target admin without updating activationToken', async () => {
    const restorers = [];
    const orgA = new mongoose.Types.ObjectId();
    const orgB = new mongoose.Types.ObjectId();
    const callerId = new mongoose.Types.ObjectId();
    const targetId = new mongoose.Types.ObjectId();

    const adminMgmtPath = require.resolve('../src/controllers/adminManagement.controller');
    const emailPath = require.resolve('../src/utils/email');
    const cachedAdminMgmt = require.cache[adminMgmtPath];
    const cachedEmail = require.cache[emailPath];

    let saveCalls = 0;
    const targetDoc = {
      _id: targetId,
      role: 'admin',
      isActive: true,
      status: 'INVITED',
      activeOrganizationId: orgB,
      email: 'admin-b@orgb.example.com',
      name: 'Org B Admin',
      username: 'adminb',
      activationToken: 'original_hashed_token',
      async save() {
        saveCalls++;
        return this;
      },
    };

    try {
      const emailMod = require('../src/utils/email');
      restorers.push(stubMethod(emailMod, 'sendSecondaryAdminWelcomeEmail', async () => ({ id: 'mock' })));
      restorers.push(stubMethod(User, 'findById', async () => targetDoc));
      restorers.push(stubMethod(Membership, 'exists', async () => null));
      restorers.push(stubMethod(Membership, 'findOne', () => createChainableQuery(null)));
      restorers.push(stubMethod(Hostel, 'findById', () => createChainableQuery(null)));
      restorers.push(stubMethod(AuditLog, 'create', async () => ({})));

      delete require.cache[adminMgmtPath];
      const { resendAdminInvitation } = require('../src/controllers/adminManagement.controller');

      const req = {
        params: { id: targetId.toString() },
        organizationId: orgA,
        tenant: { organizationId: orgA, isSuperAdmin: false },
        user: {
          _id: callerId,
          role: 'admin',
          isPrimaryAdmin: true,
          activeOrganizationId: orgA,
          email: 'owner@orga.example.com',
          name: 'Org A Owner',
        },
        headers: {},
      };
      const res = createMockRes();

      await resendAdminInvitation(req, res);

      assert.ok(
        res.statusCode === 403 || res.statusCode === 404,
        `Expected 403 or 404 for cross-tenant admin resendAdminInvitation, got ${res.statusCode}`
      );
      assert.equal(
        targetDoc.activationToken,
        'original_hashed_token',
        'Cross-tenant target activationToken MUST NOT be overwritten'
      );
      assert.equal(saveCalls, 0, 'Cross-tenant target admin MUST NOT be saved');
    } finally {
      while (restorers.length) restorers.pop()();
      delete require.cache[adminMgmtPath];
      delete require.cache[emailPath];
      if (cachedEmail) require.cache[emailPath] = cachedEmail;
      if (cachedAdminMgmt) require.cache[adminMgmtPath] = cachedAdminMgmt;
    }
  });

  test('hostel.controller.js (deleteHostel): Student.countDocuments filter includes organizationId: hostel.organizationId', async () => {
    const restorers = [];
    const orgA = new mongoose.Types.ObjectId();
    const hostelId = new mongoose.Types.ObjectId();
    let capturedCountFilter = null;

    try {
      const hostelDoc = {
        _id: hostelId,
        organizationId: orgA,
        code: 'MAIN',
        name: 'Main Block',
        isDeleted: false,
        async save() {
          return this;
        },
      };

      restorers.push(stubMethod(Hostel, 'findById', async () => hostelDoc));
      restorers.push(
        stubMethod(Student, 'countDocuments', async (filter) => {
          capturedCountFilter = filter;
          return 0;
        })
      );
      restorers.push(stubMethod(AuditLog, 'create', async () => ({})));

      const hostelController = require('../src/controllers/hostel.controller');
      const req = {
        params: { id: hostelId.toString() },
        organizationId: orgA,
        tenant: { organizationId: orgA, isSuperAdmin: false },
        user: {
          _id: new mongoose.Types.ObjectId(),
          name: 'Admin',
          email: 'admin@orga.example.com',
          role: 'admin',
        },
        headers: {},
      };
      const res = createMockRes();

      await hostelController.deleteHostel(req, res);

      assert.equal(res.statusCode, 200);
      assert.ok(capturedCountFilter, 'Student.countDocuments must be called');
      assert.equal(
        String(capturedCountFilter.organizationId || ''),
        String(orgA),
        `Student.countDocuments filter MUST include organizationId=${orgA}, got ${JSON.stringify(capturedCountFilter)}`
      );
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('payment.routes.js & payment.controller.js (getPaymentById): student role calling GET /api/payments/:id receives 403', async () => {
    const restoreEnv = saveEnv(['JWT_SECRET']);
    const restorers = [];
    let server = null;

    try {
      process.env.JWT_SECRET = 'test_jwt_secret_for_payment_route';
      const orgA = new mongoose.Types.ObjectId();
      const studentUserId = new mongoose.Types.ObjectId();
      const paymentId = new mongoose.Types.ObjectId();

      const studentUser = {
        _id: studentUserId,
        name: 'Student User',
        role: 'student',
        isActive: true,
        activeOrganizationId: orgA,
      };
      const orgDoc = { _id: orgA, name: 'Org A', slug: 'org-a', status: 'ACTIVE' };

      restorers.push(stubMethod(User, 'findById', () => createChainableQuery(studentUser)));
      restorers.push(stubMethod(Organization, 'findById', () => createChainableQuery(orgDoc)));
      restorers.push(
        stubMethod(Membership, 'find', () =>
          createChainableQuery([{ userId: studentUserId, organizationId: orgDoc, role: 'STUDENT', status: 'ACTIVE' }])
        )
      );
      restorers.push(stubMethod(OrganizationFeature, 'find', () => createChainableQuery([])));
      restorers.push(
        stubMethod(Payment, 'findOne', () =>
          createChainableQuery({
            _id: paymentId,
            organizationId: orgA,
            orderId: 'order_secret_123',
            amountPaise: 500000,
          })
        )
      );

      const paymentRoutes = require('../src/routes/payment.routes');
      const app = express();
      app.use(express.json());
      app.use('/api/payments', paymentRoutes);

      await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', resolve);
      });
      const { port } = server.address();
      const token = jwt.sign({ id: studentUserId.toString() }, process.env.JWT_SECRET);

      const resp = await fetch(`http://127.0.0.1:${port}/api/payments/${paymentId.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      assert.equal(
        resp.status,
        403,
        `Student calling GET /api/payments/:id MUST receive 403, got ${resp.status}`
      );
    } finally {
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      while (restorers.length) restorers.pop()();
      restoreEnv();
    }
  });

  test('laundry.controller.js (getAvailableSlots): student request must not expose phone, email, or username in populated students', async () => {
    const restorers = [];
    const orgA = new mongoose.Types.ObjectId();
    const hostelId = new mongoose.Types.ObjectId();
    const studentId = new mongoose.Types.ObjectId();

    try {
      const fullStudent = {
        _id: studentId,
        name: 'Resident Alice',
        roomNo: '204',
        phone: '9876543210',
        email: 'alice@private.example.com',
        username: 'alice_secret',
      };

      restorers.push(
        stubMethod(Hostel, 'findOne', () =>
          createChainableQuery({
            _id: hostelId,
            organizationId: orgA,
            code: 'MAIN',
            name: 'Main Hostel',
            laundryConfig: {
              isActive: true,
              capacityPerSlot: 2,
              openingTime: '07:00',
              closingTime: '09:00',
              slotDurationMinutes: 60,
              operatingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
              closedDates: [],
            },
          })
        )
      );
      restorers.push(
        stubMethod(LaundrySlot, 'find', () =>
          createChainableQuery((state) => {
            const pop = state.populates.find((p) => p.field === 'student');
            const selectedFields = pop && typeof pop.select === 'string'
              ? pop.select.split(/\s+/).filter(Boolean)
              : Object.keys(fullStudent);
            const projected = { _id: fullStudent._id };
            for (const f of selectedFields) {
              if (Object.prototype.hasOwnProperty.call(fullStudent, f)) {
                projected[f] = fullStudent[f];
              }
            }
            return [
              {
                _id: new mongoose.Types.ObjectId(),
                timeSlot: '07:00-08:00',
                machineNumber: 1,
                status: 'booked',
                student: projected,
              },
            ];
          })
        )
      );

      const { getAvailableSlots } = require('../src/controllers/laundry.controller');
      const req = {
        query: { date: '2026-12-22', hostel: 'MAIN' },
        organizationId: orgA,
        tenant: { organizationId: orgA, isSuperAdmin: false },
        user: { _id: new mongoose.Types.ObjectId(), role: 'student', studentId },
      };
      const res = createMockRes();

      await getAvailableSlots(req, res);

      assert.equal(res.statusCode, 200);
      const returnedBookings = res.body?.data?.bookings || [];
      assert.ok(returnedBookings.length > 0, 'Expected at least one booking to inspect');
      const studentObj = returnedBookings[0].student;
      assert.equal(studentObj.phone, undefined, 'Student phone PII MUST NOT be exposed to student role');
      assert.equal(studentObj.email, undefined, 'Student email PII MUST NOT be exposed to student role');
      assert.equal(studentObj.username, undefined, 'Student username MUST NOT be exposed to student role');
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('upload.controller.js: disallows .svg in ORGANIZATION_LOGO and authorizeUpload', async () => {
    const { UPLOAD_CATEGORIES, authorizeUpload } = require('../src/controllers/upload.controller');
    const orgA = new mongoose.Types.ObjectId();

    assert.equal(
      UPLOAD_CATEGORIES.ORGANIZATION_LOGO.allowedExtensions.includes('.svg'),
      false,
      'ORGANIZATION_LOGO MUST NOT allow .svg extension'
    );
    assert.equal(
      UPLOAD_CATEGORIES.ORGANIZATION_LOGO.allowedMimes.includes('image/svg+xml'),
      false,
      'ORGANIZATION_LOGO MUST NOT allow image/svg+xml MIME type'
    );

    const svgRes = createMockRes();
    await authorizeUpload(
      {
        body: {
          category: 'ORGANIZATION_LOGO',
          fileName: 'xss.svg',
          mimeType: 'image/svg+xml',
          fileSize: 512,
        },
        organizationId: orgA,
        tenant: { organizationId: orgA, isSuperAdmin: false },
        user: { _id: new mongoose.Types.ObjectId(), role: 'admin' },
      },
      svgRes
    );
    assert.equal(svgRes.statusCode, 400, `authorizeUpload must reject .svg with 400, got ${svgRes.statusCode}`);
  });

  test('upload.controller.js (uploadFile): validates magic bytes and rejects spoofed payload', async () => {
    const restoreEnv = saveEnv(['NODE_ENV', 'IMAGEKIT_PUBLIC_KEY']);
    const restorers = [];
    const uploadPath = require.resolve('../src/controllers/upload.controller');
    const imagekitPath = require.resolve('../src/config/imagekit');
    const cachedUpload = require.cache[uploadPath];
    const cachedImagekit = require.cache[imagekitPath];
    const tempFiles = [];

    try {
      const uploadedCalls = [];
      require.cache[imagekitPath] = {
        id: imagekitPath,
        filename: imagekitPath,
        loaded: true,
        exports: {
          files: {
            upload: async (opts) => {
              uploadedCalls.push(opts);
              if (opts?.file && typeof opts.file.on === 'function') {
                await new Promise((resolve) => {
                  opts.file.on('end', resolve);
                  opts.file.on('close', resolve);
                  opts.file.on('error', resolve);
                  opts.file.resume();
                });
              }
              return {
                fileId: 'ik_file_1',
                url: 'https://ik.imagekit.io/test/file.png',
                name: opts.fileName,
                size: 100,
              };
            },
          },
          helper: {
            getAuthenticationParameters: () => ({ token: 't', expire: 9999999999, signature: 's' }),
          },
        },
      };

      process.env.NODE_ENV = 'production';
      process.env.IMAGEKIT_PUBLIC_KEY = 'pk_live_test_key';
      delete require.cache[uploadPath];

      restorers.push(stubMethod(MediaMetadata, 'create', async () => ({})));

      const { uploadFile } = require('../src/controllers/upload.controller');
      const orgA = new mongoose.Types.ObjectId();

      const spoofedFile = path.join(os.tmpdir(), `tdd_spoof_${Date.now()}.png`);
      tempFiles.push(spoofedFile);
      fs.writeFileSync(spoofedFile, Buffer.from('<svg onload="alert(1)"><script>xss</script></svg>'));

      const magicRes = createMockRes();
      await uploadFile(
        {
          file: {
            path: spoofedFile,
            originalname: 'spoof.png',
            mimetype: 'image/png',
            size: 48,
          },
          body: {},
          organizationId: orgA,
          tenant: { organizationId: orgA, isSuperAdmin: false },
          user: { _id: new mongoose.Types.ObjectId(), role: 'admin' },
        },
        magicRes
      );
      assert.ok(
        magicRes.statusCode === 400 || magicRes.statusCode === 415,
        `uploadFile must reject invalid magic bytes with 400/415, got ${magicRes.statusCode}`
      );
      assert.equal(uploadedCalls.length, 0, 'Spoofed file MUST NOT be uploaded to ImageKit');
    } finally {
      for (const f of tempFiles) {
        if (fs.existsSync(f)) {
          try {
            fs.unlinkSync(f);
          } catch {}
        }
      }
      while (restorers.length) restorers.pop()();
      delete require.cache[uploadPath];
      delete require.cache[imagekitPath];
      if (cachedImagekit) require.cache[imagekitPath] = cachedImagekit;
      if (cachedUpload) require.cache[uploadPath] = cachedUpload;
      restoreEnv();
    }
  });

  test('upload.controller.js (uploadFile): ignores foreign req.body.folder overrides', async () => {
    const restoreEnv = saveEnv(['NODE_ENV', 'IMAGEKIT_PUBLIC_KEY']);
    const restorers = [];
    const uploadPath = require.resolve('../src/controllers/upload.controller');
    const imagekitPath = require.resolve('../src/config/imagekit');
    const cachedUpload = require.cache[uploadPath];
    const cachedImagekit = require.cache[imagekitPath];
    const tempFiles = [];

    try {
      const uploadedCalls = [];
      require.cache[imagekitPath] = {
        id: imagekitPath,
        filename: imagekitPath,
        loaded: true,
        exports: {
          files: {
            upload: async (opts) => {
              uploadedCalls.push(opts);
              if (opts?.file && typeof opts.file.on === 'function') {
                await new Promise((resolve) => {
                  opts.file.on('end', resolve);
                  opts.file.on('close', resolve);
                  opts.file.on('error', resolve);
                  opts.file.resume();
                });
              }
              return {
                fileId: 'ik_file_2',
                url: 'https://ik.imagekit.io/test/file.jpg',
                name: opts.fileName,
                size: 16,
              };
            },
          },
          helper: {
            getAuthenticationParameters: () => ({ token: 't', expire: 9999999999, signature: 's' }),
          },
        },
      };

      process.env.NODE_ENV = 'production';
      process.env.IMAGEKIT_PUBLIC_KEY = 'pk_live_test_key';
      delete require.cache[uploadPath];

      restorers.push(stubMethod(MediaMetadata, 'create', async () => ({})));

      const { uploadFile } = require('../src/controllers/upload.controller');
      const orgA = new mongoose.Types.ObjectId();

      const validJpg = path.join(os.tmpdir(), `tdd_valid_${Date.now()}.jpg`);
      tempFiles.push(validJpg);
      fs.writeFileSync(
        validJpg,
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01])
      );

      const folderRes = createMockRes();
      await uploadFile(
        {
          file: {
            path: validJpg,
            originalname: 'photo.jpg',
            mimetype: 'image/jpeg',
            size: 16,
          },
          body: {
            folder: '/q2-connect/orgs/FOREIGN_ORG_B/hijacked',
          },
          organizationId: orgA,
          tenant: { organizationId: orgA, isSuperAdmin: false },
          user: { _id: new mongoose.Types.ObjectId(), role: 'admin' },
        },
        folderRes
      );
      assert.equal(folderRes.statusCode, 200);
      assert.equal(uploadedCalls.length, 1);
      assert.ok(
        !String(uploadedCalls[0].folder).includes('FOREIGN_ORG_B') &&
          String(uploadedCalls[0].folder).includes(String(orgA)),
        `uploadFile MUST ignore foreign folder override and scope to orgA (${orgA}), got folder=${uploadedCalls[0].folder}`
      );
    } finally {
      for (const f of tempFiles) {
        if (fs.existsSync(f)) {
          try {
            fs.unlinkSync(f);
          } catch {}
        }
      }
      while (restorers.length) restorers.pop()();
      delete require.cache[uploadPath];
      delete require.cache[imagekitPath];
      if (cachedImagekit) require.cache[imagekitPath] = cachedImagekit;
      if (cachedUpload) require.cache[uploadPath] = cachedUpload;
      restoreEnv();
    }
  });

  test('socket.js: rejects handshake.query.token', async () => {
    const restoreEnv = saveEnv(['JWT_SECRET']);
    const restorers = [];
    const socketPath = require.resolve('../src/socket');
    const socketIoPath = require.resolve('socket.io');
    const cachedSocket = require.cache[socketPath];
    const cachedSocketIo = require.cache[socketIoPath];

    try {
      process.env.JWT_SECRET = 'test_socket_jwt_secret';
      const orgA = new mongoose.Types.ObjectId();
      const userId = new mongoose.Types.ObjectId();
      const middlewares = [];

      class MockServer {
        of() {
          return this;
        }
        use(fn) {
          middlewares.push(fn);
          return this;
        }
        on() {
          return this;
        }
      }

      require.cache[socketIoPath] = {
        id: socketIoPath,
        filename: socketIoPath,
        loaded: true,
        exports: { Server: MockServer },
      };

      restorers.push(
        stubMethod(User, 'findById', () =>
          createChainableQuery({
            _id: userId,
            name: 'Student A',
            role: 'student',
            isActive: true,
            activeOrganizationId: orgA,
          })
        )
      );

      delete require.cache[socketPath];
      const initSocket = require('../src/socket');
      initSocket({});

      assert.ok(middlewares.length > 0, 'socket.js must register io.use auth middleware');
      const token = jwt.sign({ id: userId.toString() }, process.env.JWT_SECRET);

      const querySocket = {
        handshake: { auth: {}, query: { token } },
      };
      const queryAuthErr = await new Promise((resolve) => {
        middlewares[0](querySocket, (err) => resolve(err || null));
      });
      assert.ok(
        queryAuthErr instanceof Error,
        'Socket auth MUST reject tokens passed via handshake.query.token'
      );
    } finally {
      while (restorers.length) restorers.pop()();
      delete require.cache[socketPath];
      delete require.cache[socketIoPath];
      if (cachedSocketIo) require.cache[socketIoPath] = cachedSocketIo;
      if (cachedSocket) require.cache[socketPath] = cachedSocket;
      restoreEnv();
    }
  });

  test('socket.js: rejects cross-tenant join:hostel', async () => {
    const restoreEnv = saveEnv(['JWT_SECRET']);
    const restorers = [];
    const socketPath = require.resolve('../src/socket');
    const socketIoPath = require.resolve('socket.io');
    const cachedSocket = require.cache[socketPath];
    const cachedSocketIo = require.cache[socketIoPath];

    try {
      process.env.JWT_SECRET = 'test_socket_jwt_secret';
      const orgA = new mongoose.Types.ObjectId();
      const orgB = new mongoose.Types.ObjectId();
      const userId = new mongoose.Types.ObjectId();
      const hostelBId = new mongoose.Types.ObjectId();

      const middlewares = [];
      const connectionHandlers = [];

      class MockServer {
        of() {
          return this;
        }
        use(fn) {
          middlewares.push(fn);
          return this;
        }
        on(ev, fn) {
          if (ev === 'connection') connectionHandlers.push(fn);
          return this;
        }
      }

      require.cache[socketIoPath] = {
        id: socketIoPath,
        filename: socketIoPath,
        loaded: true,
        exports: { Server: MockServer },
      };

      restorers.push(
        stubMethod(User, 'findById', () =>
          createChainableQuery({
            _id: userId,
            name: 'Student A',
            role: 'student',
            isActive: true,
            activeOrganizationId: orgA,
            hostels: ['HOSTEL_A'],
          })
        )
      );
      restorers.push(
        stubMethod(Hostel, 'findById', () =>
          createChainableQuery({
            _id: hostelBId,
            organizationId: orgB,
            code: 'HOSTEL_B',
            name: 'Org B Hostel',
          })
        )
      );
      restorers.push(
        stubMethod(Hostel, 'findOne', (filter) => {
          if (filter && String(filter.organizationId || '') === String(orgA)) {
            return createChainableQuery(null);
          }
          return createChainableQuery({
            _id: hostelBId,
            organizationId: orgB,
            code: 'HOSTEL_B',
          });
        })
      );
      restorers.push(
        stubMethod(Student, 'findOne', () =>
          createChainableQuery({
            _id: new mongoose.Types.ObjectId(),
            userId,
            organizationId: orgA,
            hostel: 'HOSTEL_A',
          })
        )
      );

      delete require.cache[socketPath];
      const initSocket = require('../src/socket');
      initSocket({});

      const token = jwt.sign({ id: userId.toString() }, process.env.JWT_SECRET);
      const joinedRooms = [];
      const eventHandlers = {};
      const authSocket = {
        handshake: { auth: { token }, query: {} },
        join(room) {
          joinedRooms.push(room);
        },
        emit() {},
        on(ev, fn) {
          eventHandlers[ev] = fn;
        },
      };

      const authErr = await new Promise((resolve) => {
        middlewares[0](authSocket, (err) => resolve(err || null));
      });
      assert.equal(authErr, null, 'Valid handshake.auth.token should authenticate');

      await connectionHandlers[0](authSocket);
      assert.equal(typeof eventHandlers['join:hostel'], 'function');

      await eventHandlers['join:hostel'](hostelBId.toString());
      await eventHandlers['join:hostel']('HOSTEL_B');

      assert.equal(
        joinedRooms.some((r) => r.includes(hostelBId.toString()) || r.includes('HOSTEL_B')),
        false,
        `Cross-tenant join:hostel MUST be rejected, but joined rooms: ${JSON.stringify(joinedRooms)}`
      );
    } finally {
      while (restorers.length) restorers.pop()();
      delete require.cache[socketPath];
      delete require.cache[socketIoPath];
      if (cachedSocketIo) require.cache[socketIoPath] = cachedSocketIo;
      if (cachedSocket) require.cache[socketPath] = cachedSocket;
      restoreEnv();
    }
  });

  test('Search ReDoS protection (students.controller.js): escapes regex metacharacters in getAllStudents', async () => {
    const restorers = [];
    const evilSearch = 'foo.*+?()[]\\bar';
    const orgA = new mongoose.Types.ObjectId();

    try {
      let studentPipeline = null;
      restorers.push(
        stubMethod(Student, 'aggregate', async (pipeline) => {
          studentPipeline = pipeline;
          return [{ metadata: [{ total: 0 }], data: [] }];
        })
      );

      const { getAllStudents } = require('../src/controllers/students.controller');
      const sRes = createMockRes();
      await getAllStudents(
        { query: { search: evilSearch }, tenant: { organizationId: orgA, isSuperAdmin: false } },
        sRes
      );
      assert.equal(sRes.statusCode, 200);
      assertEscapedRegex(studentPipeline?.[0]?.$match?.$or?.[0]?.name?.$regex, evilSearch);
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('Search ReDoS protection (hostel.controller.js): escapes regex metacharacters in getHostels', async () => {
    const restorers = [];
    const evilSearch = 'foo.*+?()[]\\bar';
    const orgA = new mongoose.Types.ObjectId();

    try {
      let hostelFilter = null;
      restorers.push(
        stubMethod(Hostel, 'find', (filter) => {
          hostelFilter = filter;
          return createChainableQuery([]);
        })
      );
      restorers.push(stubMethod(Hostel, 'countDocuments', async () => 0));
      restorers.push(stubMethod(Room, 'aggregate', async () => []));
      restorers.push(stubMethod(Student, 'aggregate', async () => []));

      const hostelController = require('../src/controllers/hostel.controller');
      const hRes = createMockRes();
      await hostelController.getHostels(
        {
          query: { search: evilSearch },
          organizationId: orgA,
          tenant: { organizationId: orgA, isSuperAdmin: false },
        },
        hRes
      );
      assert.equal(hRes.statusCode, 200);
      const hostelSearchOr = hostelFilter?.$and?.find((c) => Array.isArray(c.$or))?.$or;
      assertEscapedRegex(hostelSearchOr?.[0]?.name?.$regex, evilSearch);
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('Search ReDoS protection (voucher.controller.js): escapes regex metacharacters in getVouchers', async () => {
    const restorers = [];
    const evilSearch = 'foo.*+?()[]\\bar';

    try {
      let voucherFilter = null;
      restorers.push(
        stubMethod(Voucher, 'find', (filter) => {
          voucherFilter = filter;
          return createChainableQuery([]);
        })
      );
      restorers.push(stubMethod(Voucher, 'countDocuments', async () => 0));

      const { getVouchers } = require('../src/controllers/voucher.controller');
      const vRes = createMockRes();
      await getVouchers({ query: { search: evilSearch } }, vRes);
      assert.equal(vRes.statusCode, 200);
      assertEscapedRegex(voucherFilter?.$or?.[0]?.name?.$regex, evilSearch);
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('Search ReDoS protection (superAdmin.controller.js): escapes regex metacharacters in getAuditLogs', async () => {
    const restorers = [];
    const evilSearch = 'foo.*+?()[]\\bar';

    try {
      let auditFilter = null;
      restorers.push(
        stubMethod(AuditLog, 'find', (filter) => {
          auditFilter = filter;
          return createChainableQuery([]);
        })
      );
      restorers.push(stubMethod(AuditLog, 'countDocuments', async () => 0));

      const superAdminController = require('../src/controllers/superAdmin.controller');
      const aRes = createMockRes();
      await superAdminController.getAuditLogs({ query: { search: evilSearch } }, aRes);
      assert.equal(aRes.statusCode, 200);
      assertEscapedRegex(auditFilter?.$or?.[0]?.actorName?.$regex, evilSearch);
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });
});
