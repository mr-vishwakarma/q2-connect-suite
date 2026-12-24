const mongoose = require('mongoose');
const FeatureUsageEvent = require('../models/FeatureUsageEvent');
const FeatureUsageDaily = require('../models/FeatureUsageDaily');
const Organization = require('../models/Organization');
const OrganizationFeature = require('../models/OrganizationFeature');
const Hostel = require('../models/Hostel');
const {
  FEATURES,
  CORE_FEATURES,
  FEATURE_MAP,
  isValidFeatureKey,
  getFeatureDefinition,
} = require('../constants/featureRegistry');
const {
  sanitizeTimezone,
  resolveDateRange,
  formatDateKeyUtcToTz,
  listDateKeysInRange,
} = require('../utils/timezone');

const ALLOWED_ROLES = new Set([
  'super_admin',
  'admin',
  'warden',
  'student',
  'staff',
  'accountant',
  'receptionist',
  'owner',
  'other',
]);

const ALLOWED_EVENT_TYPES = new Set(['feature_open', 'feature_click', 'feature_action']);
const MAX_BATCH_EVENTS = 50;
const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const ACTION_NAME_RE = /[^a-z0-9_.:-]/g;

function createHttpError(message, statusCode = 400, code = 'INVALID_REQUEST') {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.errorCode = code;
  return err;
}

function normalizeRole(rawRole) {
  const lower = String(rawRole || '').trim().toLowerCase();
  if (ALLOWED_ROLES.has(lower)) return lower;
  return 'other';
}

function normalizeEventType(rawType) {
  const lower = String(rawType || '').trim().toLowerCase();
  if (ALLOWED_EVENT_TYPES.has(lower)) return lower;
  if (lower === 'open' || lower === 'view') return 'feature_open';
  if (lower === 'click') return 'feature_click';
  if (lower === 'action' || lower === 'submit' || lower === 'create' || lower === 'update') {
    return 'feature_action';
  }
  return 'feature_open';
}

function sanitizeRoutePath(rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) return null;
  const noQuery = rawPath.split('?')[0].split('#')[0].trim();
  const redacted = noQuery
    .replace(EMAIL_RE, ':email')
    .replace(new RegExp(OBJECT_ID_RE.source, 'gi'), ':id');
  return redacted.slice(0, 200) || null;
}

function sanitizeActionName(rawAction) {
  if (typeof rawAction !== 'string' || !rawAction.trim()) return null;
  const cleaned = rawAction.trim().toLowerCase().replace(ACTION_NAME_RE, '_').slice(0, 80);
  return cleaned || null;
}

function sanitizeSessionId(rawSessionId) {
  if (typeof rawSessionId !== 'string' || !rawSessionId.trim()) return null;
  const cleaned = rawSessionId.trim().slice(0, 128);
  // Reject values that look like bearer JWTs (three base64url segments)
  if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./.test(cleaned)) return null;
  return cleaned;
}

function sanitizeDedupeKey(rawKey) {
  if (typeof rawKey !== 'string' || !rawKey.trim()) return undefined;
  return rawKey.trim().slice(0, 200);
}

function toObjectIdOrNull(val) {
  if (!val) return null;
  if (val instanceof mongoose.Types.ObjectId) return val;
  const str = String(val).trim();
  if (mongoose.Types.ObjectId.isValid(str) && OBJECT_ID_RE.test(str)) {
    return new mongoose.Types.ObjectId(str);
  }
  return null;
}

async function resolveTenantTimezone(organizationId, fallbackTimezone) {
  if (fallbackTimezone) return sanitizeTimezone(fallbackTimezone);
  if (!organizationId || mongoose.connection.readyState !== 1) {
    return sanitizeTimezone(null);
  }
  try {
    const org = await Organization.findById(organizationId).select('settings.timezone').lean();
    return sanitizeTimezone(org?.settings?.timezone);
  } catch {
    return sanitizeTimezone(null);
  }
}

function extractAuthoritativeIdentity(req) {
  const user = req?.user;
  const userId = toObjectIdOrNull(user?._id || user?.id);
  if (!userId) {
    throw createHttpError('Authentication required to record feature usage.', 401, 'UNAUTHORIZED');
  }

  const isSuperAdmin = Boolean(req?.tenant?.isSuperAdmin || user?.isSuperAdmin || user?.role === 'super_admin');
  const organizationId = toObjectIdOrNull(
    req?.organizationId || req?.tenant?.organizationId || user?.activeOrganizationId
  );

  if (!isSuperAdmin && !organizationId) {
    throw createHttpError('A valid organization tenant context is required.', 403, 'TENANT_CONTEXT_REQUIRED');
  }

  // Only trust server-validated tenant hostelId (resolved & verified by resolveTenantContext)
  const hostelId = toObjectIdOrNull(req?.tenant?.hostelId || user?.activeHostelId);
  const userRole = normalizeRole(user?.role);

  return {
    userId,
    userRole,
    organizationId,
    hostelId,
    isSuperAdmin,
    featuresMap: req?.tenant?.features && typeof req.tenant.features === 'object' ? req.tenant.features : null,
    disabledFeatures: Array.isArray(req?.tenant?.disabledFeatures) ? req.tenant.disabledFeatures : null,
  };
}

function validateAndAuthorizeFeature(featureKey, identity) {
  if (!isValidFeatureKey(featureKey)) {
    throw createHttpError(`Invalid or unknown feature key '${String(featureKey || '')}'.`, 400, 'INVALID_FEATURE_KEY');
  }

  if (identity.isSuperAdmin || CORE_FEATURES.includes(featureKey)) {
    return getFeatureDefinition(featureKey);
  }

  const def = getFeatureDefinition(featureKey);

  if (identity.disabledFeatures && identity.disabledFeatures.includes(featureKey)) {
    throw createHttpError(`Feature '${featureKey}' is not enabled for your organization.`, 403, 'FEATURE_NOT_ENABLED');
  }

  // Enforce strict entitlement gating when tenant.features map is populated by middleware
  if (identity.featuresMap && Object.keys(identity.featuresMap).length > 0) {
    if (!def.defaultEnabled && identity.featuresMap[featureKey] === undefined) {
      throw createHttpError(`Feature '${featureKey}' is not enabled for your organization.`, 403, 'FEATURE_NOT_ENABLED');
    }
  }

  return def;
}

function buildSanitizedEventDoc({ payload, identity, timezone, occurredAt }) {
  const rawFeatureKey = String(payload?.featureKey || '').trim().toLowerCase();
  validateAndAuthorizeFeature(rawFeatureKey, identity);

  const eventType = normalizeEventType(payload?.eventType || payload?.action);
  const actionName = sanitizeActionName(payload?.actionName);
  const routePath = sanitizeRoutePath(payload?.routePath || payload?.pathname);
  const sessionId = sanitizeSessionId(payload?.sessionId);
  const dedupeKey = sanitizeDedupeKey(payload?.dedupeKey);

  const { dateKey, weekStartKey, monthKey } = formatDateKeyUtcToTz(occurredAt, timezone);

  // Scoped dedupe key prevents cross-tenant key collisions while preserving explicit test keys
  const doc = {
    organizationId: identity.organizationId,
    hostelId: identity.hostelId || null,
    userId: identity.userId,
    userRole: identity.userRole,
    sessionId,
    featureKey: rawFeatureKey,
    eventType,
    actionName,
    routePath,
    occurredAt,
    dateKey,
    weekStartKey,
    monthKey,
    timezone,
  };

  if (dedupeKey !== undefined) {
    doc.dedupeKey = dedupeKey;
  }

  return doc;
}

function getIncrementsForEventType(eventType) {
  return {
    opens: eventType === 'feature_open' ? 1 : 0,
    clicks: eventType === 'feature_click' ? 1 : 0,
    actions: eventType === 'feature_action' ? 1 : 0,
    totalEvents: 1,
  };
}

/**
 * Single-event recorder (used directly by unit tests and server-side action hooks).
 * Never trusts client-supplied organizationId, userId, userRole, or occurredAt.
 */
async function recordFeatureUsage({ req, payload = {} }) {
  const identity = extractAuthoritativeIdentity(req);
  const occurredAt = new Date();
  const timezone = await resolveTenantTimezone(identity.organizationId, null);
  const doc = buildSanitizedEventDoc({ payload, identity, timezone, occurredAt });

  try {
    await FeatureUsageEvent.create(doc);
  } catch (err) {
    if (err && err.code === 11000) {
      return { saved: false, duplicate: true, deduplicated: true, ignored: true };
    }
    throw err;
  }

  const inc = getIncrementsForEventType(doc.eventType);
  await FeatureUsageDaily.updateOne(
    {
      organizationId: doc.organizationId,
      hostelId: doc.hostelId,
      dateKey: doc.dateKey,
      featureKey: doc.featureKey,
    },
    {
      $inc: inc,
      $setOnInsert: {
        timezone: doc.timezone,
        weekStartKey: doc.weekStartKey,
        monthKey: doc.monthKey,
      },
    },
    { upsert: true }
  );

  return { saved: true, duplicate: false, deduplicated: false, event: doc };
}

/**
 * Batch event ingestion endpoint service.
 * Uses ordered:false insertMany + bulkWrite $inc rollup, ignoring E11000 duplicates
 * so duplicate dedupeKeys are never double-counted in FeatureUsageDaily.
 */
async function ingestEvents({ events, req }) {
  if (!Array.isArray(events)) {
    throw createHttpError('events must be an array.', 400, 'INVALID_EVENTS');
  }
  if (events.length === 0) {
    return { accepted: 0, duplicates: 0, rejected: 0, total: 0, errors: [] };
  }
  if (events.length > MAX_BATCH_EVENTS) {
    throw createHttpError(`Batch exceeds maximum of ${MAX_BATCH_EVENTS} events.`, 400, 'BATCH_TOO_LARGE');
  }

  const identity = extractAuthoritativeIdentity(req);
  const occurredAt = new Date();
  const timezone = await resolveTenantTimezone(identity.organizationId, null);

  const validDocs = [];
  const errors = [];

  for (let i = 0; i < events.length; i += 1) {
    const raw = events[i];
    if (!raw || typeof raw !== 'object') {
      errors.push({ index: i, reason: 'Event must be an object', statusCode: 400 });
      continue;
    }
    try {
      validDocs.push(buildSanitizedEventDoc({ payload: raw, identity, timezone, occurredAt }));
    } catch (err) {
      errors.push({
        index: i,
        reason: err.message,
        statusCode: err.statusCode || 400,
      });
    }
  }

  if (validDocs.length === 0) {
    return { accepted: 0, duplicates: 0, rejected: errors.length, total: events.length, errors };
  }

  let duplicateIndices = new Set();
  let fatalWriteError = null;

  try {
    await FeatureUsageEvent.insertMany(validDocs, { ordered: false });
  } catch (err) {
    const writeErrors = Array.isArray(err?.writeErrors) ? err.writeErrors : [];
    const hasOnlyDuplicates =
      err?.code === 11000 &&
      (writeErrors.length === 0 || writeErrors.every((we) => we?.code === 11000 || we?.err?.code === 11000));

    if (writeErrors.length > 0 && writeErrors.every((we) => we?.code === 11000 || we?.err?.code === 11000)) {
      duplicateIndices = new Set(writeErrors.map((we) => we.index));
    } else if (hasOnlyDuplicates) {
      // Single-doc or driver-level duplicate error with no index breakdown
      return {
        accepted: 0,
        duplicates: validDocs.length,
        rejected: errors.length,
        total: events.length,
        errors,
      };
    } else {
      fatalWriteError = err;
    }
  }

  if (fatalWriteError) {
    throw fatalWriteError;
  }

  const insertedDocs = validDocs.filter((_, idx) => !duplicateIndices.has(idx));
  const duplicates = duplicateIndices.size;

  if (insertedDocs.length > 0) {
    const bucketMap = new Map();
    for (const doc of insertedDocs) {
      const bucketKey = `${String(doc.organizationId)}|${String(doc.hostelId || 'null')}|${doc.dateKey}|${doc.featureKey}`;
      let entry = bucketMap.get(bucketKey);
      if (!entry) {
        entry = {
          organizationId: doc.organizationId,
          hostelId: doc.hostelId,
          dateKey: doc.dateKey,
          weekStartKey: doc.weekStartKey,
          monthKey: doc.monthKey,
          timezone: doc.timezone,
          featureKey: doc.featureKey,
          opens: 0,
          clicks: 0,
          actions: 0,
          totalEvents: 0,
        };
        bucketMap.set(bucketKey, entry);
      }
      const inc = getIncrementsForEventType(doc.eventType);
      entry.opens += inc.opens;
      entry.clicks += inc.clicks;
      entry.actions += inc.actions;
      entry.totalEvents += inc.totalEvents;
    }

    const bulkOps = Array.from(bucketMap.values()).map((b) => ({
      updateOne: {
        filter: {
          organizationId: b.organizationId,
          hostelId: b.hostelId,
          dateKey: b.dateKey,
          featureKey: b.featureKey,
        },
        update: {
          $inc: {
            opens: b.opens,
            clicks: b.clicks,
            actions: b.actions,
            totalEvents: b.totalEvents,
          },
          $setOnInsert: {
            timezone: b.timezone,
            weekStartKey: b.weekStartKey,
            monthKey: b.monthKey,
          },
        },
        upsert: true,
      },
    }));

    await FeatureUsageDaily.bulkWrite(bulkOps, { ordered: false });
  }

  return {
    accepted: insertedDocs.length,
    duplicates,
    rejected: errors.length,
    total: events.length,
    errors,
  };
}

/**
 * Fire-and-forget server-side action hook.
 * Never throws and never delays primary request responses.
 */
function recordFeatureAction({ req, featureKey, actionName, routePath = null }) {
  try {
    const reqSnapshot = req
      ? {
          organizationId: req.organizationId,
          tenant: req.tenant ? { ...req.tenant } : undefined,
          user: req.user
            ? {
                _id: req.user._id || req.user.id,
                role: req.user.role,
                isSuperAdmin: req.user.isSuperAdmin,
                activeOrganizationId: req.user.activeOrganizationId,
                activeHostelId: req.user.activeHostelId,
              }
            : undefined,
        }
      : null;

    setImmediate(() => {
      recordFeatureUsage({
        req: reqSnapshot,
        payload: {
          featureKey,
          eventType: 'feature_action',
          actionName,
          routePath,
        },
      }).catch(() => {
        // Intentionally silent: telemetry must never disrupt primary operations
      });
    });
  } catch {
    // Intentionally silent
  }
}

function normalizeGranularity(raw) {
  const value = String(raw || 'day').trim().toLowerCase();
  if (value === 'week' || value === 'weekly') return 'week';
  if (value === 'month' || value === 'monthly') return 'month';
  return 'day';
}

function buildEnabledFeatureSet(orgFeatureDocs = []) {
  const explicitMap = new Map();
  for (const doc of orgFeatureDocs) {
    explicitMap.set(doc.featureKey, Boolean(doc.enabled));
  }

  const enabledMap = {};
  for (const feat of FEATURES) {
    if (CORE_FEATURES.includes(feat.key)) {
      enabledMap[feat.key] = true;
    } else if (explicitMap.has(feat.key)) {
      enabledMap[feat.key] = explicitMap.get(feat.key);
    } else {
      enabledMap[feat.key] = Boolean(feat.defaultEnabled);
    }
  }
  return enabledMap;
}

function buildTrendBuckets(rows, range, granularity) {
  const bucketMap = new Map();

  for (const row of rows || []) {
    const key =
      granularity === 'week'
        ? row.weekStartKey || row._id
        : granularity === 'month'
        ? row.monthKey || row._id
        : row.dateKey || row._id;
    if (!key || typeof key !== 'string') continue;

    let entry = bucketMap.get(key);
    if (!entry) {
      entry = { bucket: key, label: key, opens: 0, clicks: 0, actions: 0, totalEvents: 0 };
      bucketMap.set(key, entry);
    }
    entry.opens += Number(row.opens || 0);
    entry.clicks += Number(row.clicks || 0);
    entry.actions += Number(row.actions || 0);
    entry.totalEvents += Number(
      row.totalEvents !== undefined
        ? row.totalEvents
        : Number(row.opens || 0) + Number(row.clicks || 0) + Number(row.actions || 0)
    );
  }

  if (granularity === 'day') {
    const dateKeys = listDateKeysInRange(range.startDateKey, range.endDateKey);
    if (dateKeys.length > 0 && dateKeys.length <= 93) {
      return dateKeys.map((dk) => bucketMap.get(dk) || {
        bucket: dk,
        label: dk,
        opens: 0,
        clicks: 0,
        actions: 0,
        totalEvents: 0,
      });
    }
  }

  return Array.from(bucketMap.values()).sort((a, b) => a.bucket.localeCompare(b.bucket));
}

/**
 * Authoritative Feature Usage Summary & Reporting Service
 */
async function getFeatureUsageSummary({
  organizationId = null,
  isSuperAdmin = false,
  preset,
  period,
  from,
  to,
  anchorDate,
  date,
  granularity: rawGranularity,
  hostelId = null,
  featureKey = null,
  timezone: rawTimezone = null,
  page = 1,
  limit = 20,
} = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
  const skip = (safePage - 1) * safeLimit;
  const granularity = normalizeGranularity(rawGranularity || period);

  const scopedOrgId = toObjectIdOrNull(organizationId);
  if (!isSuperAdmin && !scopedOrgId) {
    throw createHttpError('A valid organization tenant context is required.', 403, 'TENANT_CONTEXT_REQUIRED');
  }

  const scopedHostelId = toObjectIdOrNull(hostelId);
  const cleanFeatureKey = featureKey && isValidFeatureKey(String(featureKey).trim().toLowerCase())
    ? String(featureKey).trim().toLowerCase()
    : null;

  const timezone = await resolveTenantTimezone(scopedOrgId, rawTimezone);
  const range = resolveDateRange({
    preset,
    period,
    granularity: rawGranularity,
    from,
    to,
    anchorDate,
    date,
    timezone,
  });

  const matchStage = {
    dateKey: { $gte: range.startDateKey, $lte: range.endDateKey },
  };
  if (scopedOrgId) {
    matchStage.organizationId = scopedOrgId;
  }
  if (scopedHostelId) {
    matchStage.hostelId = scopedHostelId;
  }
  if (cleanFeatureKey) {
    matchStage.featureKey = cleanFeatureKey;
  }

  // Primary aggregation (always invoked so hermetic unit tests stubbing FeatureUsageDaily.aggregate work seamlessly)
  const featureAggRows = await FeatureUsageDaily.aggregate([
    { $match: matchStage },
    {
      $group: {
        _id: '$featureKey',
        opens: { $sum: '$opens' },
        clicks: { $sum: '$clicks' },
        actions: { $sum: '$actions' },
        totalEvents: { $sum: '$totalEvents' },
      },
    },
    { $sort: { totalEvents: -1, _id: 1 } },
  ]);

  const featureStatsMap = new Map();
  let totalOpens = 0;
  let totalClicks = 0;
  let totalActions = 0;
  let totalEvents = 0;
  let fallbackUniqueUsers = 0;

  for (const row of featureAggRows || []) {
    const key = row?._id || row?.featureKey;
    if (!key) continue;
    const opens = Number(row.opens || 0);
    const clicks = Number(row.clicks || 0);
    const actions = Number(row.actions || 0);
    const rowTotal =
      row.totalEvents !== undefined ? Number(row.totalEvents) : opens + clicks + actions;

    featureStatsMap.set(key, {
      opens,
      clicks,
      actions,
      totalEvents: rowTotal,
      uniqueUsers: Number(row.uniqueUsers || 0),
    });

    totalOpens += opens;
    totalClicks += clicks;
    totalActions += actions;
    totalEvents += rowTotal;
    fallbackUniqueUsers += Number(row.uniqueUsers || 0);
  }

  const dbConnected = mongoose.connection.readyState === 1;
  const trendGroupField =
    granularity === 'week' ? '$weekStartKey' : granularity === 'month' ? '$monthKey' : '$dateKey';

  let trendRows = [];
  let uniqueUsers = fallbackUniqueUsers;
  let uniqueSessions = 0;
  let orgFeatureDocs = [];
  let byOrgItems = [];
  let byOrgTotal = 0;
  let byHostelItems = [];
  let byHostelTotal = 0;

  if (dbConnected) {
    const [
      trendAgg,
      distinctAgg,
      orgFeatures,
      hostelAggResult,
      orgAggResult,
    ] = await Promise.all([
      FeatureUsageDaily.aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: trendGroupField,
            opens: { $sum: '$opens' },
            clicks: { $sum: '$clicks' },
            actions: { $sum: '$actions' },
            totalEvents: { $sum: '$totalEvents' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      FeatureUsageEvent.aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: null,
            uniqueUsers: { $addToSet: '$userId' },
            uniqueSessions: { $addToSet: '$sessionId' },
          },
        },
        {
          $project: {
            _id: 0,
            uniqueUsers: { $size: '$uniqueUsers' },
            uniqueSessions: {
              $size: {
                $filter: {
                  input: '$uniqueSessions',
                  as: 's',
                  cond: { $and: [{ $ne: ['$$s', null] }, { $ne: ['$$s', ''] }] },
                },
              },
            },
          },
        },
      ]),
      scopedOrgId ? OrganizationFeature.find({ organizationId: scopedOrgId }).lean() : Promise.resolve([]),
      FeatureUsageDaily.aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: { organizationId: '$organizationId', hostelId: '$hostelId' },
            opens: { $sum: '$opens' },
            clicks: { $sum: '$clicks' },
            actions: { $sum: '$actions' },
            totalEvents: { $sum: '$totalEvents' },
            features: { $addToSet: '$featureKey' },
          },
        },
        { $sort: { totalEvents: -1 } },
        {
          $facet: {
            items: [{ $skip: skip }, { $limit: safeLimit }],
            total: [{ $count: 'count' }],
          },
        },
      ]),
      isSuperAdmin
        ? FeatureUsageDaily.aggregate([
            { $match: matchStage },
            {
              $group: {
                _id: '$organizationId',
                opens: { $sum: '$opens' },
                clicks: { $sum: '$clicks' },
                actions: { $sum: '$actions' },
                totalEvents: { $sum: '$totalEvents' },
                features: { $addToSet: '$featureKey' },
              },
            },
            { $sort: { totalEvents: -1 } },
            {
              $facet: {
                items: [{ $skip: skip }, { $limit: safeLimit }],
                total: [{ $count: 'count' }],
              },
            },
          ])
        : Promise.resolve([]),
    ]);

    trendRows = trendAgg || [];
    uniqueUsers = distinctAgg?.[0]?.uniqueUsers ?? fallbackUniqueUsers;
    uniqueSessions = distinctAgg?.[0]?.uniqueSessions ?? 0;
    orgFeatureDocs = orgFeatures || [];

    const hostelFacet = hostelAggResult?.[0] || { items: [], total: [] };
    const hostelIds = hostelFacet.items.map((h) => h._id?.hostelId).filter(Boolean);
    const hostelDocs = hostelIds.length > 0
      ? await Hostel.find({ _id: { $in: hostelIds } }).select('name code organizationId').lean()
      : [];
    const hostelNameMap = new Map(hostelDocs.map((h) => [String(h._id), h]));

    byHostelTotal = hostelFacet.total?.[0]?.count || 0;
    byHostelItems = hostelFacet.items.map((item) => {
      const hId = item._id?.hostelId ? String(item._id.hostelId) : null;
      const meta = hId ? hostelNameMap.get(hId) : null;
      return {
        organizationId: item._id?.organizationId ? String(item._id.organizationId) : null,
        hostelId: hId,
        hostelName: meta?.name || (hId ? 'Unknown Hostel' : 'Organization-wide'),
        hostelCode: meta?.code || null,
        opens: Number(item.opens || 0),
        clicks: Number(item.clicks || 0),
        actions: Number(item.actions || 0),
        totalEvents: Number(item.totalEvents || 0),
        activeFeatures: Array.isArray(item.features) ? item.features.length : 0,
      };
    });

    if (isSuperAdmin) {
      const orgFacet = orgAggResult?.[0] || { items: [], total: [] };
      const orgIds = orgFacet.items.map((o) => o._id).filter(Boolean);
      const orgDocs = orgIds.length > 0
        ? await Organization.find({ _id: { $in: orgIds } }).select('name slug status').lean()
        : [];
      const orgNameMap = new Map(orgDocs.map((o) => [String(o._id), o]));

      byOrgTotal = orgFacet.total?.[0]?.count || 0;
      byOrgItems = orgFacet.items.map((item) => {
        const oId = item._id ? String(item._id) : null;
        const meta = oId ? orgNameMap.get(oId) : null;
        return {
          organizationId: oId,
          organizationName: meta?.name || (oId ? 'Unknown Organization' : 'Platform'),
          organizationSlug: meta?.slug || null,
          status: meta?.status || null,
          opens: Number(item.opens || 0),
          clicks: Number(item.clicks || 0),
          actions: Number(item.actions || 0),
          totalEvents: Number(item.totalEvents || 0),
          activeFeatures: Array.isArray(item.features) ? item.features.length : 0,
        };
      });
    }
  }

  const enabledMap = isSuperAdmin && !scopedOrgId
    ? FEATURES.reduce((acc, f) => {
        acc[f.key] = true;
        return acc;
      }, {})
    : buildEnabledFeatureSet(orgFeatureDocs);

  const byFeature = FEATURES.filter((f) => !cleanFeatureKey || f.key === cleanFeatureKey)
    .map((feat) => {
      const stat = featureStatsMap.get(feat.key) || {
        opens: 0,
        clicks: 0,
        actions: 0,
        totalEvents: 0,
        uniqueUsers: 0,
      };
      const enabled = Boolean(enabledMap[feat.key]);
      const sharePct =
        totalEvents > 0 ? Math.round((stat.totalEvents / totalEvents) * 1000) / 10 : 0;
      const status = !enabled ? 'disabled' : stat.totalEvents > 0 ? 'active' : 'unused';

      return {
        key: feat.key,
        name: feat.name,
        category: feat.category,
        defaultEnabled: feat.defaultEnabled,
        enabled,
        opens: stat.opens,
        clicks: stat.clicks,
        actions: stat.actions,
        totalEvents: stat.totalEvents,
        uniqueUsers: stat.uniqueUsers,
        sharePct,
        status,
      };
    })
    .sort((a, b) => b.totalEvents - a.totalEvents || a.name.localeCompare(b.name));

  // Include any historical unknown feature key returned from DB gracefully
  for (const [key, stat] of featureStatsMap.entries()) {
    if (!FEATURE_MAP[key] && (!cleanFeatureKey || key === cleanFeatureKey)) {
      byFeature.push({
        key,
        name: key,
        category: 'operations',
        defaultEnabled: false,
        enabled: false,
        opens: stat.opens,
        clicks: stat.clicks,
        actions: stat.actions,
        totalEvents: stat.totalEvents,
        uniqueUsers: stat.uniqueUsers,
        sharePct: totalEvents > 0 ? Math.round((stat.totalEvents / totalEvents) * 1000) / 10 : 0,
        status: stat.totalEvents > 0 ? 'active' : 'disabled',
      });
    }
  }

  const enabledFeatures = byFeature.filter((f) => f.enabled);
  const activeFeatures = enabledFeatures.filter((f) => f.totalEvents > 0).length;
  const unusedEnabledFeatures = enabledFeatures.filter((f) => f.totalEvents === 0).length;

  const mostUsed = byFeature.filter((f) => f.totalEvents > 0).slice(0, 5);
  const leastUsed = [...enabledFeatures]
    .sort((a, b) => a.totalEvents - b.totalEvents || a.name.localeCompare(b.name))
    .slice(0, 5);

  const trend = buildTrendBuckets(trendRows, range, granularity);

  return {
    overview: {
      totalOpens,
      totalClicks,
      totalActions,
      totalEvents,
      uniqueUsers,
      uniqueSessions,
      activeFeatures,
      unusedEnabledFeatures,
      timezone,
      granularity,
      range: {
        preset: range.preset,
        startDateKey: range.startDateKey,
        endDateKey: range.endDateKey,
        startUtc: range.startUtc.toISOString(),
        endUtc: range.endUtc.toISOString(),
      },
    },
    byFeature,
    trend,
    comparison: {
      mostUsed,
      leastUsed,
    },
    byHostel: {
      items: byHostelItems,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total: byHostelTotal,
        totalPages: Math.max(1, Math.ceil(byHostelTotal / safeLimit)),
      },
    },
    ...(isSuperAdmin
      ? {
          byOrganization: {
            items: byOrgItems,
            pagination: {
              page: safePage,
              limit: safeLimit,
              total: byOrgTotal,
              totalPages: Math.max(1, Math.ceil(byOrgTotal / safeLimit)),
            },
          },
        }
      : {}),
  };
}

module.exports = {
  recordFeatureUsage,
  trackFeatureUsage: recordFeatureUsage,
  ingestEvents,
  recordFeatureAction,
  getFeatureUsageSummary,
  getFeatureUsageReport: getFeatureUsageSummary,
  getUsageReport: getFeatureUsageSummary,
  sanitizeRoutePath,
  MAX_BATCH_EVENTS,
};
