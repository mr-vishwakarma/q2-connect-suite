/**
 * Distributed SaaS Subscription Lifecycle Sweep Job
 *
 * Periodic maintenance sweep (idempotent & cursor-streamed) that:
 * 1. Applies matured next-cycle scheduled downgrades with bounded concurrency (20).
 * 2. Transitions expired ACTIVE / TRIAL subscriptions past their boundary monotonically to EXPIRED
 *    using chunked bulkWrite operations on Subscription and Organization.
 */

const Subscription = require('../models/Subscription');
const Organization = require('../models/Organization');
const cacheService = require('../services/cache.service');
const {
  applyMaturedScheduledDowngrade,
  buildHistoryEntry,
} = require('../services/subscriptionLifecycle.service');

const DOWNGRADE_CONCURRENCY = 20;
const EXPIRE_BULK_BATCH = 200;

async function runWithConcurrency(items, concurrency, fn) {
  let idx = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      const current = items[idx++];
      await fn(current);
    }
  });
  await Promise.all(runners);
}

/**
 * Executes the SaaS subscription lifecycle maintenance sweep.
 * @param {object} [options]
 * @returns {Promise<{ downgradesApplied: number, expiredCount: number, scannedCount: number, durationMs: number }>}
 */
async function runSubscriptionLifecycleSweep(options = {}) {
  const startTime = Date.now();
  const now = options.asOfDate ? new Date(options.asOfDate) : new Date();
  console.log('[Job: SubscriptionLifecycleSweep] Starting distributed lifecycle sweep...');

  let scannedCount = 0;
  let downgradesApplied = 0;
  let expiredCount = 0;

  try {
    const baseOrgFilter = options.organizationId ? { organizationId: options.organizationId } : {};

    // 1. Apply matured scheduled downgrades in bounded concurrent batches of 20
    const scheduledCursor = Subscription.find({
      ...baseOrgFilter,
      'scheduledPlanChange.status': 'SCHEDULED',
      'scheduledPlanChange.effectiveDate': { $ne: null, $lte: now },
      status: { $ne: 'CANCELLED' },
    })
      .populate('planId', 'name code includedFeatures limits priceMonthly priceYearly')
      .cursor({ batchSize: 100 });

    let downgradeBatch = [];
    const flushDowngrades = async () => {
      if (downgradeBatch.length === 0) return;
      const batch = downgradeBatch;
      downgradeBatch = [];
      await runWithConcurrency(batch, DOWNGRADE_CONCURRENCY, async (sub) => {
        try {
          const res = await applyMaturedScheduledDowngrade(sub, now);
          if (res?.applied) {
            downgradesApplied++;
          }
        } catch (err) {
          console.warn(
            `[Job: SubscriptionLifecycleSweep] Failed applying scheduled downgrade for sub ${sub._id}: ${err.message}`
          );
        }
      });
    };

    for await (const sub of scheduledCursor) {
      scannedCount++;
      downgradeBatch.push(sub);
      if (downgradeBatch.length >= DOWNGRADE_CONCURRENCY) {
        await flushDowngrades();
      }
    }
    await flushDowngrades();

    // 2. Transition expired ACTIVE or TRIAL subscriptions monotonically to EXPIRED via bulkWrite
    const expiredCursor = Subscription.find({
      ...baseOrgFilter,
      status: { $in: ['ACTIVE', 'TRIAL'] },
      $or: [
        { status: 'TRIAL', trialEndsAt: { $ne: null, $lt: now } },
        { status: 'ACTIVE', currentPeriodEnd: { $ne: null, $lt: now } },
      ],
    })
      .select('_id organizationId status planId pricingSnapshot billingCycle trialEndsAt currentPeriodEnd')
      .populate('planId', 'name')
      .lean()
      .cursor({ batchSize: 200 });

    let subOps = [];
    let orgOps = [];
    let invalidationKeys = [];

    const flushExpired = async () => {
      if (subOps.length === 0) return;
      const curSubOps = subOps;
      const curOrgOps = orgOps;
      const curKeys = invalidationKeys;
      subOps = [];
      orgOps = [];
      invalidationKeys = [];

      await Promise.all([
        Subscription.bulkWrite(curSubOps, { ordered: false }),
        curOrgOps.length > 0 ? Organization.bulkWrite(curOrgOps, { ordered: false }) : Promise.resolve(),
      ]);
      if (curKeys.length > 0) {
        await cacheService.invalidateKeys(curKeys).catch(() => {});
      }
      expiredCount += curSubOps.length;
    };

    for await (const sub of expiredCursor) {
      scannedCount++;
      const expiryRef =
        sub.status === 'TRIAL' && sub.trialEndsAt
          ? new Date(sub.trialEndsAt)
          : sub.currentPeriodEnd
          ? new Date(sub.currentPeriodEnd)
          : null;

      if (!expiryRef || expiryRef >= now) {
        continue;
      }

      const historyEntry = buildHistoryEntry({
        eventType: 'SUBSCRIPTION_EXPIRED',
        fromStatus: sub.status,
        toStatus: 'EXPIRED',
        toPlanId: sub.planId?._id || sub.planId,
        toPlanName: sub.pricingSnapshot?.planName || sub.planId?.name,
        billingCycle: sub.billingCycle,
        notes: `Scheduled background sweep marked subscription expired (ended ${expiryRef.toISOString()})`,
      });

      subOps.push({
        updateOne: {
          filter: { _id: sub._id, status: sub.status },
          update: {
            $set: { status: 'EXPIRED' },
            $push: { history: historyEntry },
          },
        },
      });

      if (sub.organizationId) {
        orgOps.push({
          updateOne: {
            filter: { _id: sub.organizationId },
            update: { $set: { status: 'EXPIRED' } },
          },
        });
        invalidationKeys.push(
          cacheService.CACHE_KEYS.orgEntitlements(sub.organizationId),
          cacheService.CACHE_KEYS.registrationEntitlement(sub.organizationId)
        );
      }

      if (subOps.length >= EXPIRE_BULK_BATCH) {
        await flushExpired();
      }
    }

    await flushExpired();

    const durationMs = Date.now() - startTime;
    console.log(
      `[Job: SubscriptionLifecycleSweep] Completed in ${durationMs}ms (Downgrades applied: ${downgradesApplied}, Expired: ${expiredCount})`
    );
    return { downgradesApplied, expiredCount, scannedCount, durationMs };
  } catch (err) {
    console.error(`[Job: SubscriptionLifecycleSweep] Error: ${err.message}`);
    throw err;
  }
}

module.exports = {
  runSubscriptionLifecycleSweep,
};
