const crypto = require('crypto');
const mongoose = require('mongoose');
const CustomizationRequest = require('../models/CustomizationRequest');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { logAuditAction } = require('../middleware/audit.middleware');
const { parsePagination, getPaginationMeta } = require('../utils/pagination');
const { escapeRegex } = require('../utils/escapeRegex');
const { sanitizePlainText } = require('../services/registrationValidation.service');

const ALLOWED_TRANSITIONS = {
  draft: ['submitted', 'closed'],
  submitted: ['under_review', 'need_more_info', 'approved', 'rejected', 'closed'],
  under_review: ['need_more_info', 'approved', 'rejected', 'closed'],
  need_more_info: ['submitted', 'under_review', 'rejected', 'closed'],
  approved: ['implemented', 'closed'],
  rejected: ['closed'],
  implemented: ['closed'],
  closed: [],
};

async function generateRequestCode() {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `CR-${year}-${suffix}`;
}

function validateSensitivePayload(category, rawDetails) {
  if (category !== 'sensitive_data') return {};
  const details = rawDetails || {};
  const businessPurpose = sanitizePlainText(details.businessPurpose, 1500);
  const dataCollected = sanitizePlainText(details.dataCollected, 1500);
  const necessityReason = sanitizePlainText(details.necessityReason, 1500);
  const roles = Array.isArray(details.authorizedAccessRoles)
    ? details.authorizedAccessRoles.map((r) => sanitizePlainText(r, 60)).filter(Boolean)
    : [];
  const retentionDays = Number(details.retentionPeriodDays);

  if (!businessPurpose || !dataCollected || !necessityReason || roles.length === 0 || !Number.isFinite(retentionDays) || retentionDays < 1) {
    const err = new Error(
      'Sensitive data requests require business purpose, data collected, authorized access roles, necessity explanation, and retention period (days).'
    );
    err.statusCode = 400;
    err.code = 'SENSITIVE_DATA_DETAILS_REQUIRED';
    throw err;
  }

  return {
    businessPurpose,
    dataCollected,
    authorizedAccessRoles: roles,
    necessityReason,
    retentionPeriodDays: Math.min(3650, Math.round(retentionDays)),
    legalBasisOrConsentRequired: details.legalBasisOrConsentRequired !== false,
    consentTextSummary: sanitizePlainText(details.consentTextSummary || '', 1000),
    securityPrivacyReviewed: false,
  };
}

// Hostel Admin: GET /api/customization-requests
const listOrgRequests = async (req, res) => {
  try {
    const orgId = req.tenant?.organizationId || req.organizationId;
    const filter = { organizationId: orgId };
    if (req.query.status && req.query.status !== 'ALL') {
      filter.status = String(req.query.status).toLowerCase();
    }

    const { page, limit, skip } = parsePagination(req.query, 20);
    const [requests, total] = await Promise.all([
      CustomizationRequest.find(filter)
        .select('-internalNotes') // Never expose internal Super Admin notes to Hostel Admins
        .populate('hostelId', 'name code')
        .populate('requestedBy', 'name email')
        .populate('assignedReviewerId', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      CustomizationRequest.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: requests,
      pagination: getPaginationMeta(total, page, limit),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Hostel Admin: POST /api/customization-requests
const createOrgRequest = async (req, res) => {
  try {
    const orgId = req.tenant?.organizationId || req.organizationId;
    const {
      hostelId,
      registrationFormId,
      title,
      category,
      description,
      businessJustification,
      priority,
      sensitiveDataDetails,
      submitNow = true,
    } = req.body;

    if (!title || !category || !description || !businessJustification) {
      return res.status(400).json({
        success: false,
        message: 'Title, category, description, and business justification are required.',
      });
    }

    if (!CustomizationRequest.REQUEST_CATEGORIES.includes(category)) {
      return res.status(400).json({ success: false, message: 'Invalid customization request category.' });
    }

    const validSensitive = validateSensitivePayload(category, sensitiveDataDetails);
    const initialStatus = submitNow ? 'submitted' : 'draft';
    const requestCode = await generateRequestCode();

    const doc = await CustomizationRequest.create({
      requestCode,
      organizationId: orgId,
      hostelId: hostelId && mongoose.Types.ObjectId.isValid(hostelId) ? hostelId : null,
      registrationFormId:
        registrationFormId && mongoose.Types.ObjectId.isValid(registrationFormId) ? registrationFormId : null,
      requestedBy: req.user._id,
      title: sanitizePlainText(title, 160),
      category,
      description: sanitizePlainText(description, 3000),
      businessJustification: sanitizePlainText(businessJustification, 2000),
      priority: CustomizationRequest.REQUEST_PRIORITIES.includes(priority) ? priority : 'medium',
      status: initialStatus,
      sensitiveDataDetails: validSensitive,
      submittedAt: submitNow ? new Date() : null,
      reviewHistory: [
        {
          action: submitNow ? 'SUBMITTED' : 'DRAFT_CREATED',
          fromStatus: null,
          toStatus: initialStatus,
          comment: submitNow ? 'Submitted for Super Admin architectural review' : 'Saved as draft',
          actorId: req.user._id,
          actorName: req.user.name,
          actorRole: req.user.role,
          timestamp: new Date(),
        },
      ],
    });

    if (submitNow) {
      await logAuditAction({
        req,
        action: 'CUSTOMIZATION_REQUEST_SUBMITTED',
        entityType: 'CustomizationRequest',
        entityId: String(doc._id),
        description: `Submitted Level 2 customization request ${requestCode} (${category}): ${doc.title}`,
      });

      const superAdmins = await User.find({
        $or: [{ role: 'super_admin' }, { isSuperAdmin: true }],
        isActive: true,
      })
        .select('_id')
        .lean();

      if (superAdmins.length > 0) {
        await Notification.insertMany(
          superAdmins.map((sa) => ({
            organizationId: orgId,
            userId: sa._id,
            title: `New Customization Request (${requestCode})`,
            message: `${req.tenant?.organizationName || 'A hostel organization'} submitted a ${category.replace('_', ' ')} request: ${doc.title}`,
            type: 'info',
          }))
        );
      }
    }

    const sanitized = doc.toObject();
    delete sanitized.internalNotes;

    return res.status(201).json({
      success: true,
      message: submitNow
        ? `Customization request ${requestCode} submitted for Super Admin review.`
        : `Draft customization request ${requestCode} saved.`,
      data: sanitized,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, code: error.code, message: error.message });
  }
};

// Hostel Admin: PUT /api/customization-requests/:id (update draft or reply to need_more_info)
const updateOrgRequest = async (req, res) => {
  try {
    const orgId = req.tenant?.organizationId || req.organizationId;
    const doc = await CustomizationRequest.findOne({ _id: req.params.id, organizationId: orgId });
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Customization request not found.' });
    }

    if (!['draft', 'need_more_info'].includes(doc.status)) {
      return res.status(400).json({
        success: false,
        message: `Requests in '${doc.status}' status cannot be edited directly.`,
      });
    }

    const prevStatus = doc.status;
    if (req.body.title) doc.title = sanitizePlainText(req.body.title, 160);
    if (req.body.description) doc.description = sanitizePlainText(req.body.description, 3000);
    if (req.body.businessJustification) doc.businessJustification = sanitizePlainText(req.body.businessJustification, 2000);
    if (req.body.priority && CustomizationRequest.REQUEST_PRIORITIES.includes(req.body.priority)) {
      doc.priority = req.body.priority;
    }
    if (doc.category === 'sensitive_data' && req.body.sensitiveDataDetails) {
      doc.sensitiveDataDetails = validateSensitivePayload('sensitive_data', req.body.sensitiveDataDetails);
    }

    let actionLabel = 'UPDATED';
    let historyComment = 'Updated draft request';

    if (prevStatus === 'need_more_info') {
      const followUp = sanitizePlainText(req.body.adminFollowUpResponse || '', 2000);
      if (!followUp) {
        return res.status(400).json({ success: false, message: 'Please provide follow-up information to resubmit.' });
      }
      doc.adminFollowUpResponse = followUp;
      doc.status = 'submitted';
      actionLabel = 'INFO_PROVIDED';
      historyComment = followUp;
    } else if (req.body.submitNow) {
      doc.status = 'submitted';
      doc.submittedAt = new Date();
      actionLabel = 'SUBMITTED';
      historyComment = 'Submitted draft for Super Admin review';
    }

    doc.reviewHistory.push({
      action: actionLabel,
      fromStatus: prevStatus,
      toStatus: doc.status,
      comment: historyComment,
      actorId: req.user._id,
      actorName: req.user.name,
      actorRole: req.user.role,
      timestamp: new Date(),
    });

    await doc.save();

    if (doc.status === 'submitted' && prevStatus !== 'submitted') {
      await logAuditAction({
        req,
        action: 'CUSTOMIZATION_REQUEST_SUBMITTED',
        entityType: 'CustomizationRequest',
        entityId: String(doc._id),
        description: `Resubmitted customization request ${doc.requestCode}`,
      });
    }

    const sanitized = doc.toObject();
    delete sanitized.internalNotes;
    return res.status(200).json({ success: true, data: sanitized });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

// Super Admin: GET /api/super-admin/customization-requests
const listAllRequestsSuperAdmin = async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== 'ALL') filter.status = String(req.query.status).toLowerCase();
    if (req.query.category && req.query.category !== 'ALL') filter.category = String(req.query.category);
    if (req.query.priority && req.query.priority !== 'ALL') filter.priority = String(req.query.priority);
    if (req.query.organizationId && mongoose.Types.ObjectId.isValid(req.query.organizationId)) {
      filter.organizationId = req.query.organizationId;
    }
    if (req.query.search && String(req.query.search).trim()) {
      const safeSearch = escapeRegex(req.query.search);
      if (safeSearch) {
        filter.$or = [
          { requestCode: { $regex: safeSearch, $options: 'i' } },
          { title: { $regex: safeSearch, $options: 'i' } },
          { description: { $regex: safeSearch, $options: 'i' } },
        ];
      }
    }

    const { page, limit, skip } = parsePagination(req.query, 20);
    const [requests, total, statusCounts] = await Promise.all([
      CustomizationRequest.find(filter)
        .populate('organizationId', 'name slug contactEmail')
        .populate('hostelId', 'name code')
        .populate('requestedBy', 'name email role')
        .populate('assignedReviewerId', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      CustomizationRequest.countDocuments(filter),
      CustomizationRequest.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);

    const summary = statusCounts.reduce((acc, s) => {
      acc[s._id] = s.count;
      return acc;
    }, {});

    return res.status(200).json({
      success: true,
      data: requests,
      summary,
      pagination: getPaginationMeta(total, page, limit),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Super Admin: GET /api/super-admin/customization-requests/:id
const getRequestDetailSuperAdmin = async (req, res) => {
  try {
    const doc = await CustomizationRequest.findById(req.params.id)
      .populate('organizationId', 'name slug contactEmail')
      .populate('hostelId', 'name code')
      .populate('requestedBy', 'name email role')
      .populate('assignedReviewerId', 'name email')
      .populate('internalNotes.authorId', 'name email')
      .lean();
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Customization request not found.' });
    }
    return res.status(200).json({ success: true, data: doc });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Super Admin: PATCH /api/super-admin/customization-requests/:id/review
const reviewRequestSuperAdmin = async (req, res) => {
  try {
    const doc = await CustomizationRequest.findById(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Customization request not found.' });
    }

    const {
      status: nextStatus,
      comment,
      internalNote,
      assignedReviewerId,
      privacyReviewed,
      targetRelease,
      taskSummary,
    } = req.body;

    if (assignedReviewerId !== undefined) {
      doc.assignedReviewerId =
        assignedReviewerId && mongoose.Types.ObjectId.isValid(assignedReviewerId) ? assignedReviewerId : null;
    }

    if (internalNote && sanitizePlainText(internalNote, 2000)) {
      doc.internalNotes.push({
        note: sanitizePlainText(internalNote, 2000),
        authorId: req.user._id,
        authorName: req.user.name || 'Super Admin',
        createdAt: new Date(),
      });
    }

    if (privacyReviewed === true && doc.category === 'sensitive_data') {
      doc.sensitiveDataDetails.securityPrivacyReviewed = true;
      doc.sensitiveDataDetails.privacyReviewedBy = req.user._id;
      doc.sensitiveDataDetails.privacyReviewedAt = new Date();
    }

    const prevStatus = doc.status;
    let statusChanged = false;

    if (nextStatus && nextStatus !== prevStatus) {
      const allowed = ALLOWED_TRANSITIONS[prevStatus] || [];
      if (!allowed.includes(nextStatus)) {
        return res.status(400).json({
          success: false,
          message: `Cannot transition request from '${prevStatus}' to '${nextStatus}'.`,
        });
      }

      if (nextStatus === 'approved' && doc.category === 'sensitive_data' && !doc.sensitiveDataDetails?.securityPrivacyReviewed) {
        return res.status(400).json({
          success: false,
          code: 'PRIVACY_REVIEW_REQUIRED',
          message: 'Sensitive data requests must complete security & privacy review confirmation before approval.',
        });
      }

      if (nextStatus === 'rejected' && !sanitizePlainText(comment || '', 1500)) {
        return res.status(400).json({ success: false, message: 'A rejection reason comment is required.' });
      }

      if (nextStatus === 'need_more_info' && !sanitizePlainText(comment || '', 2000)) {
        return res.status(400).json({ success: false, message: 'Specify what additional details are needed.' });
      }

      doc.status = nextStatus;
      statusChanged = true;

      if (nextStatus === 'approved') {
        doc.decidedAt = new Date();
        // Approval queues a platform engineering task rather than faking unbuilt runtime code
        doc.implementationTaskRef = {
          taskId: `ENG-${doc.requestCode}`,
          summary: sanitizePlainText(taskSummary || `Implement customization: ${doc.title}`, 400),
          targetRelease: sanitizePlainText(targetRelease || 'Next scheduled release', 100),
          createdAt: new Date(),
        };
      } else if (nextStatus === 'rejected') {
        doc.decidedAt = new Date();
        doc.rejectionReason = sanitizePlainText(comment, 1500);
      } else if (nextStatus === 'implemented') {
        doc.implementedAt = new Date();
        doc.implementationTaskRef = {
          ...(doc.implementationTaskRef || {}),
          targetRelease: sanitizePlainText(targetRelease || doc.implementationTaskRef?.targetRelease || 'Deployed', 100),
          markedImplementedBy: req.user._id,
          markedImplementedAt: new Date(),
        };
      } else if (nextStatus === 'closed') {
        doc.closedAt = new Date();
      }

      doc.reviewHistory.push({
        action: `STATUS_${nextStatus.toUpperCase()}`,
        fromStatus: prevStatus,
        toStatus: nextStatus,
        comment: sanitizePlainText(comment || '', 2000),
        actorId: req.user._id,
        actorName: req.user.name || 'Super Admin',
        actorRole: req.user.role,
        timestamp: new Date(),
      });
    } else if (internalNote || assignedReviewerId !== undefined || privacyReviewed) {
      doc.reviewHistory.push({
        action: 'REVIEW_UPDATED',
        fromStatus: prevStatus,
        toStatus: prevStatus,
        comment: sanitizePlainText(comment || 'Reviewer metadata or internal note updated', 2000),
        actorId: req.user._id,
        actorName: req.user.name || 'Super Admin',
        actorRole: req.user.role,
        timestamp: new Date(),
      });
    }

    await doc.save();

    if (statusChanged) {
      const actionMap = {
        approved: 'CUSTOMIZATION_REQUEST_APPROVED',
        rejected: 'CUSTOMIZATION_REQUEST_REJECTED',
        need_more_info: 'CUSTOMIZATION_REQUEST_INFO_REQUESTED',
        implemented: 'CUSTOMIZATION_REQUEST_IMPLEMENTED',
      };
      await logAuditAction({
        req,
        action: actionMap[doc.status] || 'CUSTOMIZATION_REQUEST_REVIEWED',
        entityType: 'CustomizationRequest',
        entityId: String(doc._id),
        description: `Customization request ${doc.requestCode} moved ${prevStatus} -> ${doc.status}`,
        oldValue: { status: prevStatus },
        newValue: { status: doc.status, implementationTaskRef: doc.implementationTaskRef || null },
      });

      // Notify requesting admin
      await Notification.create({
        organizationId: doc.organizationId,
        hostelId: doc.hostelId || null,
        userId: doc.requestedBy,
        title: `Customization Request ${doc.requestCode}: ${doc.status.replace(/_/g, ' ').toUpperCase()}`,
        message: comment
          ? `${doc.title} — ${sanitizePlainText(comment, 400)}`
          : `Status updated to ${doc.status.replace(/_/g, ' ')}.`,
        type: doc.status === 'rejected' ? 'warning' : doc.status === 'approved' || doc.status === 'implemented' ? 'success' : 'info',
      });
    }

    const updated = await CustomizationRequest.findById(doc._id)
      .populate('organizationId', 'name slug contactEmail')
      .populate('hostelId', 'name code')
      .populate('requestedBy', 'name email role')
      .populate('assignedReviewerId', 'name email')
      .populate('internalNotes.authorId', 'name email')
      .lean();

    return res.status(200).json({
      success: true,
      message: statusChanged
        ? `Request ${doc.requestCode} updated to ${doc.status}.`
        : 'Review details updated.',
      data: updated,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

module.exports = {
  listOrgRequests,
  createOrgRequest,
  updateOrgRequest,
  listAllRequestsSuperAdmin,
  getRequestDetailSuperAdmin,
  reviewRequestSuperAdmin,
};
