const mongoose = require('mongoose');
const Complaint = require('../models/Complaint');
const Student = require('../models/Student');
const { assertHostelAccess, getScopedHostelFilter } = require('../utils/assertHostelAccess');
const {
  validateComplaintFilesBatch,
  uploadComplaintMediaFiles,
  getSignedComplaintMediaUrl,
  purgeComplaintMedia,
  cleanupTempFiles,
  SIGNED_URL_TTL_SECONDS,
} = require('../services/complaintMedia.service');
const {
  ACTIVE_COMMUNITY_STATUSES,
  OPEN_GROUP_STATUSES,
  normalizeCategory,
  normalizeScope,
  normalizeStatus,
  classifyPotentialCommon,
  buildIncidentKey,
  computeSimilarityScore,
  sanitizeCommunityIssue,
  broadcastCommunityIssueEvent,
  formatPublicStatusLabel,
} = require('../services/communityIssues.service');

function applyScopedHostelQuery(query, req) {
  const scope = getScopedHostelFilter(req);
  if (!scope) return;
  const conds = [];
  if (scope.codes.length > 0) conds.push({ hostel: { $in: scope.codes } });
  if (scope.objectIds.length > 0) conds.push({ hostelId: { $in: scope.objectIds } });
  if (conds.length === 1) {
    Object.assign(query, conds[0]);
  } else if (conds.length > 1) {
    query.$and = query.$and || [];
    query.$and.push({ $or: conds });
  } else {
    query._id = { $in: [] };
  }
}

async function resolveCallerHostelScope(req, requestedHostel) {
  const isSuperAdmin = Boolean(req.tenant?.isSuperAdmin || req.user?.isSuperAdmin || req.user?.role === 'super_admin');
  const orgId = req.organizationId || req.tenant?.organizationId || null;

  if (req.user?.role === 'student') {
    const student = await Student.findOne({ userId: req.user._id })
      .select('_id organizationId hostelId hostel')
      .lean();
    if (!student) return { errorStatus: 404, errorMessage: 'Student profile not found' };
    const resolvedOrgId = student.organizationId || orgId;
    if (!resolvedOrgId) return { errorStatus: 403, errorMessage: 'Organization context required' };
    return {
      isStudent: true,
      isSuperAdmin: false,
      student,
      orgId: resolvedOrgId,
      hostelId: student.hostelId || null,
      hostel: student.hostel || null,
    };
  }

  if (!isSuperAdmin && !orgId) {
    return { errorStatus: 403, errorMessage: 'Organization tenant context required' };
  }

  if (requestedHostel && requestedHostel !== 'All' && !isSuperAdmin && !assertHostelAccess(req, requestedHostel)) {
    return { errorStatus: 403, errorMessage: 'Access denied for this hostel branch' };
  }

  return {
    isStudent: false,
    isSuperAdmin,
    student: null,
    orgId,
    hostelId: null,
    hostel: requestedHostel && requestedHostel !== 'All' ? String(requestedHostel).trim() : null,
  };
}

function applyCommunityHostelFilter(filter, scope) {
  if (scope.orgId) filter.organizationId = scope.orgId;
  else if (!scope.isSuperAdmin) filter.organizationId = new mongoose.Types.ObjectId();

  if (scope.isStudent) {
    if (scope.hostelId && scope.hostel) {
      filter.$and = filter.$and || [];
      filter.$and.push({ $or: [{ hostelId: scope.hostelId }, { hostel: scope.hostel }] });
    } else if (scope.hostelId) {
      filter.hostelId = scope.hostelId;
    } else if (scope.hostel) {
      filter.hostel = scope.hostel;
    } else {
      filter._id = { $in: [] };
    }
  } else if (scope.hostel) {
    filter.hostel = scope.hostel;
  }
}

const COMMUNITY_FIELDS =
  'category visibility isPotentialCommon publicationStatus publishedAt affectedScope affectedLocation affectedFloor affectedFacility displayReporterName canonicalComplaintId linkedReportCount confirmations confirmationCount statusHistory adminUpdates latestAdminUpdate resolvedAt resolutionSummary reopenedAt reopenCount';

const STUDENT_LIST_PROJECTION = `_id title description status adminReply hostel hostelId ${COMMUNITY_FIELDS} attachments.mediaId attachments.fileName attachments.mimeType attachments.fileType attachments.size attachments.uploadedAt mediaCleanedAt mediaPurgedCount createdAt updatedAt`;
const ADMIN_LIST_PROJECTION = `_id userId studentId organizationId hostelId hostel title description status adminReply ${COMMUNITY_FIELDS} attachments.mediaId attachments.fileName attachments.mimeType attachments.fileType attachments.size attachments.uploadedAt mediaCleanedAt mediaPurgedCount createdAt updatedAt`;

async function findMatchingActiveCommunityIssues({ orgId, hostel, hostelId, draft, limit = 5 }) {
  const query = {
    organizationId: orgId || new mongoose.Types.ObjectId(),
    visibility: 'community',
    publicationStatus: 'published',
    status: { $in: ACTIVE_COMMUNITY_STATUSES },
  };
  if (hostelId && hostel) {
    query.$or = [{ hostelId }, { hostel }];
  } else if (hostelId) {
    query.hostelId = hostelId;
  } else if (hostel) {
    query.hostel = hostel;
  } else {
    return [];
  }

  const candidates = await Complaint.find(query)
    .select(`_id userId title description category status affectedScope affectedLocation affectedFloor affectedFacility displayReporterName confirmations confirmationCount latestAdminUpdate adminReply linkedReportCount publishedAt createdAt updatedAt`)
    .populate('userId', 'name')
    .sort({ updatedAt: -1 })
    .limit(60)
    .lean();

  const scored = [];
  for (const candidate of candidates) {
    const result = computeSimilarityScore(candidate, draft);
    if (result.isLikelyMatch) {
      scored.push({ candidate, score: result.score, reasons: result.reasons });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

// ---------------------------------------------------------------------------
// 1. Existing List Endpoint (extended with category/visibility/publicationStatus)
// ---------------------------------------------------------------------------

const getComplaints = async (req, res) => {
  try {
    const {
      hostel,
      status,
      studentId,
      category,
      visibility,
      publicationStatus,
      search,
      from,
      to,
      page = 1,
      limit = 15,
    } = req.query;
    const query = {};

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin) {
      query.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      query.organizationId = orgId;
    }

    const isStudent = req.user.role === 'student';
    if (isStudent) {
      query.userId = req.user._id;
    } else {
      if (studentId) {
        if (!mongoose.Types.ObjectId.isValid(studentId)) {
          return res.status(400).json({ success: false, code: 'INVALID_ID', message: 'Invalid studentId format' });
        }
        const targetStudent = await Student.findOne({
          _id: studentId,
          ...(!isSuperAdmin ? { organizationId: orgId || new mongoose.Types.ObjectId() } : (orgId ? { organizationId: orgId } : {})),
        })
          .select('_id userId hostel hostelId')
          .lean();
        if (!targetStudent) {
          return res.status(404).json({ success: false, message: 'Student not found in your organization' });
        }
        if (!isSuperAdmin && !assertHostelAccess(req, targetStudent)) {
          return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
        }
        query.$and = query.$and || [];
        query.$and.push({ $or: [{ studentId: targetStudent._id }, { userId: targetStudent.userId }] });
      }
      if (hostel && hostel !== 'All') {
        if (!isSuperAdmin && !assertHostelAccess(req, hostel)) {
          return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
        }
        query.hostel = hostel;
      } else if (!isSuperAdmin) {
        applyScopedHostelQuery(query, req);
      }
    }

    if (status && status !== 'all') {
      if (status === 'open') {
        query.status = { $in: OPEN_GROUP_STATUSES };
      } else {
        query.status = status;
      }
    }

    if (category && category !== 'all') {
      query.category = normalizeCategory(category);
    }

    if (visibility && ['individual', 'community'].includes(visibility)) {
      query.visibility = visibility;
    }

    if (publicationStatus && ['private', 'pending_review', 'published', 'unpublished'].includes(publicationStatus)) {
      query.publicationStatus = publicationStatus;
    }

    if (from || to) {
      query.createdAt = {};
      if (from) {
        const fromDate = new Date(from);
        if (!isNaN(fromDate.getTime())) query.createdAt.$gte = fromDate;
      }
      if (to) {
        const toDate = new Date(to);
        if (!isNaN(toDate.getTime())) query.createdAt.$lte = toDate;
      }
      if (Object.keys(query.createdAt).length === 0) delete query.createdAt;
    }

    if (search && String(search).trim()) {
      const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      query.$and = query.$and || [];
      query.$and.push({ $or: [{ title: regex }, { description: regex }, { affectedLocation: regex }] });
    }

    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitAmount = Math.min(Math.max(parseInt(limit, 10) || 15, 1), 100);
    const skip = (pageNum - 1) * limitAmount;

    let findQuery = Complaint.find(query)
      .select(isStudent ? STUDENT_LIST_PROJECTION : ADMIN_LIST_PROJECTION)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limitAmount);

    if (!isStudent) {
      findQuery = findQuery
        .populate('userId', 'name username')
        .populate('studentId', 'name roomNo');
    }

    const [total, complaints] = await Promise.all([
      Complaint.countDocuments(query),
      findQuery.lean(),
    ]);

    const totalPages = Math.ceil(total / limitAmount) || (total === 0 ? 0 : 1);

    return res.status(200).json({
      success: true,
      data: complaints,
      total,
      page: pageNum,
      totalPages,
      limit: limitAmount,
      hasNextPage: pageNum < totalPages,
      hasPrevPage: pageNum > 1,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ---------------------------------------------------------------------------
// 2. Community Issues Board (Student & Staff — STRICT hostel isolation & privacy)
// ---------------------------------------------------------------------------

const getCommunitySummary = async (req, res) => {
  try {
    const scope = await resolveCallerHostelScope(req, req.query.hostel);
    if (scope.errorStatus) {
      return res.status(scope.errorStatus).json({ success: false, message: scope.errorMessage });
    }

    const baseFilter = { visibility: 'community', publicationStatus: 'published' };
    applyCommunityHostelFilter(baseFilter, scope);
    if (!scope.isStudent && !scope.isSuperAdmin && !scope.hostel) {
      applyScopedHostelQuery(baseFilter, req);
    }

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [activeCount, openCount, inProgressCount, resolvedRecentCount, previewDocs] = await Promise.all([
      Complaint.countDocuments({ ...baseFilter, status: { $in: ACTIVE_COMMUNITY_STATUSES } }),
      Complaint.countDocuments({ ...baseFilter, status: { $in: OPEN_GROUP_STATUSES } }),
      Complaint.countDocuments({ ...baseFilter, status: 'in_progress' }),
      Complaint.countDocuments({
        ...baseFilter,
        status: 'resolved',
        $or: [{ resolvedAt: { $gte: thirtyDaysAgo } }, { updatedAt: { $gte: thirtyDaysAgo } }],
      }),
      Complaint.find({ ...baseFilter, status: { $in: ACTIVE_COMMUNITY_STATUSES } })
        .select('_id userId title description category status affectedScope affectedLocation affectedFloor affectedFacility displayReporterName confirmations confirmationCount latestAdminUpdate adminReply linkedReportCount publishedAt createdAt updatedAt')
        .populate('userId', 'name')
        .sort({ updatedAt: -1, _id: -1 })
        .limit(3)
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        activeCount,
        openCount,
        inProgressCount,
        resolvedRecentCount,
        hostel: scope.hostel || null,
        preview: previewDocs.map((doc) => sanitizeCommunityIssue(doc, req.user)),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getCommunityIssues = async (req, res) => {
  try {
    const { hostel, status = 'all', category = 'all', search = '', page = 1, limit = 10 } = req.query;
    const scope = await resolveCallerHostelScope(req, hostel);
    if (scope.errorStatus) {
      return res.status(scope.errorStatus).json({ success: false, message: scope.errorMessage });
    }

    const query = { visibility: 'community', publicationStatus: 'published' };
    applyCommunityHostelFilter(query, scope);
    if (!scope.isStudent && !scope.isSuperAdmin && !scope.hostel) {
      applyScopedHostelQuery(query, req);
    }

    if (status && status !== 'all') {
      if (status === 'open') {
        query.status = { $in: OPEN_GROUP_STATUSES };
      } else if (status === 'in_progress') {
        query.status = 'in_progress';
      } else if (status === 'resolved') {
        query.status = 'resolved';
      } else {
        const normalized = normalizeStatus(status);
        if (normalized) query.status = normalized;
      }
    }

    if (category && category !== 'all') {
      query.category = normalizeCategory(category);
    }

    if (search && String(search).trim()) {
      const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      query.$and = query.$and || [];
      query.$and.push({ $or: [{ title: regex }, { description: regex }, { affectedLocation: regex }] });
    }

    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitAmount = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 50);
    const skip = (pageNum - 1) * limitAmount;

    const [total, docs] = await Promise.all([
      Complaint.countDocuments(query),
      Complaint.find(query)
        .select('_id userId title description category status affectedScope affectedLocation affectedFloor affectedFacility displayReporterName confirmations confirmationCount latestAdminUpdate adminReply linkedReportCount publishedAt resolvedAt resolutionSummary reopenedAt reopenCount createdAt updatedAt')
        .populate('userId', 'name')
        .sort({ updatedAt: -1, _id: -1 })
        .skip(skip)
        .limit(limitAmount)
        .lean(),
    ]);

    const totalPages = Math.ceil(total / limitAmount) || (total === 0 ? 0 : 1);

    return res.status(200).json({
      success: true,
      data: docs.map((doc) => sanitizeCommunityIssue(doc, req.user)),
      total,
      page: pageNum,
      totalPages,
      limit: limitAmount,
      hasNextPage: pageNum < totalPages,
      hasPrevPage: pageNum > 1,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getCommunityIssueDetail = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid issue ID' });
    }

    const scope = await resolveCallerHostelScope(req, req.query.hostel);
    if (scope.errorStatus) {
      return res.status(scope.errorStatus).json({ success: false, message: scope.errorMessage });
    }

    const query = {
      _id: id,
      visibility: 'community',
      publicationStatus: 'published',
    };
    applyCommunityHostelFilter(query, scope);
    if (!scope.isStudent && !scope.isSuperAdmin && !scope.hostel) {
      applyScopedHostelQuery(query, req);
    }

    const doc = await Complaint.findOne(query)
      .select(`_id userId organizationId hostelId hostel title description category status adminReply ${COMMUNITY_FIELDS} createdAt updatedAt`)
      .populate('userId', 'name')
      .lean();

    if (!doc) {
      return res.status(404).json({ success: false, message: 'Community issue not found' });
    }

    return res.status(200).json({
      success: true,
      data: sanitizeCommunityIssue(doc, req.user, { includeDetails: true }),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const checkDuplicateIssues = async (req, res) => {
  try {
    const {
      title = '',
      description = '',
      category = 'other',
      affectedScope = 'room',
      affectedLocation = '',
      affectedFloor = '',
      affectedFacility = '',
      hostel,
    } = req.body || {};

    const scope = await resolveCallerHostelScope(req, hostel);
    if (scope.errorStatus) {
      return res.status(scope.errorStatus).json({ success: false, message: scope.errorMessage });
    }

    const normalizedDraft = {
      title: String(title).trim(),
      description: String(description).trim(),
      category: normalizeCategory(category),
      affectedScope: normalizeScope(affectedScope),
      affectedLocation: String(affectedLocation).trim(),
      affectedFloor: String(affectedFloor).trim(),
      affectedFacility: String(affectedFacility).trim(),
    };

    const isPotentialCommon = classifyPotentialCommon(normalizedDraft);
    if (!isPotentialCommon || (!normalizedDraft.title && !normalizedDraft.description)) {
      return res.status(200).json({
        success: true,
        data: { isPotentialCommon, matches: [] },
      });
    }

    const scoredMatches = await findMatchingActiveCommunityIssues({
      orgId: scope.orgId,
      hostel: scope.hostel,
      hostelId: scope.hostelId,
      draft: normalizedDraft,
      limit: 5,
    });

    return res.status(200).json({
      success: true,
      data: {
        isPotentialCommon,
        matches: scoredMatches.map(({ candidate, score, reasons }) => ({
          ...sanitizeCommunityIssue(candidate, req.user),
          matchScore: score,
          matchReasons: reasons,
        })),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const confirmCommunityIssue = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid issue ID' });
    }

    const scope = await resolveCallerHostelScope(req, req.body?.hostel);
    if (scope.errorStatus) {
      return res.status(scope.errorStatus).json({ success: false, message: scope.errorMessage });
    }

    const baseQuery = {
      _id: id,
      visibility: 'community',
      publicationStatus: 'published',
      status: { $in: ACTIVE_COMMUNITY_STATUSES },
    };
    applyCommunityHostelFilter(baseQuery, scope);

    // Atomic conditional update prevents duplicate confirmation even under concurrent clicks
    const updated = await Complaint.findOneAndUpdate(
      {
        ...baseQuery,
        'confirmations.userId': { $ne: req.user._id },
      },
      {
        $push: {
          confirmations: {
            userId: req.user._id,
            studentId: scope.student?._id || null,
            source: 'confirm',
            confirmedAt: new Date(),
          },
        },
        $inc: { confirmationCount: 1 },
      },
      { new: true }
    )
      .populate('userId', 'name')
      .lean();

    if (updated) {
      await broadcastCommunityIssueEvent({
        io: req.io,
        issue: updated,
        eventType: 'confirmed',
        notifyResidents: false,
      });

      return res.status(200).json({
        success: true,
        alreadyConfirmed: false,
        message: 'Confirmation recorded. You will receive updates on this issue.',
        data: sanitizeCommunityIssue(updated, req.user),
      });
    }

    // Either issue doesn't exist/closed, OR user already confirmed
    const existing = await Complaint.findOne(baseQuery)
      .populate('userId', 'name')
      .lean();
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Active community issue not found in your hostel' });
    }

    return res.status(200).json({
      success: true,
      alreadyConfirmed: true,
      message: 'You have already confirmed this issue.',
      data: sanitizeCommunityIssue(existing, req.user),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const withdrawCommunityIssueConfirmation = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid issue ID' });
    }

    const scope = await resolveCallerHostelScope(req, req.query?.hostel);
    if (scope.errorStatus) {
      return res.status(scope.errorStatus).json({ success: false, message: scope.errorMessage });
    }

    const baseQuery = {
      _id: id,
      visibility: 'community',
      publicationStatus: 'published',
    };
    applyCommunityHostelFilter(baseQuery, scope);

    const existing = await Complaint.findOne(baseQuery).populate('userId', 'name').lean();
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Community issue not found in your hostel' });
    }

    const reporterId = existing.userId && typeof existing.userId === 'object' ? existing.userId._id : existing.userId;
    if (String(reporterId) === String(req.user._id)) {
      return res.status(400).json({
        success: false,
        message: 'Original reporter confirmation cannot be withdrawn.',
      });
    }

    const hasEntry = (existing.confirmations || []).some((c) => String(c.userId) === String(req.user._id));
    if (!hasEntry) {
      return res.status(200).json({
        success: true,
        withdrawn: false,
        message: 'You have not confirmed this issue.',
        data: sanitizeCommunityIssue(existing, req.user),
      });
    }

    const updated = await Complaint.findOneAndUpdate(
      { _id: existing._id, 'confirmations.userId': req.user._id },
      {
        $pull: { confirmations: { userId: req.user._id, source: { $ne: 'reporter' } } },
        $inc: { confirmationCount: -1 },
      },
      { new: true }
    )
      .populate('userId', 'name')
      .lean();

    const safeUpdated = updated || existing;
    await broadcastCommunityIssueEvent({
      io: req.io,
      issue: safeUpdated,
      eventType: 'confirmation_withdrawn',
      notifyResidents: false,
    });

    return res.status(200).json({
      success: true,
      withdrawn: true,
      message: 'Your confirmation has been withdrawn.',
      data: sanitizeCommunityIssue(safeUpdated, req.user),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ---------------------------------------------------------------------------
// 3. Create Complaint (backward-compatible + backend duplicate check & opt-in privacy)
// ---------------------------------------------------------------------------

const createComplaint = async (req, res) => {
  const files = Array.isArray(req.files) ? req.files : [];
  try {
    const {
      title,
      description,
      category,
      affectedScope,
      affectedLocation,
      affectedFloor,
      affectedFacility,
      displayReporterName,
      confirmDuplicateOfId,
      forceSeparate,
    } = req.body || {};

    // Fast path: student chose to confirm an existing common issue instead of submitting duplicate
    if (confirmDuplicateOfId && mongoose.Types.ObjectId.isValid(confirmDuplicateOfId)) {
      req.params = { ...req.params, id: String(confirmDuplicateOfId) };
      return confirmCommunityIssue(req, res);
    }

    if (!title || !description) {
      return res.status(400).json({ success: false, message: 'title and description are required' });
    }

    const validation = validateComplaintFilesBatch(files);
    if (!validation.valid) {
      return res.status(validation.status || 400).json({ success: false, message: validation.message });
    }

    const student = await Student.findOne({ userId: req.user._id })
      .select('_id organizationId hostelId hostel')
      .lean();
    const orgId = req.organizationId || req.tenant?.organizationId || student?.organizationId || null;
    const hostelId = student?.hostelId || req.user.activeHostelId || null;
    const hostelCode = student?.hostel || req.body?.hostel || 'Q2';

    const cleanTitle = String(title).trim();
    const cleanDescription = String(description).trim();
    const normCategory = normalizeCategory(category);
    const normScope = normalizeScope(affectedScope);
    const cleanLocation = String(affectedLocation || '').trim();
    const cleanFloor = String(affectedFloor || '').trim();
    const cleanFacility = String(affectedFacility || '').trim();
    const allowName = displayReporterName === true || displayReporterName === 'true';

    const isPotentialCommon = classifyPotentialCommon({
      category: normCategory,
      title: cleanTitle,
      description: cleanDescription,
      affectedScope: normScope,
      affectedFloor: cleanFloor,
      affectedFacility: cleanFacility,
    });

    const bypassDuplicate = forceSeparate === true || forceSeparate === 'true';

    // Server-side duplicate detection guard before creating a new complaint
    if (isPotentialCommon && !bypassDuplicate && orgId) {
      const matches = await findMatchingActiveCommunityIssues({
        orgId,
        hostel: hostelCode,
        hostelId,
        draft: {
          title: cleanTitle,
          description: cleanDescription,
          category: normCategory,
          affectedScope: normScope,
          affectedLocation: cleanLocation,
          affectedFloor: cleanFloor,
          affectedFacility: cleanFacility,
        },
        limit: 5,
      });

      if (matches.length > 0) {
        return res.status(409).json({
          success: false,
          code: 'POTENTIAL_DUPLICATE_FOUND',
          message: 'A similar active community issue already exists for your hostel.',
          matches: matches.map(({ candidate, score, reasons }) => ({
            ...sanitizeCommunityIssue(candidate, req.user),
            matchScore: score,
            matchReasons: reasons,
          })),
        });
      }
    }

    // NEVER auto-publish individual student submissions
    const complaint = await Complaint.create({
      userId: req.user._id,
      studentId: student?._id,
      organizationId: orgId,
      hostelId,
      hostel: hostelCode,
      title: cleanTitle,
      description: cleanDescription,
      category: normCategory,
      visibility: 'individual',
      isPotentialCommon,
      publicationStatus: isPotentialCommon ? 'pending_review' : 'private',
      affectedScope: normScope,
      affectedLocation: cleanLocation,
      affectedFloor: cleanFloor,
      affectedFacility: cleanFacility,
      displayReporterName: allowName,
      confirmations: [
        {
          userId: req.user._id,
          studentId: student?._id || null,
          source: 'reporter',
          confirmedAt: new Date(),
        },
      ],
      confirmationCount: 1,
      statusHistory: [
        {
          previousStatus: null,
          newStatus: 'pending',
          note: 'Issue reported by resident.',
          updatedById: req.user._id,
          updatedByName: allowName ? (req.user.name || 'Resident') : 'Resident',
          updatedByRole: 'student',
          updatedAt: new Date(),
        },
      ],
      attachments: [],
    });

    if (validation.validated.length > 0) {
      try {
        const uploaded = await uploadComplaintMediaFiles(validation.validated, {
          organizationId: orgId,
          hostelId,
          userId: req.user._id,
          complaintId: complaint._id,
        });
        complaint.attachments = uploaded;
        await complaint.save();
      } catch (uploadErr) {
        console.error('[Complaints] Optional media upload failed:', uploadErr?.message);
        return res.status(201).json({
          success: true,
          data: complaint,
          mediaWarning: 'Complaint submitted, but attaching media failed. Please try again later.',
        });
      }
    }

    const safeData = complaint.toObject ? complaint.toObject() : complaint;
    if (Array.isArray(safeData.attachments)) {
      safeData.attachments = safeData.attachments.map(({ mediaId, fileName, mimeType, fileType, size, uploadedAt }) => ({
        mediaId,
        fileName,
        mimeType,
        fileType,
        size,
        uploadedAt,
      }));
    }

    return res.status(201).json({ success: true, data: safeData });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  } finally {
    cleanupTempFiles(files);
  }
};

// ---------------------------------------------------------------------------
// 4. Staff Management (Publish, Unpublish, Link Duplicate, Admin Updates, Linked Reports)
// ---------------------------------------------------------------------------

const publishComplaintToCommunity = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid complaint ID' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = Boolean(req.tenant?.isSuperAdmin);
    const query = { _id: id };
    if (!isSuperAdmin) query.organizationId = orgId || new mongoose.Types.ObjectId();
    else if (orgId) query.organizationId = orgId;

    const existing = await Complaint.findOne(query).lean();
    if (!existing) return res.status(404).json({ success: false, message: 'Complaint not found' });
    if (!isSuperAdmin && !assertHostelAccess(req, existing)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }
    if (existing.canonicalComplaintId) {
      return res.status(400).json({
        success: false,
        message: 'This complaint is already linked to an existing community issue.',
      });
    }

    const nextCategory = req.body?.category ? normalizeCategory(req.body.category) : normalizeCategory(existing.category);
    const nextScope = req.body?.affectedScope ? normalizeScope(req.body.affectedScope) : (existing.affectedScope === 'room' ? 'common_area' : existing.affectedScope);
    const nextLocation = req.body?.affectedLocation !== undefined ? String(req.body.affectedLocation).trim() : (existing.affectedLocation || '');
    const nextFloor = req.body?.affectedFloor !== undefined ? String(req.body.affectedFloor).trim() : (existing.affectedFloor || '');
    const nextFacility = req.body?.affectedFacility !== undefined ? String(req.body.affectedFacility).trim() : (existing.affectedFacility || '');
    const adminNote = String(req.body?.adminNote || '').trim();

    const incidentKey = buildIncidentKey({
      organizationId: existing.organizationId,
      hostel: existing.hostel,
      hostelId: existing.hostelId,
      category: nextCategory,
      affectedFloor: nextFloor,
      affectedLocation: nextLocation,
      affectedFacility: nextFacility,
      title: existing.title,
      description: existing.description,
    });

    const confirmations = Array.isArray(existing.confirmations) && existing.confirmations.length > 0
      ? existing.confirmations
      : [{ userId: existing.userId, studentId: existing.studentId || null, source: 'reporter', confirmedAt: existing.createdAt || new Date() }];

    const now = new Date();
    const historyEntry = {
      previousStatus: existing.status,
      newStatus: existing.status,
      note: adminNote || 'Published to hostel community issues board.',
      updatedById: req.user._id,
      updatedByName: req.user.name || 'Administration',
      updatedByRole: req.user.role || 'admin',
      updatedAt: now,
    };

    try {
      const updateOps = {
        $set: {
          category: nextCategory,
          visibility: 'community',
          isPotentialCommon: true,
          publicationStatus: 'published',
          publishedAt: now,
          publishedBy: req.user._id,
          affectedScope: nextScope,
          affectedLocation: nextLocation,
          affectedFloor: nextFloor,
          affectedFacility: nextFacility,
          incidentKey,
          confirmations,
          confirmationCount: confirmations.length,
          ...(adminNote ? { latestAdminUpdate: adminNote } : {}),
        },
        $push: {
          statusHistory: historyEntry,
          ...(adminNote
            ? {
                adminUpdates: {
                  message: adminNote,
                  authorId: req.user._id,
                  authorName: req.user.name || 'Administration',
                  authorRole: req.user.role || 'admin',
                  createdAt: now,
                },
              }
            : {}),
        },
      };

      const published = await Complaint.findOneAndUpdate(query, updateOps, { new: true, runValidators: true })
        .populate('userId', 'name')
        .lean();

      await broadcastCommunityIssueEvent({
        io: req.io,
        issue: published,
        eventType: 'published',
        notificationTitle: `Community Issue: ${published.title}`,
        notificationMessage: adminNote || `A shared ${published.category} issue has been published on your hostel board.`,
        notificationType: 'warning',
        notifyWholeHostel: true,
      });

      return res.status(200).json({
        success: true,
        message: 'Complaint published to the community issues board.',
        data: published,
      });
    } catch (dupErr) {
      // Concurrency-safe handling: another simultaneous publish created the same active incidentKey!
      if (dupErr && dupErr.code === 11000) {
        const winningIssue = await Complaint.findOne({
          incidentKey,
          visibility: 'community',
          publicationStatus: 'published',
          status: { $in: ACTIVE_COMMUNITY_STATUSES },
        }).lean();

        if (winningIssue && String(winningIssue._id) !== String(existing._id)) {
          await linkComplaintToCanonical({
            sourceComplaint: existing,
            canonicalIssue: winningIssue,
            actor: req.user,
            note: adminNote || 'Automatically linked to matching active community issue.',
            io: req.io,
          });
          return res.status(200).json({
            success: true,
            linkedToExisting: true,
            message: 'A matching active community issue already exists. This report was linked to it to avoid duplicates.',
            canonicalComplaintId: winningIssue._id,
            data: winningIssue,
          });
        }
      }
      throw dupErr;
    }
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

async function linkComplaintToCanonical({ sourceComplaint, canonicalIssue, actor, note, io }) {
  const now = new Date();
  await Complaint.findByIdAndUpdate(sourceComplaint._id, {
    $set: {
      canonicalComplaintId: canonicalIssue._id,
      visibility: 'individual',
      publicationStatus: 'private',
      incidentKey: null,
    },
    $push: {
      statusHistory: {
        previousStatus: sourceComplaint.status,
        newStatus: sourceComplaint.status,
        note: note || `Linked to community issue "${canonicalIssue.title}".`,
        updatedById: actor._id,
        updatedByName: actor.name || 'Administration',
        updatedByRole: actor.role || 'admin',
        updatedAt: now,
      },
    },
  });

  // Add source reporter to canonical issue confirmations atomically (no double count!)
  const updatedCanonical = await Complaint.findOneAndUpdate(
    { _id: canonicalIssue._id },
    { $inc: { linkedReportCount: 1 } },
    { new: true }
  );

  await Complaint.findOneAndUpdate(
    { _id: canonicalIssue._id, 'confirmations.userId': { $ne: sourceComplaint.userId } },
    {
      $push: {
        confirmations: {
          userId: sourceComplaint.userId,
          studentId: sourceComplaint.studentId || null,
          source: 'linked_report',
          confirmedAt: sourceComplaint.createdAt || now,
        },
      },
      $inc: { confirmationCount: 1 },
    }
  );

  const refreshed = await Complaint.findById(canonicalIssue._id).lean();
  await broadcastCommunityIssueEvent({
    io,
    issue: refreshed || updatedCanonical || canonicalIssue,
    eventType: 'linked',
    notifyResidents: false,
  });

  return refreshed || updatedCanonical;
}

const linkDuplicateComplaint = async (req, res) => {
  try {
    const { id } = req.params;
    const { canonicalComplaintId, note = '' } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(canonicalComplaintId)) {
      return res.status(400).json({ success: false, message: 'Valid complaint and canonicalComplaintId are required' });
    }
    if (String(id) === String(canonicalComplaintId)) {
      return res.status(400).json({ success: false, message: 'A complaint cannot be linked to itself' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = Boolean(req.tenant?.isSuperAdmin);
    const orgFilter = !isSuperAdmin ? { organizationId: orgId || new mongoose.Types.ObjectId() } : (orgId ? { organizationId: orgId } : {});

    const [source, canonical] = await Promise.all([
      Complaint.findOne({ _id: id, ...orgFilter }).lean(),
      Complaint.findOne({
        _id: canonicalComplaintId,
        ...orgFilter,
        visibility: 'community',
        publicationStatus: 'published',
      }).lean(),
    ]);

    if (!source) return res.status(404).json({ success: false, message: 'Source complaint not found' });
    if (!canonical) return res.status(404).json({ success: false, message: 'Target published community issue not found' });

    if (!isSuperAdmin && (!assertHostelAccess(req, source) || !assertHostelAccess(req, canonical))) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }
    if (String(source.hostel || '') !== String(canonical.hostel || '') &&
        (!source.hostelId || !canonical.hostelId || String(source.hostelId) !== String(canonical.hostelId))) {
      return res.status(400).json({ success: false, message: 'Cannot link complaints across different hostels' });
    }
    if (source.canonicalComplaintId) {
      return res.status(400).json({ success: false, message: 'Complaint is already linked to a community issue' });
    }

    const refreshed = await linkComplaintToCanonical({
      sourceComplaint: source,
      canonicalIssue: canonical,
      actor: req.user,
      note: String(note).trim(),
      io: req.io,
    });

    return res.status(200).json({
      success: true,
      message: 'Complaint linked to the community issue.',
      data: refreshed,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const unpublishCommunityIssue = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid complaint ID' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = Boolean(req.tenant?.isSuperAdmin);
    const query = { _id: id };
    if (!isSuperAdmin) query.organizationId = orgId || new mongoose.Types.ObjectId();
    else if (orgId) query.organizationId = orgId;

    const existing = await Complaint.findOne(query).lean();
    if (!existing) return res.status(404).json({ success: false, message: 'Complaint not found' });
    if (!isSuperAdmin && !assertHostelAccess(req, existing)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    const updated = await Complaint.findOneAndUpdate(
      query,
      {
        $set: {
          visibility: 'individual',
          publicationStatus: 'unpublished',
          incidentKey: null,
        },
        $push: {
          statusHistory: {
            previousStatus: existing.status,
            newStatus: existing.status,
            note: String(req.body?.note || 'Removed from community issues board.').trim(),
            updatedById: req.user._id,
            updatedByName: req.user.name || 'Administration',
            updatedByRole: req.user.role || 'admin',
            updatedAt: new Date(),
          },
        },
      },
      { new: true }
    ).lean();

    await broadcastCommunityIssueEvent({
      io: req.io,
      issue: updated,
      eventType: 'unpublished',
      notifyResidents: false,
    });

    return res.status(200).json({ success: true, message: 'Removed from community board.', data: updated });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const addAdminUpdate = async (req, res) => {
  try {
    const { id } = req.params;
    const message = String(req.body?.message || '').trim();
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid complaint ID' });
    }
    if (!message) {
      return res.status(400).json({ success: false, message: 'Update message is required' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = Boolean(req.tenant?.isSuperAdmin);
    const query = { _id: id };
    if (!isSuperAdmin) query.organizationId = orgId || new mongoose.Types.ObjectId();
    else if (orgId) query.organizationId = orgId;

    const existing = await Complaint.findOne(query).lean();
    if (!existing) return res.status(404).json({ success: false, message: 'Complaint not found' });
    if (!isSuperAdmin && !assertHostelAccess(req, existing)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    const now = new Date();
    const updated = await Complaint.findOneAndUpdate(
      query,
      {
        $set: {
          latestAdminUpdate: message,
          adminReply: message,
        },
        $push: {
          adminUpdates: {
            message,
            authorId: req.user._id,
            authorName: req.user.name || 'Administration',
            authorRole: req.user.role || 'admin',
            createdAt: now,
          },
        },
      },
      { new: true }
    ).lean();

    if (updated.visibility === 'community' && updated.publicationStatus === 'published') {
      await broadcastCommunityIssueEvent({
        io: req.io,
        issue: updated,
        eventType: 'admin_update',
        notificationTitle: `Update: ${updated.title}`,
        notificationMessage: message,
        notificationType: 'info',
        notifyResidents: true,
      });
    }

    return res.status(200).json({ success: true, message: 'Administration update posted.', data: updated });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getLinkedReports = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid complaint ID' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = Boolean(req.tenant?.isSuperAdmin);
    const orgFilter = !isSuperAdmin ? { organizationId: orgId || new mongoose.Types.ObjectId() } : (orgId ? { organizationId: orgId } : {});

    const canonical = await Complaint.findOne({ _id: id, ...orgFilter }).lean();
    if (!canonical) return res.status(404).json({ success: false, message: 'Complaint not found' });
    if (!isSuperAdmin && !assertHostelAccess(req, canonical)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    const linked = await Complaint.find({ canonicalComplaintId: canonical._id, ...orgFilter })
      .select('_id title description category status affectedLocation affectedFloor userId studentId createdAt')
      .populate('userId', 'name username')
      .populate('studentId', 'name roomNo')
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: {
        canonicalId: canonical._id,
        affectedResidentCount: Math.max((canonical.confirmations || []).length, 1),
        linkedReportCount: linked.length,
        reports: linked,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ---------------------------------------------------------------------------
// 5. Attachment URL (unchanged privacy — strictly private to owner & authorized staff)
// ---------------------------------------------------------------------------

const getComplaintAttachmentUrl = async (req, res) => {
  try {
    const { id, mediaId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(mediaId)) {
      return res.status(400).json({ success: false, message: 'Invalid complaint or attachment ID' });
    }

    const complaint = await Complaint.findById(id)
      .select('_id organizationId hostelId hostel userId status attachments mediaCleanedAt')
      .lean();
    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = Boolean(req.tenant?.isSuperAdmin);
    if (!isSuperAdmin && String(complaint.organizationId || '') !== String(orgId || '')) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    if (req.user.role === 'student') {
      if (String(complaint.userId) !== String(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }
    } else if (!isSuperAdmin && !assertHostelAccess(req, complaint)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    const attachment = (complaint.attachments || []).find(
      (a) => String(a.mediaId) === String(mediaId)
    );
    if (!attachment) {
      return res.status(404).json({
        success: false,
        message: complaint.mediaCleanedAt
          ? 'Media was automatically deleted after this complaint was resolved.'
          : 'Attachment not found',
      });
    }

    const signedUrl = getSignedComplaintMediaUrl(attachment.filePath, SIGNED_URL_TTL_SECONDS);
    if (!signedUrl) {
      return res.status(503).json({
        success: false,
        message: 'Media storage is not configured in this environment.',
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        url: signedUrl,
        fileName: attachment.fileName,
        mimeType: attachment.mimeType,
        fileType: attachment.fileType,
        size: attachment.size,
        expiresIn: SIGNED_URL_TTL_SECONDS,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ---------------------------------------------------------------------------
// 6. Update Status / Lifecycle (backward-compatible with complaint_media.test.js)
// ---------------------------------------------------------------------------

const updateComplaint = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid complaint ID' });
    }
    const { status, adminReply, statusNote, resolutionSummary, category } = req.body || {};
    const updateData = {};
    const noteText = String(statusNote || resolutionSummary || adminReply || '').trim();

    if (status) {
      const norm = normalizeStatus(status);
      if (!norm) {
        return res.status(400).json({ success: false, message: `Invalid status "${status}"` });
      }
      updateData.status = norm;
    }
    if (adminReply !== undefined) {
      updateData.adminReply = adminReply;
      updateData.latestAdminUpdate = String(adminReply || '').trim() || null;
    }
    if (category) {
      updateData.category = normalizeCategory(category);
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    const complaintQuery = { _id: req.params.id };
    if (!isSuperAdmin) {
      complaintQuery.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      complaintQuery.organizationId = orgId;
    }

    const existingComplaint = await Complaint.findOne(complaintQuery).lean();
    if (!existingComplaint) return res.status(404).json({ success: false, message: 'Complaint not found' });
    if (!isSuperAdmin && !assertHostelAccess(req, existingComplaint)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    const statusChanged = Boolean(updateData.status && updateData.status !== existingComplaint.status);
    const now = new Date();

    let mediaCleanup = { purgedCount: 0, pendingDeleteCount: 0, cleanedAt: null };
    if (updateData.status === 'resolved' && Array.isArray(existingComplaint.attachments) && existingComplaint.attachments.length > 0) {
      mediaCleanup = await purgeComplaintMedia(existingComplaint);
      updateData.attachments = [];
      updateData.mediaCleanedAt = mediaCleanup.cleanedAt || now;
      updateData.mediaPurgedCount =
        (existingComplaint.mediaPurgedCount || 0) +
        mediaCleanup.purgedCount +
        mediaCleanup.pendingDeleteCount;
    }

    if (updateData.status === 'resolved') {
      updateData.resolvedAt = now;
      updateData.resolvedBy = req.user._id;
      if (resolutionSummary || noteText) {
        updateData.resolutionSummary = String(resolutionSummary || noteText).trim();
      }
      if (existingComplaint.visibility === 'community') {
        updateData.incidentKey = null; // Free partial index so future recurrences can open cleanly
      }
    } else if (updateData.status === 'reopened') {
      updateData.reopenedAt = now;
      updateData.reopenedBy = req.user._id;
      updateData.reopenCount = (existingComplaint.reopenCount || 0) + 1;
      updateData.resolvedAt = null;
      if (existingComplaint.visibility === 'community' && existingComplaint.publicationStatus === 'published') {
        updateData.incidentKey = buildIncidentKey({
          organizationId: existingComplaint.organizationId,
          hostel: existingComplaint.hostel,
          hostelId: existingComplaint.hostelId,
          category: updateData.category || existingComplaint.category,
          affectedFloor: existingComplaint.affectedFloor,
          affectedLocation: existingComplaint.affectedLocation,
          affectedFacility: existingComplaint.affectedFacility,
          title: existingComplaint.title,
          description: existingComplaint.description,
        });
      }
    }

    if (noteText) {
      updateData.latestAdminUpdate = noteText;
    }

    if (statusChanged) {
      updateData.$push = {
        statusHistory: {
          previousStatus: existingComplaint.status,
          newStatus: updateData.status,
          note: noteText,
          updatedById: req.user._id,
          updatedByName: req.user.name || 'Administration',
          updatedByRole: req.user.role || 'admin',
          updatedAt: now,
        },
      };
      if (noteText) {
        updateData.$push.adminUpdates = {
          message: noteText,
          authorId: req.user._id,
          authorName: req.user.name || 'Administration',
          authorRole: req.user.role || 'admin',
          createdAt: now,
        };
      }
    }

    const complaint = await Complaint.findOneAndUpdate(
      complaintQuery,
      updateData,
      { new: true, runValidators: true }
    );
    if (!complaint) return res.status(404).json({ success: false, message: 'Complaint not found' });

    // Broadcast & notify affected residents ONLY on real status change or new reply (no duplicate spam!)
    const isPublished = complaint.visibility === 'community' && complaint.publicationStatus === 'published';
    if (isPublished && (statusChanged || noteText)) {
      const statusLabel = formatPublicStatusLabel(complaint.status);
      await broadcastCommunityIssueEvent({
        io: req.io,
        issue: complaint,
        eventType: statusChanged ? `status_${complaint.status}` : 'admin_update',
        notificationTitle: statusChanged
          ? `Issue ${statusLabel}: ${complaint.title}`
          : `Update: ${complaint.title}`,
        notificationMessage: noteText || `Status changed to ${statusLabel}.`,
        notificationType: complaint.status === 'resolved' ? 'success' : (complaint.status === 'reopened' ? 'warning' : 'info'),
        notifyResidents: true,
      });
    } else if (statusChanged && complaint.userId && mongoose.connection.readyState === 1 && req.io) {
      req.io.to(String(complaint.userId)).emit('notification', {
        title: `Complaint ${formatPublicStatusLabel(complaint.status)}`,
        message: noteText || `Your complaint "${complaint.title}" is now ${formatPublicStatusLabel(complaint.status)}.`,
        type: complaint.status === 'resolved' ? 'success' : 'info',
      });
    }

    return res.status(200).json({
      success: true,
      data: complaint,
      mediaPurgedCount: mediaCleanup.purgedCount,
      mediaPendingDeleteCount: mediaCleanup.pendingDeleteCount,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  getComplaints,
  getCommunitySummary,
  getCommunityIssues,
  getCommunityIssueDetail,
  checkDuplicateIssues,
  confirmCommunityIssue,
  withdrawCommunityIssueConfirmation,
  createComplaint,
  publishComplaintToCommunity,
  unpublishCommunityIssue,
  linkDuplicateComplaint,
  addAdminUpdate,
  getLinkedReports,
  updateComplaint,
  getComplaintAttachmentUrl,
};
