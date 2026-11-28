/**
 * Idempotent Migration: Backfill canonical timestamp field for AuditLog records
 *
 * For any legacy AuditLog record where `timestamp` is missing or null:
 * 1. If `createdAt` is a valid Date, sets `timestamp = createdAt`.
 * 2. If `createdAt` is missing, extracts the MongoDB ObjectId timestamp via `_id.getTimestamp()`.
 * 3. Never deletes or mutates existing historical audit event payloads.
 */

const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const AuditLog = require('../models/AuditLog');

async function migrateAuditLogTimestamps(isDryRun = false) {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/q2-connect';
  let connectedHere = false;

  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(uri);
    connectedHere = true;
    console.log('[Migration] Connected to MongoDB at', uri);
  }

  try {
    const unindexedLogs = await AuditLog.find({
      $or: [
        { timestamp: { $exists: false } },
        { timestamp: null },
      ],
    }).lean();

    console.log(`[Migration] Found ${unindexedLogs.length} audit records needing canonical timestamp backfill.`);

    let updatedCount = 0;
    for (const log of unindexedLogs) {
      let resolvedDate = null;
      if (log.createdAt && !isNaN(new Date(log.createdAt).getTime())) {
        resolvedDate = new Date(log.createdAt);
      } else if (log._id && typeof log._id.getTimestamp === 'function') {
        resolvedDate = log._id.getTimestamp();
      } else {
        resolvedDate = new Date();
      }

      if (!isDryRun) {
        await AuditLog.updateOne(
          { _id: log._id },
          { $set: { timestamp: resolvedDate } }
        );
      }
      updatedCount++;
    }

    console.log(`[Migration] ${isDryRun ? 'DRY RUN: Would update' : 'Successfully backfilled'} ${updatedCount} audit logs with canonical timestamps.`);
    return { success: true, count: updatedCount };
  } catch (error) {
    console.error('[Migration] Error migrating audit logs:', error);
    throw error;
  } finally {
    if (connectedHere) {
      await mongoose.disconnect();
      console.log('[Migration] Disconnected from MongoDB.');
    }
  }
}

if (require.main === module) {
  const isDryRun = process.argv.includes('--dry-run');
  migrateAuditLogTimestamps(isDryRun)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { migrateAuditLogTimestamps };
