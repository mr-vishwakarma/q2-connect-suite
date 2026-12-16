/**
 * Hosteliq Selective Cache-Aside Service (L1 Memory + Optional Upstash Redis L2)
 *
 * Designed specifically for Upstash free-tier budget discipline (~500k commands/month):
 * - NEVER caches per-student balances, individual complaints/suggestions, auth sessions, or large binaries
 * - ONLY caches high-reuse, low-churn shared metadata:
 *   1. Plan & organization feature entitlements (TTL: 180s)
 *   2. Published hostel policy metadata without raw blobs (TTL: 300s)
 *   3. Organization/branch settings configuration (TTL: 300s)
 * - ZERO Redis KEYS scans (uses deterministic explicit keys)
 * - In-process L1 LRU map prevents redundant Redis GETs within the same Node process
 * - Graceful fail-open fallback to MongoDB whenever Redis is unavailable or degraded
 */

const { getRedisClient, getRedisStatus } = require('../config/redis');

const DEFAULT_MAX_L1_ENTRIES = 500;
const L1_STORE = new Map();

const telemetry = {
  l1Hits: 0,
  l2Hits: 0,
  misses: 0,
  redisReads: 0,
  redisWrites: 0,
  redisDeletes: 0,
  redisErrors: 0,
};

function isRedisCacheEnabled() {
  if (process.env.NODE_ENV === 'test' && process.env.FORCE_REDIS_CACHE_TEST !== 'true') {
    return false;
  }
  if (process.env.ENABLE_REDIS_CACHE === 'false') {
    return false;
  }
  const status = getRedisStatus();
  return status.ready && !status.degraded;
}

function getFromL1(key) {
  const entry = L1_STORE.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    L1_STORE.delete(key);
    return undefined;
  }
  // Refresh LRU order
  L1_STORE.delete(key);
  L1_STORE.set(key, entry);
  return entry.value;
}

function setInL1(key, value, ttlSeconds) {
  if (L1_STORE.size >= DEFAULT_MAX_L1_ENTRIES) {
    const oldestKey = L1_STORE.keys().next().value;
    if (oldestKey !== undefined) L1_STORE.delete(oldestKey);
  }
  L1_STORE.set(key, {
    value,
    expiresAt: Date.now() + Math.max(1, ttlSeconds) * 1000,
  });
}

function deleteL1ByPrefix(prefix) {
  for (const key of L1_STORE.keys()) {
    if (key.startsWith(prefix)) {
      L1_STORE.delete(key);
    }
  }
}

/**
 * Retrieves cached JSON payload via L1 -> L2 (if enabled), else calls loader().
 */
async function getOrSet(key, ttlSeconds, loader) {
  const l1Hit = getFromL1(key);
  if (l1Hit !== undefined) {
    telemetry.l1Hits++;
    return l1Hit;
  }

  const useRedis = isRedisCacheEnabled();
  const client = useRedis ? getRedisClient() : null;

  if (client && useRedis) {
    try {
      telemetry.redisReads++;
      const raw = await Promise.race([
        client.get(key),
        new Promise((resolve) => setTimeout(() => resolve(null), 300)),
      ]);
      if (raw !== null && raw !== undefined) {
        const parsed = JSON.parse(raw);
        setInL1(key, parsed, Math.min(ttlSeconds, 60));
        telemetry.l2Hits++;
        return parsed;
      }
    } catch (err) {
      telemetry.redisErrors++;
    }
  }

  telemetry.misses++;
  const freshValue = await loader();

  if (freshValue !== undefined && freshValue !== null) {
    setInL1(key, freshValue, Math.min(ttlSeconds, 60));
    if (client && useRedis) {
      // Non-blocking bounded cache write
      try {
        telemetry.redisWrites++;
        client.set(key, JSON.stringify(freshValue), 'EX', ttlSeconds).catch(() => {
          telemetry.redisErrors++;
        });
      } catch {
        telemetry.redisErrors++;
      }
    }
  }

  return freshValue;
}

/**
 * Deletes one or more explicit cache keys from L1 and L2 (never uses KEYS).
 */
async function invalidateKeys(...keys) {
  const flatKeys = keys.flat().filter(Boolean);
  if (flatKeys.length === 0) return;

  flatKeys.forEach((k) => L1_STORE.delete(k));

  const useRedis = isRedisCacheEnabled();
  const client = useRedis ? getRedisClient() : null;
  if (client && useRedis) {
    try {
      telemetry.redisDeletes++;
      await client.unlink(...flatKeys).catch(() => client.del(...flatKeys));
    } catch {
      telemetry.redisErrors++;
    }
  }
}

function invalidatePrefix(prefix) {
  deleteL1ByPrefix(prefix);
}

function clearAllLocalCache() {
  L1_STORE.clear();
}

function getCacheTelemetry() {
  return {
    l1Entries: L1_STORE.size,
    redisCacheActive: isRedisCacheEnabled(),
    ...telemetry,
  };
}

// Explicit deterministic cache key builders
const CACHE_KEYS = {
  policyMeta: (orgId, hostelId = 'org') => `policy:meta:${String(orgId)}:${hostelId ? String(hostelId) : 'org'}`,
  orgEntitlements: (orgId) => `plan:entitlements:${String(orgId)}`,
  registrationEntitlement: (orgId) => `plan:entitlements:regform:${String(orgId)}`,
  registrationForm: (orgId, hostelId = 'org') => `regform:effective:${String(orgId)}:${hostelId ? String(hostelId) : 'org'}`,
  branchSettings: (orgId, hostelId) => `org:branch:cfg:${String(orgId)}:${hostelId ? String(hostelId) : 'default'}`,
  publicPlans: () => 'plan:catalog:public:v1',
};

module.exports = {
  getOrSet,
  invalidateKeys,
  invalidatePrefix,
  clearAllLocalCache,
  getCacheTelemetry,
  isRedisCacheEnabled,
  CACHE_KEYS,
};
