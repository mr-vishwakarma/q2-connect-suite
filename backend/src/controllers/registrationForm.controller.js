const mongoose = require('mongoose');
const RegistrationForm = require('../models/RegistrationForm');
const Hostel = require('../models/Hostel');
const Student = require('../models/Student');
const AuditLog = require('../models/AuditLog');
const MediaMetadata = require('../models/MediaMetadata');
const cacheService = require('../services/cache.service');
const { logAuditAction } = require('../middleware/audit.middleware');
const { assertHostelAccess } = require('../utils/assertHostelAccess');
const { startSafeTransaction } = require('../utils/transaction');
const { getSignedPolicyAssetUrl } = require('../services/policyAssetStorage.service');
const {
  PROTECTED_SYSTEM_FIELDS,
  SYSTEM_SECTIONS,
  STANDARD_SECTION_TEMPLATES,
  FIELD_LIBRARY_DEFINITIONS,
  ensureInitialPublishedForm,
} = require('../services/registrationTemplate.service');
const {
  getRegistrationEntitlement,
  assertFormEntitlements,
  countActiveCustomStats,
} = require('../services/registrationEntitlement.service');
const {
  SAFE_UPLOAD_MIMES,
  sanitizePlainText,
  validateAndNormalizeFormDefinition,
  getActiveFieldsForStage,
  computeProfileCompletionMetrics,
} = require('../services/registrationValidation.service');

function buildFormSettings(rawSettings = {}) {
  return {
    formDescription: sanitizePlainText(rawSettings?.formDescription || '', 500),
    allowBranchOverrides: rawSettings?.allowBranchOverrides !== false,
    requireGuardianInfo: rawSettings?.requireGuardianInfo !== false,
    showFeeSectionAtRegistration: rawSettings?.showFeeSectionAtRegistration !== false,
    legacyStudentMigrationNote: sanitizePlainText(rawSettings?.legacyStudentMigrationNote || '', 500),
    enableProfileCompletion: rawSettings?.enableProfileCompletion !== false,
    requireProfileCompletion: Boolean(rawSettings?.requireProfileCompletion),
    allowSaveAndContinueLater: rawSettings?.allowSaveAndContinueLater !== false,
    showProfileCompletionReminder: rawSettings?.showProfileCompletionReminder !== false,
  };
}

async function reconcileStudentProfileCompletionOnPublish({
  organizationId,
  targetHostelId,
  publishedDoc,
  rolloutPolicy = 'NEW_AND_INCOMPLETE',
}) {
  const studentFilter = { organizationId, status: 'ACTIVE' };
  if (targetHostelId) {
    studentFilter.hostelId = targetHostelId;
  } else {
    const overrideHostelIds = await RegistrationForm.distinct('hostelId', {
      organizationId,
      status: 'PUBLISHED',
      hostelId: { $ne: null },
    });
    if (overrideHostelIds.length > 0) {
      studentFilter.hostelId = { $nin: overrideHostelIds };
    }
  }

  const profileEnabled = publishedDoc.settings?.enableProfileCompletion !== false;
  const activeProfileFields = getActiveFieldsForStage(publishedDoc, 'PROFILE_COMPLETION');
  const hasProfileFields = profileEnabled && activeProfileFields.length > 0;

  if (!hasProfileFields) {
    await Student.updateMany(
      {
        ...studentFilter,
        profileCompletionStatus: { $in: ['PENDING', 'IN_PROGRESS', 'NEEDS_UPDATE'] },
      },
      {
        $set: {
          profileCompletionStatus: 'NOT_REQUIRED',
          profileCompletionRequired: false,
          profileCompletionPercentage: 100,
          profileCompletionFormVersionId: publishedDoc._id,
        },
      }
    );
    return { updatedCount: 0, flaggedNeedsUpdateCount: 0 };
  }

  const requireMandatory = Boolean(publishedDoc.settings?.requireProfileCompletion);
  const BATCH_SIZE = 250;
  const cursor = Student.find(studentFilter)
    .select('_id profileCustomFields customFieldFiles profileCompletionStatus')
    .lean()
    .cursor({ batchSize: BATCH_SIZE });

  let bulkOps = [];
  let updatedCount = 0;
  let flaggedNeedsUpdateCount = 0;

  const flushBatch = async () => {
    if (bulkOps.length === 0) return;
    await Student.bulkWrite(bulkOps, { ordered: false });
    updatedCount += bulkOps.length;
    bulkOps = [];
  };

  try {
    for await (const st of cursor) {
      const currentStatus = st.profileCompletionStatus || 'NOT_REQUIRED';
      const profileFiles = (st.customFieldFiles || []).filter(
        (f) => f.collectionStage === 'PROFILE_COMPLETION'
      );
      const metrics = computeProfileCompletionMetrics(
        publishedDoc,
        st.profileCustomFields || {},
        profileFiles
      );

      if (currentStatus === 'PENDING' || currentStatus === 'IN_PROGRESS' || currentStatus === 'NEEDS_UPDATE') {
        bulkOps.push({
          updateOne: {
            filter: { _id: st._id },
            update: {
              $set: {
                profileCompletionPercentage: metrics.percentage,
                profileCompletionRequired: requireMandatory,
                profileCompletionFormVersionId: publishedDoc._id,
              },
            },
          },
        });
      } else if (rolloutPolicy === 'ALL_APPLICABLE') {
        if (currentStatus === 'NOT_REQUIRED') {
          bulkOps.push({
            updateOne: {
              filter: { _id: st._id },
              update: {
                $set: {
                  profileCompletionStatus: 'PENDING',
                  profileCompletionPercentage: metrics.percentage,
                  profileCompletionRequired: requireMandatory,
                  profileCompletionFormVersionId: publishedDoc._id,
                },
              },
            },
          });
        } else if (currentStatus === 'SUBMITTED' && metrics.missingRequiredFieldIds.length > 0) {
          flaggedNeedsUpdateCount += 1;
          bulkOps.push({
            updateOne: {
              filter: { _id: st._id },
              update: {
                $set: {
                  profileCompletionStatus: 'NEEDS_UPDATE',
                  profileCompletionPercentage: metrics.percentage,
                  profileCompletionRequired: requireMandatory,
                  profileCompletionFormVersionId: publishedDoc._id,
                },
              },
            },
          });
        }
      }

      if (bulkOps.length >= BATCH_SIZE) {
        await flushBatch();
      }
    }
    await flushBatch();
  } finally {
    await cursor.close().catch(() => {});
  }

  return { updatedCount, flaggedNeedsUpdateCount };
}

async function resolveVerifiedBranch(organizationId, rawHostelId, user, tenant) {
  if (!rawHostelId || rawHostelId === 'org' || rawHostelId === 'null') return null;
  if (!mongoose.Types.ObjectId.isValid(rawHostelId)) {
    const err = new Error('Invalid branch/hostel identifier.');
    err.statusCode = 400;
    throw err;
  }
  const hostel = await Hostel.findOne({ _id: rawHostelId, organizationId, isDeleted: { $ne: true } }).lean();
  if (!hostel) {
    const err = new Error('Requested branch was not found in your organization.');
    err.statusCode = 404;
    throw err;
  }
  const isSuperAdmin = user?.isSuperAdmin || user?.role === 'super_admin' || tenant?.isSuperAdmin;
  const isOrgOwner = Boolean(user?.isPrimaryAdmin || tenant?.role === 'OWNER');
  if (!isSuperAdmin && !isOrgOwner && user?.role !== 'student') {
    const allowed = (Array.isArray(tenant?.hostelAccess) && tenant.hostelAccess.length > 0)
      ? tenant.hostelAccess
      : (user?.hostels || []);
    const hasAll = allowed.includes('all');
    const hasBranch =
      hasAll ||
      allowed.includes(hostel.code) ||
      allowed.includes(String(hostel._id)) ||
      (user?.activeHostelId && String(user.activeHostelId) === String(hostel._id));
    if (!hasBranch) {
      const err = new Error('Unauthorized branch access.');
      err.statusCode = 403;
      throw err;
    }
  }
  return hostel;
}

function diffFormChanges(prevForm, nextNormalized) {
  if (!prevForm) return [{ action: 'FORM_CREATED', description: 'Created registration form draft' }];
  const events = [];
  const prevSecMap = new Map((prevForm.sections || []).map((s) => [s.sectionId, s]));
  for (const s of nextNormalized.sections) {
    const oldS = prevSecMap.get(s.sectionId);
    if (!oldS) {
      events.push({ action: 'SECTION_ADDED', description: `Added section '${s.title}'` });
    } else if (oldS.title !== s.title) {
      events.push({ action: 'SECTION_RENAMED', description: `Renamed section '${oldS.title}' to '${s.title}'` });
    } else if ((oldS.collectionStage || 'REGISTRATION') !== (s.collectionStage || 'REGISTRATION')) {
      events.push({ action: 'SECTION_STAGE_CHANGED', description: `Changed section '${s.title}' collection stage to ${s.collectionStage}` });
    }
  }

  const prevFldMap = new Map((prevForm.fields || []).map((f) => [f.fieldId, f]));
  for (const f of nextNormalized.fields) {
    const oldF = prevFldMap.get(f.fieldId);
    if (!oldF) {
      events.push({ action: 'FIELD_ADDED', description: `Added field '${f.label}' (${f.type})` });
    } else {
      if (!oldF.archived && f.archived) {
        events.push({ action: 'FIELD_ARCHIVED', description: `Archived field '${f.label}'` });
      }
      if (Boolean(oldF.required) !== Boolean(f.required)) {
        events.push({ action: 'REQUIRED_CHANGED', description: `Marked '${f.label}' as ${f.required ? 'required' : 'optional'}` });
      } else if (
        oldF.label !== f.label ||
        oldF.sectionId !== f.sectionId ||
        oldF.enabled !== f.enabled ||
        (oldF.collectionStage || 'REGISTRATION') !== (f.collectionStage || 'REGISTRATION') ||
        JSON.stringify(oldF.validation || {}) !== JSON.stringify(f.validation || {}) ||
        JSON.stringify(oldF.options || []) !== JSON.stringify(f.options || [])
      ) {
        events.push({ action: 'FIELD_EDITED', description: `Updated field '${f.label}'` });
      }
    }
  }
  return events;
}

async function resolveEffectivePublishedForm(organizationId, hostelId = null, actorUserId = null) {
  const orgDefault = await ensureInitialPublishedForm(organizationId, null, actorUserId);

  if (hostelId) {
    const branchPublished = await RegistrationForm.findOne({
      organizationId,
      hostelId,
      status: 'PUBLISHED',
    }).lean();
    if (branchPublished) {
      return {
        form: branchPublished,
        source: 'BRANCH_OVERRIDE',
        branchOverridden: true,
      };
    }
  }

  const plainOrg = typeof orgDefault?.toObject === 'function' ? orgDefault.toObject() : orgDefault;
  return {
    form: plainOrg,
    source: 'ORGANIZATION_DEFAULT',
    branchOverridden: false,
  };
}

// GET /api/registration-forms/metadata
const getFormMetadata = async (req, res) => {
  try {
    const orgId = req.tenant?.organizationId || req.organizationId;
    const entitlement = await getRegistrationEntitlement(orgId);

    return res.status(200).json({
      success: true,
      data: {
        fieldLibrary: FIELD_LIBRARY_DEFINITIONS,
        standardSectionTemplates: STANDARD_SECTION_TEMPLATES,
        protectedSystemFields: PROTECTED_SYSTEM_FIELDS,
        systemSections: SYSTEM_SECTIONS,
        allowedUploadMimes: Array.from(SAFE_UPLOAD_MIMES),
        entitlement,
      },
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

// GET /api/registration-forms/effective
const getEffectiveForm = async (req, res) => {
  try {
    const orgId = req.tenant?.organizationId || req.organizationId;
    if (!orgId) {
      return res.status(403).json({ success: false, message: 'Organization context required' });
    }
    const rawHostelId = req.query.hostelId || req.tenant?.hostelId || null;
    const branchDoc = await resolveVerifiedBranch(orgId, rawHostelId, req.user, req.tenant);
    const branchId = branchDoc?._id || null;

    const cacheKey = cacheService.CACHE_KEYS.registrationForm(orgId, branchId);
    const effective = await cacheService.getOrSet(cacheKey, 180, () =>
      resolveEffectivePublishedForm(orgId, branchId, req.user._id)
    );
    const entitlement = await getRegistrationEntitlement(orgId);

    return res.status(200).json({
      success: true,
      data: {
        ...effective,
        entitlement,
      },
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

// GET /api/registration-forms/workspace
const getBuilderWorkspace = async (req, res) => {
  try {
    const orgId = req.tenant?.organizationId || req.organizationId;
    const rawHostelId = req.query.hostelId || null;
    const branchDoc = await resolveVerifiedBranch(orgId, rawHostelId, req.user, req.tenant);
    const targetHostelId = branchDoc?._id || null;

    if (!targetHostelId) {
      await ensureInitialPublishedForm(orgId, null, req.user._id);
    }

    const [draftForm, publishedForm, versions, entitlement, versionBreakdown, recentAudits] = await Promise.all([
      RegistrationForm.findOne({ organizationId: orgId, hostelId: targetHostelId, status: 'DRAFT' })
        .populate('updatedBy', 'name email')
        .lean(),
      RegistrationForm.findOne({ organizationId: orgId, hostelId: targetHostelId, status: 'PUBLISHED' })
        .populate('updatedBy', 'name email')
        .populate('publishedBy', 'name email')
        .lean(),
      RegistrationForm.find({
        organizationId: orgId,
        hostelId: targetHostelId,
        status: { $in: ['PUBLISHED', 'ARCHIVED'] },
      })
        .sort({ version: -1 })
        .limit(20)
        .populate('publishedBy', 'name email')
        .select('formName version status changeSummary publishedAt publishedBy updatedAt')
        .lean(),
      getRegistrationEntitlement(orgId),
      Student.aggregate([
        { $match: { organizationId: new mongoose.Types.ObjectId(orgId), isActive: { $ne: false } } },
        { $group: { _id: { $ifNull: ['$registrationFormVersion', 0] }, count: { $sum: 1 } } },
        { $sort: { _id: -1 } },
      ]),
      AuditLog.find({
        organizationId: orgId,
        entityType: { $in: ['RegistrationForm', 'CustomizationRequest'] },
      })
        .sort({ timestamp: -1, createdAt: -1 })
        .limit(30)
        .lean(),
    ]);

    let orgFallbackPublished = null;
    if (targetHostelId && !publishedForm) {
      orgFallbackPublished = await RegistrationForm.findOne({
        organizationId: orgId,
        hostelId: null,
        status: 'PUBLISHED',
      }).lean();
    }

    const activeBasis = draftForm || publishedForm || orgFallbackPublished;
    const usage = activeBasis ? countActiveCustomStats(activeBasis.sections, activeBasis.fields) : { customSectionsCount: 0, customFieldsCount: 0 };

    return res.status(200).json({
      success: true,
      data: {
        scope: targetHostelId ? 'BRANCH' : 'ORGANIZATION',
        branch: branchDoc ? { _id: branchDoc._id, name: branchDoc.name, code: branchDoc.code } : null,
        draftForm,
        publishedForm,
        inheritedOrgForm: orgFallbackPublished,
        versions,
        entitlement,
        usage,
        legacyVersionBreakdown: versionBreakdown.map((v) => ({
          version: v._id === 0 ? 'Legacy (Pre-Builder)' : `v${v._id}`,
          versionNumber: v._id,
          studentCount: v.count,
        })),
        auditHistory: recentAudits,
      },
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

// PUT /api/registration-forms/draft
const saveDraftForm = async (req, res) => {
  try {
    const orgId = req.tenant?.organizationId || req.organizationId;
    const { hostelId: rawHostelId, formName, sections, fields, settings, changeSummary, rolloutPolicy } = req.body;
    const effectiveRolloutPolicy = rolloutPolicy === 'ALL_APPLICABLE' ? 'ALL_APPLICABLE' : 'NEW_AND_INCOMPLETE';
    const branchDoc = await resolveVerifiedBranch(orgId, rawHostelId, req.user, req.tenant);
    const targetHostelId = branchDoc?._id || null;
    const scope = targetHostelId ? 'BRANCH' : 'ORGANIZATION';

    if (!targetHostelId) {
      await ensureInitialPublishedForm(orgId, null, req.user._id);
    }

    const [existingDraft, latestPublished] = await Promise.all([
      RegistrationForm.findOne({ organizationId: orgId, hostelId: targetHostelId, status: 'DRAFT' }),
      RegistrationForm.findOne({ organizationId: orgId, hostelId: targetHostelId, status: 'PUBLISHED' }).sort({ version: -1 }),
    ]);

    const referenceExisting = existingDraft || latestPublished;
    const normalized = validateAndNormalizeFormDefinition({
      sections,
      fields,
      existingForm: referenceExisting,
    });

    await assertFormEntitlements(orgId, {
      scope,
      sections: normalized.sections,
      fields: normalized.fields,
    });

    const cleanName = sanitizePlainText(formName || referenceExisting?.formName || 'Student Registration Form', 140) || 'Student Registration Form';
    const cleanSummary = sanitizePlainText(changeSummary || '', 400);
    const nextSettings = buildFormSettings(settings ?? referenceExisting?.settings);

    const changes = diffFormChanges(referenceExisting, normalized);

    let savedDraft;
    if (existingDraft) {
      existingDraft.formName = cleanName;
      existingDraft.sections = normalized.sections;
      existingDraft.fields = normalized.fields;
      existingDraft.settings = nextSettings;
      existingDraft.changeSummary = cleanSummary;
      existingDraft.updatedBy = req.user._id;
      savedDraft = await existingDraft.save();
    } else {
      const nextVersion = latestPublished ? latestPublished.version + 1 : 1;
      savedDraft = await RegistrationForm.create({
        organizationId: orgId,
        hostelId: targetHostelId,
        scope,
        formName: cleanName,
        version: nextVersion,
        status: 'DRAFT',
        sections: normalized.sections,
        fields: normalized.fields,
        settings: nextSettings,
        changeSummary: cleanSummary,
        parentPublishedFormId: latestPublished?._id || null,
        createdBy: req.user._id,
        updatedBy: req.user._id,
      });
    }

    // Batch audit logs in one AuditLog.insertMany round-trip
    const auditSlice = changes.slice(0, 8);
    if (auditSlice.length > 0) {
      await AuditLog.insertMany(
        auditSlice.map((evt) => ({
          organizationId: orgId || null,
          hostelId: targetHostelId || null,
          actorId: req.user?._id,
          actorName: req.user?.name,
          actorEmail: req.user?.email,
          actorRole: req.user?.role,
          action: evt.action,
          entityType: 'RegistrationForm',
          entityId: String(savedDraft._id),
          description: evt.description,
          ipAddress: req.ip || req.headers?.['x-forwarded-for'] || '',
          userAgent: req.headers?.['user-agent'] || '',
        })),
        { ordered: false }
      ).catch((err) => console.warn('[registrationForm] AuditLog.insertMany warning:', err.message));
    }

    return res.status(200).json({
      success: true,
      message: 'Draft registration form saved.',
      data: savedDraft,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      code: error.code || 'DRAFT_SAVE_FAILED',
      message: error.message,
      details: error.details || undefined,
    });
  }
};

// POST /api/registration-forms/publish
const publishForm = async (req, res) => {
  try {
    const orgId = req.tenant?.organizationId || req.organizationId;
    const { hostelId: rawHostelId, formName, sections, fields, settings, changeSummary, rolloutPolicy } = req.body;
    const effectiveRolloutPolicy = rolloutPolicy === 'ALL_APPLICABLE' ? 'ALL_APPLICABLE' : 'NEW_AND_INCOMPLETE';
    const branchDoc = await resolveVerifiedBranch(orgId, rawHostelId, req.user, req.tenant);
    const targetHostelId = branchDoc?._id || null;
    const scope = targetHostelId ? 'BRANCH' : 'ORGANIZATION';

    const [existingDraft, currentPublished] = await Promise.all([
      RegistrationForm.findOne({ organizationId: orgId, hostelId: targetHostelId, status: 'DRAFT' }),
      RegistrationForm.findOne({ organizationId: orgId, hostelId: targetHostelId, status: 'PUBLISHED' }).sort({ version: -1 }),
    ]);

    const sourceSections = sections || existingDraft?.sections || currentPublished?.sections;
    const sourceFields = fields || existingDraft?.fields || currentPublished?.fields;
    if (!sourceSections || !sourceFields) {
      return res.status(400).json({ success: false, message: 'No form structure found to publish.' });
    }

    const referenceExisting = existingDraft || currentPublished;
    const normalized = validateAndNormalizeFormDefinition({
      sections: sourceSections,
      fields: sourceFields,
      existingForm: referenceExisting,
    });

    await assertFormEntitlements(orgId, {
      scope,
      sections: normalized.sections,
      fields: normalized.fields,
    });

    const latestVersionDoc = await RegistrationForm.findOne({
      organizationId: orgId,
      hostelId: targetHostelId,
      status: { $in: ['PUBLISHED', 'ARCHIVED'] },
    })
      .sort({ version: -1 })
      .select('version')
      .lean();

    const newVersionNumber = (latestVersionDoc?.version || 0) + 1;
    const cleanName = sanitizePlainText(formName || existingDraft?.formName || currentPublished?.formName || 'Student Registration Form', 140);
    const cleanSummary = sanitizePlainText(changeSummary || existingDraft?.changeSummary || `Published version ${newVersionNumber}`, 400);
    const nextSettings = buildFormSettings(settings ?? existingDraft?.settings ?? currentPublished?.settings);

    // Atomically archive previous published version, publish new immutable version, and clear draft
    const tx = await startSafeTransaction();
    let publishedDoc;
    try {
      if (currentPublished) {
        await RegistrationForm.updateOne(
          { _id: currentPublished._id, status: 'PUBLISHED' },
          { $set: { status: 'ARCHIVED' } },
          tx.options
        );
      }

      const createdPublished = await RegistrationForm.create(
        [
          {
            organizationId: orgId,
            hostelId: targetHostelId,
            scope,
            formName: cleanName,
            version: newVersionNumber,
            status: 'PUBLISHED',
            sections: normalized.sections,
            fields: normalized.fields,
            settings: nextSettings,
            changeSummary: cleanSummary,
            parentPublishedFormId: currentPublished?._id || null,
            createdBy: req.user._id,
            updatedBy: req.user._id,
            publishedBy: req.user._id,
            publishedAt: new Date(),
          },
        ],
        tx.options
      );
      publishedDoc = createdPublished[0];

      if (existingDraft) {
        await RegistrationForm.deleteOne({ _id: existingDraft._id }, tx.options);
      }

      await tx.commit();
    } catch (txErr) {
      await tx.abort();
      throw txErr;
    }

    // Invalidate effective form caches across org and branch
    const keysToInvalidate = [cacheService.CACHE_KEYS.registrationForm(orgId, null)];
    if (targetHostelId) {
      keysToInvalidate.push(cacheService.CACHE_KEYS.registrationForm(orgId, targetHostelId));
    } else {
      const orgBranches = await Hostel.find({ organizationId: orgId }).select('_id').lean();
      for (const b of orgBranches) {
        keysToInvalidate.push(cacheService.CACHE_KEYS.registrationForm(orgId, b._id));
      }
    }
    await cacheService.invalidateKeys(keysToInvalidate);

    const rolloutSummary = await reconcileStudentProfileCompletionOnPublish({
      organizationId: orgId,
      targetHostelId,
      publishedDoc,
      rolloutPolicy: effectiveRolloutPolicy,
    });

    await logAuditAction({
      req,
      action: 'FORM_PUBLISHED',
      entityType: 'RegistrationForm',
      entityId: String(publishedDoc._id),
      description: `Published ${scope === 'BRANCH' ? `branch '${branchDoc?.name}'` : 'organization'} registration form v${newVersionNumber}: ${cleanSummary}`,
      oldValue: currentPublished ? { version: currentPublished.version } : null,
      newValue: {
        version: newVersionNumber,
        formId: String(publishedDoc._id),
        rolloutPolicy: effectiveRolloutPolicy,
        rolloutSummary,
      },
    });

    return res.status(200).json({
      success: true,
      message: `Published registration form Version ${newVersionNumber}.`,
      data: publishedDoc,
      rolloutSummary,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      code: error.code || 'FORM_PUBLISH_FAILED',
      message: error.message,
      details: error.details || undefined,
    });
  }
};

// POST /api/registration-forms/branch-override/reset
const resetBranchOverride = async (req, res) => {
  try {
    const orgId = req.tenant?.organizationId || req.organizationId;
    const rawHostelId = req.body.hostelId || req.query.hostelId;
    const branchDoc = await resolveVerifiedBranch(orgId, rawHostelId, req.user, req.tenant);
    if (!branchDoc) {
      return res.status(400).json({ success: false, message: 'hostelId is required to reset a branch override.' });
    }

    await RegistrationForm.deleteOne({ organizationId: orgId, hostelId: branchDoc._id, status: 'DRAFT' });
    await RegistrationForm.updateMany(
      { organizationId: orgId, hostelId: branchDoc._id, status: 'PUBLISHED' },
      { $set: { status: 'ARCHIVED' } }
    );
    await cacheService.invalidateKeys(cacheService.CACHE_KEYS.registrationForm(orgId, branchDoc._id));

    await logAuditAction({
      req,
      action: 'FORM_BRANCH_OVERRIDE_RESET',
      entityType: 'RegistrationForm',
      entityId: String(branchDoc._id),
      description: `Reset branch '${branchDoc.name}' registration form to inherit Organization Default.`,
    });

    return res.status(200).json({
      success: true,
      message: `Branch '${branchDoc.name}' now inherits the Organization Default registration form.`,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

// GET /api/registration-forms/versions/:versionId
const getFormVersionById = async (req, res) => {
  try {
    const orgId = req.tenant?.organizationId || req.organizationId;
    const form = await RegistrationForm.findOne({ _id: req.params.versionId, organizationId: orgId })
      .populate('publishedBy', 'name email')
      .lean();
    if (!form) {
      return res.status(404).json({ success: false, message: 'Form version not found.' });
    }
    return res.status(200).json({ success: true, data: form });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/registration-forms/signed-file/:studentId/:fileId
const viewStudentCustomFile = async (req, res) => {
  try {
    const { studentId, fileId } = req.params;
    const orgId = req.tenant?.organizationId || req.organizationId;
    const isSuperAdmin = req.user.isSuperAdmin || req.user.role === 'super_admin' || req.tenant?.isSuperAdmin;

    const query = { _id: studentId };
    if (!isSuperAdmin) {
      if (!orgId) {
        return res.status(403).json({ success: false, message: 'Organization tenant context required' });
      }
      query.organizationId = orgId;
    } else if (orgId) {
      query.organizationId = orgId;
    }

    const student = await Student.findOne(query)
      .select('userId organizationId hostel hostelId customFieldFiles')
      .lean();
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student record not found' });
    }

    if (req.user.role === 'student') {
      if (String(student.userId) !== String(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Access denied to another student file' });
      }
    } else if (!isSuperAdmin && !assertHostelAccess(req, student)) {
      return res.status(403).json({ success: false, message: 'Access denied to student file outside your hostel branch' });
    }

    const fileEntry = (student.customFieldFiles || []).find((f) => f.fileId === fileId);
    const mediaDoc = await MediaMetadata.findOne({
      organizationId: student.organizationId,
      fileId,
      status: { $ne: 'DELETED' },
    }).lean();

    const targetRef = fileEntry || mediaDoc;
    if (!targetRef) {
      return res.status(404).json({ success: false, message: 'Registration document file not found' });
    }

    const signedUrl = getSignedPolicyAssetUrl(targetRef, 300) || targetRef.url;
    if (!signedUrl) {
      return res.status(404).json({ success: false, message: 'File URL unavailable' });
    }

    if (req.query.format === 'json') {
      return res.status(200).json({
        success: true,
        url: signedUrl,
        fileName: targetRef.fileName || targetRef.name || 'document',
        mimeType: targetRef.mimeType,
      });
    }
    return res.redirect(302, signedUrl);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  getFormMetadata,
  getEffectiveForm,
  getBuilderWorkspace,
  saveDraftForm,
  publishForm,
  resetBranchOverride,
  getFormVersionById,
  viewStudentCustomFile,
  resolveEffectivePublishedForm,
};
