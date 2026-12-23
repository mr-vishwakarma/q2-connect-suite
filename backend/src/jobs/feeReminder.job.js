/**
 * Distributed Fee Reminder Dispatcher Job
 * 
 * Identifies eligible unpaid fees and enqueues individual idempotent email reminder jobs.
 * Replaces the unsafe in-memory OOM loop in cronJobs.js with:
 * - Bounded cursor streaming (batchSize: 250)
 * - Concise projections (no deep populate in dispatcher)
 * - Deterministic job IDs (fee-reminder:{feeId}:{date}) to prevent duplicate scheduling
 * - Durable MongoDB-level idempotency via lastReminderSentAt
 * - Bounded payload passing (IDs only, no large documents in Redis)
 */

const Fee = require('../models/Fee');
const { addEmailJobsBulk } = require('../queues/queueManager');

/**
 * Scans unpaid fees and dispatches reminder jobs to the email queue.
 * @param {object} [options]
 * @returns {Promise<{ scannedCount: number, enqueuedCount: number, skippedCount: number, durationMs: number }>}
 */
async function runFeeReminderDispatcher(options = {}) {
  const startTime = Date.now();
  console.log('[Job: FeeReminderDispatcher] Starting distributed fee reminder scan...');

  let scannedCount = 0;
  let enqueuedCount = 0;
  let skippedCount = 0;

  try {
    const today = new Date();
    const currentDateStr = today.toISOString().slice(0, 10); // YYYY-MM-DD
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    // Stream overdue and unpaid fees with projection
    const filter = {
      status: { $in: ['unpaid', 'partial'] },
      $or: [
        { lastReminderSentAt: null },
        { lastReminderSentAt: { $lt: twentyFourHoursAgo } },
      ],
    };
    if (options.organizationId) {
      filter.organizationId = options.organizationId;
    }

    let feeQuery = Fee.find(filter)
      .select('_id studentId organizationId hostel month amount dueDate status lastReminderSentAt')
      .lean();

    if (options.limit && typeof options.limit === 'number') {
      feeQuery = feeQuery.limit(options.limit);
    }

    const feeCursor = feeQuery.cursor({ batchSize: 250 });
    const BULK_CHUNK_SIZE = 100;
    let chunk = [];

    const flushChunk = async () => {
      if (chunk.length === 0) return;
      const toFlush = chunk;
      chunk = [];
      try {
        const res = await addEmailJobsBulk(toFlush, BULK_CHUNK_SIZE);
        enqueuedCount += res?.enqueuedCount || 0;
        skippedCount += res?.skippedCount || 0;
      } catch (enqueueErr) {
        console.warn(`[Job: FeeReminderDispatcher] Bulk enqueue failed:`, enqueueErr.message);
        skippedCount += toFlush.length;
      }
    };

    for await (const fee of feeCursor) {
      scannedCount++;

      // Construct deterministic job ID: unique per fee and date
      const deterministicJobId = `fee-reminder:${fee._id}:${currentDateStr}`;

      // Bounded payload: pass IDs and minimal metadata only
      const emailPayload = {
        type: 'FEE_REMINDER',
        feeId: fee._id.toString(),
        organizationId: fee.organizationId ? fee.organizationId.toString() : null,
        studentId: fee.studentId ? fee.studentId.toString() : null,
        month: fee.month,
        amount: fee.amount,
        reminderDate: currentDateStr,
      };

      chunk.push({
        name: 'FEE_REMINDER',
        data: emailPayload,
        opts: { jobId: deterministicJobId },
      });

      if (chunk.length >= BULK_CHUNK_SIZE) {
        await flushChunk();
      }
    }

    await flushChunk();

    const durationMs = Date.now() - startTime;
    console.log(`[Job: FeeReminderDispatcher] Scan finished in ${durationMs}ms. Scanned: ${scannedCount}, Enqueued: ${enqueuedCount}, Skipped: ${skippedCount}`);

    return { scannedCount, enqueuedCount, skippedCount, durationMs };
  } catch (error) {
    console.error('[Job: FeeReminderDispatcher] Dispatcher error:', error);
    throw error;
  }
}

module.exports = {
  runFeeReminderDispatcher,
};
