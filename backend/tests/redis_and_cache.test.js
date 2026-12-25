const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Student = require('../src/models/Student');
const Hostel = require('../src/models/Hostel');
const HostelPolicyVersion = require('../src/models/HostelPolicyVersion');
const HostelPolicyAcceptance = require('../src/models/HostelPolicyAcceptance');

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
      return Promise.resolve(typeof result === 'function' ? result() : result);
    },
    then(onFulfilled, onRejected) {
      return q.exec().then(onFulfilled, onRejected);
    },
  };
  return q;
}

describe('Redis, Queueing & Cache Coalescing (Failing-First TDD)', () => {
  test('redis.js (getRedisOptions): defaults tls.rejectUnauthorized to true when REDIS_TLS=true and REDIS_TLS_REJECT_UNAUTHORIZED is unset', () => {
    const restoreEnv = saveEnv(['REDIS_TLS', 'REDIS_TLS_REJECT_UNAUTHORIZED', 'REDIS_URL']);
    try {
      process.env.REDIS_TLS = 'true';
      delete process.env.REDIS_TLS_REJECT_UNAUTHORIZED;
      delete process.env.REDIS_URL;

      const { getRedisOptions } = require('../src/config/redis');
      const { baseOptions } = getRedisOptions();

      assert.ok(baseOptions.tls, 'TLS options must be present when REDIS_TLS=true');
      assert.equal(
        baseOptions.tls.rejectUnauthorized,
        true,
        `tls.rejectUnauthorized MUST default to true, got ${baseOptions.tls.rejectUnauthorized}`
      );
    } finally {
      restoreEnv();
    }
  });

  test('queueManager.js (addEmailJob): preserves deterministic options.jobId without appending -${Date.now()} when dedupe !== false', async () => {
    const qmPath = require.resolve('../src/queues/queueManager');
    const bullmqPath = require.resolve('bullmq');
    const redisPath = require.resolve('../src/config/redis');

    const cachedQm = require.cache[qmPath];
    const cachedBullmq = require.cache[bullmqPath];
    const cachedRedis = require.cache[redisPath];

    const addedJobs = [];

    class MockQueue {
      constructor(name, opts) {
        this.name = name;
        this.opts = opts;
      }
      on() {}
      async add(jobType, payload, opts) {
        addedJobs.push({ jobType, payload, opts });
        return { id: opts.jobId };
      }
      async close() {}
    }

    try {
      require.cache[bullmqPath] = {
        id: bullmqPath,
        filename: bullmqPath,
        loaded: true,
        exports: { Queue: MockQueue },
      };
      require.cache[redisPath] = {
        id: redisPath,
        filename: redisPath,
        loaded: true,
        exports: {
          getRedisClient: () => ({ on() {}, status: 'ready' }),
          getRedisStatus: () => ({ status: 'READY', configured: true, ready: true, degraded: false }),
          createIsolatedRedisConnection: () => null,
        },
      };

      delete require.cache[qmPath];
      const { addEmailJob } = require('../src/queues/queueManager');

      const expectedJobId = 'fee-reminder:fee1:2026-12-22';
      const result = await addEmailJob(
        'FEE_REMINDER',
        { feeId: 'fee1' },
        { jobId: expectedJobId }
      );

      assert.equal(addedJobs.length, 1);
      assert.equal(
        addedJobs[0].opts.jobId,
        expectedJobId,
        `Queue jobId MUST preserve exact deterministic ID '${expectedJobId}', got '${addedJobs[0].opts.jobId}'`
      );
      assert.equal(result.jobId, expectedJobId);
    } finally {
      delete require.cache[qmPath];
      delete require.cache[bullmqPath];
      delete require.cache[redisPath];
      if (cachedBullmq) require.cache[bullmqPath] = cachedBullmq;
      if (cachedRedis) require.cache[redisPath] = cachedRedis;
      if (cachedQm) require.cache[qmPath] = cachedQm;
    }
  });

  test('cache.service.js (getOrSet): coalesces 10 concurrent identical cache misses onto 1 loader() invocation', async () => {
    const cacheService = require('../src/services/cache.service');
    cacheService.clearAllLocalCache();

    let calls = 0;
    const loader = async () => {
      calls++;
      await new Promise((resolve) => setTimeout(resolve, 25));
      return { policyVersion: 42, ok: true };
    };

    try {
      const results = await Promise.all(
        Array.from({ length: 10 }, () => cacheService.getOrSet('singleflight:probe:key1', 60, loader))
      );

      assert.equal(
        calls,
        1,
        `10 concurrent identical getOrSet misses MUST coalesce to 1 loader() call, got ${calls}`
      );
      for (const r of results) {
        assert.deepEqual(r, { policyVersion: 42, ok: true });
      }
    } finally {
      cacheService.clearAllLocalCache();
    }
  });

  test('policyGate.middleware.js (verifyPolicyGate): does not bypass freshly published policies due to stale 60s L1 cache across instances', async () => {
    const restorers = [];
    const cacheService = require('../src/services/cache.service');
    cacheService.clearAllLocalCache();

    const orgId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    const studentId = new mongoose.Types.ObjectId();
    const docId = new mongoose.Types.ObjectId();
    const versionId = new mongoose.Types.ObjectId();

    const dbState = {
      publishedVersions: [],
      acceptances: [],
    };

    try {
      restorers.push(
        stubMethod(Student, 'findOne', () =>
          createChainableQuery({
            _id: studentId,
            userId,
            organizationId: orgId,
            hostelId: null,
            hostel: null,
          })
        )
      );
      restorers.push(stubMethod(Hostel, 'findOne', () => createChainableQuery(null)));
      restorers.push(
        stubMethod(HostelPolicyVersion, 'find', () =>
          createChainableQuery(() => dbState.publishedVersions)
        )
      );
      restorers.push(
        stubMethod(HostelPolicyVersion, 'findOne', () =>
          createChainableQuery(() => dbState.publishedVersions[0] || null)
        )
      );
      restorers.push(
        stubMethod(HostelPolicyVersion, 'countDocuments', async () => dbState.publishedVersions.length)
      );
      restorers.push(
        stubMethod(HostelPolicyAcceptance, 'find', () =>
          createChainableQuery(() => dbState.acceptances)
        )
      );

      const { verifyPolicyGate } = require('../src/middleware/policyGate.middleware');

      const studentUser = {
        _id: userId,
        role: 'student',
        isActive: true,
        activeOrganizationId: orgId,
      };

      // Step 1: First request when 0 policies are published (populates any L1 cache on Instance A)
      let next1Called = false;
      const req1 = {
        originalUrl: '/api/students/profile',
        headers: {},
        user: studentUser,
      };
      const res1 = createMockRes();
      await verifyPolicyGate(req1, res1, () => {
        next1Called = true;
      });
      assert.equal(next1Called, true, 'Unconfigured hostel initially passes gate');

      // Step 2: Simulate another instance publishing a mandatory policy directly in DB
      // (without clearing this instance's in-process L1 cache!)
      dbState.publishedVersions = [
        {
          _id: versionId,
          documentId: docId,
          organizationId: orgId,
          hostelId: null,
          category: 'TERMS_AND_CONDITIONS',
          versionNumber: 1,
          versionLabel: 'v1.0',
          title: 'Terms & Conditions',
          effectiveDate: new Date(),
          contentHash: 'sha256_v1_fresh_hash',
          status: 'PUBLISHED',
          sourceType: 'MANUAL_TEXT',
          publishedAt: new Date(),
          isImmutable: true,
        },
      ];

      // Step 3: Next student request on this instance MUST detect the freshly published policy (403)
      let next2Called = false;
      const req2 = {
        originalUrl: '/api/students/profile',
        headers: {},
        user: studentUser,
      };
      const res2 = createMockRes();
      await verifyPolicyGate(req2, res2, () => {
        next2Called = true;
      });

      assert.equal(
        next2Called,
        false,
        'verifyPolicyGate MUST NOT bypass newly published policy via stale 60s L1 cache'
      );
      assert.equal(
        res2.statusCode,
        403,
        `Expected 403 POLICY_ACCEPTANCE_REQUIRED after fresh policy publication, got ${res2.statusCode}`
      );
      assert.equal(res2.body?.code, 'POLICY_ACCEPTANCE_REQUIRED');
    } finally {
      while (restorers.length) restorers.pop()();
      cacheService.clearAllLocalCache();
    }
  });

  test('distributedScheduler.js: waits for Redis ready instead of dropping repeatable schedules on boot', async () => {
    const EventEmitter = require('events');
    const redisPath = require.resolve('../src/config/redis');
    const qmPath = require.resolve('../src/queues/queueManager');
    const schedPath = require.resolve('../src/schedulers/distributedScheduler');
    const cachedRedis = require.cache[redisPath];
    const cachedQm = require.cache[qmPath];
    const cachedSched = require.cache[schedPath];

    const upserted = [];
    const fakeClient = new EventEmitter();
    fakeClient.status = 'connecting';
    let waitCalled = false;

    try {
      require.cache[redisPath] = {
        id: redisPath,
        filename: redisPath,
        loaded: true,
        exports: {
          getRedisClient: () => fakeClient,
          getRedisStatus: () => ({
            status: fakeClient.status === 'ready' ? 'READY' : 'CONNECTING',
            configured: true,
            ready: fakeClient.status === 'ready',
            degraded: false,
          }),
          waitForRedisReady: async () => {
            waitCalled = true;
            await new Promise((resolve) => setTimeout(resolve, 15));
            fakeClient.status = 'ready';
            return true;
          },
        },
      };
      require.cache[qmPath] = {
        id: qmPath,
        filename: qmPath,
        loaded: true,
        exports: {
          QUEUES: { SCHEDULED: 'scheduled-queue' },
          initQueues: () => ({
            scheduledQueue: {
              getJobSchedulers: async () => [],
              upsertJobScheduler: async (jobId, pattern, opts) => {
                upserted.push({ jobId, pattern, name: opts.name });
              },
            },
          }),
        },
      };

      delete require.cache[schedPath];
      const { initDistributedScheduler, SCHEDULED_TASKS } = require('../src/schedulers/distributedScheduler');

      const res = await initDistributedScheduler();
      assert.equal(waitCalled, true, 'must wait for Redis client to reach ready');
      assert.equal(res.initialized, true);
      assert.equal(upserted.length, SCHEDULED_TASKS.length);
    } finally {
      delete require.cache[schedPath];
      delete require.cache[qmPath];
      delete require.cache[redisPath];
      if (cachedRedis) require.cache[redisPath] = cachedRedis;
      if (cachedQm) require.cache[qmPath] = cachedQm;
      if (cachedSched) require.cache[schedPath] = cachedSched;
    }
  });

  test('distributedScheduler.js: attaches one-shot ready listener when waitForRedisReady times out', async () => {
    const EventEmitter = require('events');
    const redisPath = require.resolve('../src/config/redis');
    const qmPath = require.resolve('../src/queues/queueManager');
    const schedPath = require.resolve('../src/schedulers/distributedScheduler');
    const cachedRedis = require.cache[redisPath];
    const cachedQm = require.cache[qmPath];
    const cachedSched = require.cache[schedPath];

    const upserted = [];
    const fakeClient = new EventEmitter();
    fakeClient.status = 'connecting';

    try {
      require.cache[redisPath] = {
        id: redisPath,
        filename: redisPath,
        loaded: true,
        exports: {
          getRedisClient: () => fakeClient,
          getRedisStatus: () => ({
            status: fakeClient.status === 'ready' ? 'READY' : 'CONNECTING',
            configured: true,
            ready: fakeClient.status === 'ready',
            degraded: false,
          }),
          waitForRedisReady: async () => fakeClient.status === 'ready',
        },
      };
      require.cache[qmPath] = {
        id: qmPath,
        filename: qmPath,
        loaded: true,
        exports: {
          QUEUES: { SCHEDULED: 'scheduled-queue' },
          initQueues: () => ({
            scheduledQueue: {
              getJobSchedulers: async () => [],
              upsertJobScheduler: async (jobId, pattern, opts) => {
                upserted.push({ jobId, pattern, name: opts.name });
              },
            },
          }),
        },
      };

      delete require.cache[schedPath];
      const { initDistributedScheduler, SCHEDULED_TASKS } = require('../src/schedulers/distributedScheduler');

      const first = await initDistributedScheduler();
      assert.equal(first.initialized, false);
      assert.equal(first.degraded, true);
      assert.equal(upserted.length, 0);
      assert.equal(fakeClient.listenerCount('ready'), 1, 'must attach exactly one ready listener');

      // Second call while still connecting must not duplicate listener
      await initDistributedScheduler();
      assert.equal(fakeClient.listenerCount('ready'), 1, 'must not duplicate ready listener');

      // Simulate delayed Redis connection
      fakeClient.status = 'ready';
      fakeClient.emit('ready');
      await new Promise((resolve) => setTimeout(resolve, 25));

      assert.equal(upserted.length, SCHEDULED_TASKS.length, 'must auto-register jobs once Redis emits ready');
    } finally {
      delete require.cache[schedPath];
      delete require.cache[qmPath];
      delete require.cache[redisPath];
      if (cachedRedis) require.cache[redisPath] = cachedRedis;
      if (cachedQm) require.cache[qmPath] = cachedQm;
      if (cachedSched) require.cache[schedPath] = cachedSched;
    }
  });
});
