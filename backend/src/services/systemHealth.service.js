const mongoose = require('mongoose');
const os = require('os');
const { getRedisStatus } = require('../config/redis');
const { getQueueMetrics } = require('../queues/queueManager');
const { getMailConfigStatus } = require('../utils/email');
const cacheService = require('./cache.service');

const systemHealthService = {
  async getSystemHealth() {
    // 1. Measure MongoDB Ping Latency
    const startTime = Date.now();
    let dbStatus = 'DISCONNECTED';
    let dbPingMs = 0;

    let collectionsCount = 0;
    try {
      if (mongoose.connection.readyState === 1) {
        await mongoose.connection.db.admin().ping();
        dbPingMs = Date.now() - startTime;
        dbStatus = 'HEALTHY';
        const collections = await mongoose.connection.db.listCollections().toArray();
        collectionsCount = collections.length;
      } else {
        dbStatus = 'CONNECTING';
      }
    } catch (err) {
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

    // 3. Node.js Memory & Process Metrics
    const memUsage = process.memoryUsage();
    const toMB = (bytes) => Math.round((bytes / 1024 / 1024) * 10) / 10;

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
        rssMB: toMB(memUsage.rss),
        rssMb: toMB(memUsage.rss),
        heapUsedMB: toMB(memUsage.heapUsed),
        heapUsedMb: toMB(memUsage.heapUsed),
        heapTotalMB: toMB(memUsage.heapTotal),
        heapTotalMb: toMB(memUsage.heapTotal),
        externalMB: toMB(memUsage.external),
        externalMb: toMB(memUsage.external),
        systemFreeMB: toMB(os.freemem()),
        systemTotalMB: toMB(os.totalmem()),
      },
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
