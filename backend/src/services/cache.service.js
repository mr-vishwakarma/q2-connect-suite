/**
 * Hosteliq Selective Cache-Aside Service (L1 Memory + Optional Upstash Redis L2)
 *
 * Designed specifically for Upstash free-tier budget discipline (~500k commands/month):
 * - NEVER caches per-student balances, individual complaints/suggestions, auth sessions, or large binaries
 * - ONLY caches high-reuse, low-churn shared metadata:
 *   1. Plan & organization feature entitlements (TTL: 180s)
 *   2. Published hostel policy metadata without raw blobs (TTL: 300s) — bypassed by policyGate!
 *   3. Organization/branch settings configuration (TTL: 300s)
 *   4. Public directory facets & sitemap XML
 * - ZERO Redis KEYS scans (uses deterministic explicit keys)
 * - In-process L1 LRU map prevents redundant Redis GETs within the same Node process
 * - Singleflight request coalescing prevents thundering-herd DB/Redis stampedes on cold misses
 * - ±15% TTL jitter prevents synchronized expiry storms
 * - Bounded 300ms L2 GET timeouts with guaranteed clearTimeout cleanup
 * - Corrupt JSON entries deleted immediately from Redis L2
 * - Graceful fail-open fallback to MongoDB whenever Redis is unavailable or degraded
 */

const { getRedisClient, getRedisStatus } = require('../config/redis');

const DEFAULT_MAX_L1_ENTRIES = 500;
const L1_STORE = new Map();
const IN_FLIGHT = new Map();
let globalGeneration = 0;

const telemetry = {
  l1Hits: 0,
  l2Hits: 0,
  coalescedHits: 0,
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

function applyTtlJitter(ttlSeconds) {
  const base = Math.max(1, Number(ttlSeconds) || 1);
  return Math.max(1, Math.round(base * (0.85 + Math.random() * 0.3)));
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
    expiresAt: Date.now() + applyTtlJitter(ttlSeconds) * 1000,
  });
}

function deleteL1ByPrefix(prefix) {
  for (const key of L1_STORE.keys()) {
    if (key.startsWith(prefix)) {
      L1_STORE.delete(key);
    }
  }
  for (const key of IN_FLIGHT.keys()) {
    if (key.startsWith(prefix)) {
      IN_FLIGHT.delete(key);
    }
  }
}

async function readL2WithTimeout(client, key, timeoutMs = 300) {
  let timer = null;
  try {
    return await Promise.race([
      client.get(key),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(undefined), timeoutMs);
        if (typeof timer.unref === 'function') timer.unref();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Retrieves cached JSON payload via L1 -> singleflight -> L2 (if enabled) -> loader().
 * Concurrent misses for the exact same key share a single loader() execution.
 */
async function getOrSet(key, ttlSeconds, loader) {
  const l1Hit = getFromL1(key);
  if (l1Hit !== undefined) {
    telemetry.l1Hits++;
    return l1Hit;
  }

  const existingFlight = IN_FLIGHT.get(key);
  if (existingFlight) {
    telemetry.coalescedHits++;
    return existingFlight;
  }

  const flightGeneration = globalGeneration;

  const flightPromise = (async () => {
    const useRedis = isRedisCacheEnabled();
    const client = useRedis ? getRedisClient() : null;

    if (client && useRedis) {
      try {
        telemetry.redisReads++;
        const raw = await readL2WithTimeout(client, key, 300);
        if (raw !== null && raw !== undefined) {
          let parsed;
          try {
            parsed = JSON.parse(raw);
          } catch (parseErr) {
            telemetry.redisErrors++;
            telemetry.redisDeletes++;
            client.unlink(key).catch(() => client.del(key)).catch(() => {});
            parsed = undefined;
          }

          if (parsed !== undefined) {
            if (flightGeneration === globalGeneration) {
              setInL1(key, parsed, Math.min(ttlSeconds, 60));
            }
            telemetry.l2Hits++;
            return parsed;
          }
        }
      } catch {
        telemetry.redisErrors++;
      }
    }

    telemetry.misses++;
    const freshValue = await loader();

    if (freshValue !== undefined && freshValue !== null && flightGeneration === globalGeneration) {
      setInL1(key, freshValue, Math.min(ttlSeconds, 60));
      if (client && useRedis) {
        try {
          telemetry.redisWrites++;
          const jitteredTtl = applyTtlJitter(ttlSeconds);
          client.set(key, JSON.stringify(freshValue), 'EX', jitteredTtl).catch(() => {
            telemetry.redisErrors++;
          });
        } catch {
          telemetry.redisErrors++;
        }
      }
    }

    return freshValue;
  })().finally(() => {
    if (IN_FLIGHT.get(key) === flightPromise) {
      IN_FLIGHT.delete(key);
    }
  });

  IN_FLIGHT.set(key, flightPromise);
  return flightPromise;
}

/**
 * Deletes one or more explicit cache keys from L1, in-flight map, and L2 (never uses KEYS).
 */
async function invalidateKeys(...keys) {
  const flatKeys = keys.flat().filter(Boolean);
  if (flatKeys.length === 0) return;

  globalGeneration++;
  flatKeys.forEach((k) => {
    L1_STORE.delete(k);
    IN_FLIGHT.delete(k);
  });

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
  globalGeneration++;
  deleteL1ByPrefix(prefix);
}

function clearAllLocalCache() {
  globalGeneration++;
  L1_STORE.clear();
  IN_FLIGHT.clear();
}

function getCacheTelemetry() {
  return {
    l1Entries: L1_STORE.size,
    inFlightEntries: IN_FLIGHT.size,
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
  publicDirectoryEligibleOrgs: () => 'public:dir:eligible_orgs:v1',
  publicDirectoryFacets: () => 'public:dir:facets:v1',
  publicSitemapXml: () => 'public:dir:sitemap:xml:v1',
};

module.exports = {
  getOrSet,
  invalidateKeys,
  invalidatePrefix,
  clearAllLocalCache,
  getCacheTelemetry,
  isRedisCacheEnabled,
  applyTtlJitter,
  CACHE_KEYS,
};
