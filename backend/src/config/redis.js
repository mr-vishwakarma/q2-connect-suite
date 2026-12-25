/**
 * Redis Connection & Lifecycle Manager
 *
 * Supports:
 * - REDIS_URL or discrete REDIS_HOST, REDIS_PORT, REDIS_PASSWORD, REDIS_TLS
 * - TLS for hosted Redis providers (rediss:// or REDIS_TLS=true), defaulting rejectUnauthorized to true
 * - Per-client health tracking (never corrupting shared mutable state across multiple ioredis connections)
 * - Safe reconnect backoff & bounded timeouts
 * - BullMQ-compliant maxRetriesPerRequest: null
 * - Non-fatal degraded mode when Redis is unconfigured, unreachable, or quota-exhausted
 * - Zero credential leakage in logs
 */

const Redis = require('ioredis');

let client = null;
let subscriberClient = null;
let lastGlobalError = null;
let quotaExhaustedUntil = 0;

const clientMeta = new WeakMap();

function isRedisConfigured() {
  return Boolean((process.env.REDIS_URL || '').trim() || (process.env.REDIS_HOST || '').trim());
}

function isQuotaErrorMessage(msg = '') {
  const lower = String(msg || '').toLowerCase();
  return (
    lower.includes('limit exceeded') ||
    lower.includes('max requests') ||
    lower.includes('quota')
  );
}

function isRedisQuotaDegraded() {
  return quotaExhaustedUntil > Date.now();
}

function deriveInstanceStatus(instance) {
  if (!isRedisConfigured()) return 'UNCONFIGURED';
  if (isRedisQuotaDegraded()) return 'DEGRADED';
  if (!instance) return 'UNCONFIGURED';

  const meta = clientMeta.get(instance) || {};
  if (meta.quotaExhausted) return 'DEGRADED';

  const ioStatus = instance.status;
  if (ioStatus === 'ready') return 'READY';
  if (ioStatus === 'reconnecting' || meta.state === 'RECONNECTING') return 'RECONNECTING';
  if (ioStatus === 'connecting' || ioStatus === 'connect' || meta.state === 'CONNECTING') {
    return 'CONNECTING';
  }
  if (ioStatus === 'end' || ioStatus === 'close' || meta.state === 'CLOSED') {
    return meta.state === 'CLOSED' ? 'CLOSED' : 'DEGRADED';
  }
  return meta.state || 'DEGRADED';
}

/**
 * Parses and sanitizes Redis configuration options.
 */
function getRedisOptions() {
  let redisUrl = (process.env.REDIS_URL || '').trim();

  // If using Upstash, force TLS protocol rediss://
  if (redisUrl && redisUrl.includes('upstash.io') && redisUrl.startsWith('redis://')) {
    redisUrl = redisUrl.replace(/^redis:\/\//, 'rediss://');
  }

  const isTls =
    process.env.REDIS_TLS === 'true' ||
    Boolean(redisUrl && (redisUrl.startsWith('rediss://') || redisUrl.includes('upstash.io')));

  const baseOptions = {
    maxRetriesPerRequest: null, // Required by BullMQ
    enableReadyCheck: true,
    connectTimeout: 8000,
    keepAlive: 10000, // Send TCP keepalive probes every 10s to keep Upstash connection alive
    family: 4, // Force IPv4 to prevent hanging on cloud container IPv6 blackholes
    retryStrategy(times) {
      // Reconnect with bounded backoff (min 300ms, max 3000ms).
      // Back off harder when provider quota is exhausted to avoid burning commands.
      if (isRedisQuotaDegraded()) {
        return 60000;
      }
      return Math.min(times * 300, 3000);
    },
    reconnectOnError(err) {
      if (isQuotaErrorMessage(err?.message)) {
        return false;
      }
      const targetErrors = ['READONLY', 'ETIMEDOUT', 'ECONNRESET', 'closed'];
      return targetErrors.some((target) =>
        (err.message || '').toLowerCase().includes(target.toLowerCase())
      );
    },
  };

  if (isTls) {
    baseOptions.tls = {
      rejectUnauthorized: process.env.REDIS_TLS_REJECT_UNAUTHORIZED !== 'false',
    };
  }

  return { redisUrl, baseOptions };
}

/**
 * Creates an instrumented Redis connection instance with isolated per-client state.
 * @param {string} role - Descriptive name for logging ('client', 'subscriber', or worker label)
 */
function createRedisInstance(role = 'client') {
  const { redisUrl, baseOptions } = getRedisOptions();

  if (!redisUrl && !(process.env.REDIS_HOST || '').trim()) {
    return null;
  }

  try {
    let instance;
    if (redisUrl) {
      instance = new Redis(redisUrl, baseOptions);
    } else {
      instance = new Redis({
        host: process.env.REDIS_HOST || '127.0.0.1',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: process.env.REDIS_PASSWORD || undefined,
        ...baseOptions,
      });
    }

    const meta = {
      role,
      state: 'CONNECTING',
      lastError: null,
      quotaExhausted: false,
      lastErrorLogTime: 0,
    };
    clientMeta.set(instance, meta);

    instance.on('connect', () => {
      // Do NOT mark READY prematurely; wait for ioredis 'ready' event after AUTH + ready check.
      meta.state = 'CONNECTING';
    });

    instance.on('ready', () => {
      meta.state = 'READY';
      meta.lastError = null;
      meta.quotaExhausted = false;
      lastGlobalError = null;
      console.log(`[Redis] ${role.toUpperCase()} connection established and ready.`);
    });

    instance.on('error', (err) => {
      const msg = String(err?.message || err?.code || '');
      meta.lastError = msg;
      lastGlobalError = msg;

      if (isQuotaErrorMessage(msg)) {
        meta.state = 'DEGRADED';
        meta.quotaExhausted = true;
        quotaExhaustedUntil = Date.now() + 5 * 60 * 1000; // 5 min cooldown before probing again
        const now = Date.now();
        if (now - meta.lastErrorLogTime > 60000) {
          meta.lastErrorLogTime = now;
          console.warn(
            `[Redis] ${role.toUpperCase()} provider request quota exhausted (${msg}). Running in safe DEGRADED mode.`
          );
        }
        return;
      }

      const isIdleReset = msg.includes('ECONNRESET') || msg.includes('closed');
      if (isIdleReset) {
        meta.state = 'DEGRADED';
        const now = Date.now();
        if (now - meta.lastErrorLogTime > 60000) {
          meta.lastErrorLogTime = now;
          console.log(
            `[Redis] ${role.toUpperCase()} proxy socket idle reset — auto-reconnecting in background.`
          );
        }
        return;
      }

      meta.state = 'DEGRADED';
      const now = Date.now();
      if (now - meta.lastErrorLogTime > 15000) {
        meta.lastErrorLogTime = now;
        console.warn(`[Redis] ${role.toUpperCase()} connection warning (${err.code || 'ERR'}): ${msg}`);
      }
    });

    instance.on('close', () => {
      if (meta.state !== 'CLOSED') {
        meta.state = 'DEGRADED';
      }
    });

    instance.on('end', () => {
      meta.state = 'CLOSED';
    });

    instance.on('reconnecting', () => {
      if (!meta.quotaExhausted) {
        meta.state = 'RECONNECTING';
      }
    });

    return instance;
  } catch (err) {
    lastGlobalError = err.message;
    console.warn(`[Redis] Failed to initialize ${role} connection: ${err.message}`);
    return null;
  }
}

/**
 * Retrieves or initializes the singleton Redis command client.
 */
function getRedisClient() {
  if (!client) {
    client = createRedisInstance('client');
  }
  return client;
}

/**
 * Retrieves or initializes a dedicated subscriber connection (for BullMQ events/workers).
 */
function getRedisSubscriber() {
  if (!subscriberClient) {
    subscriberClient = createRedisInstance('subscriber');
  }
  return subscriberClient;
}

/**
 * Creates an isolated Redis connection for BullMQ Workers/Queues.
 */
function createIsolatedRedisConnection(label = 'worker') {
  return createRedisInstance(label);
}

/**
 * Returns current health and diagnostic status derived from the primary client instance.
 */
function getRedisStatus() {
  const configured = isRedisConfigured();
  if (!configured) {
    return {
      status: 'UNCONFIGURED',
      configured: false,
      ready: false,
      degraded: true,
      quotaDegraded: false,
      lastError: null,
    };
  }

  const quotaDegraded = isRedisQuotaDegraded();
  const status = client ? deriveInstanceStatus(client) : (quotaDegraded ? 'DEGRADED' : 'INITIALIZING');
  const meta = client ? clientMeta.get(client) : null;
  const ready = Boolean(client && client.status === 'ready' && !quotaDegraded && !meta?.quotaExhausted);

  return {
    status,
    configured: true,
    ready,
    degraded: quotaDegraded || status === 'DEGRADED' || status === 'CLOSED',
    quotaDegraded,
    lastError: meta?.lastError || lastGlobalError,
  };
}

/**
 * Waits for the singleton Redis client to reach 'ready' state up to timeoutMs.
 * Cleans up event listeners and timers on completion to prevent leaks.
 */
async function waitForRedisReady(timeoutMs = 8000) {
  if (!isRedisConfigured() || isRedisQuotaDegraded()) {
    return false;
  }

  const conn = getRedisClient();
  if (!conn) return false;
  if (conn.status === 'ready') return true;
  if (conn.status === 'end') return false;

  const waitMs = Math.max(50, Number(timeoutMs) || 8000);

  return new Promise((resolve) => {
    let settled = false;
    let timer = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (typeof conn.removeListener === 'function') {
        conn.removeListener('ready', onReady);
        conn.removeListener('end', onEnd);
      }
      resolve(result);
    };

    const onReady = () => finish(!isRedisQuotaDegraded());
    const onEnd = () => finish(false);

    if (typeof conn.once === 'function') {
      conn.once('ready', onReady);
      conn.once('end', onEnd);
    } else {
      finish(conn.status === 'ready');
      return;
    }

    timer = setTimeout(() => finish(conn.status === 'ready' && !isRedisQuotaDegraded()), waitMs);
    if (typeof timer.unref === 'function') timer.unref();
  });
}

/**
 * Gracefully terminates singleton Redis connections.
 */
async function closeRedisConnections() {
  const targets = [];
  if (client) {
    const meta = clientMeta.get(client);
    if (meta) meta.state = 'CLOSED';
    targets.push(client);
    client = null;
  }
  if (subscriberClient) {
    const meta = clientMeta.get(subscriberClient);
    if (meta) meta.state = 'CLOSED';
    targets.push(subscriberClient);
    subscriberClient = null;
  }

  await Promise.allSettled(
    targets.map((conn) =>
      conn.quit().catch(() => {
        try {
          conn.disconnect();
        } catch {}
      })
    )
  );
}

/**
 * Alias for clean shutdown callers.
 */
async function disconnectRedis() {
  return closeRedisConnections();
}

/**
 * Proactively verifies if Redis is functional and can read/write data within 3 seconds.
 * Tests both PING and SET to ensure cloud quotas (e.g. Upstash request limits) are not exhausted.
 * Clears timeout handles cleanly to avoid leaking open timers.
 */
async function verifyRedisConnection() {
  const { redisUrl, baseOptions } = getRedisOptions();
  if (!redisUrl && !(process.env.REDIS_HOST || '').trim()) {
    return false;
  }

  const probe = redisUrl
    ? new Redis(redisUrl, { ...baseOptions, connectTimeout: 3000, lazyConnect: true, retryStrategy: () => null })
    : new Redis({
        host: process.env.REDIS_HOST || '127.0.0.1',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: process.env.REDIS_PASSWORD || undefined,
        ...baseOptions,
        connectTimeout: 3000,
        lazyConnect: true,
        retryStrategy: () => null,
      });

  probe.on('error', () => {}); // Silence unhandled error on temporary probe

  let timer = null;
  try {
    await probe.connect();
    const res = await Promise.race([
      (async () => {
        const pingRes = await probe.ping();
        if (pingRes !== 'PONG') return false;
        const healthKey = `__probe_health_${Date.now()}__`;
        await probe.set(healthKey, '1', 'EX', 3);
        await probe.del(healthKey).catch(() => {});
        return true;
      })(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Timeout')), 2500);
        if (typeof timer.unref === 'function') timer.unref();
      }),
    ]);
    await probe.quit().catch(() => probe.disconnect());
    if (res) {
      quotaExhaustedUntil = 0;
    }
    return Boolean(res);
  } catch (err) {
    if (isQuotaErrorMessage(err?.message)) {
      quotaExhaustedUntil = Date.now() + 5 * 60 * 1000;
    }
    try {
      probe.disconnect();
    } catch {}
    console.warn(`[Redis] Health probe failed (${err.message}). Safe degraded mode will be activated.`);
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

module.exports = {
  getRedisClient,
  getRedisSubscriber,
  createIsolatedRedisConnection,
  getRedisStatus,
  waitForRedisReady,
  isRedisQuotaDegraded,
  closeRedisConnections,
  disconnectRedis,
  getRedisOptions,
  verifyRedisConnection,
};
