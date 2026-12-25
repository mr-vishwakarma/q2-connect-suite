const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { types } = require('node:util');
const mongoose = require('mongoose');

const User = require('../src/models/User');
const Subscription = require('../src/models/Subscription');
const LaundrySlot = require('../src/models/LaundrySlot');
const Membership = require('../src/models/Membership');
const Student = require('../src/models/Student');
const Complaint = require('../src/models/Complaint');
const Suggestion = require('../src/models/Suggestion');
const Room = require('../src/models/Room');
const MenuRating = require('../src/models/MenuRating');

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
  };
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

function createChainableQuery(result) {
  const q = {
    select() {
      return q;
    },
    populate() {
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
      return Promise.resolve(result);
    },
    then(onFulfilled, onRejected) {
      return q.exec().then(onFulfilled, onRejected);
    },
  };
  return q;
}

describe('Algorithms, Concurrency & Schema Indexes (Failing-First TDD)', () => {
  test('voucherCrypto.js: computePinVerifier and verifyPin are async (return Promises)', async () => {
    const {
      generatePinSalt,
      computePinVerifier,
      verifyPin,
    } = require('../src/utils/voucherCrypto');

    const salt = generatePinSalt();
    const verifierPromise = computePinVerifier('654321', salt);

    assert.equal(
      types.isPromise(verifierPromise),
      true,
      'computePinVerifier MUST return a Promise (non-blocking async scrypt)'
    );

    const verifier = await verifierPromise;
    assert.equal(typeof verifier, 'string');
    assert.ok(verifier.length >= 64);

    const verifyTruePromise = verifyPin('654321', salt, verifier);
    assert.equal(
      types.isPromise(verifyTruePromise),
      true,
      'verifyPin MUST return a Promise (non-blocking async scrypt)'
    );
    assert.equal(await verifyTruePromise, true);
    assert.equal(await verifyPin('111111', salt, verifier), false);
  });

  test('adminManagement.controller.js (getAdmins): eliminates Membership.exists N+1 query inside admin loop', async () => {
    const restorers = [];
    const orgId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const sec1Id = new mongoose.Types.ObjectId();
    const sec2Id = new mongoose.Types.ObjectId();
    let existsCalls = 0;

    try {
      restorers.push(
        stubMethod(Membership, 'find', () =>
          createChainableQuery([
            { userId: ownerId, organizationId: orgId, role: 'ORGANIZATION_OWNER', status: 'ACTIVE', hostelAccess: ['all'] },
            { userId: sec1Id, organizationId: orgId, role: 'HOSTEL_ADMIN', status: 'ACTIVE', hostelAccess: ['all'] },
            { userId: sec2Id, organizationId: orgId, role: 'HOSTEL_ADMIN', status: 'ACTIVE', hostelAccess: ['all'] },
          ])
        )
      );
      restorers.push(
        stubMethod(User, 'find', () =>
          createChainableQuery([
            { _id: ownerId, name: 'Owner', username: 'owner', email: 'owner@org.com', role: 'admin', isPrimaryAdmin: false, status: 'ACTIVE' },
            { _id: sec1Id, name: 'Sec 1', username: 'sec1', email: 'sec1@org.com', role: 'admin', isPrimaryAdmin: false, status: 'ACTIVE' },
            { _id: sec2Id, name: 'Sec 2', username: 'sec2', email: 'sec2@org.com', role: 'admin', isPrimaryAdmin: false, status: 'ACTIVE' },
          ])
        )
      );
      restorers.push(
        stubMethod(Membership, 'exists', async () => {
          existsCalls++;
          return null;
        })
      );

      const { getAdmins } = require('../src/controllers/adminManagement.controller');
      const req = {
        organizationId: orgId,
        tenant: { organizationId: orgId, isSuperAdmin: false },
        user: { _id: ownerId, role: 'admin', isPrimaryAdmin: true },
        headers: {},
        query: {},
      };
      const res = createMockRes();

      await getAdmins(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(
        existsCalls,
        0,
        `Membership.exists MUST NOT be called inside per-admin loop (was called ${existsCalls} times)`
      );
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('dashboard.controller.js: uses $facet aggregation pipelines instead of 10 sequential/parallel countDocuments calls', async () => {
    const restorers = [];
    let countDocsCalls = 0;
    const studentPipelines = [];
    const complaintPipelines = [];
    const suggestionPipelines = [];

    const mockFacetResult = (pipeline) => {
      const facetStage = Array.isArray(pipeline)
        ? pipeline.find((s) => s && typeof s === 'object' && '$facet' in s)
        : null;
      if (!facetStage) return [];
      const row = {};
      for (const k of Object.keys(facetStage.$facet)) {
        row[k] = [];
      }
      return [row];
    };

    try {
      const countSpy = async () => {
        countDocsCalls++;
        return 0;
      };
      restorers.push(stubMethod(Student, 'countDocuments', countSpy));
      restorers.push(stubMethod(Complaint, 'countDocuments', countSpy));
      restorers.push(stubMethod(Suggestion, 'countDocuments', countSpy));

      restorers.push(
        stubMethod(Student, 'aggregate', async (pipeline) => {
          studentPipelines.push(pipeline);
          return mockFacetResult(pipeline);
        })
      );
      restorers.push(
        stubMethod(Complaint, 'aggregate', async (pipeline) => {
          complaintPipelines.push(pipeline);
          return mockFacetResult(pipeline);
        })
      );
      restorers.push(
        stubMethod(Suggestion, 'aggregate', async (pipeline) => {
          suggestionPipelines.push(pipeline);
          return mockFacetResult(pipeline);
        })
      );
      restorers.push(stubMethod(Room, 'aggregate', async () => []));
      restorers.push(stubMethod(MenuRating, 'aggregate', async () => []));
      restorers.push(stubMethod(Complaint, 'find', () => createChainableQuery([])));
      restorers.push(stubMethod(Suggestion, 'find', () => createChainableQuery([])));

      const dashboardController = require('../src/controllers/dashboard.controller');
      const handler = dashboardController.getDashboardStats || dashboardController.getAdminDashboard;
      assert.equal(typeof handler, 'function');

      const orgId = new mongoose.Types.ObjectId();
      const req = {
        query: {},
        organizationId: orgId,
        tenant: { organizationId: orgId, isSuperAdmin: false },
      };
      const res = createMockRes();

      await handler(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(
        countDocsCalls,
        0,
        `Dashboard stats MUST consolidate countDocuments calls via $facet aggregate (observed ${countDocsCalls} countDocuments calls)`
      );
      assert.ok(
        studentPipelines.some((p) => Array.isArray(p) && p.some((s) => s && '$facet' in s)),
        'Student.aggregate MUST use $facet'
      );
      assert.ok(
        complaintPipelines.some((p) => Array.isArray(p) && p.some((s) => s && '$facet' in s)),
        'Complaint.aggregate MUST use $facet'
      );
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('User schema: defines indexes on resetPasswordToken and activationToken', () => {
    const indexes = User.schema.indexes();
    const hasResetTokenIdx = indexes.some(
      ([keys]) => Object.prototype.hasOwnProperty.call(keys, 'resetPasswordToken')
    );
    const hasActivationTokenIdx = indexes.some(
      ([keys]) => Object.prototype.hasOwnProperty.call(keys, 'activationToken')
    );

    assert.equal(hasResetTokenIdx, true, 'User schema MUST define an index on resetPasswordToken');
    assert.equal(hasActivationTokenIdx, true, 'User schema MUST define an index on activationToken');
  });

  test('Subscription schema: defines index on orderId', () => {
    const indexes = Subscription.schema.indexes();
    const hasOrderIdIdx = indexes.some(
      ([keys]) => Object.prototype.hasOwnProperty.call(keys, 'orderId')
    );
    assert.equal(hasOrderIdIdx, true, 'Subscription schema MUST define an index on orderId');
  });

  test('LaundrySlot schema: defines unique partial indexes preventing double booking and duplicate daily bookings', () => {
    const indexes = LaundrySlot.schema.indexes();
    const uniquePartialIndexes = indexes.filter(
      ([, opts]) => opts && opts.unique === true && Boolean(opts.partialFilterExpression)
    );

    const hasStudentDailyUnique = uniquePartialIndexes.some(([keys]) =>
      ['organizationId', 'student', 'date'].every((f) => Object.prototype.hasOwnProperty.call(keys, f))
    );
    const hasMachineSlotUnique = uniquePartialIndexes.some(([keys]) =>
      ['organizationId', 'date', 'timeSlot', 'machineNumber'].every((f) =>
        Object.prototype.hasOwnProperty.call(keys, f)
      ) &&
      (Object.prototype.hasOwnProperty.call(keys, 'hostel') ||
        Object.prototype.hasOwnProperty.call(keys, 'hostelId'))
    );

    assert.equal(
      hasStudentDailyUnique,
      true,
      'LaundrySlot schema MUST have unique: true partial index preventing duplicate daily student bookings'
    );
    assert.equal(
      hasMachineSlotUnique,
      true,
      'LaundrySlot schema MUST have unique: true partial index preventing machine double booking'
    );
  });

  test('db.js: configures bounded maxPoolSize and autoIndex: false in production', async () => {
    const restoreEnv = saveEnv(['NODE_ENV', 'MONGODB_URI']);
    const restorers = [];
    let capturedOptions = null;

    try {
      process.env.NODE_ENV = 'production';
      process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/hosteliq_test_pool';

      restorers.push(
        stubMethod(mongoose, 'connect', async (_uri, options) => {
          capturedOptions = options || {};
          return { connection: { host: 'mock-host', name: 'hosteliq_test_pool' } };
        })
      );

      const connectDB = require('../src/config/db');
      await connectDB();

      assert.ok(capturedOptions, 'mongoose.connect must receive options object');
      assert.equal(
        typeof capturedOptions.maxPoolSize,
        'number',
        `db.js MUST configure numeric bounded maxPoolSize, got ${capturedOptions.maxPoolSize}`
      );
      assert.ok(
        capturedOptions.maxPoolSize > 0 && capturedOptions.maxPoolSize <= 50,
        `db.js maxPoolSize must be bounded (1..50), got ${capturedOptions.maxPoolSize}`
      );
      assert.equal(
        capturedOptions.autoIndex,
        false,
        `db.js MUST configure autoIndex: false in production, got ${capturedOptions.autoIndex}`
      );
      assert.equal(
        capturedOptions.autoCreate,
        false,
        `db.js MUST configure autoCreate: false in production to avoid startup create floods, got ${capturedOptions.autoCreate}`
      );
    } finally {
      while (restorers.length) restorers.pop()();
      restoreEnv();
    }
  });
});
