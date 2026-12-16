const Subscription = require('../models/Subscription');
const Plan = require('../models/Plan');
const OrganizationFeature = require('../models/OrganizationFeature');
const cacheService = require('./cache.service');

const ACTIVE_SUB_STATUSES = new Set(['ACTIVE', 'TRIAL']);

const DEFAULT_FALLBACK_ENTITLEMENT = {
  canUseBuilder: true,
  maxCustomFields: 10,
  maxCustomSections: 3,
  allowAdvancedValidation: false,
  allowBranchOverrides: false,
  allowMultiFileUpload: false,
  planCode: 'STARTER',
  planName: 'Default Starter Limits',
  subscriptionStatus: 'NONE',
};

async function computeRegistrationEntitlement(organizationId) {
  if (!organizationId) {
    return { ...DEFAULT_FALLBACK_ENTITLEMENT, canUseBuilder: false };
  }

  const [sub, orgFeatures] = await Promise.all([
    Subscription.findOne({ organizationId })
      .sort({ createdAt: -1 })
      .populate('planId', 'code name limits includedFeatures status')
      .select('status planId pricingSnapshot')
      .lean(),
    OrganizationFeature.find({
      organizationId,
      featureKey: {
        $in: [
          'student_management',
          'registration_form_builder',
          'registration_advanced_validation',
          'registration_branch_overrides',
          'registration_multi_file_upload',
        ],
      },
    })
      .select('featureKey enabled configuration limits')
      .lean(),
  ]);

  const featureOverrideMap = new Map(orgFeatures.map((f) => [f.featureKey, f]));

  const planObj = sub?.planId && typeof sub.planId === 'object' ? sub.planId : null;
  const planLimits = planObj?.limits || sub?.pricingSnapshot?.limits || {};
  const planFeatures = Array.isArray(planObj?.includedFeatures)
    ? planObj.includedFeatures
    : Array.isArray(sub?.pricingSnapshot?.includedFeatures)
    ? sub.pricingSnapshot.includedFeatures
    : [];

  const subStatus = String(sub?.status || 'NONE').toUpperCase();
  const hasEligibleSub = !sub || ACTIVE_SUB_STATUSES.has(subStatus);

  const hasFeature = (key, defaultIfNoSub = false) => {
    const ov = featureOverrideMap.get(key);
    if (ov) {
      if (ov.enabled === false) return false;
      if (ov.enabled === true && ov.configuration?.manualOverride === true) return true;
      if (ov.enabled === true) return true;
    }
    if (planFeatures.includes(key)) return true;
    return defaultIfNoSub;
  };

  // Fallback safely if plan limits aren't set yet on legacy records
  const rawMaxFields = planLimits.maxRegistrationCustomFields;
  const rawMaxSections = planLimits.maxRegistrationCustomSections;
  const builderOv = featureOverrideMap.get('registration_form_builder');

  const maxCustomFields =
    typeof builderOv?.limits?.maxCustomFields === 'number'
      ? builderOv.limits.maxCustomFields
      : typeof rawMaxFields === 'number'
      ? rawMaxFields
      : DEFAULT_FALLBACK_ENTITLEMENT.maxCustomFields;

  const maxCustomSections =
    typeof builderOv?.limits?.maxCustomSections === 'number'
      ? builderOv.limits.maxCustomSections
      : typeof rawMaxSections === 'number'
      ? rawMaxSections
      : DEFAULT_FALLBACK_ENTITLEMENT.maxCustomSections;

  return {
    canUseBuilder: hasEligibleSub && (hasFeature('registration_form_builder', true) || hasFeature('student_management', true)),
    maxCustomFields,
    maxCustomSections,
    allowAdvancedValidation: hasEligibleSub && hasFeature('registration_advanced_validation', false),
    allowBranchOverrides: hasEligibleSub && hasFeature('registration_branch_overrides', false),
    allowMultiFileUpload: hasEligibleSub && hasFeature('registration_multi_file_upload', false),
    planCode: planObj?.code || sub?.pricingSnapshot?.planCode || 'STARTER',
    planName: planObj?.name || sub?.pricingSnapshot?.planName || 'Starter Plan',
    subscriptionStatus: subStatus,
  };
}

async function getRegistrationEntitlement(organizationId) {
  if (!organizationId) return DEFAULT_FALLBACK_ENTITLEMENT;
  const key = cacheService.CACHE_KEYS.registrationEntitlement(organizationId);
  return cacheService.getOrSet(key, 120, () => computeRegistrationEntitlement(organizationId));
}

function countActiveCustomStats(sections = [], fields = []) {
  const customSectionsCount = (sections || []).filter((s) => !s.isSystem && !s.archived).length;
  const customFields = (fields || []).filter((f) => !f.isSystem && !f.archived);
  const customFieldsCount = customFields.length;
  const hasMultiFile = customFields.some((f) => f.type === 'file_multiple' && f.enabled !== false);
  const hasAdvancedValidation = customFields.some((f) => {
    const v = f.validation || {};
    return (
      f.enabled !== false &&
      ((v.pattern && v.pattern !== 'none') ||
        v.minDate ||
        v.maxDate ||
        (Array.isArray(v.allowedCountryCodes) && v.allowedCountryCodes.length > 1) ||
        (f.type === 'file_multiple' && (v.maxFiles || 1) > 1))
    );
  });

  return { customSectionsCount, customFieldsCount, hasMultiFile, hasAdvancedValidation };
}

function createEntitlementError(message, code, meta = {}) {
  const err = new Error(message);
  err.statusCode = 403;
  err.code = code;
  err.details = { upgradeRecommended: true, ...meta };
  return err;
}

/**
 * Verifies tenant plan entitlements BEFORE persisting/publishing a customized form.
 * Never strips or silently deletes existing fields if over limit; returns actionable 403 error.
 */
async function assertFormEntitlements(organizationId, { scope = 'ORGANIZATION', sections = [], fields = [] }) {
  const ent = await getRegistrationEntitlement(organizationId);
  if (!ent.canUseBuilder) {
    throw createEntitlementError(
      'Dynamic Registration Form Builder is not active on your current subscription. Upgrade or renew your plan to customize registration forms.',
      'FEATURE_NOT_ENABLED',
      { feature: 'registration_form_builder', entitlement: ent }
    );
  }

  if (scope === 'BRANCH' && !ent.allowBranchOverrides) {
    throw createEntitlementError(
      `Branch-specific registration form overrides are not included in your ${ent.planName}. Upgrade your plan or request a feature override from Super Admin.`,
      'FEATURE_NOT_ENABLED',
      { feature: 'registration_branch_overrides', entitlement: ent }
    );
  }

  const stats = countActiveCustomStats(sections, fields);

  if (ent.maxCustomSections > 0 && stats.customSectionsCount > ent.maxCustomSections) {
    throw createEntitlementError(
      `Your ${ent.planName} allows up to ${ent.maxCustomSections} active custom section(s) (currently ${stats.customSectionsCount}). Archive unused sections or upgrade your plan.`,
      'ENTITLEMENT_LIMIT_EXCEEDED',
      { limitType: 'maxRegistrationCustomSections', limit: ent.maxCustomSections, current: stats.customSectionsCount, entitlement: ent }
    );
  }

  if (ent.maxCustomFields > 0 && stats.customFieldsCount > ent.maxCustomFields) {
    throw createEntitlementError(
      `Your ${ent.planName} allows up to ${ent.maxCustomFields} active custom field(s) (currently ${stats.customFieldsCount}). Archive unused fields or upgrade your plan.`,
      'ENTITLEMENT_LIMIT_EXCEEDED',
      { limitType: 'maxRegistrationCustomFields', limit: ent.maxCustomFields, current: stats.customFieldsCount, entitlement: ent }
    );
  }

  if (stats.hasMultiFile && !ent.allowMultiFileUpload) {
    throw createEntitlementError(
      `Multiple file upload fields require the Registration Multi-File Uploads entitlement (not enabled on ${ent.planName}).`,
      'FEATURE_NOT_ENABLED',
      { feature: 'registration_multi_file_upload', entitlement: ent }
    );
  }

  if (stats.hasAdvancedValidation && !ent.allowAdvancedValidation) {
    throw createEntitlementError(
      `Advanced validation rules (character patterns, date bounds, multi-country phone lists) require the Advanced Registration Validation entitlement.`,
      'FEATURE_NOT_ENABLED',
      { feature: 'registration_advanced_validation', entitlement: ent }
    );
  }

  return { entitlement: ent, usage: stats };
}

module.exports = {
  getRegistrationEntitlement,
  computeRegistrationEntitlement,
  countActiveCustomStats,
  assertFormEntitlements,
};
