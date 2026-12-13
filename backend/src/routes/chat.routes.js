const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');
const { verifyPolicyGate } = require('../middleware/policyGate.middleware');
const { getAssistantEntitlementStatus } = require('../services/assistantEntitlement.service');
const { QUICK_ACTIONS, handleStudentAssistantQuery } = require('../services/studentAssistant.service');
const { logAuditAction } = require('../middleware/audit.middleware');

router.use(protect, resolveTenantContext, verifyPolicyGate);

async function requireStudentAssistantEntitlement(req, res, next) {
  if (req.user?.role !== 'student') {
    return res.status(403).json({
      success: false,
      code: 'STUDENT_ROLE_REQUIRED',
      message: 'Hosteliq Assistant is available for enrolled students only.',
    });
  }

  const organizationId = req.organizationId || req.tenant?.organizationId || req.user.activeOrganizationId;
  if (!organizationId) {
    return res.status(403).json({
      success: false,
      code: 'ORGANIZATION_REQUIRED',
      message: 'Organization context required.',
    });
  }

  const status = await getAssistantEntitlementStatus(organizationId);
  if (!status.entitled) {
    try {
      await logAuditAction({
        req,
        action: 'ASSISTANT_ACCESS_BLOCKED',
        entityType: 'OrganizationFeature',
        entityId: organizationId,
        actor: req.user,
        newValue: {
          featureKey: 'student_help_assistant',
          reason: status.reason,
          planCode: status.planCode,
          subscriptionStatus: status.subscriptionStatus,
        },
      });
    } catch {}

    return res.status(403).json({
      success: false,
      code: 'FEATURE_NOT_ENABLED',
      feature: 'student_help_assistant',
      reason: status.reason,
      message: 'Hosteliq Assistant is not included in your hostel’s current subscription plan.',
    });
  }

  return next();
}

// GET /api/chat/quick-actions — Return plan-gated quick actions
router.get('/quick-actions', requireStudentAssistantEntitlement, (req, res) => {
  return res.status(200).json({
    success: true,
    assistantName: 'Hosteliq Assistant',
    quickActions: QUICK_ACTIONS,
  });
});

// POST /api/chat — Database-backed deterministic Student Help Assistant (ZERO Gemini API calls)
router.post('/', requireStudentAssistantEntitlement, async (req, res) => {
  try {
    const { message, quickActionId } = req.body || {};
    if (!message && !quickActionId) {
      return res.status(400).json({ success: false, message: 'message or quickActionId is required' });
    }

    const organizationId = req.organizationId || req.tenant?.organizationId || req.user.activeOrganizationId;
    const result = await handleStudentAssistantQuery({
      user: req.user,
      organizationId,
      message,
      quickActionId,
    });

    return res.status(200).json({
      success: true,
      ...result,
      role: 'assistant',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to retrieve hostel records right now.' });
  }
});

module.exports = router;
