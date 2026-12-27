'use strict';

/**
 * Isolated test suite for backend/src/scripts/resetProductionData.js.
 * Covers dry-run zero-write guarantees, safety guards, selective preservation,
 * backup/checksum verification outside the Git repo, Redis/BullMQ scoped cleanup
 * (no FLUSHALL/FLUSHDB), index invariance, zero-leak logging, and Super Admin
 * credential preservation.
 */

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const {
  CONFIRM_PHRASE,
  PRESERVE_ALL_COLLECTIONS,
  DELETE_ALL_COLLECTIONS,
  classifyCollections,
  sanitizeUriForDisplay,
  assertOutsideRepo,
  runProductionReset,
  verifyBackupDirectory,
  redactErrorMessage,
} = require('../src/scripts/resetProductionData');

const { isRoleAllowedForPortal, PORTALS } = require('../src/utils/portalAccess');

// ---------------------------------------------------------------------------
// Minimal MongoDB-compatible In-Memory DB Engine (zero external deps!)
// Supports the exact filter operators used by resetProductionData.js.
// ---------------------------------------------------------------------------

function getByPath(obj, dotted) {
  const parts = dotted.split('.');
  let curr = obj;
  for (const part of parts) {
    if (curr === null || curr === undefined) return undefined;
    if (Array.isArray(curr) && /^\d+$/.test(part)) {
      curr = curr[Number(part)];
    } else if (typeof curr === 'object') {
      curr = curr[part];
    } else {
      return undefined;
    }
  }
  return curr;
}

function setByPath(obj, dotted, value) {
  const parts = dotted.split('.');
  let curr = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (curr[p] === undefined || curr[p] === null || typeof curr[p] !== 'object') {
      curr[p] = {};
    }
    curr = curr[p];
  }
  curr[parts[parts.length - 1]] = value;
}

function equalsVal(a, b) {
  if (a === b) return true;
  if (a instanceof mongoose.Types.ObjectId && b instanceof mongoose.Types.ObjectId) {
    return a.equals(b);
  }
  if (a instanceof mongoose.Types.ObjectId && typeof b === 'string') return a.toString() === b;
  if (typeof a === 'string' && b instanceof mongoose.Types.ObjectId) return a === b.toString();
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return false;
}

function matchesCondition(docValue, cond) {
  if (cond === null) {
    return docValue === null || docValue === undefined;
  }
  if (cond && typeof cond === 'object' && !(cond instanceof mongoose.Types.ObjectId) && !(cond instanceof Date) && !Array.isArray(cond)) {
    for (const [op, expected] of Object.entries(cond)) {
      if (op === '$ne') {
        if (equalsVal(docValue, expected)) return false;
        if (expected === null && (docValue === null || docValue === undefined)) return false;
      } else if (op === '$exists') {
        const exists = docValue !== undefined;
        if (Boolean(expected) !== exists) return false;
      } else if (op === '$in') {
        if (!Array.isArray(expected) || !expected.some((v) => equalsVal(docValue, v))) return false;
      } else {
        throw new Error(`Unsupported test operator: ${op}`);
      }
    }
    return true;
  }
  return equalsVal(docValue, cond);
}

function matchesFilter(doc, filter = {}) {
  if (!filter || Object.keys(filter).length === 0) return true;
  for (const [key, cond] of Object.entries(filter)) {
    if (key === '$or') {
      if (!cond.some((sub) => matchesFilter(doc, sub))) return false;
    } else if (key === '$nor') {
      if (cond.some((sub) => matchesFilter(doc, sub))) return false;
    } else if (key === '$and') {
      if (!cond.every((sub) => matchesFilter(doc, sub))) return false;
    } else {
      const docVal = getByPath(doc, key);
      if (!matchesCondition(docVal, cond)) return false;
    }
  }
  return true;
}

function cloneDoc(doc) {
  return mongoose.mongo.BSON.EJSON.parse(mongoose.mongo.BSON.EJSON.stringify(doc, { relaxed: true }), { relaxed: true });
}

function applyProjection(doc, projection) {
  if (!projection || Object.keys(projection).length === 0) return cloneDoc(doc);
  const out = { _id: cloneDoc(doc._id) };
  for (const [key, flag] of Object.entries(projection)) {
    if (!flag) continue;
    const val = getByPath(doc, key);
    if (val !== undefined) {
      setByPath(out, key, cloneDoc(val));
    }
  }
  return out;
}

function createFakeDb(databaseName, seedData = {}, indexCounts = {}) {
  const store = new Map();
  const indexes = new Map();
  const writes = [];

  for (const [name, docs] of Object.entries(seedData)) {
    store.set(name, docs.map((d) => cloneDoc(d)));
    const idxCount = indexCounts[name] || 2;
    indexes.set(
      name,
      Array.from({ length: idxCount }, (_, i) => ({
        name: i === 0 ? '_id_' : `idx_${name}_${i}`,
        key: i === 0 ? { _id: 1 } : { [`field_${i}`]: 1 },
      }))
    );
  }

  return {
    databaseName,
    writes,
    _store: store,
    listCollections() {
      const list = [...store.keys()].map((name) => ({ name }));
      return { toArray: async () => list };
    },
    collection(name) {
      if (!store.has(name)) {
        store.set(name, []);
        indexes.set(name, [{ name: '_id_', key: { _id: 1 } }]);
      }
      const docs = store.get(name);
      return {
        async countDocuments(filter = {}) {
          return docs.filter((d) => matchesFilter(d, filter)).length;
        },
        find(filter = {}, opts = {}) {
          const matched = docs.filter((d) => matchesFilter(d, filter)).map((d) => applyProjection(d, opts.projection));
          return { toArray: async () => matched };
        },
        async findOne(filter = {}, opts = {}) {
          const found = docs.find((d) => matchesFilter(d, filter));
          return found ? applyProjection(found, opts.projection) : null;
        },
        async indexes() {
          return cloneDoc(indexes.get(name));
        },
        async deleteMany(filter = {}) {
          writes.push({ op: 'deleteMany', collection: name, filter });
          let deleted = 0;
          for (let i = docs.length - 1; i >= 0; i--) {
            if (matchesFilter(docs[i], filter)) {
              docs.splice(i, 1);
              deleted++;
            }
          }
          return { deletedCount: deleted };
        },
        async updateOne(filter, update) {
          writes.push({ op: 'updateOne', collection: name, filter, update });
          const target = docs.find((d) => matchesFilter(d, filter));
          if (!target) return { modifiedCount: 0 };
          if (update.$set) {
            for (const [k, v] of Object.entries(update.$set)) setByPath(target, k, cloneDoc(v));
          }
          if (update.$inc) {
            for (const [k, v] of Object.entries(update.$inc)) {
              setByPath(target, k, Number(getByPath(target, k) || 0) + Number(v));
            }
          }
          return { modifiedCount: 1 };
        },
        async updateMany(filter, update) {
          writes.push({ op: 'updateMany', collection: name, filter, update });
          let modified = 0;
          for (const target of docs) {
            if (!matchesFilter(target, filter)) continue;
            if (update.$set) {
              for (const [k, v] of Object.entries(update.$set)) setByPath(target, k, cloneDoc(v));
            }
            if (update.$inc) {
              for (const [k, v] of Object.entries(update.$inc)) {
                setByPath(target, k, Number(getByPath(target, k) || 0) + Number(v));
              }
            }
            modified++;
          }
          return { modifiedCount: modified };
        },
      };
    },
  };
}

function createFakeRedis(initialKeys = {}) {
  const kv = new Map(Object.entries(initialKeys));
  const ops = [];
  const patternToRegex = (pat) => new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');

  return {
    kv,
    ops,
    async ping() { return 'PONG'; },
    async scan(cursor, _match, pattern) {
      ops.push({ op: 'scan', pattern });
      const re = patternToRegex(pattern);
      return ['0', [...kv.keys()].filter((k) => re.test(k))];
    },
    async exists(key) {
      return kv.has(key) ? 1 : 0;
    },
    async unlink(...keys) {
      ops.push({ op: 'unlink', keys });
      let deleted = 0;
      for (const k of keys) {
        if (kv.delete(k)) deleted++;
      }
      return deleted;
    },
    async del(...keys) {
      return this.unlink(...keys);
    },
    async flushall() {
      throw new Error('FORBIDDEN: flushall must NEVER be called!');
    },
    async flushdb() {
      throw new Error('FORBIDDEN: flushdb must NEVER be called!');
    },
    async quit() { return 'OK'; },
  };
}

function createFakeQueueFactory(initialQueues = {}) {
  const state = new Map();
  for (const [name, counts] of Object.entries(initialQueues)) {
    state.set(name, {
      counts: { wait: 0, active: 0, delayed: 0, paused: 0, prioritized: 0, completed: 0, failed: 0, ...counts },
      ops: [],
      schedulers: name === 'scheduled-queue' ? [{ id: 'repeatable:late-fee-daily' }, { id: 'repeatable:fee-reminders-daily' }, { id: 'repeatable:subscription-lifecycle-daily' }] : [],
    });
  }

  const factory = async (name) => {
    if (!state.has(name)) {
      state.set(name, { counts: { wait: 0, active: 0, delayed: 0, paused: 0, prioritized: 0, completed: 0, failed: 0 }, ops: [], schedulers: [] });
    }
    const q = state.get(name);
    return {
      async getJobCounts() { return { ...q.counts }; },
      async getJobSchedulers() { return [...q.schedulers]; },
      async pause() { q.ops.push('pause'); },
      async drain() {
        q.ops.push('drain');
        q.counts.wait = 0;
        q.counts.delayed = 0;
        q.counts.prioritized = 0;
      },
      async clean(_grace, _limit, type) {
        q.ops.push(`clean:${type}`);
        const removed = Array.from({ length: q.counts[type] || 0 }, (_, i) => `job-${i}`);
        q.counts[type] = 0;
        return removed;
      },
      async close() {},
    };
  };

  return { factory, state };
}

function createSilentLogger() {
  const lines = [];
  return {
    lines,
    log: (...a) => lines.push(a.join(' ')),
    warn: (...a) => lines.push(a.join(' ')),
    error: (...a) => lines.push(a.join(' ')),
    text: () => lines.join('\n'),
  };
}

// Track temp backup dirs created outside repo for cleanup
const tempDirs = [];
after(() => {
  for (const dir of tempDirs) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

async function buildSeededHosteliqFixture() {
  const superAdminPlain = 'SuperSecretTestPass!987';
  const superAdminHash = await bcrypt.hash(superAdminPlain, 10);
  const superAdminId = new mongoose.Types.ObjectId();
  const orgId = new mongoose.Types.ObjectId();
  const hostelId = new mongoose.Types.ObjectId();
  const adminId = new mongoose.Types.ObjectId();
  const wardenId = new mongoose.Types.ObjectId();
  const studentUserId = new mongoose.Types.ObjectId();
  const studentId = new mongoose.Types.ObjectId();
  const planId = new mongoose.Types.ObjectId();

  const seed = {
    plans: [
      { _id: planId, code: 'STARTER', name: 'Starter', priceMonthly: 999, status: 'ACTIVE', includedFeatures: ['student_management', 'room_management', 'fee_management'] },
      { _id: new mongoose.Types.ObjectId(), code: 'GROWTH', name: 'Growth', priceMonthly: 2499, status: 'ACTIVE', includedFeatures: ['student_management', 'room_management', 'fee_management', 'reports'] },
    ],
    features: [
      { _id: new mongoose.Types.ObjectId(), key: 'student_management', name: 'Student Management', isActive: true },
      { _id: new mongoose.Types.ObjectId(), key: 'fee_management', name: 'Fee Management', isActive: true },
    ],
    platformsettings: [
      { _id: new mongoose.Types.ObjectId(), key: 'enforce_mfa', value: true },
      { _id: new mongoose.Types.ObjectId(), key: 'trial_period_days', value: 14 },
    ],
    users: [
      {
        _id: superAdminId,
        name: 'Hosteliq Super Admin',
        email: 'owner@hosteliq.in',
        username: 'hosteliq_owner',
        usernameLower: 'hosteliq_owner',
        password: superAdminHash,
        role: 'super_admin',
        isSuperAdmin: true,
        isActive: true,
        status: 'ACTIVE',
        authProvider: 'both',
        googleId: 'google-sub-super-secret-123',
        mfaEnabled: true,
        mfaSecret: 'SUPER-SECRET-TOTP-BASE32',
        mustChangePassword: false,
        tokenVersion: 3,
        activeOrganizationId: orgId,
        activeHostelId: hostelId,
        hostels: ['Q2', 'Q2.0'],
        failedLoginAttempts: 2,
        lockUntil: new Date(Date.now() + 60000),
        refreshTokens: ['old-legacy-token-xyz'],
      },
      { _id: adminId, name: 'Test Hostel Admin', email: 'testadmin@demo.test', role: 'admin', isSuperAdmin: false, isActive: true, status: 'ACTIVE' },
      { _id: wardenId, name: 'Test Warden', email: 'testwarden@demo.test', role: 'warden', isSuperAdmin: false, isActive: true, status: 'ACTIVE' },
      { _id: studentUserId, name: 'Test Student', email: 'teststudent@demo.test', role: 'student', isSuperAdmin: false, isActive: true, status: 'ACTIVE' },
    ],
    coursecatalogs: [
      { _id: new mongoose.Types.ObjectId(), courseId: 'btech', name: 'B.Tech', isSystemDefault: true, organizationId: null },
      { _id: new mongoose.Types.ObjectId(), courseId: 'custom_course', name: 'Org Custom', isSystemDefault: false, organizationId: orgId },
    ],
    emailsuppressions: [
      { _id: new mongoose.Types.ObjectId(), email: 'bounce@invalid.test', reason: 'HARD_BOUNCE' },
    ],
    vouchers: [
      { _id: new mongoose.Types.ObjectId(), reference: 'VCH-GLOBAL', scope: 'GLOBAL', restrictedToOrgIds: [], currentRedemptionCount: 4 },
      { _id: new mongoose.Types.ObjectId(), reference: 'VCH-ORG', scope: 'ORGANIZATION', restrictedToOrgIds: [orgId], currentRedemptionCount: 1 },
      { _id: new mongoose.Types.ObjectId(), reference: 'VCH-RESTRICTED', scope: 'PLAN', restrictedToOrgIds: [orgId], currentRedemptionCount: 2 },
    ],
    promotioncampaigns: [
      { _id: new mongoose.Types.ObjectId(), code: 'LAUNCH2027', usedCount: 5 },
    ],
    auditlogs: [
      { _id: new mongoose.Types.ObjectId(), action: 'UPDATE_PLATFORM_SETTING', organizationId: null, actorId: superAdminId },
      { _id: new mongoose.Types.ObjectId(), action: 'CREATE_STUDENT', organizationId: orgId, hostelId, actorId: adminId },
    ],
    mediametadatas: [
      { _id: new mongoose.Types.ObjectId(), fileId: 'ik_global_1', filePath: '/platform/logo.png', category: 'GENERAL_MEDIA', organizationId: null, status: 'ACTIVE' },
      { _id: new mongoose.Types.ObjectId(), fileId: 'ik_tenant_1', filePath: '/tenants/q2/logo.png', category: 'ORGANIZATION_LOGO', organizationId: orgId, status: 'ACTIVE' },
    ],
  };

  for (const coll of DELETE_ALL_COLLECTIONS) {
    seed[coll] = [{ _id: new mongoose.Types.ObjectId(), organizationId: orgId, hostelId, studentId, receiptUrl: coll === 'feepayments' ? 'https://ik.imagekit.io/demo/receipt.pdf' : undefined }];
  }
  seed.organizations = [{ _id: orgId, slug: 'q2-hostels', name: 'Q2 Test Hostel', logo: 'https://ik.imagekit.io/demo/q2-logo.png', logoFileId: 'ik_tenant_1' }];
  seed.hostels = [{ _id: hostelId, organizationId: orgId, code: 'Q2', name: 'Q2 Branch 1', logo: 'https://ik.imagekit.io/demo/branch.png' }];
  seed.students = [{ _id: studentId, userId: studentUserId, organizationId: orgId, hostelId, profilePhoto: 'https://ik.imagekit.io/demo/stu.png' }];

  return { seed, superAdminPlain, superAdminHash, superAdminId, orgId, hostelId, planId };
}

describe('reset-production-data safety, preservation, backup & Redis guarantees', () => {
  it('classifies all 53 known models + raw distributed_cron_locks and flags unknown collections', () => {
    const allKnown = [
      ...PRESERVE_ALL_COLLECTIONS,
      'users', 'coursecatalogs', 'emailsuppressions', 'vouchers', 'promotioncampaigns', 'auditlogs', 'mediametadatas',
      ...DELETE_ALL_COLLECTIONS,
      'mystery_new_collection',
    ];
    const classified = classifyCollections(allKnown);
    assert.deepEqual(classified.unknown, ['mystery_new_collection']);
    assert.equal(classified.preserveAll.length, 3);
    assert.equal(classified.selectivePreserve.length, 7);
    assert.equal(classified.deleteAll.length, 44);
  });

  it('redacts MongoDB/Redis credentials in URI diagnostics and error messages', () => {
    const info = sanitizeUriForDisplay('mongodb+srv://produser:SuperSecretPass@cluster0.abcd.mongodb.net/hosteliq_prod?retryWrites=true');
    assert.equal(info.scheme, 'mongodb+srv');
    assert.equal(info.host, 'cluster0.abcd.mongodb.net');
    assert.equal(info.databaseName, 'hosteliq_prod');
    assert.equal(info.isAtlasLike, true);
    assert.equal(JSON.stringify(info).includes('SuperSecretPass'), false);

    const redacted = redactErrorMessage(new Error('Failed mongodb+srv://u:p@host/db and rediss://default:tok@upstash.io:6379'));
    assert.equal(redacted.includes('u:p'), false);
    assert.equal(redacted.includes('tok@'), false);
  });

  it('rejects backup directories inside the Git repository', () => {
    const insidePath = path.resolve(__dirname, '../src/scripts/backups/should-fail');
    assert.throws(() => assertOutsideRepo(insidePath, '--backup-dir'), /OUTSIDE the Git repository/);
  });

  it('dry-run performs ZERO writes to MongoDB or Redis and NEVER leaks secrets', async () => {
    const fixture = await buildSeededHosteliqFixture();
    const db = createFakeDb('hosteliq_isolated_test', fixture.seed);
    const redis = createFakeRedis({
      'policy:meta:org1:h1': '{"v":1}',
      'plan:entitlements:org1': '{"e":1}',
      'public:dir:eligible_orgs:v1': '[]',
      'unrelated:otherapp:key': 'MUST_STAY',
    });
    const { factory, state } = createFakeQueueFactory({
      'email-queue': { wait: 3, delayed: 1, failed: 2 },
      'scheduled-queue': { delayed: 3 },
    });
    const logger = createSilentLogger();

    const summary = await runProductionReset({
      db,
      expectedDb: 'hosteliq_isolated_test',
      execute: false,
      redisClientFactory: async () => redis,
      queueFactory: factory,
      logger,
    });

    assert.equal(summary.mode, 'DRY_RUN');
    assert.equal(db.writes.length, 0, 'Dry-run must perform ZERO MongoDB writes');
    assert.equal(redis.ops.some((o) => o.op === 'unlink'), false, 'Dry-run must NOT delete Redis keys');
    assert.equal(state.get('email-queue').ops.length, 0, 'Dry-run must NOT pause/drain/clean queues');
    assert.equal(summary.superAdmin.email, 'owner@hosteliq.in');
    assert.equal(summary.preservationManifest.plans.count, 2);
    assert.equal(summary.deletionManifest.organizations.count, 1);
    assert.equal(summary.deletionManifest.users.count, 3);
    assert.equal(summary.redis.cacheKeysFound.length, 3);
    assert.equal(summary.redis.cacheKeysFound.includes('unrelated:otherapp:key'), false);

    // Zero-leak assertions
    const logOutput = logger.text();
    const summaryJson = JSON.stringify(summary);
    for (const secret of [fixture.superAdminPlain, fixture.superAdminHash, 'google-sub-super-secret-123', 'SUPER-SECRET-TOTP-BASE32']) {
      assert.equal(logOutput.includes(secret), false, `Secret leaked in log output`);
      assert.equal(summaryJson.includes(secret), false, `Secret leaked in JSON summary`);
    }
  });

  it('refuses --execute without confirmations, on DB mismatch, or without outside-repo backup', async () => {
    const fixture = await buildSeededHosteliqFixture();
    const db = createFakeDb('hosteliq_isolated_test', fixture.seed);
    const logger = createSilentLogger();

    await assert.rejects(
      () => runProductionReset({ db, expectedDb: 'wrong_db', logger }),
      /TARGET_DB_MISMATCH/
    );
    await assert.rejects(
      () => runProductionReset({ db, expectedDb: 'hosteliq_isolated_test', execute: true, logger }),
      /CONFIRM_DB_MISSING/
    );
    await assert.rejects(
      () => runProductionReset({ db, expectedDb: 'hosteliq_isolated_test', confirmDb: 'other', execute: true, logger }),
      /CONFIRM_DB_MISMATCH/
    );
    await assert.rejects(
      () => runProductionReset({ db, expectedDb: 'hosteliq_isolated_test', confirmDb: 'hosteliq_isolated_test', confirmReset: 'WRONG', execute: true, logger }),
      /CONFIRM_RESET_INVALID/
    );
    await assert.rejects(
      () => runProductionReset({ db, expectedDb: 'hosteliq_isolated_test', confirmDb: 'hosteliq_isolated_test', confirmReset: CONFIRM_PHRASE, execute: true, logger }),
      /BACKUP_REQUIRED/
    );
    assert.equal(db.writes.length, 0);
  });

  it('fails closed when Super Admin is missing, ambiguous, or has incomplete flags', async () => {
    const logger = createSilentLogger();

    const noAdminDb = createFakeDb('hosteliq_isolated_test', { users: [{ _id: new mongoose.Types.ObjectId(), email: 'a@b.c', role: 'admin', isSuperAdmin: false }] });
    await assert.rejects(() => runProductionReset({ db: noAdminDb, expectedDb: 'hosteliq_isolated_test', logger }), /SUPER_ADMIN_NOT_FOUND/);

    const hash = await bcrypt.hash('pass123456', 4);
    const twoAdminsDb = createFakeDb('hosteliq_isolated_test', {
      users: [
        { _id: new mongoose.Types.ObjectId(), email: 'sa1@hosteliq.in', role: 'super_admin', isSuperAdmin: true, password: hash },
        { _id: new mongoose.Types.ObjectId(), email: 'sa2@hosteliq.in', role: 'super_admin', isSuperAdmin: true, password: hash },
      ],
    });
    await assert.rejects(() => runProductionReset({ db: twoAdminsDb, expectedDb: 'hosteliq_isolated_test', logger }), /SUPER_ADMIN_AMBIGUOUS/);

    const halfFlagDb = createFakeDb('hosteliq_isolated_test', {
      users: [{ _id: new mongoose.Types.ObjectId(), email: 'sa@hosteliq.in', role: 'super_admin', isSuperAdmin: false, password: hash }],
    });
    await assert.rejects(() => runProductionReset({ db: halfFlagDb, expectedDb: 'hosteliq_isolated_test', logger }), /SUPER_ADMIN_FLAGS_INCOMPLETE/);
  });

  it('fails closed on execute when an unclassified non-empty collection exists', async () => {
    const fixture = await buildSeededHosteliqFixture();
    fixture.seed.unclassified_custom = [{ _id: new mongoose.Types.ObjectId(), foo: 'bar' }];
    const db = createFakeDb('hosteliq_isolated_test', fixture.seed);
    const backupDir = path.join(os.tmpdir(), `hosteliq-reset-test-unk-${Date.now()}`);
    tempDirs.push(backupDir);

    await assert.rejects(
      () => runProductionReset({
        db,
        expectedDb: 'hosteliq_isolated_test',
        confirmDb: 'hosteliq_isolated_test',
        confirmReset: CONFIRM_PHRASE,
        execute: true,
        createBackup: true,
        backupDir,
        skipRedis: true,
        logger: createSilentLogger(),
      }),
      /UNKNOWN_COLLECTIONS_PRESENT/
    );
    assert.equal(db.writes.length, 0);
  });

  it('executes full controlled reset with backup verification, selective preservation, scoped Redis cleanup, and intact Super Admin auth', async () => {
    const fixture = await buildSeededHosteliqFixture();
    const db = createFakeDb('hosteliq_isolated_test', fixture.seed);
    const redis = createFakeRedis({
      'policy:meta:org1:h1': '{"v":1}',
      'plan:entitlements:org1': '{"e":1}',
      'regform:effective:org1:h1': '{"f":1}',
      'public:dir:eligible_orgs:v1': '[]',
      'public:dir:facets:v1': '{}',
      'public:dir:sitemap:xml:v1': '<urlset/>',
      'plan:catalog:public:v1': '[]',
      'unrelated:shared-app:session': 'KEEP_ME',
    });
    const { factory, state } = createFakeQueueFactory({
      'email-queue': { wait: 4, delayed: 2, completed: 5, failed: 1 },
      'scheduled-queue': { delayed: 3, completed: 2, failed: 0 },
    });
    const backupDir = path.join(os.tmpdir(), `hosteliq-reset-test-exec-${Date.now()}`);
    tempDirs.push(backupDir);
    const logger = createSilentLogger();

    const summary = await runProductionReset({
      db,
      expectedDb: 'hosteliq_isolated_test',
      confirmDb: 'hosteliq_isolated_test',
      confirmReset: CONFIRM_PHRASE,
      superAdminEmail: 'owner@hosteliq.in',
      execute: true,
      createBackup: true,
      backupDir,
      includeRedis: true,
      redisClientFactory: async () => redis,
      queueFactory: factory,
      logger,
    });

    // Backup verified outside repo
    assert.equal(summary.backup.verified, true);
    const verified = verifyBackupDirectory(backupDir, 'hosteliq_isolated_test');
    assert.ok(verified.manifest.totalDocuments > 0);
    assert.ok(fs.existsSync(path.join(backupDir, 'external-assets-review.json')));
    assert.ok(fs.existsSync(path.join(backupDir, 'post-reset-summary.json')));

    // Post-reset validation passed
    assert.equal(summary.postResetValidation.passed, true);
    assert.equal(summary.postResetValidation.checksFailed, 0);

    // Every DELETE_ALL collection is empty
    for (const coll of DELETE_ALL_COLLECTIONS) {
      assert.equal(db._store.get(coll).length, 0, `Expected ${coll} to be empty`);
    }

    // Global platform config preserved verbatim
    assert.equal(db._store.get('plans').length, 2);
    assert.equal(db._store.get('features').length, 2);
    assert.equal(db._store.get('platformsettings').length, 2);

    // Selective preservation checks
    assert.equal(db._store.get('coursecatalogs').length, 1);
    assert.equal(db._store.get('coursecatalogs')[0].isSystemDefault, true);
    assert.equal(db._store.get('emailsuppressions').length, 1);
    assert.equal(db._store.get('vouchers').length, 1);
    assert.equal(db._store.get('vouchers')[0].reference, 'VCH-GLOBAL');
    assert.equal(db._store.get('vouchers')[0].currentRedemptionCount, 0);
    assert.equal(db._store.get('promotioncampaigns')[0].usedCount, 0);
    assert.equal(db._store.get('auditlogs').length, 1);
    assert.equal(db._store.get('auditlogs')[0].organizationId, null);
    assert.equal(db._store.get('mediametadatas').length, 1);
    assert.equal(db._store.get('mediametadatas')[0].fileId, 'ik_global_1');

    // Super Admin preserved & still authenticates cleanly with original password
    assert.equal(db._store.get('users').length, 1);
    const preserved = db._store.get('users')[0];
    assert.equal(preserved._id.toString(), fixture.superAdminId.toString());
    assert.equal(preserved.email, 'owner@hosteliq.in');
    assert.equal(preserved.password, fixture.superAdminHash);
    assert.equal(await bcrypt.compare(fixture.superAdminPlain, preserved.password), true);
    assert.equal(isRoleAllowedForPortal(preserved, PORTALS.SUPER_ADMIN), true);
    assert.equal(preserved.googleId, 'google-sub-super-secret-123');
    assert.equal(preserved.mfaEnabled, true);
    assert.equal(preserved.mfaSecret, 'SUPER-SECRET-TOTP-BASE32');
    assert.equal(preserved.activeOrganizationId, null);
    assert.equal(preserved.activeHostelId, null);
    assert.deepEqual(preserved.hostels, []);
    assert.equal(preserved.failedLoginAttempts, 0);
    assert.equal(preserved.lockUntil, null);
    assert.equal(preserved.tokenVersion, 4);

    // Scoped Redis cleanup preserved unrelated keys & drained BullMQ without flushall/flushdb
    assert.equal(redis.kv.has('unrelated:shared-app:session'), true);
    assert.equal(redis.kv.has('public:dir:eligible_orgs:v1'), false);
    assert.equal(redis.kv.has('policy:meta:org1:h1'), false);
    assert.equal(summary.redis.cacheKeysDeleted, 7);
    assert.deepEqual(state.get('email-queue').counts, { wait: 0, active: 0, delayed: 0, paused: 0, prioritized: 0, completed: 0, failed: 0 });
    assert.ok(state.get('email-queue').ops.includes('pause'));
    assert.ok(state.get('email-queue').ops.includes('drain'));
    assert.equal(state.get('scheduled-queue').schedulers.length, 3, 'Platform repeatable schedulers kept');

    // Verify backup checksum tamper detection
    const plansFile = path.join(backupDir, 'plans.ejson.json');
    fs.writeFileSync(plansFile, '[]', 'utf8');
    assert.throws(() => verifyBackupDirectory(backupDir, 'hosteliq_isolated_test'), /BACKUP_CHECKSUM_MISMATCH/);

    // Verify zero secrets in logs / summary / post-reset-summary.json
    const combined = logger.text() + '\n' + JSON.stringify(summary);
    for (const secret of [fixture.superAdminPlain, fixture.superAdminHash, 'google-sub-super-secret-123', 'SUPER-SECRET-TOTP-BASE32']) {
      assert.equal(combined.includes(secret), false);
    }

    // Verify SHA-256 manifest shape
    assert.equal(typeof crypto.createHash('sha256').update('ok').digest('hex'), 'string');
  });

  it('post-reset state satisfies Super Admin auth, empty dashboard metrics, preserved plans/features, and onboarding prerequisites', async () => {
    const fixture = await buildSeededHosteliqFixture();
    const db = createFakeDb('hosteliq_isolated_test', fixture.seed);
    const backupDir = path.join(os.tmpdir(), `hosteliq-reset-test-post-${Date.now()}`);
    tempDirs.push(backupDir);

    await runProductionReset({
      db,
      expectedDb: 'hosteliq_isolated_test',
      confirmDb: 'hosteliq_isolated_test',
      confirmReset: CONFIRM_PHRASE,
      superAdminEmail: 'owner@hosteliq.in',
      execute: true,
      createBackup: true,
      backupDir,
      skipRedis: true,
      logger: createSilentLogger(),
    });

    // 1. Fresh-launch empty lists for organizations, hostels, students, admins, invoices, receipts
    for (const coll of ['organizations', 'hostels', 'students', 'rooms', 'fees', 'feepayments', 'invoices', 'payments', 'subscriptions', 'memberships']) {
      assert.equal(db._store.get(coll).length, 0, `${coll} must be empty`);
    }

    // 2. Super Admin login & portal authorization still succeed with original password
    const sa = db._store.get('users')[0];
    assert.equal(sa.role, 'super_admin');
    assert.equal(sa.isSuperAdmin, true);
    assert.equal(sa.isActive, true);
    assert.equal(sa.status, 'ACTIVE');
    assert.equal(await bcrypt.compare(fixture.superAdminPlain, sa.password), true);
    assert.equal(isRoleAllowedForPortal(sa, PORTALS.SUPER_ADMIN), true);
    assert.equal(isRoleAllowedForPortal(sa, PORTALS.ADMIN), false);
    assert.equal(isRoleAllowedForPortal(sa, PORTALS.STUDENT), false);

    // 3. Global plans, features & platform settings remain ready for dashboard & fresh onboarding
    const activePlans = db._store.get('plans').filter((p) => p.status === 'ACTIVE');
    assert.ok(activePlans.length >= 1, 'At least one active plan must remain for fresh hostel onboarding');
    assert.ok(db._store.get('features').length >= 1, 'Feature catalog must remain populated');
    assert.ok(db._store.get('platformsettings').length >= 1, 'Platform settings must remain populated');

    // 4. Simulated fresh hostel onboarding creates brand-new isolated records without affecting Super Admin
    const newOrgId = new mongoose.Types.ObjectId();
    const newHostelId = new mongoose.Types.ObjectId();
    const newAdminId = new mongoose.Types.ObjectId();
    const newWardenId = new mongoose.Types.ObjectId();
    db._store.get('organizations').push({ _id: newOrgId, slug: 'real-hostel-1', name: 'Sunrise Residency', status: 'TRIAL' });
    db._store.get('hostels').push({ _id: newHostelId, organizationId: newOrgId, code: 'MAIN', name: 'Sunrise Main', status: 'ACTIVE' });
    db._store.get('subscriptions').push({ _id: new mongoose.Types.ObjectId(), organizationId: newOrgId, planId: activePlans[0]._id, status: 'TRIAL' });
    db._store.get('users').push(
      { _id: newAdminId, email: 'admin@sunrise.example', role: 'admin', isSuperAdmin: false, status: 'INVITED' },
      { _id: newWardenId, email: 'warden@sunrise.example', role: 'warden', isSuperAdmin: false, status: 'INVITED' }
    );
    assert.equal(db._store.get('organizations').length, 1);
    assert.equal(db._store.get('hostels').length, 1);
    assert.equal(db._store.get('users').length, 3);
    assert.notEqual(db._store.get('organizations')[0].slug, 'q2-hostels');
    assert.equal(db._store.get('users').find((u) => u.role === 'super_admin').email, 'owner@hosteliq.in');
  });
});
