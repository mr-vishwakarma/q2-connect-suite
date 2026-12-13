/**
 * Authoritative Plan Entitlement Resolver (Cache-Aside + MongoDB Truth)
 *
 * - Never relies on hardcoded frontend price comparisons.
 * - Reads active/trial Subscription + Plan + OrganizationFeature from MongoDB.
 * - Uses short-TTL cache (180s) invalidated immediately on plan/subscription/feature edits.
 */

const Subscription = require('../models/Subscription');
const OrganizationFeature = require('../models/OrganizationFeature');
const cacheService = require('./cache.service');

const ELIGIBLE_SUB_STATUSES = new Set(['ACTIVE', 'TRIAL']);

async function computeOrgAssistantEntitlement(organizationId) {
  if (!organizationId) {
    return {
      entitled: false,
      reason: 'ORGANIZATION_REQUIRED',
      subscriptionStatus: null,
      planCode: null,
    };
  }

  const [sub, orgFeature] = await Promise.all([
    Subscription.findOne({ organizationId })
      .sort({ createdAt: -1 })
      .populate('planId', 'code name priceMonthly priceYearly includedFeatures status')
      .select('status billingCycle currentPeriodEnd trialEnd trialEndsAt planId pricingSnapshot')
      .lean(),
    OrganizationFeature.findOne({ organizationId, featureKey: 'student_help_assistant' })
      .select('enabled configuration')
      .lean(),
  ]);

  if (!sub || !ELIGIBLE_SUB_STATUSES.has(String(sub.status || '').toUpperCase())) {
    return {
      entitled: false,
      reason: 'SUBSCRIPTION_INACTIVE',
      subscriptionStatus: sub?.status || 'NONE',
      planCode: sub?.planId?.code || null,
    };
  }

  const now = Date.now();
  const statusUpper = String(sub.status).toUpperCase();
  if (statusUpper === 'TRIAL') {
    const trialExpiry = sub.trialEnd || sub.trialEndsAt || sub.currentPeriodEnd;
    if (trialExpiry && new Date(trialExpiry).getTime() < now) {
      return {
        entitled: false,
        reason: 'TRIAL_EXPIRED',
        subscriptionStatus: 'EXPIRED',
        planCode: sub.planId?.code || null,
      };
    }
  } else if (statusUpper === 'ACTIVE' && sub.currentPeriodEnd && new Date(sub.currentPeriodEnd).getTime() < now) {
    return {
      entitled: false,
      reason: 'SUBSCRIPTION_EXPIRED',
      subscriptionStatus: 'EXPIRED',
      planCode: sub.planId?.code || null,
    };
  }

  const livePlanFeatures = Array.isArray(sub.planId?.includedFeatures)
    ? sub.planId.includedFeatures
    : Array.isArray(sub.pricingSnapshot?.includedFeatures)
    ? sub.pricingSnapshot.includedFeatures
    : [];

  const planIncludesAssistant = livePlanFeatures.includes('student_help_assistant');
  const explicitDisable = orgFeature && orgFeature.enabled === false;
  const manualOverride = Boolean(orgFeature?.enabled === true && orgFeature?.configuration?.manualOverride === true);

  const entitled = manualOverride || (planIncludesAssistant && !explicitDisable);

  return {
    entitled,
    reason: entitled ? 'ENTITLED' : 'PLAN_NOT_ELIGIBLE',
    subscriptionStatus: statusUpper,
    planCode: sub.planId?.code || null,
  };
}

async function getAssistantEntitlementStatus(organizationId) {
  if (!organizationId) {
    return { entitled: false, reason: 'ORGANIZATION_REQUIRED', subscriptionStatus: null, planCode: null };
  }
  const key = cacheService.CACHE_KEYS.orgEntitlements(organizationId);
  return await cacheService.getOrSet(key, 180, () => computeOrgAssistantEntitlement(organizationId));
}

async function checkFeatureEntitlement(organizationId, featureKey = 'student_help_assistant') {
  if (featureKey !== 'student_help_assistant') return false;
  const status = await getAssistantEntitlementStatus(organizationId);
  return Boolean(status?.entitled);
}

module.exports = {
  computeOrgAssistantEntitlement,
  getAssistantEntitlementStatus,
  checkFeatureEntitlement,
};
