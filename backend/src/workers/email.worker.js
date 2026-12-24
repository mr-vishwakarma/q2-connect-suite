/**
 * BullMQ Email Worker
 * 
 * Responsibilities:
 * - Bounded concurrency (concurrency: 5)
 * - Rate limiting (max 10 emails/sec) to avoid external provider throttling
 * - Tenant isolation verification on every job execution
 * - Permanent failure classification using BullMQ's UnrecoverableError
 * - Durable idempotency recording in MongoDB
 */

const { Worker, UnrecoverableError } = require('bullmq');
const { QUEUES } = require('../queues/queueManager');
const { getRedisStatus, isRedisQuotaDegraded, createIsolatedRedisConnection } = require('../config/redis');
const Fee = require('../models/Fee');
const Student = require('../models/Student');
const User = require('../models/User');
const emailUtils = require('../utils/email');

let emailWorker = null;
let quotaResumeTimer = null;

/**
 * Core business processor for individual email jobs.
 * @param {import('bullmq').Job} job
 */
async function processEmailJob(job) {
  const { name: jobType, data: payload } = job;
  console.log(`[Worker:Email] Processing job ${job.id} (type: ${jobType})`);

  if (!payload) {
    throw new UnrecoverableError('Empty job payload is unrecoverable');
  }

  switch (jobType) {
    case 'FEE_REMINDER': {
      const { feeId, organizationId, studentId, month, amount } = payload;
      if (!feeId) {
        throw new UnrecoverableError('feeId is required for FEE_REMINDER');
      }

      // 1. Tenant Safety: Verify fee belongs to organization
      const feeQuery = { _id: feeId };
      if (organizationId) {
        feeQuery.organizationId = organizationId;
      }

      const fee = await Fee.findOne(feeQuery).lean();
      if (!fee) {
        throw new UnrecoverableError(`Fee record ${feeId} not found or tenant boundary violated`);
      }

      if (fee.status === 'paid') {
        console.log(`[Worker:Email] Fee ${feeId} is already paid. Skipping reminder.`);
        return { skipped: true, reason: 'ALREADY_PAID' };
      }

      // Check durable idempotency: was a reminder already sent today?
      if (fee.lastReminderSentAt) {
        const hoursSinceLastReminder = (Date.now() - new Date(fee.lastReminderSentAt).getTime()) / (1000 * 60 * 60);
        if (hoursSinceLastReminder < 20) {
          console.log(`[Worker:Email] Fee ${feeId} reminder already sent ${hoursSinceLastReminder.toFixed(1)}h ago. Skipping.`);
          return { skipped: true, reason: 'IDEMPOTENT_DUPLICATE_SUPPRESSED' };
        }
      }

      // 2. Load student with tenant isolation
      const studentQuery = { _id: fee.studentId || studentId };
      if (organizationId) {
        studentQuery.organizationId = organizationId;
      }
      const student = await Student.findOne(studentQuery).lean();
      if (!student || !student.email) {
        throw new UnrecoverableError(`Student ${studentId} missing or has no email address`);
      }

      // 3. Dispatch Email via standardized branded template
      try {
        await emailUtils.sendFeeReminderEmail({
          to: student.email,
          studentName: student.name,
          month: month || fee.month,
          amount: amount || fee.amount,
          hostelName: student.hostel || 'Hostel',
          correlationId: `fee-reminder-${fee._id}-${Date.now()}`,
        });
      } catch (err) {
        // Classify error: if invalid recipient or DNS format error, do not retry indefinitely
        if (err.responseCode && err.responseCode >= 500 && err.responseCode < 600) {
          throw new UnrecoverableError(`Permanent delivery error (${err.responseCode}): ${err.message}`);
        }
        // Transient network/timeout error: throw standard error for BullMQ retry backoff
        throw err;
      }

      // 4. Record durable MongoDB idempotency state
      await Fee.updateOne(
        { _id: fee._id },
        { $set: { lastReminderSentAt: new Date() } }
      );

      return { success: true, recipient: student.email, feeId: fee._id };
    }

    case 'STUDENT_CREDENTIALS': {
      const { to, name, username, password, resetLink } = payload;
      if (!to || !username || !password) {
        throw new UnrecoverableError('Missing required credential payload fields (to, username, password)');
      }
      await emailUtils.sendStudentCredentials({ to, name, username, password, resetLink });
      return { success: true, recipient: to };
    }

    case 'STUDENT_WELCOME_ACTIVATION': {
      const { to, activationLink, studentDocId, studentId } = payload;
      const targetStudentId = studentDocId || studentId;
      if (!to || !activationLink) {
        throw new UnrecoverableError('Missing required welcome activation payload fields (to, activationLink)');
      }
      try {
        await emailUtils.sendStudentWelcomeEmail(payload);
        if (targetStudentId) {
          await Student.updateOne(
            { _id: targetStudentId },
            { $set: { welcomeEmailStatus: 'sent', welcomeEmailSentAt: new Date(), welcomeEmailError: null } }
          );
        }
      } catch (err) {
        if (targetStudentId) {
          await Student.updateOne(
            { _id: targetStudentId },
            { $set: { welcomeEmailStatus: 'failed', welcomeEmailError: err.message } }
          );
        }
        throw err;
      }
      return { success: true, recipient: to };
    }

    case 'PASSWORD_RESET': {
      const { to, resetLink, correlationId } = payload;
      if (!to || !resetLink) {
        throw new UnrecoverableError('Missing required password reset fields (to, resetLink)');
      }
      await emailUtils.sendPasswordResetEmail({ to, resetLink, correlationId });
      return { success: true, recipient: to };
    }

    case 'MESS_REQUEST_UPDATE': {
      const { to, name, status, leavingDate, returnDate, adminMessage } = payload;
      if (!to || !status) {
        throw new UnrecoverableError('Missing required mess request fields');
      }
      await emailUtils.sendMessRequestUpdate({ to, name, status, leavingDate, returnDate, adminMessage });
      return { success: true, recipient: to };
    }

    case 'ADMIN_NEW_STUDENT_REGISTERED': {
      await emailUtils.sendAdminNewStudentRegisteredNotification(payload);
      return { success: true, recipient: payload.to };
    }

    case 'SECONDARY_ADMIN_WELCOME': {
      const { to, activationLink, adminUserId } = payload;
      if (!to || !activationLink) {
        throw new UnrecoverableError('Missing required admin invitation payload fields (to, activationLink)');
      }
      try {
        await emailUtils.sendSecondaryAdminWelcomeEmail(payload);
        if (adminUserId) {
          await User.updateOne(
            { _id: adminUserId },
            { $set: { invitationEmailStatus: 'sent', invitationEmailSentAt: new Date(), invitationEmailError: null } }
          );
        }
      } catch (err) {
        if (adminUserId) {
          await User.updateOne(
            { _id: adminUserId },
            { $set: { invitationEmailStatus: 'failed', invitationEmailError: err.message } }
          );
        }
        if (err.status === 'CONFIGURATION_MISSING' || err.status === 'MESSAGE_REJECTED') {
          throw new UnrecoverableError(`Permanent admin invitation error: ${err.message}`);
        }
        throw err;
      }
      return { success: true, recipient: to };
    }

    case 'ADMIN_ACTION_OTP': {
      const { to, otp } = payload;
      if (!to || !otp) {
        throw new UnrecoverableError('Missing required admin action OTP payload fields (to, otp)');
      }
      await emailUtils.sendAdminActionOtpEmail(payload);
      return { success: true, recipient: to };
    }

    case 'STUDENT_ANNOUNCEMENT': {
      if (!payload.to || !payload.announcementTitle) {
        throw new UnrecoverableError('Missing required announcement fields (to, announcementTitle)');
      }
      await emailUtils.sendStudentAnnouncementEmail(payload);
      return { success: true, recipient: payload.to };
    }

    case 'SUPPORT_TICKET_CREATED': {
      if (!payload.to || !payload.ticketNumber) {
        throw new UnrecoverableError('Missing required support ticket created fields (to, ticketNumber)');
      }
      await emailUtils.sendSupportTicketCreatedEmail(payload);
      return { success: true, recipient: payload.to };
    }

    case 'SUPPORT_TICKET_REPLY': {
      if (!payload.to || !payload.ticketNumber) {
        throw new UnrecoverableError('Missing required support ticket reply fields (to, ticketNumber)');
      }
      await emailUtils.sendSupportTicketReplyEmail(payload);
      return { success: true, recipient: payload.to };
    }

    case 'SUPPORT_TICKET_STATUS_CHANGED': {
      if (!payload.to || !payload.ticketNumber || !payload.toStatus) {
        throw new UnrecoverableError('Missing required support ticket status fields (to, ticketNumber, toStatus)');
      }
      await emailUtils.sendSupportTicketStatusChangedEmail(payload);
      return { success: true, recipient: payload.to };
    }

    default:
      throw new UnrecoverableError(`Unrecognized email job type: ${jobType}`);
  }
}

/**
 * Initializes and starts the BullMQ Email Worker if Redis is configured.
 */
function initEmailWorker() {
  const status = getRedisStatus();
const quotaDegraded =
    (typeof isRedisQuotaDegraded === 'function' && isRedisQuotaDegraded()) ||
    Boolean(status.quotaDegraded);
  if ((status.degraded && status.status === 'UNCONFIGURED') || quotaDegraded) {
    return null;
  }

  if (emailWorker) {
    return emailWorker;
  }

  const connection = createIsolatedRedisConnection('email-worker');
  if (!connection) {
    return null;
  }

  try {
    emailWorker = new Worker(QUEUES.EMAIL, processEmailJob, {
      connection,
      concurrency: 5, // Bounded concurrency: max 5 parallel email tasks per node instance
      drainDelay: Math.max(5, Number(process.env.BULLMQ_EMAIL_DRAIN_DELAY_SEC || 90)),
      stalledInterval: Math.max(30000, Number(process.env.BULLMQ_STALLED_INTERVAL_MS || 300000)),
      lockDuration: 60000,
      limiter: {
        max: 10,       // Max 10 emails
        duration: 1000 // per second
      },
    });
    const maxBlockSec = Math.max(10, Number(process.env.BULLMQ_EMAIL_MAX_BLOCK_SEC || 60));
    Object.defineProperty(emailWorker, 'maximumBlockTimeout', {
      get: () => maxBlockSec,
      configurable: true,
    });

    emailWorker.on('completed', (job, returnvalue) => {
      console.log(`[Worker:Email] Job ${job.id} completed.`);
    });

    emailWorker.on('failed', (job, err) => {
      console.error(`[Worker:Email] Job ${job?.id} failed after ${job?.attemptsMade} attempts: ${err.message}`);
    });

    let lastWarnTime = 0;
    const pauseForQuotaBackoff = (reason) => {
      if (!emailWorker || quotaResumeTimer) return;
      console.warn(`[Worker:Email] Redis quota degraded (${reason}); pausing worker for 5m backoff.`);
      emailWorker.pause().catch(() => {});
      quotaResumeTimer = setTimeout(() => {
        quotaResumeTimer = null;
        if (emailWorker && !isRedisQuotaDegraded() && getRedisStatus().ready) {
          emailWorker.resume();
          console.log('[Worker:Email] Resuming worker after Redis quota backoff.');
        }
      }, 5 * 60 * 1000);
      if (typeof quotaResumeTimer.unref === 'function') quotaResumeTimer.unref();
    };

    emailWorker.on('error', (err) => {
      const now = Date.now();
      const msg = String(err?.message || err?.code || err || '');
      const lower = msg.toLowerCase();
      if (lower.includes('limit exceeded') || lower.includes('max requests') || lower.includes('quota')) {
        pauseForQuotaBackoff(msg);
        return;
      }
      // Throttle repetitive ECONNRESET / socket close warnings from serverless Redis proxies (e.g. Upstash)
      if (msg.includes('ECONNRESET') || msg.includes('closed') || msg.includes('ETIMEDOUT')) {
        if (now - lastWarnTime > 60000) {
          lastWarnTime = now;
          console.log(`[Worker:Email] Redis proxy socket idle reset (${msg}) — automatically maintaining connection.`);
        }
        return;
      }
      console.warn(`[Worker:Email] Worker connection warning: ${msg}`);
    });

    console.log(`[Worker:Email] BullMQ Email Worker initialized (concurrency: 5, rate: 10/s, maxBlockTimeout: ${maxBlockSec}s).`);
    return emailWorker;
  } catch (err) {
    console.warn(`[Worker:Email] Failed to initialize worker: ${err.message}`);
    return null;
  }
}

/**
 * Closes the email worker gracefully.
 */
async function closeEmailWorker() {
  if (quotaResumeTimer) {
    clearTimeout(quotaResumeTimer);
    quotaResumeTimer = null;
  }
  if (emailWorker) {
    await emailWorker.close();
    emailWorker = null;
  }
}

module.exports = {
  initEmailWorker,
  closeEmailWorker,
  processEmailJob,
};
