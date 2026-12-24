const featureUsageService = require('../services/featureUsage.service');

/**
 * POST /api/feature-usage/events
 * Authenticated telemetry batch ingestion (strictly server-derived identity).
 */
exports.ingestFeatureUsageEvents = async (req, res) => {
  try {
    const rawEvents = Array.isArray(req.body?.events)
      ? req.body.events
      : req.body?.featureKey
      ? [req.body]
      : null;

    if (!rawEvents) {
      return res.status(400).json({
        success: false,
        message: 'Request body must include an events array.',
      });
    }

    const result = await featureUsageService.ingestEvents({
      events: rawEvents,
      req,
    });

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    const status = err?.statusCode || 500;
    return res.status(status).json({
      success: false,
      code: err?.errorCode || 'FEATURE_USAGE_INGEST_ERROR',
      message: status >= 500 ? 'Failed to ingest feature usage events.' : err.message,
    });
  }
};

/**
 * GET /api/feature-usage/summary
 * Tenant-scoped feature usage analytics for organization admins.
 */
exports.getTenantFeatureUsageSummary = async (req, res) => {
  try {
    const organizationId = req.organizationId || req.tenant?.organizationId || null;
    const isSuperAdmin = Boolean(req.tenant?.isSuperAdmin || req.user?.isSuperAdmin || req.user?.role === 'super_admin');

    const { preset, period, from, to, anchorDate, date, granularity, hostelId, featureKey, page, limit } = req.query;

    const summary = await featureUsageService.getFeatureUsageSummary({
      organizationId,
      isSuperAdmin,
      preset,
      period,
      from,
      to,
      anchorDate,
      date,
      granularity,
      hostelId,
      featureKey,
      page,
      limit,
    });

    return res.status(200).json({
      success: true,
      data: summary,
    });
  } catch (err) {
    const status = err?.statusCode || 500;
    return res.status(status).json({
      success: false,
      code: err?.errorCode || 'FEATURE_USAGE_SUMMARY_ERROR',
      message: status >= 500 ? 'Failed to load feature usage summary.' : err.message,
    });
  }
};

/**
 * GET /api/super-admin/feature-usage/summary
 * Cross-tenant feature usage analytics for Super Admins (mounted via superAdmin.routes.js).
 */
exports.getSuperAdminFeatureUsageSummary = async (req, res) => {
  try {
    const {
      organizationId,
      hostelId,
      featureKey,
      preset,
      period,
      from,
      to,
      anchorDate,
      date,
      granularity,
      timezone,
      page,
      limit,
    } = req.query;

    const summary = await featureUsageService.getFeatureUsageSummary({
      organizationId: organizationId || null,
      isSuperAdmin: true,
      preset,
      period,
      from,
      to,
      anchorDate,
      date,
      granularity,
      hostelId: hostelId || null,
      featureKey: featureKey || null,
      timezone: timezone || null,
      page,
      limit,
    });

    return res.status(200).json({
      success: true,
      data: summary,
    });
  } catch (err) {
    const status = err?.statusCode || 500;
    return res.status(status).json({
      success: false,
      code: err?.errorCode || 'FEATURE_USAGE_SUMMARY_ERROR',
      message: status >= 500 ? 'Failed to load platform feature usage summary.' : err.message,
    });
  }
};
