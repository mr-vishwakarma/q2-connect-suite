/**
 * Strictly READ-ONLY MongoDB Atlas Query Execution Benchmark (.explain('executionStats'))
 *
 * Captures baseline stage, executionTimeMillis, totalDocsExamined, and totalKeysExamined
 * across representative queries without mutating any data or indexes.
 */

const fs = require('fs');
const path = require('path');
const dns = require('dns');

const envCandidates = [
  process.env.DOTENV_CONFIG_PATH,
  path.resolve(__dirname, '../../.env'),
].filter(Boolean);

for (const candidate of envCandidates) {
  if (fs.existsSync(candidate)) {
    require('dotenv').config({ path: candidate });
    break;
  }
}
require('dotenv').config();

try {
  dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);
} catch {
  // Non-fatal DNS fallback
}

const mongoose = require('mongoose');
mongoose.set('autoIndex', false);

const Organization = require('../models/Organization');
const User = require('../models/User');
const Subscription = require('../models/Subscription');
const Fee = require('../models/Fee');
const Notification = require('../models/Notification');
const Student = require('../models/Student');
const AuditLog = require('../models/AuditLog');

function extractWinningStage(plan) {
  if (!plan || typeof plan !== 'object') {
    return { stage: 'UNKNOWN', indexName: null, stages: [] };
  }
  const stages = [];
  let indexName = null;

  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (node.stage) stages.push(node.stage);
    if (node.indexName && !indexName) indexName = node.indexName;
    if (node.inputStage) walk(node.inputStage);
    if (Array.isArray(node.inputStages)) {
      node.inputStages.forEach(walk);
    }
    if (node.shards && Array.isArray(node.shards)) {
      node.shards.forEach((s) => walk(s.winningPlan || s));
    }
  }

  walk(plan);
  return {
    stage: stages.join(' -> ') || 'UNKNOWN',
    indexName: indexName || 'NONE',
  };
}

async function runExplainProbe(name, collection, queryPromise) {
  const explainResult = await Promise.race([
    queryPromise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`Explain timed out after 10000ms for ${name}`)), 10000)
    ),
  ]);

  const execStats = explainResult?.executionStats || {};
  const winningPlan = explainResult?.queryPlanner?.winningPlan || {};
  const planSummary = extractWinningStage(winningPlan);

  return {
    name,
    collection,
    stage: planSummary.stage,
    indexName: planSummary.indexName,
    executionTimeMillis: execStats.executionTimeMillis ?? null,
    totalDocsExamined: execStats.totalDocsExamined ?? null,
    totalKeysExamined: execStats.totalKeysExamined ?? null,
    nReturned: execStats.nReturned ?? null,
  };
}

async function main() {
  const mongoUri = (process.env.MONGODB_URI || '').trim();
  if (!mongoUri) {
    console.warn('[Benchmark:Explain] MONGODB_URI is not set in environment/.env; skipping live Atlas probe.');
    return;
  }

  let connected = false;
  try {
    console.log('[Benchmark:Explain] Connecting read-only to MongoDB Atlas (timeout 10s)...');
    await mongoose.connect(mongoUri, {
      autoIndex: false,
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
      socketTimeoutMS: 15000,
      maxPoolSize: 3,
      readPreference: 'secondaryPreferred',
    });
    connected = true;
    console.log(`[Benchmark:Explain] Connected to ${mongoose.connection.host} (db: ${mongoose.connection.name})`);

    const sampleOrg = await Organization.findOne().select('_id').lean();
    const orgId = sampleOrg?._id || new mongoose.Types.ObjectId();
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const probeToken = 'probe_nonexistent_sha256_token_0000';

    const probes = [
      {
        name: 'User.resetPasswordToken_lookup',
        collection: 'users',
        run: () =>
          User.find({ resetPasswordToken: probeToken })
            .limit(1)
            .explain('executionStats'),
      },
      {
        name: 'User.activationToken_lookup',
        collection: 'users',
        run: () =>
          User.find({ activationToken: probeToken })
            .limit(1)
            .explain('executionStats'),
      },
      {
        name: 'User.auth_token_or_lookup',
        collection: 'users',
        run: () =>
          User.find({
            $or: [
              { resetPasswordToken: probeToken },
              { activationToken: probeToken },
              { 'activeResetTokens.token': probeToken },
            ],
          })
            .limit(1)
            .explain('executionStats'),
      },
      {
        name: 'Subscription.orderId_lookup',
        collection: 'subscriptions',
        run: () =>
          Subscription.find({ orderId: 'order_probe_nonexistent_0000' })
            .limit(1)
            .explain('executionStats'),
      },
      {
        name: 'Subscription.checkout_or_orderId_lookup',
        collection: 'subscriptions',
        run: () =>
          Subscription.find({
            $or: [
              { 'pendingCheckout.orderId': 'order_probe_nonexistent_0000' },
              { orderId: 'order_probe_nonexistent_0000' },
            ],
          })
            .limit(1)
            .explain('executionStats'),
      },
      {
        name: 'Fee.reminder_scan',
        collection: 'fees',
        run: () =>
          Fee.find({
            status: { $in: ['unpaid', 'partial'] },
            $or: [
              { lastReminderSentAt: null },
              { lastReminderSentAt: { $lt: twentyFourHoursAgo } },
            ],
          })
            .limit(250)
            .explain('executionStats'),
      },
      {
        name: 'Notification.admin_org_sort',
        collection: 'notifications',
        run: () =>
          Notification.find({ organizationId: orgId })
            .sort({ createdAt: -1, _id: -1 })
            .limit(50)
            .explain('executionStats'),
      },
      {
        name: 'Student.roster_org_sort',
        collection: 'students',
        run: () =>
          Student.find({ organizationId: orgId, isActive: { $ne: false } })
            .sort({ createdAt: -1, _id: -1 })
            .limit(50)
            .explain('executionStats'),
      },
      {
        name: 'AuditLog.global_sort',
        collection: 'auditlogs',
        run: () =>
          AuditLog.find()
            .sort({ createdAt: -1, _id: -1 })
            .limit(50)
            .explain('executionStats'),
      },
    ];

    const results = [];
    for (const p of probes) {
      try {
        const metrics = await runExplainProbe(p.name, p.collection, p.run());
        results.push(metrics);
      } catch (probeErr) {
        results.push({
          name: p.name,
          collection: p.collection,
          error: probeErr.message,
        });
      }
    }

    console.log('\n[Benchmark:Explain] Baseline executionStats:');
    for (const r of results) {
      if (r.error) {
        console.log(`  - ${r.name} (${r.collection}): ERROR ${r.error}`);
      } else {
        console.log(
          `  - ${r.name} (${r.collection}): stage=${r.stage} | index=${r.indexName} | executionTimeMillis=${r.executionTimeMillis} | totalDocsExamined=${r.totalDocsExamined} | totalKeysExamined=${r.totalKeysExamined} | nReturned=${r.nReturned}`
        );
      }
    }
  } catch (err) {
    console.warn(`[Benchmark:Explain] Atlas connection/probe aborted cleanly: ${err.message}`);
  } finally {
    if (connected || mongoose.connection.readyState !== 0) {
      await mongoose.disconnect().catch(() => {});
    }
  }
}

main();
