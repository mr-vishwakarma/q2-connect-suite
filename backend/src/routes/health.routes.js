/**
 * Health & Dependency Diagnostic Endpoints (Phase G)
 *
 * Provides:
 * - GET /api/health/live             -> Liveness Probe (process responsiveness, uptime, heap)
 * - GET /api/health/ready            -> Public Readiness Probe (redacts internal hosts/ports/lastError; 2s Mongo ping timeout)
 * - GET /api/health/email-diagnostic -> Protected Super Admin Email Transport Diagnostic Probe
 * - GET /api/health                  -> Backward compatible health check
 */

const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { getRedisStatus } = require('../config/redis');
const { protect } = require('../middleware/auth.middleware');
const { requireSuperAdmin } = require('../middleware/rbac.middleware');

const MONGO_PING_TIMEOUT_MS = 2000;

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

/**
 * Liveness Probe: Checks if the Node.js process is alive and responsive.
 * Does NOT depend on external databases or network services.
 */
router.get('/live', (req, res) => {
  const mem = process.memoryUsage();
  res.status(200).json({
    success: true,
    status: 'UP',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    memory: {
      rssMB: (mem.rss / 1024 / 1024).toFixed(2),
      heapUsedMB: (mem.heapUsed / 1024 / 1024).toFixed(2),
      heapTotalMB: (mem.heapTotal / 1024 / 1024).toFixed(2),
    },
    requestId: req.requestId,
  });
});

/**
 * Public Readiness Probe: Checks whether the service is ready to accept user traffic.
 * Intentionally redacts internal infrastructure metadata (mongodb.host, smtp.host, smtp.port, lastError).
 */
router.get('/ready', async (req, res) => {
  const startTime = Date.now();
  const dependencies = {};
  let isReady = true;

  // 1. Check MongoDB (bounded 2000ms ping)
  const mongoState = mongoose.connection.readyState;
  if (mongoState === 1 && mongoose.connection.db) {
    try {
      const pingStart = Date.now();
      await pingMongoWithTimeout(MONGO_PING_TIMEOUT_MS);
      dependencies.mongodb = {
        status: 'HEALTHY',
        latencyMs: Date.now() - pingStart,
      };
    } catch {
      isReady = false;
      dependencies.mongodb = {
        status: 'UNAVAILABLE',
      };
    }
  } else {
    isReady = false;
    dependencies.mongodb = {
      status: 'DISCONNECTED',
      state: mongoState,
    };
  }

  // 2. Check Redis & Background Queues (no lastError exposure on public endpoint)
  const redisHealth = getRedisStatus();
  if (redisHealth.ready) {
    dependencies.redis = {
      status: 'HEALTHY',
      configured: true,
    };
  } else if (redisHealth.configured && redisHealth.degraded) {
    dependencies.redis = {
      status: 'DEGRADED',
      configured: true,
    };
  } else {
    dependencies.redis = {
      status: 'DEGRADED_UNCONFIGURED',
      configured: false,
      note: 'Operating gracefully in degraded fallback mode (inline email dispatch)',
    };
  }

  // 3. ImageKit Media Service Configuration
  const imagekitReady = Boolean(process.env.IMAGEKIT_PUBLIC_KEY && process.env.IMAGEKIT_PRIVATE_KEY);
  dependencies.imagekit = {
    status: imagekitReady ? 'HEALTHY' : 'DEGRADED_UNCONFIGURED',
    configured: imagekitReady,
  };

  // 4. Razorpay Payment Gateway Configuration
  const razorpayReady = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  dependencies.razorpay = {
    status: razorpayReady ? 'HEALTHY' : 'TEST_SIMULATED',
    configured: razorpayReady,
    environment: process.env.RAZORPAY_ENVIRONMENT || 'test',
  };

  // 5. Transactional Email Configuration (smtp.host & smtp.port redacted on public probe)
  const { getMailConfigStatus } = require('../utils/email');
  const mailConfig = getMailConfigStatus();
  dependencies.email = {
    status: mailConfig.configured ? 'CONFIGURED' : 'CONFIGURATION_MISSING',
    configured: mailConfig.configured,
    primaryProvider: mailConfig.primaryProvider,
    resend: {
      configured: mailConfig.resend.configured,
    },
    smtp: {
      configured: mailConfig.smtp.configured,
      secure: mailConfig.smtp.secure,
    },
  };

  const totalDurationMs = Date.now() - startTime;
  const overallStatus = isReady
    ? dependencies.redis.status === 'HEALTHY'
      ? 'OPERATIONAL'
      : 'DEGRADED'
    : 'UNAVAILABLE';

  const statusCode = isReady ? 200 : 503;

  res.status(statusCode).json({
    success: isReady,
    status: overallStatus,
    durationMs: totalDurationMs,
    timestamp: new Date().toISOString(),
    dependencies,
    requestId: req.requestId,
  });
});

/**
 * Explicit Email Transport Diagnostic Probe (Super Admin ONLY)
 * Never returns passwords, secrets, or permanent credentials.
 */
router.get('/email-diagnostic', protect, requireSuperAdmin, async (req, res) => {
  const { getMailConfigStatus, verifyMailConnection } = require('../utils/email');
  const config = getMailConfigStatus();
  const verifyResult = await verifyMailConnection();

  const statusCode = verifyResult.success
    ? 200
    : verifyResult.status === 'CONFIGURATION_MISSING'
    ? 503
    : 502;

  res.status(statusCode).json({
    success: verifyResult.success,
    diagnosticStatus: verifyResult.status,
    primaryProvider: config.primaryProvider,
    configPresence: {
      configured: config.configured,
      senderAddress: config.from,
      resendConfigured: config.resend.configured,
      smtpConfigured: config.smtp.configured,
    },
    details: verifyResult.details || null,
    error: verifyResult.error || null,
    code: verifyResult.code || null,
    requestId: req.requestId,
    timestamp: new Date().toISOString(),
  });
});

/**
 * Backward-compatible root health check.
 */
router.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Hosteliq API is running 🚀',
    status: 'UP',
    env: process.env.NODE_ENV,
    requestId: req.requestId,
  });
});

module.exports = router;
