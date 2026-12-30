const {
  MANDATORY_CATEGORIES,
  resolveCanonicalHostelId,
  listDocuments,
  uploadAndCreateDraft,
  uploadImagesAndCreateDraft,
  reextractImageDraft,
  createManualDraft,
  updateDraftContent,
  publishVersion,
  getVersionHistory,
  getStudentPolicyStatus,
  recordStudentAcceptance,
  getStudentAcceptanceHistory,
} = require('../services/hostelPolicy.service');
const { splitCombinedTextIntoCategories } = require('../services/policyExtraction.service');
const { getSignedPolicyAssetUrl } = require('../services/policyAssetStorage.service');
const HostelPolicyVersion = require('../models/HostelPolicyVersion');
const Student = require('../models/Student');
const { logAuditAction } = require('../middleware/audit.middleware');

/**
 * Helper to resolve optional org or branch scope cleanly.
 */
function resolveWriteHostelId(req) {
  const scope = (req.body.scope || '').toString().toUpperCase();
  if (scope === 'ORG' || scope === 'ORGANIZATION') {
    return null;
  }
  if (
    req.body.hostelId &&
    req.body.hostelId !== 'all' &&
    req.body.hostelId !== 'null' &&
    req.body.hostelId !== 'undefined'
  ) {
    return req.body.hostelId;
  }
  if (scope === 'BRANCH') {
    return req.headers['x-hostel-id'] || req.tenant?.hostelId || null;
  }
  return null;
}

/**
 * GET /api/policies/settings
 * Admin: List document statuses, readiness, and student acceptance progress.
 */
const getPolicySettings = async (req, res) => {
  try {
    const organizationId = req.organizationId || req.tenant?.organizationId;
    const rawHostelId = req.query.hostelId || req.headers['x-hostel-id'] || req.tenant?.hostelId || null;

    if (!organizationId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context required' });
    }

    const hostelId = await resolveCanonicalHostelId(organizationId, rawHostelId);
    const data = await listDocuments(organizationId, hostelId);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('getPolicySettings error:', error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/policies/upload-draft
 * Admin: Upload PDF, parse text, and create draft version.
 */
const uploadPolicyDraft = async (req, res) => {
  try {
    const organizationId = req.organizationId || req.tenant?.organizationId;
    if (!organizationId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context required' });
    }

    const rawHostelId = resolveWriteHostelId(req);
    const hostelId = await resolveCanonicalHostelId(organizationId, rawHostelId);

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ success: false, message: 'No PDF file uploaded' });
    }

    const { category, title, versionLabel, effectiveDate } = req.body;
    if (!category) {
      return res.status(400).json({ success: false, message: 'Document category is required' });
    }

    const result = await uploadAndCreateDraft({
      organizationId,
      hostelId,
      category,
      title,
      versionLabel,
      effectiveDate,
      fileBuffer: req.file.buffer,
      fileName: req.file.originalname,
      fileSize: req.file.size,
      mimeType: req.file.mimetype,
      userId: req.user._id,
      req,
    });

    return res.status(201).json({
      success: true,
      message: 'Document uploaded and structured for review',
      data: result,
    });
  } catch (error) {
    console.error('uploadPolicyDraft error:', error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/policies/upload-images
 * Admin: Upload ordered multi-page JPEG/PNG/WebP images, persist privately, and extract via Gemini API.
 */
const uploadPolicyImages = async (req, res) => {
  try {
    const organizationId = req.organizationId || req.tenant?.organizationId;
    if (!organizationId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context required' });
    }

    const rawHostelId = resolveWriteHostelId(req);
    const hostelId = await resolveCanonicalHostelId(organizationId, rawHostelId);
    const { category, title, versionLabel, effectiveDate } = req.body;

    if (!category) {
      return res.status(400).json({ success: false, message: 'Document category is required' });
    }

    const files = Array.isArray(req.files) ? req.files : [];
    const result = await uploadImagesAndCreateDraft({
      organizationId,
      hostelId,
      category,
      title,
      versionLabel,
      effectiveDate,
      files,
      userId: req.user._id,
      req,
    });

    return res.status(201).json({
      success: true,
      message: 'Images uploaded and structured via Gemini for owner review',
      data: result,
    });
  } catch (error) {
    console.error('uploadPolicyImages error:', error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/policies/re-extract/:versionId
 * Admin: Explicitly re-run Gemini extraction on stored draft images (optionally reordered).
 */
const reextractPolicyDraft = async (req, res) => {
  try {
    const organizationId = req.organizationId || req.tenant?.organizationId;
    if (!organizationId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context required' });
    }
    const { versionId } = req.params;
    const { pageOrder } = req.body || {};

    const updatedVersion = await reextractImageDraft({
      versionId,
      organizationId,
      userId: req.user._id,
      pageOrder,
      req,
    });

    return res.status(200).json({
      success: true,
      message: 'Document images re-extracted successfully for review',
      data: updatedVersion,
    });
  } catch (error) {
    console.error('reextractPolicyDraft error:', error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/policies/manual-draft
 * Admin: Create a structured document draft manually without invoking Gemini.
 */
const createManualPolicyDraft = async (req, res) => {
  try {
    const organizationId = req.organizationId || req.tenant?.organizationId;
    if (!organizationId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context required' });
    }

    const rawHostelId = resolveWriteHostelId(req);
    const hostelId = await resolveCanonicalHostelId(organizationId, rawHostelId);
    const { category, title, versionLabel, effectiveDate, structuredContent, rawText } = req.body;

    const result = await createManualDraft({
      organizationId,
      hostelId,
      category,
      title,
      versionLabel,
      effectiveDate,
      structuredContent,
      rawText,
      userId: req.user._id,
      req,
    });

    return res.status(201).json({
      success: true,
      message: 'Manual document draft created for review',
      data: result,
    });
  } catch (error) {
    console.error('createManualPolicyDraft error:', error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

/**
 * PUT /api/policies/draft/:versionId
 * Admin: Review and update draft content (structured JSON or raw text) before publishing.
 */
const updateDraft = async (req, res) => {
  try {
    const organizationId = req.organizationId || req.tenant?.organizationId;
    const { versionId } = req.params;
    const { title, versionLabel, effectiveDate, rawText, structuredContent } = req.body;

    const updated = await updateDraftContent({
      versionId,
      organizationId,
      title,
      versionLabel,
      effectiveDate,
      rawText,
      structuredContent,
      userId: req.user._id,
      req,
    });

    return res.status(200).json({
      success: true,
      message: 'Draft version updated successfully',
      data: updated,
    });
  } catch (error) {
    console.error('updateDraft error:', error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/policies/publish/:versionId
 * Admin: Publish reviewed version and supersede previous active version.
 */
const publishPolicyVersion = async (req, res) => {
  try {
    const organizationId = req.organizationId || req.tenant?.organizationId;
    const { versionId } = req.params;

    const published = await publishVersion({
      versionId,
      organizationId,
      userId: req.user._id,
      req,
    });

    return res.status(200).json({
      success: true,
      message: 'Policy document published and activated successfully',
      data: published,
    });
  } catch (error) {
    console.error('publishPolicyVersion error:', error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/policies/history/:documentId
 * Admin: Get all versions of a document.
 */
const getDocumentHistory = async (req, res) => {
  try {
    const organizationId = req.tenant?.isSuperAdmin
      ? req.query.organizationId || req.organizationId || null
      : req.organizationId || req.tenant?.organizationId;
    const { documentId } = req.params;

    const versions = await getVersionHistory(documentId, organizationId);
    return res.status(200).json({ success: true, data: versions });
  } catch (error) {
    console.error('getDocumentHistory error:', error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/policies/split-combined
 * Admin: Splits a combined document text into the 3 categories.
 */
const splitCombinedDocument = async (req, res) => {
  try {
    const { rawText } = req.body;
    if (!rawText || !rawText.trim()) {
      return res.status(400).json({ success: false, message: 'rawText is required' });
    }

    const split = splitCombinedTextIntoCategories(rawText);
    return res.status(200).json({ success: true, data: split });
  } catch (error) {
    console.error('splitCombinedDocument error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/policies/applicable
 * Student: Get applicable published policies with acceptance status.
 */
const getApplicablePolicies = async (req, res) => {
  try {
    const status = await getStudentPolicyStatus(req.user, null, { light: false });
    return res.status(200).json({ success: true, data: status });
  } catch (error) {
    console.error('getApplicablePolicies error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/policies/student-status
 * Student: Fast lightweight check if user has pending mandatory policy acceptances.
 */
const getStudentStatus = async (req, res) => {
  try {
    const status = await getStudentPolicyStatus(req.user, null, { light: true });
    return res.status(200).json({
      success: true,
      allAccepted: status.allAccepted,
      pendingCategories: status.pendingCategories,
      readiness: status.readiness,
    });
  } catch (error) {
    console.error('getStudentStatus error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/policies/accept
 * Student: Submit explicit acceptance for required published policy versions.
 */
const acceptPolicies = async (req, res) => {
  try {
    const { documentVersions, acceptances, finalDeclarationAccepted, acceptedVia } = req.body;
    const userAgent = req.headers['user-agent'] || '';

    const result = await recordStudentAcceptance({
      user: req.user,
      documentVersions,
      acceptances,
      finalDeclarationAccepted,
      acceptedVia: acceptedVia || 'FIRST_LOGIN_GATE',
      userAgent,
      req,
    });

    return res.status(200).json({
      success: true,
      message: 'Policy documents accepted successfully',
      data: result,
    });
  } catch (error) {
    console.error('acceptPolicies error:', error);
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/policies/history
 * Student: View personal acceptance history.
 */
const getStudentHistory = async (req, res) => {
  try {
    const student = await Student.findOne({ userId: req.user._id }).select('_id').lean();
    if (!student) {
      return res.status(200).json({ success: true, data: [] });
    }

    const history = await getStudentAcceptanceHistory(student._id);
    return res.status(200).json({ success: true, data: history });
  } catch (error) {
    console.error('getStudentHistory error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/policies/view/:versionId
 * Authenticated: View a specific policy version's readable content (tenant-scoped).
 */
const viewPolicyVersion = async (req, res) => {
  try {
    const { versionId } = req.params;
    const version = await HostelPolicyVersion.findById(versionId).lean();

    if (!version) {
      return res.status(404).json({ success: false, message: 'Policy document version not found' });
    }

    const userOrgId = req.organizationId || req.tenant?.organizationId || req.user.activeOrganizationId;
    if (
      !req.user.isSuperAdmin &&
      req.user.role !== 'super_admin' &&
      (!userOrgId || String(version.organizationId) !== String(userOrgId))
    ) {
      try {
        await logAuditAction({
          req,
          action: 'POLICY_UNAUTHORIZED_ACCESS_ATTEMPT',
          entityType: 'HostelPolicyVersion',
          entityId: version._id,
          actor: req.user,
          newValue: { targetOrg: String(version.organizationId) },
        });
      } catch {}
      return res.status(403).json({ success: false, message: 'Access denied to foreign policy document' });
    }

    if (req.user.role === 'student') {
      if (!['PUBLISHED', 'SUPERSEDED'].includes(version.status)) {
        return res.status(403).json({ success: false, message: 'Unpublished policy drafts are not accessible to students' });
      }
      try {
        await logAuditAction({
          req,
          action: 'POLICY_DOCUMENT_OPENED',
          entityType: 'HostelPolicyVersion',
          entityId: version._id,
          actor: req.user,
          newValue: { category: version.category, versionNumber: version.versionNumber },
        });
      } catch {}
    }

    const { normalizeStructuredContent } = require('../services/geminiDocument.service');
    const canonicalStructured = normalizeStructuredContent(version.structuredContent, {
      defaultTitle: version.title,
      category: version.category,
    });

    return res.status(200).json({
      success: true,
      data: {
        id: version._id,
        category: version.category,
        title: version.title,
        versionNumber: version.versionNumber,
        versionLabel: version.versionLabel,
        effectiveDate: version.effectiveDate,
        publishedAt: version.publishedAt,
        sourceType: version.sourceType || 'PDF',
        structuredContent: canonicalStructured,
        rawText: version.rawText,
        contentHash: version.contentHash,
        extractionMetadata: version.extractionMetadata,
        originalAssetReferences: (version.originalAssetReferences || []).map((r, idx) => ({
          pageNumber: r.pageNumber || idx + 1,
          fileName: r.fileName,
          mimeType: r.mimeType,
          endpointUrl: `/api/policies/asset/${version._id}/${idx}`,
        })),
        file: {
          originalFileName: version.file?.originalFileName,
          pageCount: version.file?.pageCount,
        },
      },
    });
  } catch (error) {
    console.error('viewPolicyVersion error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/policies/asset/:versionId/:index
 * Authenticated & tenant-isolated access to private policy source image/PDF via short-lived signed ImageKit URL.
 */
const viewPolicyAsset = async (req, res) => {
  try {
    const { versionId, index } = req.params;
    const idx = Number.parseInt(index, 10);

    const version = await HostelPolicyVersion.findById(versionId)
      .select('organizationId status originalAssetReferences')
      .lean();
    if (!version) {
      return res.status(404).json({ success: false, message: 'Policy document version not found' });
    }

    const userOrgId = req.organizationId || req.tenant?.organizationId || req.user.activeOrganizationId;
    if (
      !req.user.isSuperAdmin &&
      req.user.role !== 'super_admin' &&
      (!userOrgId || String(version.organizationId) !== String(userOrgId))
    ) {
      return res.status(403).json({ success: false, message: 'Access denied to foreign policy asset' });
    }

    if (req.user.role === 'student' && !['PUBLISHED', 'SUPERSEDED'].includes(version.status)) {
      return res.status(403).json({ success: false, message: 'Unpublished policy draft assets are not accessible to students' });
    }

    const ref = Array.isArray(version.originalAssetReferences) ? version.originalAssetReferences[idx] : null;
    if (!ref) {
      return res.status(404).json({ success: false, message: 'Requested document page asset not found' });
    }

    const signedUrl = getSignedPolicyAssetUrl(ref, 300);
    if (!signedUrl) {
      return res.status(404).json({ success: false, message: 'Asset URL unavailable' });
    }

    if (req.query.format === 'json') {
      return res.status(200).json({ success: true, url: signedUrl, mimeType: ref.mimeType, fileName: ref.fileName });
    }

    return res.redirect(302, signedUrl);
  } catch (error) {
    console.error('viewPolicyAsset error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  getPolicySettings,
  uploadPolicyDraft,
  uploadPolicyImages,
  reextractPolicyDraft,
  createManualPolicyDraft,
  updateDraft,
  publishPolicyVersion,
  getDocumentHistory,
  splitCombinedDocument,
  getApplicablePolicies,
  getStudentStatus,
  acceptPolicies,
  getStudentHistory,
  viewPolicyVersion,
  viewPolicyAsset,
};
