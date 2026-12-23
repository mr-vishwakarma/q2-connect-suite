/**
 * BullMQ Scheduled Task Worker
 * 
 * Executes scheduled batch maintenance jobs:
 * - LATE_FEE_CALCULATION (Daily 00:00 midnight)
 * - FEE_REMINDER_DISPATCHER (Daily 10:00 AM)
 * 
 * Features:
 * - Strict single concurrency (concurrency: 1) to prevent memory overlap
 * - Observable diagnostics and duration logging
 * - Graceful shutdown
 */

const { Worker, UnrecoverableError } = require('bullmq');
const { QUEUES } = require('../queues/queueManager');
const { getRedisStatus, isRedisQuotaDegraded, createIsolatedRedisConnection } = require('../config/redis');
const { runLateFeeCalculation } = require('../jobs/lateFee.job');
const { runFeeReminderDispatcher } = require('../jobs/feeReminder.job');
const { runSubscriptionLifecycleSweep } = require('../jobs/subscriptionLifecycle.job');

let scheduledWorker = null;
let quotaResumeTimer = null;

/**
 * Core business processor for scheduled batch jobs.
 * @param {import('bullmq').Job} job
 */
async function processScheduledJob(job) {
  const { name: jobType, data: payload } = job;
  console.log(`[Worker:Scheduled] Starting execution of job ${job.id} (${jobType})`);

  switch (jobType) {
    case 'LATE_FEE_CALCULATION':
      return await runLateFeeCalculation(payload);

    case 'FEE_REMINDER_DISPATCHER':
      return await runFeeReminderDispatcher(payload);

    case 'SUBSCRIPTION_LIFECYCLE_SWEEP':
      return await runSubscriptionLifecycleSweep(payload);

    default:
      throw new UnrecoverableError(`Unknown scheduled job type: ${jobType}`);
  }
}

/**
 * Initializes and starts the BullMQ Scheduled Worker.
 */
function initScheduledWorker() {
  if (process.env.DISABLE_BULLMQ_IDLE_SCHEDULER === 'true' || process.env.USE_MONGO_CRON_LOCK === 'true') {
    console.log('[Worker:Scheduled] Idle BullMQ scheduled worker disabled (Upstash budget mode / Mongo cron lock enabled).');
    return null;
  }

  const status = getRedisStatus();
const quotaDegraded =
    (typeof isRedisQuotaDegraded === 'function' && isRedisQuotaDegraded()) ||
    Boolean(status.quotaDegraded);
  if ((status.degraded && status.status === 'UNCONFIGURED') || quotaDegraded) {
    return null;
  }

  if (scheduledWorker) {
    return scheduledWorker;
  }

  const connection = createIsolatedRedisConnection('scheduled-worker');
  if (!connection) {
    return null;
  }

  try {
    scheduledWorker = new Worker(QUEUES.SCHEDULED, processScheduledJob, {
      connection,
      concurrency: 1, // Single job at a time per worker instance
      drainDelay: Math.max(10, Number(process.env.BULLMQ_SCHEDULED_DRAIN_DELAY_SEC || 180)),
      stalledInterval: Math.max(30000, Number(process.env.BULLMQ_STALLED_INTERVAL_MS || 300000)),
      lockDuration: 60000,
    });
    const maxBlockSec = Math.max(10, Number(process.env.BULLMQ_SCHEDULED_MAX_BLOCK_SEC || 120));
    Object.defineProperty(scheduledWorker, 'maximumBlockTimeout', {
      get: () => maxBlockSec,
      configurable: true,
    });

    scheduledWorker.on('completed', (job, result) => {
      console.log(`[Worker:Scheduled] Job ${job.id} (${job.name}) completed successfully.`);
    });

    scheduledWorker.on('failed', (job, err) => {
      console.error(`[Worker:Scheduled] Job ${job?.id} (${job?.name}) failed: ${err.message}`);
    });

    scheduledWorker.on('error', (err) => {
      const msg = String(err?.message || err || '');
      const lower = msg.toLowerCase();
      if (lower.includes('limit exceeded') || lower.includes('max requests') || lower.includes('quota')) {
        if (scheduledWorker && !quotaResumeTimer) {
          console.warn(`[Worker:Scheduled] Redis quota degraded (${msg}); pausing worker for 5m backoff.`);
          scheduledWorker.pause().catch(() => {});
          quotaResumeTimer = setTimeout(() => {
            quotaResumeTimer = null;
            if (scheduledWorker && !isRedisQuotaDegraded() && getRedisStatus().ready) {
              scheduledWorker.resume();
              console.log('[Worker:Scheduled] Resuming worker after Redis quota backoff.');
            }
          }, 5 * 60 * 1000);
          if (typeof quotaResumeTimer.unref === 'function') quotaResumeTimer.unref();
        }
        return;
      }
      console.warn(`[Worker:Scheduled] Worker connection warning: ${msg}`);
    });

    console.log(`[Worker:Scheduled] BullMQ Scheduled Worker initialized (concurrency: 1, maxBlockTimeout: ${maxBlockSec}s).`);
    return scheduledWorker;
  } catch (err) {
    console.warn(`[Worker:Scheduled] Failed to initialize scheduled worker: ${err.message}`);
    return null;
  }
}

/**
 * Closes the scheduled worker gracefully.
 */
async function closeScheduledWorker() {
  if (quotaResumeTimer) {
    clearTimeout(quotaResumeTimer);
    quotaResumeTimer = null;
  }
  if (scheduledWorker) {
    await scheduledWorker.close();
    scheduledWorker = null;
  }
}

module.exports = {
  initScheduledWorker,
  closeScheduledWorker,
  processScheduledJob,
};
