/**
 * Distributed Queue Manager (BullMQ)
 * 
 * Manages BullMQ Queues with:
 * - Deterministic job IDs for duplicate prevention
 * - Bounded retry policies (exponential backoff)
 * - Strict job retention limits to protect Redis memory
 * - Non-fatal degraded mode fallback if Redis is unavailable
 */

const { Queue } = require('bullmq');
const { getRedisClient, getRedisStatus, isRedisQuotaDegraded } = require('../config/redis');

function checkQuotaDegraded(status) {
  if (typeof isRedisQuotaDegraded === 'function') {
    return isRedisQuotaDegraded();
  }
  return Boolean(status?.quotaDegraded);
}

// Default queue names
const QUEUES = {
  EMAIL: 'email-queue',
  SCHEDULED: 'scheduled-queue',
};

// Standard bounded job configuration
const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 2000,
  },
  removeOnComplete: {
    age: 24 * 3600, // 24 hours
    count: 500,     // Max 500 completed jobs kept in Redis
  },
  removeOnFail: {
    age: 7 * 24 * 3600, // 7 days
    count: 1000,        // Max 1000 failed jobs kept for operator inspection
  },
};

let emailQueue = null;
let scheduledQueue = null;

/**
 * Initializes BullMQ queues if Redis is available.
 */
function initQueues() {
  const status = getRedisStatus();
  if (status.degraded && status.status === 'UNCONFIGURED') {
    return { emailQueue: null, scheduledQueue: null };
  }

  const connection = getRedisClient();
  if (!connection) {
    return { emailQueue: null, scheduledQueue: null };
  }

  try {
    if (!emailQueue) {
      emailQueue = new Queue(QUEUES.EMAIL, {
        connection,
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      });
      emailQueue.on('error', (err) => {
        console.warn(`[Queue: ${QUEUES.EMAIL}] Queue error: ${err.message}`);
      });
    }

    if (!scheduledQueue) {
      scheduledQueue = new Queue(QUEUES.SCHEDULED, {
        connection,
        defaultJobOptions: {
          ...DEFAULT_JOB_OPTIONS,
          attempts: 2, // Scheduled batch tasks retry at most once
        },
      });
      scheduledQueue.on('error', (err) => {
        console.warn(`[Queue: ${QUEUES.SCHEDULED}] Queue error: ${err.message}`);
      });
    }
  } catch (err) {
    console.warn(`[QueueManager] Error initializing BullMQ queues: ${err.message}`);
  }

  return { emailQueue, scheduledQueue };
}

/**
 * Enqueues an email job. If Redis is degraded/unavailable, handles gracefully.
 * 
 * @param {string} jobType - e.g. 'STUDENT_CREDENTIALS', 'FEE_REMINDER', 'PASSWORD_RESET'
 * @param {object} payload - Concise payload (IDs + minimal metadata only)
 * @param {object} options - Optional BullMQ JobOptions (e.g. deterministic jobId)
 */
/**
 * Executes a degraded mode transactional email with bounded exponential retries.
 */
async function executeDegradedEmailWithRetry(jobType, payload, fallbackJobId) {
  const maxAttempts = 3;
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const emailUtils = require('../utils/email');
      switch (jobType) {
        case 'STUDENT_CREDENTIALS':
          await emailUtils.sendStudentCredentials(payload);
          break;
        case 'STUDENT_WELCOME_ACTIVATION': {
          const Student = require('../models/Student');
          const mongoose = require('mongoose');
          const targetStudentId = payload.studentDocId || payload.studentId;
          await emailUtils.sendStudentWelcomeEmail(payload);

          if (targetStudentId) {
            const query = mongoose.Types.ObjectId.isValid(targetStudentId)
              ? { _id: targetStudentId }
              : { studentCode: targetStudentId };
            await Student.updateOne(query, {
              $set: { welcomeEmailStatus: 'sent', welcomeEmailSentAt: new Date(), welcomeEmailError: null },
            });
          }
          break;
        }
        case 'PASSWORD_RESET':
          await emailUtils.sendPasswordResetEmail(payload);
          break;
        case 'MESS_REQUEST_UPDATE':
          await emailUtils.sendMessRequestUpdate(payload);
          break;
        case 'ADMIN_NEW_STUDENT_REGISTERED':
          await emailUtils.sendAdminNewStudentRegisteredNotification(payload);
          break;
        case 'SECONDARY_ADMIN_WELCOME': {
          const User = require('../models/User');
          const adminUserId = payload.adminUserId;
          await emailUtils.sendSecondaryAdminWelcomeEmail(payload);
          if (adminUserId) {
            await User.updateOne(
              { _id: adminUserId },
              { $set: { invitationEmailStatus: 'sent', invitationEmailSentAt: new Date(), invitationEmailError: null } }
            );
          }
          break;
        }
        case 'ADMIN_ACTION_OTP':
          await emailUtils.sendAdminActionOtpEmail(payload);
          break;
        case 'STUDENT_ANNOUNCEMENT':
          await emailUtils.sendStudentAnnouncementEmail(payload);
          break;
        case 'SUPPORT_TICKET_CREATED':
          await emailUtils.sendSupportTicketCreatedEmail(payload);
          break;
        case 'SUPPORT_TICKET_REPLY':
          await emailUtils.sendSupportTicketReplyEmail(payload);
          break;
        case 'SUPPORT_TICKET_STATUS_CHANGED':
          await emailUtils.sendSupportTicketStatusChangedEmail(payload);
          break;
        case 'FEE_REMINDER': {
          const { processEmailJob } = require('../workers/email.worker');
          await processEmailJob({ name: 'FEE_REMINDER', data: payload, id: fallbackJobId });
          break;
        }
        default:
          console.warn(`[QueueManager:Degraded] Unhandled degraded email type: ${jobType}`);
      }

      // Successful dispatch
      return { success: true, attempts: attempt };
    } catch (err) {
      lastError = err;
      console.warn(`[QueueManager:Degraded] Attempt ${attempt}/${maxAttempts} for ${jobType} failed: ${err.message}`);

      // If permanent failure (auth error or rejected recipient), do not retry
      if (err.status === 'SMTP_AUTHENTICATION_FAILED' || err.status === 'MESSAGE_REJECTED' || err.status === 'CONFIGURATION_MISSING') {
        break;
      }

      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
      }
    }
  }

  // All retries exhausted
  console.error(`[QueueManager:Degraded] All ${maxAttempts} attempts for ${jobType} failed: ${lastError?.message}`);
  if (jobType === 'STUDENT_WELCOME_ACTIVATION') {
    try {
      const Student = require('../models/Student');
      const mongoose = require('mongoose');
      const targetStudentId = payload.studentDocId || payload.studentId;
      if (targetStudentId) {
        const query = mongoose.Types.ObjectId.isValid(targetStudentId)
          ? { _id: targetStudentId }
          : { studentCode: targetStudentId };
        await Student.updateOne(query, {
          $set: { welcomeEmailStatus: 'failed', welcomeEmailError: lastError?.message || 'Delivery failed' },
        });
      }
    } catch (dbErr) {
      // Non-fatal
    }
  } else if (jobType === 'SECONDARY_ADMIN_WELCOME') {
    try {
      const User = require('../models/User');
      if (payload.adminUserId) {
        await User.updateOne(
          { _id: payload.adminUserId },
          { $set: { invitationEmailStatus: 'failed', invitationEmailError: lastError?.message || 'Delivery failed' } }
        );
      }
    } catch (dbErr) {
      // Non-fatal
    }
  }

  return { success: false, error: lastError?.message };
}

/**
 * Enqueues an email job. If Redis is degraded/unavailable, handles gracefully with bounded retries.
 * 
 * @param {string} jobType - e.g. 'STUDENT_CREDENTIALS', 'FEE_REMINDER', 'PASSWORD_RESET'
 * @param {object} payload - Concise payload (IDs + minimal metadata only)
 * @param {object} options - Optional BullMQ JobOptions (e.g. deterministic jobId)
 */
function resolveJobId(jobType, options = {}) {
  if (options.jobId && options.allowDuplicate !== true) {
    return String(options.jobId);
  }
  if (options.jobId && options.allowDuplicate === true) {
    return `${options.jobId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  }
  return `${jobType.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function addEmailJob(jobType, payload, options = {}) {
  initQueues();

  const status = getRedisStatus();
  if (emailQueue && status.ready && !status.degraded && !checkQuotaDegraded(status)) {
    try {
      const deterministicJobId = resolveJobId(jobType, options);
      const { allowDuplicate, ...bullOptions } = options;

      const job = await emailQueue.add(jobType, payload, {
        ...DEFAULT_JOB_OPTIONS,
        ...bullOptions,
        jobId: deterministicJobId,
      });
      return { success: true, jobId: job.id, queued: true };
    } catch (err) {
      console.warn(`[QueueManager] Failed to enqueue to Redis (${err.message}). Falling back to degraded mode.`);
    }
  }

  // Degraded Mode Fallback:
  // Execute transactional emails in the background with bounded exponential retries
  const fallbackJobId = `deg-email-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  setImmediate(() => {
    executeDegradedEmailWithRetry(jobType, payload, fallbackJobId).catch((err) => {
      console.error(`[QueueManager:Degraded] Critical unhandled error in fallback runner: ${err.message}`);
    });
  });

  return {
    success: true,
    jobId: fallbackJobId,
    queued: false,
    degraded: true,
  };
}

/**
 * Enqueues email jobs in bounded chunks using BullMQ queue.addBulk to slash Redis round-trips.
 * Preserves caller-supplied deterministic options.jobId unless allowDuplicate === true.
 *
 * @param {Array<{ name: string, data: object, opts?: object }>} jobs
 * @param {number} [chunkSize=100]
 */
async function addEmailJobsBulk(jobs = [], chunkSize = 100) {
  if (!Array.isArray(jobs) || jobs.length === 0) {
    return { success: true, enqueuedCount: 0, skippedCount: 0, queued: true };
  }

  initQueues();
  const status = getRedisStatus();
  const safeChunkSize = Math.max(1, Math.min(250, Number(chunkSize) || 100));

  let enqueuedCount = 0;
  let skippedCount = 0;

  if (emailQueue && status.ready && !status.degraded && !checkQuotaDegraded(status) && typeof emailQueue.addBulk === 'function') {
    for (let i = 0; i < jobs.length; i += safeChunkSize) {
      const chunk = jobs.slice(i, i + safeChunkSize).map((item) => {
        const opts = item.opts || {};
        const { allowDuplicate, ...bullOptions } = opts;
        return {
          name: item.name,
          data: item.data,
          opts: {
            ...DEFAULT_JOB_OPTIONS,
            ...bullOptions,
            jobId: resolveJobId(item.name, opts),
          },
        };
      });

      try {
        await emailQueue.addBulk(chunk);
        enqueuedCount += chunk.length;
      } catch (err) {
        console.warn(`[QueueManager] addBulk chunk failed (${err.message}); falling back to per-job enqueue.`);
        for (const item of jobs.slice(i, i + safeChunkSize)) {
          const res = await addEmailJob(item.name, item.data, item.opts || {});
          if (res?.success) enqueuedCount++;
          else skippedCount++;
        }
      }
    }
    return { success: true, enqueuedCount, skippedCount, queued: true };
  }

  // Degraded fallback when Redis is unavailable or quota-exhausted
  for (const item of jobs) {
    const res = await addEmailJob(item.name, item.data, item.opts || {});
    if (res?.success) enqueuedCount++;
    else skippedCount++;
  }
  return { success: true, enqueuedCount, skippedCount, queued: false, degraded: true };
}

/**
 * Enqueues a scheduled batch job.
 * 
 * @param {string} jobType - 'LATE_FEE_CALCULATION' or 'FEE_REMINDER_DISPATCHER'
 * @param {object} payload - Bounded payload
 * @param {object} options - BullMQ JobOptions (e.g. repeat or jobId)
 */
async function addScheduledJob(jobType, payload = {}, options = {}) {
  initQueues();

  if (scheduledQueue && getRedisStatus().ready) {
    try {
      const job = await scheduledQueue.add(jobType, payload, {
        ...DEFAULT_JOB_OPTIONS,
        ...options,
      });
      return { success: true, jobId: job.id, queued: true };
    } catch (err) {
      console.warn(`[QueueManager] Scheduled job enqueue warning: ${err.message}`);
    }
  }

  return {
    success: false,
    queued: false,
    degraded: true,
    message: 'Redis unavailable; scheduled job queued in degraded state',
  };
}

/**
 * Retrieves summary metrics of queues for health checks and observability.
 */
async function getQueueMetrics() {
  const status = getRedisStatus();
  if (!status.ready || !emailQueue) {
    return {
      status: status.degraded ? 'DEGRADED' : 'UNCONFIGURED',
      emailQueue: { waiting: 0, active: 0, completed: 0, failed: 0 },
      scheduledQueue: { waiting: 0, active: 0, completed: 0, failed: 0 },
    };
  }

  try {
    const [emailCounts, scheduledCounts] = await Promise.all([
      emailQueue.getJobCounts('waiting', 'active', 'completed', 'failed'),
      scheduledQueue.getJobCounts('waiting', 'active', 'completed', 'failed'),
    ]);

    return {
      status: 'HEALTHY',
      emailQueue: emailCounts,
      scheduledQueue: scheduledCounts,
    };
  } catch (err) {
    return {
      status: 'DEGRADED',
      error: err.message,
    };
  }
}

/**
 * Gracefully shuts down queues.
 */
async function closeQueues() {
  const promises = [];
  if (emailQueue) {
    promises.push(emailQueue.close().catch(() => {}));
    emailQueue = null;
  }
  if (scheduledQueue) {
    promises.push(scheduledQueue.close().catch(() => {}));
    scheduledQueue = null;
  }
  await Promise.allSettled(promises);
}

module.exports = {
  QUEUES,
  DEFAULT_JOB_OPTIONS,
  initQueues,
  addEmailJob,
  addEmailJobsBulk,
  executeDegradedEmailWithRetry,
  addScheduledJob,
  getQueueMetrics,
  closeQueues,
};
