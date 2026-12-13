/**
 * Idempotent Migration Script — Hosteliq Rebuild
 *
 * Safely performs:
 * 1. Backfills User.usernameLower for fast indexed logins without altering passwords or roles.
 * 2. Seeds 'student_help_assistant' in Feature Catalog and grants it to active plans priced >= ₹4,000/mo
 *    (keeping plans below ₹4,000 such as STARTER disabled).
 * 3. Syncs OrganizationFeature rows for currently active/trial organizations cleanly.
 * 4. Synchronizes all MongoDB indexes without deleting any historical documents or acceptances.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
const mongoose = require('mongoose');

const User = require('../models/User');
const Plan = require('../models/Plan');
const Subscription = require('../models/Subscription');
const AuthSession = require('../models/AuthSession');
const Complaint = require('../models/Complaint');
const Suggestion = require('../models/Suggestion');
const HostelPolicyVersion = require('../models/HostelPolicyVersion');
const HostelPolicyAcceptance = require('../models/HostelPolicyAcceptance');
const MediaMetadata = require('../models/MediaMetadata');
const { featureService } = require('../services/feature.service');
const { syncOrganizationFeatures } = require('../services/subscriptionLifecycle.service');

async function runMigration() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is required');
  }

  await mongoose.connect(uri, { family: 4, serverSelectionTimeoutMS: 20000 });
  console.log('✅ Connected to MongoDB:', mongoose.connection.name);

  // 1. Backfill usernameLower cleanly
  const usersMissingLower = await User.find({
    username: { $exists: true, $ne: null, $ne: '' },
    $or: [{ usernameLower: { $exists: false } }, { usernameLower: null }, { usernameLower: '' }],
  })
    .select('_id username')
    .lean();

  if (usersMissingLower.length > 0) {
    const bulkOps = usersMissingLower.map((u) => ({
      updateOne: {
        filter: { _id: u._id },
        update: { $set: { usernameLower: String(u.username).trim().toLowerCase() } },
      },
    }));
    await User.bulkWrite(bulkOps);
  }
  console.log(`✅ Backfilled usernameLower for ${usersMissingLower.length} user(s).`);

  // 2. Seed Feature Catalog including student_help_assistant
  await featureService.seedDefaultFeatures();
  console.log('✅ Feature catalog synchronized (including student_help_assistant).');

  // 3. Ensure plans >= ₹4,000 include student_help_assistant and plans < ₹4,000 exclude it
  const plans = await Plan.find({});
  let updatedPlans = 0;
  for (const plan of plans) {
    const eligible = Number(plan.priceMonthly || 0) >= 4000 || ['GROWTH', 'PROFESSIONAL', 'ENTERPRISE'].includes(plan.code);
    const current = new Set(plan.includedFeatures || []);
    const hasKey = current.has('student_help_assistant');

    if (eligible && !hasKey) {
      current.add('student_help_assistant');
      plan.includedFeatures = Array.from(current);
      await plan.save();
      updatedPlans++;
    } else if (!eligible && hasKey && Number(plan.priceMonthly || 0) < 4000) {
      current.delete('student_help_assistant');
      plan.includedFeatures = Array.from(current);
      await plan.save();
      updatedPlans++;
    }
  }
  console.log(`✅ Updated ${updatedPlans} plan(s) for student_help_assistant entitlement.`);

  // 4. Sync active/trial organization features
  const activeSubs = await Subscription.find({ status: { $in: ['ACTIVE', 'TRIAL'] } })
    .populate('planId', 'includedFeatures')
    .select('organizationId planId pricingSnapshot')
    .lean();

  for (const sub of activeSubs) {
    const features = sub.planId?.includedFeatures || sub.pricingSnapshot?.includedFeatures || [];
    await syncOrganizationFeatures(sub.organizationId, features, { enabled: true });
  }
  console.log(`✅ Synced organization features for ${activeSubs.length} active/trial subscription(s).`);

  // 5. Non-destructively deduplicate & canonicalize DRAFT/REVIEW_REQUIRED policy versions (never modifying immutable PUBLISHED hashes)
  const { normalizeStructuredContent } = require('../services/geminiDocument.service');
  const draftVersions = await HostelPolicyVersion.find({
    status: { $in: ['DRAFT', 'REVIEW_REQUIRED'] },
  });
  let cleanedDraftCount = 0;
  for (const draft of draftVersions) {
    if (!draft.structuredContent) continue;
    const normalized = normalizeStructuredContent(draft.structuredContent, {
      defaultTitle: draft.title,
      category: draft.category,
    });
    const beforeJson = JSON.stringify(draft.structuredContent);
    const afterJson = JSON.stringify(normalized);
    if (beforeJson !== afterJson) {
      draft.structuredContent = normalized;
      await draft.save();
      cleanedDraftCount++;
    }
  }
  console.log(`✅ Normalized ${cleanedDraftCount} unpublished draft/review policy version(s).`);

  // 6. Sync Mongoose indexes across updated models
  await Promise.all([
    User.syncIndexes(),
    AuthSession.syncIndexes(),
    Complaint.syncIndexes(),
    Suggestion.syncIndexes(),
    HostelPolicyVersion.syncIndexes(),
    HostelPolicyAcceptance.syncIndexes(),
    MediaMetadata.syncIndexes(),
  ]);
  console.log('✅ Synchronized MongoDB indexes across rebuilt collections.');

  await mongoose.disconnect();
  console.log('✅ Migration complete.');
}

if (require.main === module) {
  runMigration().catch((err) => {
    console.error('❌ Migration failed:', err);
    process.exit(1);
  });
}

module.exports = { runMigration };
