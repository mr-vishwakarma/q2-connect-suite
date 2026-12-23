const mongoose = require('mongoose');
const os = require('os');
const { monitorEventLoopDelay } = require('perf_hooks');
const { getRedisStatus } = require('../config/redis');
const { getQueueMetrics } = require('../queues/queueManager');
const { getMailConfigStatus } = require('../utils/email');
const cacheService = require('./cache.service');

const RSS_WARN_THRESHOLD_MB = Number(process.env.RSS_WARN_THRESHOLD_MB || 450);
const MONGO_PING_TIMEOUT_MS = 2000;

let eventLoopHistogram = null;
try {
  eventLoopHistogram = monitorEventLoopDelay({ resolution: 20 });
  eventLoopHistogram.enable();
} catch {
  eventLoopHistogram = null;
}

let lastRssWarnAt = 0;

function nsToMs(ns) {
  if (!Number.isFinite(ns) || ns < 0) return 0;
  return Math.round((ns / 1e6) * 100) / 100;
}

async function pingMongoWithTimeout(timeoutMs = MONGO_PING_TIMEOUT_MS) {
  let timer = null;
  try {
    await Promise.race([
      mongoose.connection.db.admin().ping(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('MongoDB ping timeout')), timeoutMs);
        if (typeof timer.unref === 'function') timer.unref();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const systemHealthService = {
  async getSystemHealth() {
    // 1. Measure MongoDB Ping Latency (bounded to 2000ms)
    const startTime = Date.now();
    let dbStatus = 'DISCONNECTED';
    let dbPingMs = 0;
    let collectionsCount = 0;

    try {
      if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
        await pingMongoWithTimeout(MONGO_PING_TIMEOUT_MS);
        dbPingMs = Date.now() - startTime;
        dbStatus = 'HEALTHY';
        const collections = await mongoose.connection.db.listCollections().toArray();
        collectionsCount = collections.length;
      } else {
        dbStatus = 'CONNECTING';
      }
    } catch {
      dbStatus = 'DEGRADED';
      dbPingMs = -1;
    }

    // 2. Redis & Queue System Status (Classified as DEGRADED DEPENDENCY)
    const redisStatus = getRedisStatus();
    let queueMetrics = { status: 'DEGRADED' };
    try {
      queueMetrics = await getQueueMetrics();
    } catch (e) {
      queueMetrics = { status: 'DEGRADED', error: e.message };
    }

    // 3. Node.js Memory, Event Loop Delay & Process Metrics
    const memUsage = process.memoryUsage();
    const toMB = (bytes) => Math.round((bytes / 1024 / 1024) * 10) / 10;
    const rssMB = toMB(memUsage.rss);
    const rssWarning = rssMB >= RSS_WARN_THRESHOLD_MB;

    if (rssWarning && Date.now() - lastRssWarnAt > 60000) {
      lastRssWarnAt = Date.now();
      console.warn(
        JSON.stringify({
          level: 'WARN',
          event: 'HIGH_RSS_MEMORY',
          timestamp: new Date().toISOString(),
          rssMB,
          thresholdMB: RSS_WARN_THRESHOLD_MB,
          heapUsedMB: toMB(memUsage.heapUsed),
        })
      );
    }

    const eventLoop = eventLoopHistogram
      ? {
          meanMs: nsToMs(eventLoopHistogram.mean),
          p95Ms: nsToMs(eventLoopHistogram.percentile(95)),
          p99Ms: nsToMs(eventLoopHistogram.percentile(99)),
          maxMs: nsToMs(eventLoopHistogram.max),
        }
      : { meanMs: 0, p95Ms: 0, p99Ms: 0, maxMs: 0 };

    // 4. Infrastructure Details
    const uptimeSeconds = process.uptime();

    // 5. External Services Configuration Check
    const mailConfig = getMailConfigStatus();
    const services = {
      razorpay: {
        configured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
        status: process.env.RAZORPAY_KEY_ID ? 'CONFIGURED' : 'NOT_CONFIGURED',
      },
      imageKit: {
        configured: Boolean(process.env.IMAGEKIT_PUBLIC_KEY && process.env.IMAGEKIT_PRIVATE_KEY),
        status: process.env.IMAGEKIT_PUBLIC_KEY ? 'CONFIGURED' : 'NOT_CONFIGURED',
      },
      googleOAuth: {
        configured: Boolean(process.env.GOOGLE_CLIENT_ID),
        status: process.env.GOOGLE_CLIENT_ID ? 'CONFIGURED' : 'OPTIONAL',
      },
      emailService: {
        configured: mailConfig.configured,
        status: mailConfig.configured ? 'CONFIGURED' : 'MOCK_FALLBACK',
        primaryProvider: mailConfig.primaryProvider,
      },
      jwtAuth: {
        configured: Boolean(process.env.JWT_SECRET),
        status: process.env.JWT_SECRET ? 'SECURE' : 'DEFAULT_WARN',
      },
      redis: {
        configured: redisStatus.configured,
        status: redisStatus.status,
        classification: 'DEGRADED_DEPENDENCY',
        cacheTelemetry: cacheService.getCacheTelemetry(),
      },
      geminiExtraction: {
        configured: Boolean(process.env.GEMINI_API_KEY),
        model: process.env.GEMINI_MODEL || 'gemini-3.5-flash',
      },
      queueSystem: {
        status: queueMetrics.status,
        classification: 'DEGRADED_DEPENDENCY',
        metrics: queueMetrics,
      },
    };

    return {
      status: dbStatus === 'HEALTHY' ? 'OPERATIONAL' : 'DEGRADED',
      timestamp: new Date(),
      dependencies: {
        core: {
          database: dbStatus === 'HEALTHY' ? 'OPERATIONAL' : 'DEGRADED',
        },
        degraded: {
          redis: redisStatus.ready ? 'OPERATIONAL' : 'DEGRADED',
          backgroundQueues: queueMetrics.status === 'HEALTHY' ? 'OPERATIONAL' : 'DEGRADED',
        },
      },
      uptime: {
        processSeconds: Math.floor(uptimeSeconds),
        formatted: `${Math.floor(uptimeSeconds / 3600)}h ${Math.floor((uptimeSeconds % 3600) / 60)}m ${Math.floor(uptimeSeconds % 60)}s`,
      },
      database: {
        status: dbStatus,
        latencyMs: dbPingMs,
        pingLatencyMs: dbPingMs,
        readyState: mongoose.connection.readyState,
        name: mongoose.connection.name || 'q2-connect',
        host: mongoose.connection.host || 'localhost',
        connectedHost: mongoose.connection.host || 'localhost',
        collectionsCount,
      },
      memory: {
        rssMB,
        rssMb: rssMB,
        rssWarning,
        rssWarnThresholdMB: RSS_WARN_THRESHOLD_MB,
        heapUsedMB: toMB(memUsage.heapUsed),
        heapUsedMb: toMB(memUsage.heapUsed),
        heapTotalMB: toMB(memUsage.heapTotal),
        heapTotalMb: toMB(memUsage.heapTotal),
        externalMB: toMB(memUsage.external),
        externalMb: toMB(memUsage.external),
        systemFreeMB: toMB(os.freemem()),
        systemTotalMB: toMB(os.totalmem()),
      },
      eventLoop,
      environment: {
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        env: process.env.NODE_ENV || 'development',
      },
      services,
    };
  },
};

module.exports = { systemHealthService };
