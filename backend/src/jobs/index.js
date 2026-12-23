/**
 * Background System Orchestrator & Lifecycle Manager
 *
 * Coordinates:
 * - Redis connection verification (keeps isInitialized recoverable on transient failures!)
 * - Queue initialization
 * - BullMQ Workers lifecycle
 * - Distributed scheduler initialization OR lightweight MongoDB cron lock mode
 * - Unified graceful shutdown
 */

const mongoose = require('mongoose');
const { getRedisStatus, closeRedisConnections, verifyRedisConnection } = require('../config/redis');
const { initQueues, closeQueues } = require('../queues/queueManager');
const { initEmailWorker, closeEmailWorker } = require('../workers/email.worker');
const { initScheduledWorker, closeScheduledWorker } = require('../workers/scheduled.worker');
const { initDistributedScheduler } = require('../schedulers/distributedScheduler');
const { runLateFeeCalculation } = require('./lateFee.job');
const { runFeeReminderDispatcher } = require('./feeReminder.job');
const { runSubscriptionLifecycleSweep } = require('./subscriptionLifecycle.job');

let isInitialized = false;
let mongoCronTimer = null;

async function tryAcquireMongoCronLock(taskName, dateKey) {
  if (!mongoose.connection || mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return false;
  }
  const lockId = `${taskName}:${dateKey}`;
  try {
    const col = mongoose.connection.db.collection('distributed_cron_locks');
    await col.insertOne({ _id: lockId, taskName, dateKey, acquiredAt: new Date() });
    return true;
  } catch (err) {
    if (err?.code === 11000) return false;
    console.warn(`[MongoCronLock] Lock check warning for ${lockId}: ${err.message}`);
    return false;
  }
}

function startMongoCronLoop() {
  if (mongoCronTimer) return;
  const checkMs = Math.max(60000, Number(process.env.MONGO_CRON_POLL_MS || 15 * 60 * 1000));
  const tick = async () => {
    const now = new Date();
    const dateKey = now.toISOString().slice(0, 10);
    const utcHour = now.getUTCHours();

    if (utcHour === 0) {
      if (await tryAcquireMongoCronLock('LATE_FEE_CALCULATION', dateKey)) {
        runLateFeeCalculation({}).catch((e) => console.error('[MongoCron] LATE_FEE_CALCULATION error:', e.message));
      }
      if (await tryAcquireMongoCronLock('SUBSCRIPTION_LIFECYCLE_SWEEP', dateKey)) {
        runSubscriptionLifecycleSweep({}).catch((e) => console.error('[MongoCron] SUBSCRIPTION_LIFECYCLE_SWEEP error:', e.message));
      }
    }
    if (utcHour === 10) {
      if (await tryAcquireMongoCronLock('FEE_REMINDER_DISPATCHER', dateKey)) {
        runFeeReminderDispatcher({}).catch((e) => console.error('[MongoCron] FEE_REMINDER_DISPATCHER error:', e.message));
      }
    }
  };
  mongoCronTimer = setInterval(() => {
    tick().catch(() => {});
  }, checkMs);
  if (typeof mongoCronTimer.unref === 'function') mongoCronTimer.unref();
  console.log(`[Background] MongoDB distributed cron lock loop started (interval: ${Math.round(checkMs / 60000)}m).`);
}

function stopMongoCronLoop() {
  if (mongoCronTimer) {
    clearInterval(mongoCronTimer);
    mongoCronTimer = null;
  }
}

/**
 * Boots the distributed background processing architecture.
 * Leaves isInitialized=false when Redis fails startup probe so callers can retry cleanly later.
 */
async function initBackgroundSystem() {
  if (isInitialized) {
    return { initialized: true };
  }

  console.log('\n🔄 Initializing Q2 Distributed Background Architecture...');
  const useMongoCronLock = process.env.USE_MONGO_CRON_LOCK === 'true';
  const disableIdleScheduler = process.env.DISABLE_BULLMQ_IDLE_SCHEDULER === 'true';
  const redisStatus = getRedisStatus();

  if (useMongoCronLock) {
    startMongoCronLoop();
  }

  if (!redisStatus.configured) {
    console.log('ℹ️  REDIS_URL not configured. Background queue system running in DEGRADED mode.');
    console.log('   (Transactional emails will be delivered directly via Resend/SMTP; BullMQ inactive).\n');
    return { initialized: false, degraded: true, reason: 'UNCONFIGURED' };
  }

  // Pre-flight connectivity verification (prevents BullMQ infinite reconnection loops & heap OOM crashes)
  const isHealthy = await verifyRedisConnection();
  if (!isHealthy) {
    console.warn('⚠️  Redis connectivity check failed or timed out. Operating in safe DEGRADED mode.');
    console.warn('   (isInitialized kept recoverable so a later retry can re-attach when Redis recovers).\n');
    await closeRedisConnections();
    return { initialized: false, degraded: true, reason: 'HEALTH_PROBE_FAILED' };
  }

  console.log('✅ Redis connectivity verified. Starting BullMQ queues, workers, and scheduler...');

  try {
    // 1. Initialize Queues
    initQueues();

    // 2. Initialize Workers (respect Upstash idle-polling budget flags)
    initEmailWorker();
    if (!disableIdleScheduler && !useMongoCronLock) {
      initScheduledWorker();
      // 3. Initialize Distributed Repeatable Scheduler
      await initDistributedScheduler();
    } else {
      console.log('ℹ️  BullMQ idle scheduled worker/repeatable scheduler skipped (Upstash budget mode).');
    }

    isInitialized = true;
    console.log('✅ Q2 Distributed Background System initialized successfully.\n');
    return { initialized: true };
  } catch (err) {
    console.error('⚠️ Background system initialization error (kept recoverable):', err.message);
    return { initialized: false, error: err.message };
  }
}

/**
 * Gracefully shuts down all workers, queues, Mongo cron loop, and Redis connections.
 */
async function shutdownBackgroundSystem() {
  console.log('\n🛑 Gracefully shutting down distributed background workers and queues...');
  try {
    stopMongoCronLoop();
    await Promise.allSettled([
      closeEmailWorker(),
      closeScheduledWorker(),
      closeQueues(),
    ]);
    await closeRedisConnections();
    isInitialized = false;
    console.log('✅ All background workers, queues, and Redis connections closed cleanly.');
  } catch (err) {
    console.error('⚠️ Error during background system shutdown:', err.message);
  }
}

module.exports = {
  initBackgroundSystem,
  shutdownBackgroundSystem,
};
