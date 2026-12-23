const mongoose = require('mongoose');
const HostelPolicyDocument = require('../models/HostelPolicyDocument');
const HostelPolicyVersion = require('../models/HostelPolicyVersion');
const HostelPolicyAcceptance = require('../models/HostelPolicyAcceptance');
const Student = require('../models/Student');
const Hostel = require('../models/Hostel');
const {
  extractAndProcessPdf,
  computeContentHash,
  structureDocumentText,
} = require('./policyExtraction.service');
const {
  validatePolicyImageFiles,
  normalizeStructuredContent,
  serializeStructuredContentToText,
  extractStructuredDocumentFromImages,
} = require('./geminiDocument.service');
const {
  storePolicyAssets,
  fetchPolicyAssetBuffer,
} = require('./policyAssetStorage.service');
const cacheService = require('./cache.service');
const { logAuditAction } = require('../middleware/audit.middleware');
const { startSafeTransaction } = require('../utils/transaction');

function isAlreadyNormalizedContent(sc) {
  return Boolean(
    sc &&
      typeof sc === 'object' &&
      Array.isArray(sc.sections) &&
      Array.isArray(sc.blocks) &&
      sc.blocks.length > 0 &&
      typeof sc.title === 'string' &&
      sc.title.length > 0
  );
}

const MANDATORY_CATEGORIES = [
  'TERMS_AND_CONDITIONS',
  'RULES_AND_REGULATIONS',
  'HOSTEL_POLICIES',
];

// Required Student Acceptance UI presentation sequence (Phase 4):
// 1. Rules & Regulations  2. Policies  3. Terms & Conditions
const STUDENT_ACCEPTANCE_CATEGORY_ORDER = [
  'RULES_AND_REGULATIONS',
  'HOSTEL_POLICIES',
  'TERMS_AND_CONDITIONS',
];

const CATEGORY_METADATA = {
  TERMS_AND_CONDITIONS: {
    title: 'Terms & Conditions',
    description: 'General legal terms of residence, liability, and occupancy rules.',
  },
  HOSTEL_POLICIES: {
    title: 'Hostel Policies',
    description: 'Fee schedules, refunds, laundry, mess rebates, and operational guidelines.',
  },
  RULES_AND_REGULATIONS: {
    title: 'Rules & Regulations',
    description: 'Code of conduct, curfew hours, visitor policies, and discipline.',
  },
};

const LIGHT_VERSION_PROJECTION =
  '_id documentId organizationId hostelId category versionNumber versionLabel title effectiveDate contentHash status sourceType publishedAt isImmutable';

const isValidObjectIdHex = (val) => {
  if (!val) return false;
  if (val instanceof mongoose.Types.ObjectId) return true;
  return /^[0-9a-fA-F]{24}$/.test(String(val).trim());
};

const safeAuditLog = async ({ req, action, entityType = 'HostelPolicyVersion', entityId = null, actor = null, metadata = null, newValue = null }) => {
  if (!req) return;
  try {
    await logAuditAction({
      req,
      action,
      entityType,
      entityId,
      actor: actor || req.user,
      newValue: newValue || metadata,
    });
  } catch {
    // Non-fatal diagnostic audit log
  }
};

/**
 * Resolves any hostel identifier (canonical ObjectId, branch code like "MAIN",
 * branch name, or "all"/"null") into a safe ObjectId or null (organization-wide scope).
 */
const resolveCanonicalHostelId = async (organizationId, hostelIdentifier) => {
  if (!hostelIdentifier) return null;
  if (hostelIdentifier instanceof mongoose.Types.ObjectId) return hostelIdentifier;

  const raw = String(hostelIdentifier).trim();
  if (!raw || ['all', 'null', 'undefined', 'org', 'organization'].includes(raw.toLowerCase())) {
    return null;
  }

  if (isValidObjectIdHex(raw)) {
    return new mongoose.Types.ObjectId(raw);
  }

  if (organizationId) {
    const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const caseInsensitiveRegex = new RegExp(`^${escaped}$`, 'i');
    const hostelDoc = await Hostel.findOne({
      organizationId,
      isDeleted: { $ne: true },
      $or: [
        { code: raw },
        { code: raw.toUpperCase() },
        { code: caseInsensitiveRegex },
        { name: caseInsensitiveRegex },
      ],
    })
      .select('_id')
      .lean();

    if (hostelDoc?._id) {
      return hostelDoc._id;
    }
  }

  return null;
};

const invalidatePolicyCacheForOrg = async (organizationId, hostelId = null) => {
  if (!organizationId) return;
  cacheService.invalidatePrefix(`policy:meta:${String(organizationId)}:`);
  const keys = [cacheService.CACHE_KEYS.policyMeta(organizationId, 'org')];
  if (hostelId) {
    keys.push(cacheService.CACHE_KEYS.policyMeta(organizationId, String(hostelId)));
  }
  try {
    const branches = await Hostel.find({ organizationId }).select('_id').lean();
    for (const b of branches) {
      if (b?._id) keys.push(cacheService.CACHE_KEYS.policyMeta(organizationId, String(b._id)));
    }
  } catch {
    // Best-effort branch enumeration for Redis key invalidation
  }
  await cacheService.invalidateKeys([...new Set(keys)]);
};

/**
 * Resolves the applicable published versions for a given organization and optional branch.
 * - Uses parallel DB lookups (not sequential loops).
 * - Uses lightweight projection & selective cache when includeContent === false (e.g. policyGate).
 */
const resolveApplicablePolicies = async (
  organizationId,
  hostelId = null,
  { includeContent = true, bypassCache = false } = {}
) => {
  const resolvedHostelId = await resolveCanonicalHostelId(organizationId, hostelId);

  const loadFromDb = async (withFullContent) => {
    const queryFilter = {
      organizationId,
      category: { $in: MANDATORY_CATEGORIES },
      status: 'PUBLISHED',
      hostelId: resolvedHostelId ? { $in: [resolvedHostelId, null] } : null,
    };

    let q = HostelPolicyVersion.find(queryFilter).sort({ versionNumber: -1 });
    if (!withFullContent) {
      q = q.select(LIGHT_VERSION_PROJECTION);
    }

    const candidates = await q.lean();
    const result = {};

    for (const category of MANDATORY_CATEGORIES) {
      let chosen = null;
      if (resolvedHostelId) {
        chosen = candidates.find(
          (v) =>
            v.category === category &&
            v.hostelId &&
            String(v.hostelId) === String(resolvedHostelId)
        );
      }
      if (!chosen) {
        chosen = candidates.find((v) => v.category === category && !v.hostelId) || null;
      }
      result[category] = chosen;
    }

    return result;
  };

  if (!includeContent && !bypassCache && organizationId) {
    const cacheKey = cacheService.CACHE_KEYS.policyMeta(
      organizationId,
      resolvedHostelId ? String(resolvedHostelId) : 'org'
    );
    return await cacheService.getOrSet(cacheKey, 300, () => loadFromDb(false));
  }

  return await loadFromDb(includeContent);
};

const buildReadinessFromResolved = (resolved) => {
  const missingCategories = [];
  let publishedCount = 0;

  for (const category of MANDATORY_CATEGORIES) {
    if (resolved[category]) {
      publishedCount++;
    } else {
      missingCategories.push(category);
    }
  }

  return {
    isReady: missingCategories.length === 0,
    totalRequired: MANDATORY_CATEGORIES.length,
    publishedCount,
    missingCategories,
    categories: MANDATORY_CATEGORIES.map((cat) => ({
      category: cat,
      title: CATEGORY_METADATA[cat]?.title || cat,
      isConfigured: Boolean(resolved[cat]),
      version: resolved[cat]
        ? {
            id: resolved[cat]._id,
            versionNumber: resolved[cat].versionNumber,
            versionLabel: resolved[cat].versionLabel,
            title: resolved[cat].title,
            effectiveDate: resolved[cat].effectiveDate,
            publishedAt: resolved[cat].publishedAt,
            sourceType: resolved[cat].sourceType || 'PDF',
            isBranchOverride: Boolean(resolved[cat].hostelId),
          }
        : null,
    })),
  };
};

/**
 * Evaluates the policy readiness for a hostel branch / organization.
 * Ready = All 3 mandatory categories have an active published version.
 */
const getHostelPolicyReadiness = async (organizationId, hostelId = null) => {
  const resolved = await resolveApplicablePolicies(organizationId, hostelId, { includeContent: false });
  return buildReadinessFromResolved(resolved);
};

/**
 * Lists all documents, status, readiness, and student acceptance progress for Admin Settings.
 */
const listDocuments = async (organizationId, hostelId = null) => {
  const resolvedHostelId = await resolveCanonicalHostelId(organizationId, hostelId);
  const readiness = await getHostelPolicyReadiness(organizationId, resolvedHostelId);

  const docQuery = {
    organizationId,
    hostelId: resolvedHostelId ? { $in: [resolvedHostelId, null] } : null,
  };

  const studentScopeFilter = {
    organizationId,
    isActive: true,
    isDeleted: { $ne: true },
    ...(resolvedHostelId ? { hostelId: resolvedHostelId } : {}),
  };

  const [docs, totalStudents] = await Promise.all([
    HostelPolicyDocument.find(docQuery)
      .populate('currentPublishedVersionId')
      .populate('draftVersionId')
      .lean(),
    Student.countDocuments(studentScopeFilter),
  ]);

  const publishedVersionIds = [];
  const documentsByCategory = {};

  MANDATORY_CATEGORIES.forEach((cat) => {
    const branchDoc = resolvedHostelId
      ? docs.find((d) => d.category === cat && d.hostelId && String(d.hostelId) === String(resolvedHostelId))
      : null;
    const orgDoc = docs.find((d) => d.category === cat && !d.hostelId) || null;
    const chosenDoc = branchDoc || orgDoc || null;

    if (chosenDoc?.currentPublishedVersionId?._id) {
      publishedVersionIds.push(chosenDoc.currentPublishedVersionId._id);
    }

    documentsByCategory[cat] = {
      category: cat,
      defaultTitle: CATEGORY_METADATA[cat]?.title,
      description: CATEGORY_METADATA[cat]?.description,
      document: chosenDoc,
      orgDocument: orgDoc,
      branchDocument: branchDoc,
      isBranchOverride: Boolean(branchDoc),
      acceptanceProgress: {
        acceptedCount: 0,
        totalStudents,
        percentage: 0,
      },
    };
  });

  if (publishedVersionIds.length > 0 && totalStudents > 0) {
    const acceptanceCounts = await HostelPolicyAcceptance.aggregate([
      {
        $match: {
          organizationId: new mongoose.Types.ObjectId(organizationId),
          versionId: { $in: publishedVersionIds },
        },
      },
      {
        $group: {
          _id: '$versionId',
          count: { $sum: 1 },
        },
      },
    ]);

    const countMap = new Map(acceptanceCounts.map((row) => [String(row._id), row.count]));
    MANDATORY_CATEGORIES.forEach((cat) => {
      const pubId = documentsByCategory[cat].document?.currentPublishedVersionId?._id;
      if (pubId) {
        const accepted = countMap.get(String(pubId)) || 0;
        documentsByCategory[cat].acceptanceProgress = {
          acceptedCount: Math.min(accepted, totalStudents),
          totalStudents,
          percentage: Math.min(100, Math.round((accepted / totalStudents) * 100)),
        };
      }
    });
  }

  return {
    readiness,
    totalStudents,
    categories: documentsByCategory,
  };
};

async function findOrCreateParentDocument({ organizationId, hostelId = null, category, title, userId }) {
  let document = await HostelPolicyDocument.findOne({
    organizationId,
    hostelId: hostelId || null,
    category,
  });

  if (!document) {
    document = await HostelPolicyDocument.create({
      organizationId,
      hostelId: hostelId || null,
      category,
      title: title || CATEGORY_METADATA[category]?.title,
      description: CATEGORY_METADATA[category]?.description,
      status: 'REVIEW_REQUIRED',
      createdBy: userId,
      updatedBy: userId,
    });
  }

  // Cleanly archive stale unlinked/superseded draft if owner replaces draft before publishing
  if (document.draftVersionId) {
    await HostelPolicyVersion.updateOne(
      { _id: document.draftVersionId, status: { $in: ['DRAFT', 'REVIEW_REQUIRED', 'PROCESSING'] } },
      { $set: { status: 'ARCHIVED', updatedBy: userId } }
    );
  }

  const latestVersion = await HostelPolicyVersion.findOne({ documentId: document._id })
    .sort({ versionNumber: -1 })
    .select('versionNumber')
    .lean();

  const nextVersionNumber = latestVersion ? latestVersion.versionNumber + 1 : 1;
  return { document, nextVersionNumber };
}

/**
 * Legacy-compatible PDF upload & text extraction draft creation.
 */
const uploadAndCreateDraft = async ({
  organizationId,
  hostelId = null,
  category,
  title,
  versionLabel,
  effectiveDate,
  fileBuffer,
  fileName,
  fileSize,
  mimeType,
  userId,
  req = null,
}) => {
  if (!MANDATORY_CATEGORIES.includes(category)) {
    const error = new Error(`Invalid category '${category}'. Must be one of: ${MANDATORY_CATEGORIES.join(', ')}`);
    error.statusCode = 400;
    throw error;
  }

  const resolvedHostelId = await resolveCanonicalHostelId(organizationId, hostelId);
  const extractionResult = await extractAndProcessPdf(fileBuffer, {
    defaultTitle: title || CATEGORY_METADATA[category]?.title,
  });

  const { document, nextVersionNumber } = await findOrCreateParentDocument({
    organizationId,
    hostelId: resolvedHostelId,
    category,
    title,
    userId,
  });

  const draftVersion = await HostelPolicyVersion.create({
    documentId: document._id,
    organizationId,
    hostelId: resolvedHostelId || null,
    category,
    versionNumber: nextVersionNumber,
    versionLabel: versionLabel || `v${nextVersionNumber}.0`,
    title: title || extractionResult.structuredContent.title || CATEGORY_METADATA[category]?.title,
    effectiveDate: effectiveDate ? new Date(effectiveDate) : new Date(),
    status: 'REVIEW_REQUIRED',
    sourceType: 'PDF',
    rawText: extractionResult.rawText,
    structuredContent: normalizeStructuredContent(extractionResult.structuredContent, {
      defaultTitle: title || CATEGORY_METADATA[category]?.title,
      category,
    }),
    contentHash: extractionResult.contentHash,
    extractionMetadata: {
      provider: 'PDF_PARSE',
      model: 'pdf-parse',
      extractedAt: new Date(),
      status: extractionResult.isScanned ? 'PARTIAL_WARNING' : 'SUCCESS',
      warnings: extractionResult.isScanned ? [extractionResult.extractionNotes] : [],
      uncertainPassages: [],
    },
    file: {
      originalFileName: fileName,
      fileSize: fileSize || fileBuffer.length,
      mimeType: mimeType || 'application/pdf',
      pageCount: extractionResult.pageCount,
      isScanned: extractionResult.isScanned,
      extractionStatus: extractionResult.extractionStatus,
      extractionNotes: extractionResult.extractionNotes,
    },
    requiresAcceptance: true,
    requiresReacceptance: true,
    isImmutable: false,
    createdBy: userId,
    updatedBy: userId,
  });

  // Store PDF privately via ImageKit when possible (non-blocking if degraded)
  try {
    const refs = await storePolicyAssets({
      files: [{ pageNumber: 1, buffer: fileBuffer, originalName: fileName, mimeType: mimeType || 'application/pdf', sizeBytes: fileBuffer.length }],
      organizationId,
      hostelId: resolvedHostelId,
      category,
      versionId: draftVersion._id,
      userId,
    });
    if (refs[0]) {
      draftVersion.originalAssetReferences = refs;
      draftVersion.file.fileKey = refs[0].fileKey;
      draftVersion.file.fileUrl = `/api/policies/asset/${draftVersion._id}/0`;
      await draftVersion.save();
    }
  } catch {
    // Non-fatal asset fallback
  }

  document.draftVersionId = draftVersion._id;
  document.status = 'REVIEW_REQUIRED';
  document.updatedBy = userId;
  await document.save();

  await safeAuditLog({
    req,
    action: 'POLICY_DOCUMENT_UPLOADED',
    entityId: draftVersion._id,
    newValue: { category, sourceType: 'PDF', versionNumber: nextVersionNumber },
  });

  return {
    document,
    version: draftVersion,
    extraction: {
      charCount: extractionResult.charCount,
      pageCount: extractionResult.pageCount,
      isScanned: extractionResult.isScanned,
      extractionStatus: extractionResult.extractionStatus,
      extractionNotes: extractionResult.extractionNotes,
    },
  };
};

/**
 * Uploads multi-page document images, persists private assets in ImageKit,
 * extracts structured JSON via Gemini API (server-side only), and creates a REVIEW_REQUIRED draft.
 */
const uploadImagesAndCreateDraft = async ({
  organizationId,
  hostelId = null,
  category,
  title,
  versionLabel,
  effectiveDate,
  files,
  userId,
  req = null,
  mockExtractor = null,
}) => {
  if (!MANDATORY_CATEGORIES.includes(category)) {
    const error = new Error(`Invalid category '${category}'. Must be one of: ${MANDATORY_CATEGORIES.join(', ')}`);
    error.statusCode = 400;
    throw error;
  }

  const validatedImages = validatePolicyImageFiles(files);
  const resolvedHostelId = await resolveCanonicalHostelId(organizationId, hostelId);
  const categoryTitle = CATEGORY_METADATA[category]?.title || category;

  const { document, nextVersionNumber } = await findOrCreateParentDocument({
    organizationId,
    hostelId: resolvedHostelId,
    category,
    title: title || categoryTitle,
    userId,
  });

  const tempVersionId = new mongoose.Types.ObjectId();

  // 1. Store original uploaded images privately outside MongoDB
  const assetRefs = await storePolicyAssets({
    files: validatedImages,
    organizationId,
    hostelId: resolvedHostelId,
    category,
    versionId: tempVersionId,
    userId,
  });

  await safeAuditLog({
    req,
    action: 'POLICY_IMAGE_UPLOADED',
    entityId: tempVersionId,
    newValue: { category, pageCount: validatedImages.length, versionNumber: nextVersionNumber },
  });

  await safeAuditLog({
    req,
    action: 'POLICY_GEMINI_EXTRACTION_REQUESTED',
    entityId: tempVersionId,
    newValue: { category, pageCount: validatedImages.length },
  });

  // 2. Run server-side Gemini extraction + Zod verification
  let geminiOutput;
  try {
    geminiOutput = await extractStructuredDocumentFromImages(validatedImages, {
      category,
      categoryLabel: categoryTitle,
      expectedTitle: title || categoryTitle,
      mockExtractor,
    });
  } catch (err) {
    await safeAuditLog({
      req,
      action: 'POLICY_GEMINI_EXTRACTION_FAILED',
      entityId: tempVersionId,
      newValue: { category, error: err.message },
    });
    throw err;
  }

  const { structuredContent, rawText, extractionMetadata } = geminiOutput;
  const contentHash = computeContentHash({ rawText, structuredContent });
  const hasWarnings =
    extractionMetadata.status === 'PARTIAL_WARNING' ||
    (extractionMetadata.uncertainPassages?.length || 0) > 0;

  const draftVersion = await HostelPolicyVersion.create({
    _id: tempVersionId,
    documentId: document._id,
    organizationId,
    hostelId: resolvedHostelId || null,
    category,
    versionNumber: nextVersionNumber,
    versionLabel: versionLabel || `v${nextVersionNumber}.0`,
    title: title || structuredContent.title || categoryTitle,
    effectiveDate: effectiveDate ? new Date(effectiveDate) : new Date(),
    status: 'REVIEW_REQUIRED',
    sourceType: 'IMAGE',
    rawText,
    structuredContent,
    contentHash,
    originalAssetReferences: assetRefs,
    extractionMetadata,
    file: {
      originalFileName: validatedImages[0].originalName,
      fileSize: validatedImages.reduce((sum, img) => sum + img.sizeBytes, 0),
      mimeType: validatedImages[0].mimeType,
      fileUrl: assetRefs[0] ? `/api/policies/asset/${tempVersionId}/0` : '',
      fileKey: assetRefs[0]?.fileKey || '',
      pageCount: validatedImages.length,
      isScanned: false,
      extractionStatus: hasWarnings ? 'SCANNED_WARNING' : 'SUCCESS',
      extractionNotes: hasWarnings
        ? `Extracted ${validatedImages.length} page(s) with ${extractionMetadata.uncertainPassages.length} flagged passage(s) for review.`
        : `Extracted ${validatedImages.length} page(s) cleanly via Gemini.`,
    },
    requiresAcceptance: true,
    requiresReacceptance: true,
    isImmutable: false,
    createdBy: userId,
    updatedBy: userId,
  });

  document.draftVersionId = draftVersion._id;
  document.status = 'REVIEW_REQUIRED';
  document.updatedBy = userId;
  await document.save();

  await safeAuditLog({
    req,
    action: 'POLICY_GEMINI_EXTRACTION_COMPLETED',
    entityId: draftVersion._id,
    newValue: {
      category,
      model: extractionMetadata.model,
      status: extractionMetadata.status,
      durationMs: extractionMetadata.durationMs,
      uncertainCount: extractionMetadata.uncertainPassages?.length || 0,
    },
  });

  return {
    document,
    version: draftVersion,
    extraction: extractionMetadata,
  };
};

/**
 * Re-runs Gemini extraction ONLY when the owner explicitly triggers re-extraction on an existing image draft.
 */
const reextractImageDraft = async ({
  versionId,
  organizationId,
  userId,
  pageOrder = null,
  req = null,
  mockExtractor = null,
}) => {
  const version = await HostelPolicyVersion.findOne({ _id: versionId, organizationId });
  if (!version) {
    const err = new Error('Document version not found');
    err.statusCode = 404;
    throw err;
  }
  if (version.isImmutable || version.status === 'PUBLISHED' || version.status === 'SUPERSEDED') {
    const err = new Error('Cannot re-extract an immutable published or superseded version. Create a new draft instead.');
    err.statusCode = 400;
    throw err;
  }
  if (!Array.isArray(version.originalAssetReferences) || version.originalAssetReferences.length === 0) {
    const err = new Error('No source images stored on this draft to re-extract.');
    err.statusCode = 400;
    throw err;
  }

  let orderedRefs = [...version.originalAssetReferences];
  if (Array.isArray(pageOrder) && pageOrder.length > 0) {
    const byFileId = new Map(orderedRefs.map((r) => [String(r.fileId), r]));
    const reordered = pageOrder.map((fid, idx) => {
      const ref = byFileId.get(String(fid));
      return ref ? { ...ref.toObject?.() || ref, pageNumber: idx + 1 } : null;
    }).filter(Boolean);
    if (reordered.length > 0) {
      orderedRefs = reordered;
    }
  }

  const imageInputs = [];
  for (let i = 0; i < orderedRefs.length; i++) {
    const ref = orderedRefs[i];
    const buffer = await fetchPolicyAssetBuffer(ref);
    imageInputs.push({
      pageNumber: i + 1,
      buffer,
      mimeType: ref.mimeType || 'image/jpeg',
      originalName: ref.fileName || `page_${i + 1}.jpg`,
      sizeBytes: buffer.length,
    });
  }

  await safeAuditLog({
    req,
    action: 'POLICY_GEMINI_EXTRACTION_REQUESTED',
    entityId: version._id,
    newValue: { category: version.category, reextract: true, pageCount: imageInputs.length },
  });

  const { structuredContent, rawText, extractionMetadata } = await extractStructuredDocumentFromImages(
    imageInputs,
    {
      category: version.category,
      categoryLabel: CATEGORY_METADATA[version.category]?.title || version.category,
      expectedTitle: version.title,
      mockExtractor,
    }
  );

  version.originalAssetReferences = orderedRefs;
  version.structuredContent = structuredContent;
  version.rawText = rawText;
  version.contentHash = computeContentHash({ rawText, structuredContent });
  version.extractionMetadata = extractionMetadata;
  version.status = 'REVIEW_REQUIRED';
  version.updatedBy = userId;
  await version.save();

  await safeAuditLog({
    req,
    action: 'POLICY_GEMINI_EXTRACTION_COMPLETED',
    entityId: version._id,
    newValue: { category: version.category, reextract: true, status: extractionMetadata.status },
  });

  return version;
};

/**
 * Creates a MANUAL_TEXT draft directly from structured content or manual editor text WITHOUT calling Gemini.
 */
const createManualDraft = async ({
  organizationId,
  hostelId = null,
  category,
  title,
  versionLabel,
  effectiveDate,
  structuredContent,
  rawText,
  userId,
  req = null,
}) => {
  if (!MANDATORY_CATEGORIES.includes(category)) {
    const error = new Error(`Invalid category '${category}'. Must be one of: ${MANDATORY_CATEGORIES.join(', ')}`);
    error.statusCode = 400;
    throw error;
  }

  const resolvedHostelId = await resolveCanonicalHostelId(organizationId, hostelId);
  const defaultTitle = title || CATEGORY_METADATA[category]?.title || 'Hostel Document';

  let normalizedStruct;
  let canonicalText;

  if (structuredContent && Array.isArray(structuredContent.sections) && structuredContent.sections.length > 0) {
    normalizedStruct = normalizeStructuredContent(
      { ...structuredContent, title: title || structuredContent.title || defaultTitle, category },
      { defaultTitle, category }
    );
    canonicalText = rawText && rawText.trim() ? rawText.trim() : serializeStructuredContentToText(normalizedStruct);
  } else if (rawText && rawText.trim()) {
    canonicalText = rawText.trim();
    normalizedStruct = normalizeStructuredContent(
      structureDocumentText(canonicalText, defaultTitle, category),
      { defaultTitle, category }
    );
  } else {
    const err = new Error('Please enter document sections or text content before saving a manual draft.');
    err.statusCode = 400;
    throw err;
  }

  const { document, nextVersionNumber } = await findOrCreateParentDocument({
    organizationId,
    hostelId: resolvedHostelId,
    category,
    title: defaultTitle,
    userId,
  });

  const contentHash = computeContentHash({ rawText: canonicalText, structuredContent: normalizedStruct });

  const draftVersion = await HostelPolicyVersion.create({
    documentId: document._id,
    organizationId,
    hostelId: resolvedHostelId || null,
    category,
    versionNumber: nextVersionNumber,
    versionLabel: versionLabel || `v${nextVersionNumber}.0`,
    title: normalizedStruct.title,
    effectiveDate: effectiveDate ? new Date(effectiveDate) : new Date(),
    status: 'REVIEW_REQUIRED',
    sourceType: 'MANUAL_TEXT',
    rawText: canonicalText,
    structuredContent: normalizedStruct,
    contentHash,
    originalAssetReferences: [],
    extractionMetadata: {
      provider: 'MANUAL',
      model: '',
      extractedAt: new Date(),
      status: 'NOT_APPLICABLE',
      uncertainPassages: [],
      warnings: [],
    },
    file: {
      originalFileName: `${category.toLowerCase()}_manual.txt`,
      fileSize: Buffer.byteLength(canonicalText, 'utf8'),
      mimeType: 'text/plain',
      pageCount: 1,
      isScanned: false,
      extractionStatus: 'SUCCESS',
      extractionNotes: 'Created directly via manual structured editor.',
    },
    requiresAcceptance: true,
    requiresReacceptance: true,
    isImmutable: false,
    createdBy: userId,
    updatedBy: userId,
  });

  document.draftVersionId = draftVersion._id;
  document.status = 'REVIEW_REQUIRED';
  document.updatedBy = userId;
  await document.save();

  await safeAuditLog({
    req,
    action: 'POLICY_MANUAL_DRAFT_CREATED',
    entityId: draftVersion._id,
    newValue: { category, sourceType: 'MANUAL_TEXT', versionNumber: nextVersionNumber },
  });

  return {
    document,
    version: draftVersion,
  };
};

/**
 * Updates draft content and keeps structuredContent <-> rawText strictly synchronized.
 */
const updateDraftContent = async ({
  versionId,
  organizationId,
  title,
  versionLabel,
  effectiveDate,
  rawText,
  structuredContent,
  userId,
  req = null,
}) => {
  const version = await HostelPolicyVersion.findOne({
    _id: versionId,
    organizationId,
  });

  if (!version) {
    const error = new Error('Document version not found or access denied');
    error.statusCode = 404;
    throw error;
  }

  if (version.isImmutable || version.status === 'PUBLISHED' || version.status === 'SUPERSEDED') {
    const error = new Error('Cannot edit an immutable published or superseded version. Create a new version instead.');
    error.statusCode = 400;
    throw error;
  }

  if (title) version.title = title.trim();
  if (versionLabel) version.versionLabel = versionLabel.trim();
  if (effectiveDate) version.effectiveDate = new Date(effectiveDate);

  if (structuredContent !== undefined && structuredContent !== null) {
    const normalized = normalizeStructuredContent(
      { ...structuredContent, title: version.title || structuredContent.title, category: version.category },
      { defaultTitle: version.title, category: version.category }
    );
    version.structuredContent = normalized;
    version.rawText = rawText !== undefined && rawText !== '' ? String(rawText) : serializeStructuredContentToText(normalized);
  } else if (rawText !== undefined) {
    version.rawText = String(rawText);
    // Regenerate structuredContent whenever owner edits rawText so PolicyDocumentViewer renders edits accurately!
    version.structuredContent = normalizeStructuredContent(
      structureDocumentText(version.rawText, version.title, version.category),
      { defaultTitle: version.title, category: version.category }
    );
  }

  version.contentHash = computeContentHash({
    rawText: version.rawText,
    structuredContent: version.structuredContent,
  });
  version.updatedBy = userId;

  await version.save();

  await safeAuditLog({
    req,
    action: 'POLICY_DRAFT_EDITED',
    entityId: version._id,
    newValue: { category: version.category, versionNumber: version.versionNumber, contentHash: version.contentHash },
  });

  return version;
};

/**
 * Publishes a reviewed draft version.
 * Marks any previous published version as SUPERSEDED (without ever overwriting it).
 * Invalidates policy metadata cache for the organization.
 */
const publishVersion = async ({ versionId, organizationId, userId, req = null }) => {
  const version = await HostelPolicyVersion.findOne({
    _id: versionId,
    organizationId,
  });

  if (!version) {
    const error = new Error('Document version not found');
    error.statusCode = 404;
    throw error;
  }

  if (version.status === 'PUBLISHED') {
    return version;
  }

  if (!version.rawText || !version.rawText.trim()) {
    const error = new Error('Cannot publish an empty document version. Please review the extracted content.');
    error.statusCode = 400;
    throw error;
  }

  if (!version.contentHash) {
    version.contentHash = computeContentHash({
      rawText: version.rawText,
      structuredContent: version.structuredContent,
    });
  }

  const tx = await startSafeTransaction();
  let publishedResult = version;
  let shouldInvalidate = false;
  try {
    const txOpts = tx.hasTransaction ? { session: tx.session } : {};
    const document = await tx.withSession(HostelPolicyDocument.findById(version.documentId));
    if (!document) {
      const error = new Error('Parent document record not found');
      error.statusCode = 404;
      throw error;
    }

    if (document.currentPublishedVersionId) {
      const currentPublished = await tx.withSession(
        HostelPolicyVersion.findById(document.currentPublishedVersionId)
      );
      if (
        currentPublished &&
        currentPublished.status === 'PUBLISHED' &&
        currentPublished.contentHash === version.contentHash
      ) {
        // Identical content: avoid creating redundant version bump / unnecessary student reacceptance
        version.status = 'ARCHIVED';
        version.updatedBy = userId;
        await version.save(txOpts);

        document.draftVersionId = null;
        document.status = 'PUBLISHED';
        document.updatedBy = userId;
        await document.save(txOpts);

        publishedResult = currentPublished;
        shouldInvalidate = true;
        await tx.commit();
        if (shouldInvalidate) await invalidatePolicyCacheForOrg(organizationId);
        return publishedResult;
      }

      await HostelPolicyVersion.findByIdAndUpdate(
        document.currentPublishedVersionId,
        {
          $set: {
            status: 'SUPERSEDED',
            supersededAt: new Date(),
            supersededBy: userId,
          },
        },
        txOpts
      );
    }

    version.status = 'PUBLISHED';
    version.isImmutable = true;
    version.publishedAt = new Date();
    version.publishedBy = userId;
    version.updatedBy = userId;
    await version.save(txOpts);

    document.currentPublishedVersionId = version._id;
    document.draftVersionId = null;
    document.status = 'PUBLISHED';
    document.updatedBy = userId;
    await document.save(txOpts);

    shouldInvalidate = true;
    await tx.commit();
  } catch (err) {
    await tx.abort();
    throw err;
  }

  if (shouldInvalidate) {
    await invalidatePolicyCacheForOrg(organizationId);
  }

  await safeAuditLog({
    req,
    action: 'POLICY_DOCUMENT_PUBLISHED',
    entityId: version._id,
    newValue: {
      category: version.category,
      versionNumber: version.versionNumber,
      versionLabel: version.versionLabel,
      title: version.title,
      contentHash: version.contentHash,
      sourceType: version.sourceType,
    },
  });

  return version;
};

/**
 * Retrieves version history for a document.
 */
const getVersionHistory = async (documentId, organizationId, options = {}) => {
  const filter = { documentId };
  if (organizationId) filter.organizationId = organizationId;

  const page = Math.max(1, parseInt(options.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(options.limit, 10) || 50));
  const skip = (page - 1) * limit;

  const versions = await HostelPolicyVersion.find(filter)
    .sort({ versionNumber: -1 })
    .skip(skip)
    .limit(limit)
    .populate('publishedBy', 'name email')
    .populate('createdBy', 'name email')
    .lean();

  return versions.map((v) => ({
    ...v,
    structuredContent: isAlreadyNormalizedContent(v.structuredContent)
      ? v.structuredContent
      : normalizeStructuredContent(v.structuredContent, {
          defaultTitle: v.title,
          category: v.category,
        }),
  }));
};

/**
 * Retrieves applicable policies for a student and verifies their acceptance status.
 * Set `light = true` on API gate checks to eliminate heavy text payloads and duplicate DB queries.
 * Set `bypassCache = true` for mandatory gate compliance checks so newly published policies apply immediately.
 */
const getStudentPolicyStatus = async (user, studentDoc = null, { light = false, bypassCache = false } = {}) => {
  let student = studentDoc;
  if (!student) {
    student = await Student.findOne({ userId: user._id })
      .select('_id organizationId hostelId hostel')
      .lean();
  }

  if (!student) {
    return {
      hasStudentProfile: false,
      allAccepted: true,
      requiresAcceptance: false,
      notReadyBypass: false,
      pendingCategories: [],
      applicableVersions: [],
      requiredDocuments: [],
      readiness: { isReady: false, publishedCount: 0, totalRequired: MANDATORY_CATEGORIES.length },
    };
  }

  const organizationId = student.organizationId || user.activeOrganizationId;
  const hostelId = student.hostelId || user.activeHostelId || student.hostel || null;

  // Resolve once (light projection for gate checks, full content for viewer/acceptance screen)
  const resolvedVersions = await resolveApplicablePolicies(organizationId, hostelId, {
    includeContent: !light,
    bypassCache,
  });
  const readiness = buildReadinessFromResolved(resolvedVersions);

  // If 0 mandatory documents are published yet (new/unconfigured hostel), allow access without false lockouts
  if (readiness.publishedCount === 0) {
    let draftStatusByCat = new Map();
    if (!light && organizationId) {
      const drafts = await HostelPolicyVersion.find({
        organizationId,
        category: { $in: STUDENT_ACCEPTANCE_CATEGORY_ORDER },
        status: { $in: ['DRAFT', 'REVIEW_REQUIRED'] },
      })
        .select('category status versionNumber versionLabel title')
        .sort({ versionNumber: -1 })
        .lean();
      drafts.forEach((d) => {
        if (!draftStatusByCat.has(d.category)) draftStatusByCat.set(d.category, d);
      });
    }

    const emptySlots = light
      ? []
      : STUDENT_ACCEPTANCE_CATEGORY_ORDER.map((category) => {
          const draft = draftStatusByCat.get(category);
          return {
            documentId: null,
            versionId: null,
            category,
            categoryLabel: CATEGORY_METADATA[category]?.title || category,
            title: CATEGORY_METADATA[category]?.title || category,
            versionNumber: draft?.versionNumber || 0,
            versionLabel: draft?.versionLabel || null,
            publicationStatus: draft?.status || 'NOT_CONFIGURED',
            isPublished: false,
            isAccepted: false,
            requiresStudentAction: false,
            acceptedAt: null,
          };
        });

    return {
      hasStudentProfile: true,
      allAccepted: true,
      requiresAcceptance: false,
      notReadyBypass: true,
      readiness,
      pendingCategories: [],
      applicableVersions: emptySlots,
      requiredDocuments: emptySlots,
    };
  }

  const publishedVersionIds = STUDENT_ACCEPTANCE_CATEGORY_ORDER
    .map((cat) => resolvedVersions[cat]?._id)
    .filter(Boolean);

  const [acceptances, draftVersions] = await Promise.all([
    HostelPolicyAcceptance.find({
      studentId: student._id,
      versionId: { $in: publishedVersionIds },
    })
      .select('versionId acceptedContentHash acceptedAt')
      .lean(),
    !light && readiness.missingCategories.length > 0 && organizationId
      ? HostelPolicyVersion.find({
          organizationId,
          category: { $in: readiness.missingCategories },
          status: { $in: ['DRAFT', 'REVIEW_REQUIRED'] },
        })
          .select('category status versionNumber versionLabel title')
          .sort({ versionNumber: -1 })
          .lean()
      : Promise.resolve([]),
  ]);

  const acceptanceMap = new Map();
  acceptances.forEach((a) => {
    acceptanceMap.set(String(a.versionId), a);
  });

  const draftStatusMap = new Map();
  draftVersions.forEach((d) => {
    if (!draftStatusMap.has(d.category)) draftStatusMap.set(d.category, d);
  });

  const applicableVersions = [];
  const pendingCategories = [];

  for (const category of STUDENT_ACCEPTANCE_CATEGORY_ORDER) {
    const version = resolvedVersions[category];
    if (!version) {
      // Honest reporting for categories still in DRAFT / REVIEW_REQUIRED / NOT_CONFIGURED:
      // NEVER falsely mark unpublished documents as accepted!
      if (!light) {
        const draft = draftStatusMap.get(category);
        applicableVersions.push({
          documentId: null,
          versionId: null,
          category,
          categoryLabel: CATEGORY_METADATA[category]?.title || category,
          title: CATEGORY_METADATA[category]?.title || category,
          versionNumber: draft?.versionNumber || 0,
          versionLabel: draft?.versionLabel || null,
          effectiveDate: null,
          publishedAt: null,
          updatedAt: null,
          publicationStatus: draft?.status || 'NOT_CONFIGURED',
          isPublished: false,
          isAccepted: false,
          requiresStudentAction: false,
          acceptedAt: null,
        });
      }
      continue;
    }

    const existingAcceptance = acceptanceMap.get(String(version._id));
    const isAccepted = Boolean(
      existingAcceptance && existingAcceptance.acceptedContentHash === version.contentHash
    );

    if (!isAccepted) {
      pendingCategories.push(category);
    }

    if (light) {
      applicableVersions.push({
        documentId: version.documentId,
        versionId: version._id,
        category: version.category,
        categoryLabel: CATEGORY_METADATA[version.category]?.title || version.category,
        title: version.title,
        versionNumber: version.versionNumber,
        versionLabel: version.versionLabel,
        effectiveDate: version.effectiveDate,
        publishedAt: version.publishedAt,
        publicationStatus: 'PUBLISHED',
        isPublished: true,
        isAccepted,
        requiresStudentAction: !isAccepted,
        acceptedAt: existingAcceptance?.acceptedAt || null,
      });
    } else {
      const canonicalStructured = isAlreadyNormalizedContent(version.structuredContent)
        ? version.structuredContent
        : normalizeStructuredContent(version.structuredContent, {
            defaultTitle: version.title,
            category: version.category,
          });
      applicableVersions.push({
        documentId: version.documentId,
        versionId: version._id,
        category: version.category,
        categoryLabel: CATEGORY_METADATA[version.category]?.title || version.category,
        title: version.title,
        versionNumber: version.versionNumber,
        versionLabel: version.versionLabel,
        effectiveDate: version.effectiveDate,
        publishedAt: version.publishedAt,
        updatedAt: version.updatedAt || version.publishedAt,
        sourceType: version.sourceType || 'PDF',
        contentHash: version.contentHash,
        structuredContent: canonicalStructured,
        rawText: version.rawText || serializeStructuredContentToText(canonicalStructured),
        originalAssetReferences: (version.originalAssetReferences || []).map((r, idx) => ({
          pageNumber: r.pageNumber || idx + 1,
          fileName: r.fileName,
          mimeType: r.mimeType,
          endpointUrl: `/api/policies/asset/${version._id}/${idx}`,
        })),
        file: version.file,
        publicationStatus: 'PUBLISHED',
        isPublished: true,
        isAccepted,
        requiresStudentAction: !isAccepted,
        acceptedAt: existingAcceptance?.acceptedAt || null,
      });
    }
  }

  return {
    hasStudentProfile: true,
    allAccepted: pendingCategories.length === 0,
    requiresAcceptance: pendingCategories.length > 0,
    notReadyBypass: false,
    readiness,
    pendingCategories,
    applicableVersions,
    requiredDocuments: applicableVersions.map((doc) => ({
      documentId: doc.documentId,
      versionId: doc.versionId,
      type: doc.category,
      title: doc.title,
      version: doc.versionNumber,
      versionLabel: doc.versionLabel,
      publicationStatus: doc.publicationStatus,
      isPublished: doc.isPublished,
      accepted: doc.isAccepted,
    })),
  };
};

/**
 * Records student acceptance for one or more policy versions idempotently.
 * Supports canonical `acceptances` + `finalDeclarationAccepted` as well as legacy `documentVersions`.
 */
const recordStudentAcceptance = async ({
  user,
  studentDoc,
  documentVersions,
  acceptances,
  finalDeclarationAccepted,
  acceptedVia = 'FIRST_LOGIN_GATE',
  userAgent = '',
  req = null,
}) => {
  const rawSubmissions = Array.isArray(acceptances) && acceptances.length > 0
    ? acceptances
    : documentVersions;

  if (!Array.isArray(rawSubmissions) || rawSubmissions.length === 0) {
    const error = new Error('No document versions provided for acceptance');
    error.statusCode = 400;
    throw error;
  }

  if (finalDeclarationAccepted === false) {
    const error = new Error('Final Declaration must be confirmed before submitting document acceptance.');
    error.statusCode = 400;
    throw error;
  }

  if (Array.isArray(acceptances) && acceptances.length > 0) {
    if (finalDeclarationAccepted !== true) {
      const error = new Error('Final Declaration must be confirmed before continuing.');
      error.statusCode = 400;
      throw error;
    }
    const hasUnacknowledged = acceptances.some((a) => a && a.acknowledged !== true);
    if (hasUnacknowledged) {
      const error = new Error('All submitted documents must be explicitly acknowledged.');
      error.statusCode = 400;
      throw error;
    }
  }

  let student = studentDoc;
  if (!student) {
    student = await Student.findOne({ userId: user._id });
  }

  if (!student) {
    const error = new Error('Student resident profile not found');
    error.statusCode = 404;
    throw error;
  }

  const organizationId = student.organizationId || user.activeOrganizationId;
  const hostelId = student.hostelId || user.activeHostelId || student.hostel || null;

  const resolved = await resolveApplicablePolicies(organizationId, hostelId, { includeContent: false });
  const applicableMap = new Map();
  Object.values(resolved).forEach((v) => {
    if (v) applicableMap.set(String(v._id), v);
  });

  const seenVersionIds = new Set();
  const recordsToInsert = [];

  for (const item of rawSubmissions) {
    const versionId = item?.documentVersionId || item?.versionId;
    const contentHash = item?.contentHash;
    if (!versionId) continue;

    const vidStr = String(versionId);
    if (seenVersionIds.has(vidStr)) continue;
    seenVersionIds.add(vidStr);

    const applicableVersion = applicableMap.get(vidStr);
    if (!applicableVersion) {
      const error = new Error(`Version '${vidStr}' is not an active published version for your hostel.`);
      error.statusCode = 400;
      throw error;
    }

    if (item?.documentId && String(item.documentId) !== String(applicableVersion.documentId)) {
      const error = new Error(`Document mismatch for '${applicableVersion.title}'. Please reload and review.`);
      error.statusCode = 409;
      throw error;
    }

    if (contentHash && applicableVersion.contentHash && contentHash !== applicableVersion.contentHash) {
      const error = new Error(
        `Content integrity verification failed for '${applicableVersion.title}'. The document has been updated. Please review the current version.`
      );
      error.statusCode = 409;
      throw error;
    }

    recordsToInsert.push({
      studentId: student._id,
      userId: user._id,
      organizationId,
      hostelId: applicableVersion.hostelId || null,
      documentId: applicableVersion.documentId,
      versionId: applicableVersion._id,
      category: applicableVersion.category,
      versionNumber: applicableVersion.versionNumber,
      versionLabel: applicableVersion.versionLabel,
      acceptedContentHash: applicableVersion.contentHash,
      acceptedAt: new Date(),
      actionType: 'EXPLICIT_ACCEPTANCE',
      acceptedVia,
      userAgent: String(userAgent || '').slice(0, 180),
    });
  }

  if (recordsToInsert.length === 0) {
    const error = new Error('No valid document versions provided for acceptance');
    error.statusCode = 400;
    throw error;
  }

  // Persist atomically via bulkWrite inside a safe transaction (falls back cleanly on standalone MongoDB)
  const bulkOps = recordsToInsert.map((record) => ({
    updateOne: {
      filter: { studentId: record.studentId, versionId: record.versionId },
      update: { $setOnInsert: record },
      upsert: true,
    },
  }));

  let acceptedCount = recordsToInsert.length;
  const tx = await startSafeTransaction();
  try {
    const bulkResult = await HostelPolicyAcceptance.bulkWrite(
      bulkOps,
      tx.hasTransaction ? { session: tx.session, ordered: false } : { ordered: false }
    );
    acceptedCount =
      (bulkResult?.upsertedCount || 0) + (bulkResult?.matchedCount || 0) || recordsToInsert.length;
    await tx.commit();
  } catch (txErr) {
    await tx.abort();
    throw txErr;
  }

  await safeAuditLog({
    req,
    action: 'POLICY_DOCUMENT_ACCEPTED',
    entityType: 'HostelPolicyAcceptance',
    entityId: student._id,
    newValue: {
      acceptedCount,
      finalDeclarationAccepted: Boolean(finalDeclarationAccepted),
      versions: recordsToInsert.map((r) => ({ category: r.category, versionNumber: r.versionNumber })),
    },
  });

  const updatedStatus = await getStudentPolicyStatus(user, student, { light: false, bypassCache: true });

  return {
    success: true,
    acceptedCount,
    allAccepted: updatedStatus.allAccepted,
    requiresAcceptance: !updatedStatus.allAccepted,
    status: updatedStatus,
  };
};

/**
 * Retrieves paginated student acceptance history including readable document content links.
 */
const getStudentAcceptanceHistory = async (studentId, options = {}) => {
  const page = Math.max(1, parseInt(options.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(options.limit, 10) || 50));
  const skip = (page - 1) * limit;

  const history = await HostelPolicyAcceptance.find({ studentId })
    .sort({ acceptedAt: -1 })
    .skip(skip)
    .limit(limit)
    .populate('versionId', 'title versionLabel effectiveDate publishedAt structuredContent rawText sourceType status')
    .lean();

  return history.map((h) => ({
    acceptanceId: h._id,
    versionId: h.versionId?._id || h.versionId,
    category: h.category,
    categoryTitle: CATEGORY_METADATA[h.category]?.title || h.category,
    versionNumber: h.versionNumber,
    versionLabel: h.versionLabel,
    acceptedAt: h.acceptedAt,
    acceptedVia: h.acceptedVia || 'FIRST_LOGIN_GATE',
    contentHash: h.acceptedContentHash,
    documentTitle: h.versionId?.title || CATEGORY_METADATA[h.category]?.title,
    effectiveDate: h.versionId?.effectiveDate,
    publishedAt: h.versionId?.publishedAt,
    versionStatus: h.versionId?.status,
    sourceType: h.versionId?.sourceType || 'PDF',
    structuredContent: isAlreadyNormalizedContent(h.versionId?.structuredContent)
      ? h.versionId.structuredContent
      : normalizeStructuredContent(h.versionId?.structuredContent, {
          defaultTitle: h.versionId?.title || CATEGORY_METADATA[h.category]?.title,
          category: h.category,
        }),
    rawText: h.versionId?.rawText,
  }));
};

module.exports = {
  MANDATORY_CATEGORIES,
  CATEGORY_METADATA,
  resolveCanonicalHostelId,
  resolveApplicablePolicies,
  getHostelPolicyReadiness,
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
};
