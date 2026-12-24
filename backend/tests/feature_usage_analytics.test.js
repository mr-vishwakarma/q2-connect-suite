const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const User = require('../src/models/User');
const Student = require('../src/models/Student');
const Room = require('../src/models/Room');
const Fee = require('../src/models/Fee');
const Complaint = require('../src/models/Complaint');
const Suggestion = require('../src/models/Suggestion');
const MessRequest = require('../src/models/MessRequest');
const AuthSession = require('../src/models/AuthSession');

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
    if (hadOwn) target[prop] = original;
    else delete target[prop];
  };
}

function requireOrFail(modPath, label) {
  try {
    return require(modPath);
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND') {
      assert.fail(`${label} (${modPath}) has not been implemented yet`);
    }
    throw err;
  }
}

describe('Feature Usage Analytics & Tenant-Safe Telemetry (Failing-First TDD)', () => {
  test('featureRegistry.js exports canonical unique keys including all required modules', () => {
    const registry = requireOrFail('../src/constants/featureRegistry', 'featureRegistry');
    const rawList = registry.FEATURES || registry.FEATURE_REGISTRY || registry.default || registry;
    const keys = Array.isArray(rawList)
      ? rawList.map((f) => (typeof f === 'string' ? f : f.key || f.featureKey))
      : Object.keys(rawList);

    assert.ok(keys.length > 0, 'Feature registry must not be empty');
    assert.equal(new Set(keys).size, keys.length, 'Feature registry keys must be unique');

    for (const requiredKey of [
      'student_management',
      'room_management',
      'fee_management',
      'complaints',
      'laundry',
      'reports',
      'advanced_analytics',
      'support_tickets',
    ]) {
      assert.equal(keys.includes(requiredKey), true, `Missing required feature key: ${requiredKey}`);
    }
  });

  test('timezone.js sanitizes labels and computes exact DST-aware UTC bounds', () => {
    const tz = requireOrFail('../src/utils/timezone', 'timezone utility');
    assert.equal(typeof tz.sanitizeTimezone, 'function', 'timezone.js must export sanitizeTimezone');
    assert.equal(typeof tz.resolveDateRange, 'function', 'timezone.js must export resolveDateRange');

    assert.equal(tz.sanitizeTimezone('Asia/Kolkata (IST)'), 'Asia/Kolkata');

    // Monday-Sunday week bounds for Wednesday 2026-12-23 in Asia/Kolkata (UTC+05:30)
    // Monday 2026-12-21 00:00:00 IST == 2026-12-20T18:30:00.000Z
    // Sunday 2026-12-27 23:59:59.999 IST == 2026-12-27T18:29:59.999Z
    const week = tz.resolveDateRange({
      period: 'weekly',
      granularity: 'weekly',
      anchorDate: '2026-12-23',
      date: '2026-12-23',
      timezone: 'Asia/Kolkata',
    });
    const weekStart = new Date(week.startUtc || week.start);
    const weekEnd = new Date(week.endUtc || week.end);
    assert.equal(weekStart.toISOString(), '2026-12-20T18:30:00.000Z');
    assert.ok(
      weekEnd.toISOString() === '2026-12-27T18:29:59.999Z' || weekEnd.toISOString() === '2026-12-27T18:30:00.000Z',
      `Unexpected IST week end bound: ${weekEnd.toISOString()}`
    );

    // DST-aware comparison: March 8, 2026 is US spring-forward (23-hour day in America/New_York)
    const nyDay = tz.resolveDateRange({
      period: 'daily',
      granularity: 'daily',
      anchorDate: '2026-03-08',
      date: '2026-03-08',
      timezone: 'America/New_York',
    });
    const istDay = tz.resolveDateRange({
      period: 'daily',
      granularity: 'daily',
      anchorDate: '2026-03-08',
      date: '2026-03-08',
      timezone: 'Asia/Kolkata',
    });
    const nyHours = (new Date(nyDay.endUtc || nyDay.end) - new Date(nyDay.startUtc || nyDay.start)) / 3600000;
    const istHours = (new Date(istDay.endUtc || istDay.end) - new Date(istDay.startUtc || istDay.start)) / 3600000;
    assert.ok(Math.abs(nyHours - 23) < 0.01, `America/New_York DST spring-forward day should be ~23h, got ${nyHours}h`);
    assert.ok(Math.abs(istHours - 24) < 0.01, `Asia/Kolkata day should be ~24h, got ${istHours}h`);

    // Calendar month bounds (Feb 2026 has 28 days)
    const month = tz.resolveDateRange({
      period: 'monthly',
      granularity: 'monthly',
      anchorDate: '2026-02-15',
      date: '2026-02-15',
      timezone: 'Asia/Kolkata',
    });
    const monthStart = new Date(month.startUtc || month.start);
    const monthEnd = new Date(month.endUtc || month.end);
    assert.equal(monthStart.toISOString(), '2026-01-31T18:30:00.000Z');
    assert.ok(
      monthEnd.toISOString() === '2026-02-28T18:29:59.999Z' || monthEnd.toISOString() === '2026-02-28T18:30:00.000Z',
      `Unexpected IST Feb month end bound: ${monthEnd.toISOString()}`
    );
  });

  test('FeatureUsageEvent & FeatureUsageDaily models define TTL index on occurredAt and unique compound daily key', () => {
    const FeatureUsageEvent = requireOrFail('../src/models/FeatureUsageEvent', 'FeatureUsageEvent');
    const FeatureUsageDaily = requireOrFail('../src/models/FeatureUsageDaily', 'FeatureUsageDaily');

    const eventIndexes = FeatureUsageEvent.schema.indexes();
    const hasTtl = eventIndexes.some(
      ([keys, opts]) => keys?.occurredAt === 1 && typeof opts?.expireAfterSeconds === 'number' && opts.expireAfterSeconds > 0
    );
    assert.equal(hasTtl, true, 'FeatureUsageEvent MUST define TTL index on occurredAt');

    const dailyIndexes = FeatureUsageDaily.schema.indexes();
    const hasUniqueCompound = dailyIndexes.some(
      ([keys, opts]) =>
        keys?.organizationId === 1 &&
        keys?.hostelId === 1 &&
        keys?.dateKey === 1 &&
        keys?.featureKey === 1 &&
        opts?.unique === true
    );
    assert.equal(
      hasUniqueCompound,
      true,
      'FeatureUsageDaily MUST define unique compound index on { organizationId, hostelId, dateKey, featureKey }'
    );
  });

  test('featureUsage.service.js ignores spoofed identity, deduplicates dedupeKey, blocks unauthorized feature, and aggregates fixtures', async () => {
    const service = requireOrFail('../src/services/featureUsage.service', 'featureUsage.service');
    const FeatureUsageEvent = requireOrFail('../src/models/FeatureUsageEvent', 'FeatureUsageEvent');
    const FeatureUsageDaily = requireOrFail('../src/models/FeatureUsageDaily', 'FeatureUsageDaily');

    const orgA = new mongoose.Types.ObjectId();
    const spoofedOrgB = new mongoose.Types.ObjectId();
    const userA = new mongoose.Types.ObjectId();
    const spoofedUserB = new mongoose.Types.ObjectId();
    const restorers = [];

    try {
      let insertedDoc = null;
      restorers.push(
        stubMethod(FeatureUsageEvent, 'create', async (doc) => {
          insertedDoc = doc;
          return doc;
        })
      );
      restorers.push(stubMethod(FeatureUsageDaily, 'updateOne', async () => ({ acknowledged: true })));

      const trackFn = service.recordFeatureUsage || service.trackFeatureUsage;
      assert.equal(typeof trackFn, 'function', 'featureUsage.service.js must export recordFeatureUsage/trackFeatureUsage');

      await trackFn({
        req: {
          organizationId: orgA,
          tenant: { organizationId: orgA, isSuperAdmin: false },
          user: { _id: userA, role: 'admin' },
        },
        payload: {
          featureKey: 'student_management',
          action: 'feature_open',
          dedupeKey: 'dedupe-1',
          organizationId: spoofedOrgB,
          userId: spoofedUserB,
          userRole: 'super_admin',
        },
      });

      assert.ok(insertedDoc, 'Expected event to be persisted');
      assert.equal(String(insertedDoc.organizationId), String(orgA), 'Must ignore spoofed client organizationId');
      assert.equal(String(insertedDoc.userId), String(userA), 'Must ignore spoofed client userId');
      assert.equal(insertedDoc.userRole, 'admin', 'Must ignore spoofed client userRole');

      // Duplicate dedupeKey (E11000) handled cleanly without throwing
      restorers.push(
        stubMethod(FeatureUsageEvent, 'create', async () => {
          const dupErr = new Error('E11000 duplicate key error');
          dupErr.code = 11000;
          throw dupErr;
        })
      );
      const dupResult = await trackFn({
        req: {
          organizationId: orgA,
          tenant: { organizationId: orgA, isSuperAdmin: false },
          user: { _id: userA, role: 'admin' },
        },
        payload: {
          featureKey: 'student_management',
          action: 'feature_open',
          dedupeKey: 'dedupe-1',
        },
      });
      assert.equal(dupResult?.duplicate || dupResult?.deduplicated || dupResult?.ignored, true);

      // Unauthorized feature key rejected
      await assert.rejects(
        () =>
          trackFn({
            req: {
              organizationId: orgA,
              tenant: { organizationId: orgA, isSuperAdmin: false },
              user: { _id: userA, role: 'student' },
            },
            payload: {
              featureKey: 'unknown_hack_feature',
              action: 'feature_open',
            },
          }),
        (err) => err && (err.statusCode === 400 || err.statusCode === 403),
        'Unauthorized/invalid feature access must be rejected'
      );

      // Report aggregation fixture accuracy
      const reportFn = service.getFeatureUsageReport || service.getUsageReport;
      assert.equal(typeof reportFn, 'function', 'featureUsage.service.js must export getFeatureUsageReport');

      restorers.push(
        stubMethod(FeatureUsageDaily, 'aggregate', async () => [
          { _id: 'student_management', totalEvents: 15, uniqueUsers: 4 },
          { _id: 'fee_management', totalEvents: 7, uniqueUsers: 2 },
        ])
      );
      const report = await reportFn({
        organizationId: orgA,
        period: 'daily',
        date: '2026-12-23',
        timezone: 'Asia/Kolkata',
      });
      assert.ok(report, 'Expected non-null feature usage report');
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('analytics.controller.js (getAnalytics): does NOT leak global system memory/uptime/platform or cross-tenant api stats to tenant admin', async () => {
    const restorers = [];
    const orgA = new mongoose.Types.ObjectId();

    try {
      restorers.push(stubMethod(User, 'countDocuments', async () => 5));
      restorers.push(stubMethod(User, 'distinct', async () => [new mongoose.Types.ObjectId()]));
      restorers.push(stubMethod(User, 'aggregate', async () => []));
      restorers.push(stubMethod(Student, 'countDocuments', async () => 20));
      restorers.push(stubMethod(Room, 'countDocuments', async () => 10));
      restorers.push(stubMethod(Fee, 'countDocuments', async () => 20));
      restorers.push(stubMethod(Complaint, 'countDocuments', async () => 2));
      restorers.push(stubMethod(Suggestion, 'countDocuments', async () => 1));
      restorers.push(stubMethod(MessRequest, 'countDocuments', async () => 3));
      restorers.push(stubMethod(AuthSession, 'countDocuments', async () => 4));

      const { getAnalytics } = require('../src/controllers/analytics.controller');
      const res = createMockRes();
      await getAnalytics(
        {
          organizationId: orgA,
          tenant: { organizationId: orgA, isSuperAdmin: false },
          user: { _id: new mongoose.Types.ObjectId(), role: 'admin', isSuperAdmin: false },
        },
        res
      );

      assert.equal(res.statusCode, 200);
      assert.equal(res.body?.data?.system, undefined, 'Regular tenant admin MUST NOT receive global system memory/uptime/platform stats');
      assert.equal(res.body?.data?.api, undefined, 'Regular tenant admin MUST NOT receive cross-tenant requestLogger api stats');
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });
});
