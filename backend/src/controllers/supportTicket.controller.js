/**
 * Support Ticket Controller (Tenant Admin/Warden + Super Admin Platform Support)
 *
 * Security & Isolation Guarantees:
 * - Strict tenant isolation: cross-tenant read, reply, reopen, and attachment access return 403.
 * - Branch scoping: wardens / branch-restricted staff are scoped via assertHostelAccess / getScopedHostelFilter.
 * - Internal notes (`isInternal: true`) are strictly stripped from non-super_admin responses and blocked from tenant creation.
 * - Attachments are private (`isPrivateFile: true`), magic-byte validated, and served only via 300s signed URLs.
 * - No unbounded embedded messages array: messages are queried from SupportTicketMessage with bounded pagination.
 */

const mongoose = require('mongoose');
const SupportTicket = require('../models/SupportTicket');
const SupportTicketMessage = require('../models/SupportTicketMessage');
const MediaMetadata = require('../models/MediaMetadata');
const Hostel = require('../models/Hostel');
const Organization = require('../models/Organization');
const User = require('../models/User');
const { assertHostelAccess, getScopedHostelFilter } = require('../utils/assertHostelAccess');
const { parsePagination, getPaginationMeta } = require('../utils/pagination');
const { escapeRegex } = require('../utils/escapeRegex');
const {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  ALLOWED_TRANSITIONS,
  canTransitionStatus,
  canTenantReopen,
  sanitizePlainText,
  sanitizeMessageForRole,
  sanitizeTicketForRole,
  appendStatusHistory,
  generateTicketNumber,
  dispatchSupportEventNotifications,
} = require('../services/supportTicket.service');
const {
  cleanupTempFiles,
  storeSupportAttachments,
  buildSignedSupportAttachmentUrl,
  SIGNED_URL_TTL_SECONDS,
} = require('../services/supportAttachment.service');

function isCallerSuperAdmin(req) {
  return Boolean(
    req.tenant?.isSuperAdmin ||
      req.user?.isSuperAdmin ||
      req.user?.role === 'super_admin'
  );
}

function getCallerOrgId(req) {
  return req.organizationId || req.tenant?.organizationId || req.user?.activeOrganizationId || null;
}

function getTicketIdParam(req) {
  return req.params?.id || req.params?.ticketId || '';
}

function getMediaIdParam(req) {
  return req.params?.mediaId || req.params?.fileId || '';
}

function checkTenantTicketAccess(req, ticket) {
  const superAdmin = isCallerSuperAdmin(req);
  if (superAdmin) {
    return { allowed: true, isSuperAdmin: true };
  }

  const reqOrgId = getCallerOrgId(req);
  if (!reqOrgId || !ticket.organizationId || String(ticket.organizationId) !== String(reqOrgId)) {
    return {
      allowed: false,
      status: 403,
      code: 'TENANT_ACCESS_DENIED',
      message: 'Access denied: this support ticket belongs to another organization.',
    };
  }

  // Enforce branch access for wardens or branch-restricted staff
  const hasBranchRef = Boolean(ticket.hostelId || ticket.hostelCode);
  if (hasBranchRef && req.user?.role !== 'admin') {
    const isCreator = ticket.createdBy && String(ticket.createdBy) === String(req.user?._id);
    const branchAllowed = assertHostelAccess(req, {
      hostelId: ticket.hostelId,
      code: ticket.hostelCode,
    });
    if (!isCreator && !branchAllowed) {
      return {
        allowed: false,
        status: 403,
        code: 'HOSTEL_ACCESS_DENIED',
        message: 'Access denied: you do not have access to this hostel branch ticket.',
      };
    }
  }

  return { allowed: true, isSuperAdmin: false };
}

async function resolveAttachmentForTicket({ ticket, mediaParam, isSuperAdmin }) {
  const target = String(mediaParam || '').trim();
  if (!target) return { error: { status: 400, message: 'Attachment identifier is required.' } };

  // 1. Check ticket-level attachments
  const ticketAtt = Array.isArray(ticket.attachments)
    ? ticket.attachments.find(
        (a) =>
          (a.mediaId && String(a.mediaId) === target) ||
          (a.fileId && String(a.fileId) === target)
      )
    : null;

  if (ticketAtt) {
    return {
      filePath: ticketAtt.filePath || '',
      fileId: ticketAtt.fileId,
      fileName: ticketAtt.originalName || ticketAtt.fileName || 'attachment',
      mimeType: ticketAtt.mimeType || 'application/octet-stream',
      size: Number(ticketAtt.size || 0),
    };
  }

  // 2. Check MediaMetadata scoped strictly to ticket organization
  const isValidObjId = mongoose.Types.ObjectId.isValid(target);
  const mediaQuery = {
    organizationId: ticket.organizationId,
    category: 'SUPPORT_ATTACHMENT',
    status: { $ne: 'DELETED' },
    $or: isValidObjId ? [{ _id: target }, { fileId: target }] : [{ fileId: target }],
  };

  const mediaDoc = await MediaMetadata.findOne(mediaQuery).lean();
  if (!mediaDoc) {
    return { error: { status: 404, message: 'Attachment not found for this ticket.' } };
  }

  // Verify attachment belongs to this ticket or one of its messages
  let belongsToTicket =
    mediaDoc.ownerModel === 'SupportTicket' &&
    String(mediaDoc.ownerId) === String(ticket._id);

  if (!belongsToTicket && mediaDoc.ownerModel === 'SupportTicketMessage' && mediaDoc.ownerId) {
    const msg = await SupportTicketMessage.findById(mediaDoc.ownerId)
      .select('ticketId isInternal')
      .lean();
    if (msg && String(msg.ticketId) === String(ticket._id)) {
      if (msg.isInternal && !isSuperAdmin) {
        return {
          error: {
            status: 403,
            code: 'FORBIDDEN_INTERNAL_ATTACHMENT',
            message: 'Access denied: attachment belongs to an internal note.',
          },
        };
      }
      belongsToTicket = true;
    }
  }

  if (!belongsToTicket) {
    return {
      error: {
        status: 403,
        code: 'ATTACHMENT_TICKET_MISMATCH',
        message: 'Access denied: attachment does not belong to this ticket.',
      },
    };
  }

  return {
    filePath: mediaDoc.filePath || '',
    fileId: mediaDoc.fileId,
    fileName: mediaDoc.originalName || mediaDoc.fileName || 'attachment',
    mimeType: mediaDoc.mimeType || 'application/octet-stream',
    size: Number(mediaDoc.size || 0),
  };
}

// @desc    List support tickets for authenticated tenant (branch-scoped for wardens)
// @route   GET /api/support-tickets
// @access  Private (Admin / Warden)
const listTickets = async (req, res) => {
  try {
    const orgId = getCallerOrgId(req);
    if (!orgId) {
      return res.status(403).json({ success: false, message: 'Organization context is required.' });
    }

    const andConditions = [{ organizationId: orgId }];

    // Branch scoping for wardens / restricted staff
    const branchScope = getScopedHostelFilter(req);
    if (branchScope) {
      const orBranch = [{ createdBy: req.user._id }];
      if (branchScope.objectIds.length > 0) {
        orBranch.push({ hostelId: { $in: branchScope.objectIds } });
      }
      if (branchScope.codes.length > 0) {
        orBranch.push({ hostelCode: { $in: branchScope.codes } });
      }
      andConditions.push({ $or: orBranch });
    }

    if (req.query.status && req.query.status !== 'ALL') {
      const status = String(req.query.status).toUpperCase();
      if (TICKET_STATUSES.includes(status)) {
        andConditions.push({ status });
      }
    }
    if (req.query.priority && req.query.priority !== 'ALL') {
      const priority = String(req.query.priority).toUpperCase();
      if (TICKET_PRIORITIES.includes(priority)) {
        andConditions.push({ priority });
      }
    }
    if (req.query.category && req.query.category !== 'ALL') {
      const category = String(req.query.category).toUpperCase();
      if (TICKET_CATEGORIES.includes(category)) {
        andConditions.push({ category });
      }
    }
    if (req.query.hostelId && mongoose.Types.ObjectId.isValid(req.query.hostelId)) {
      andConditions.push({ hostelId: new mongoose.Types.ObjectId(req.query.hostelId) });
    }
    if (req.query.search && String(req.query.search).trim()) {
      const safeSearch = escapeRegex(req.query.search);
      if (safeSearch) {
        andConditions.push({
          $or: [
            { ticketNumber: { $regex: safeSearch, $options: 'i' } },
            { subject: { $regex: safeSearch, $options: 'i' } },
            { description: { $regex: safeSearch, $options: 'i' } },
          ],
        });
      }
    }

    const filter = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };
    const { page, limit, skip } = parsePagination(req.query, 20);

    const summaryBaseFilter = branchScope
      ? { $and: [andConditions[0], andConditions[1]] }
      : { organizationId: orgId };

    const [tickets, total, statusCounts] = await Promise.all([
      SupportTicket.find(filter)
        .populate('hostelId', 'name code')
        .populate('createdBy', 'name email role')
        .populate('assignedTo', 'name email')
        .sort({ lastMessageAt: -1, createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      SupportTicket.countDocuments(filter),
      SupportTicket.aggregate([
        { $match: summaryBaseFilter },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    const summary = {
      OPEN: 0,
      IN_PROGRESS: 0,
      WAITING_FOR_HOSTEL: 0,
      RESOLVED: 0,
      CLOSED: 0,
    };
    for (const row of statusCounts) {
      if (row?._id && Object.prototype.hasOwnProperty.call(summary, row._id)) {
        summary[row._id] = row.count;
      }
    }

    const sanitized = tickets.map((t) => sanitizeTicketForRole(t, false));
    return res.status(200).json({
      success: true,
      data: sanitized,
      summary,
      pagination: getPaginationMeta(total, page, limit),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Create a new support ticket (with optional private attachments)
// @route   POST /api/support-tickets
// @access  Private (Admin / Warden)
const createTicket = async (req, res) => {
  const uploadedFiles = Array.isArray(req.files) ? req.files : [];
  try {
    const orgId = getCallerOrgId(req);
    if (!orgId) {
      return res.status(403).json({ success: false, message: 'Organization context is required.' });
    }

    const rawCategory = String(req.body?.category || '').toUpperCase().trim();
    const rawPriority = String(req.body?.priority || 'MEDIUM').toUpperCase().trim();
    const subject = sanitizePlainText(req.body?.subject || '', 180);
    const description = sanitizePlainText(req.body?.description || '', 5000);

    if (!subject || subject.length < 3) {
      return res.status(400).json({
        success: false,
        message: 'Subject is required and must be at least 3 characters.',
      });
    }
    if (!description || description.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Description is required and must be at least 10 characters.',
      });
    }
    if (!TICKET_CATEGORIES.includes(rawCategory)) {
      return res.status(400).json({
        success: false,
        message: `Invalid category. Allowed: ${TICKET_CATEGORIES.join(', ')}`,
      });
    }
    const priority = TICKET_PRIORITIES.includes(rawPriority) ? rawPriority : 'MEDIUM';

    // Validate optional hostelId / hostelCode scope
    let hostelId = null;
    let hostelCode = null;
    const requestedHostelId = req.body?.hostelId || req.tenant?.hostelId || null;

    if (requestedHostelId && String(requestedHostelId).trim() !== '' && String(requestedHostelId).toLowerCase() !== 'all') {
      let hostelDoc = null;
      if (mongoose.Types.ObjectId.isValid(requestedHostelId)) {
        hostelDoc = await Hostel.findOne({
          _id: requestedHostelId,
          organizationId: orgId,
          isDeleted: { $ne: true },
        })
          .select('_id code name organizationId')
          .lean();
      } else {
        const cleanCode = String(requestedHostelId).trim();
        hostelDoc = await Hostel.findOne({
          organizationId: orgId,
          $or: [{ code: cleanCode.toUpperCase() }, { code: cleanCode }],
          isDeleted: { $ne: true },
        })
          .select('_id code name organizationId')
          .lean();
      }

      if (!hostelDoc) {
        return res.status(403).json({
          success: false,
          code: 'HOSTEL_ACCESS_DENIED',
          message: 'Selected hostel branch does not belong to your organization.',
        });
      }
      if (req.user?.role !== 'admin' && !assertHostelAccess(req, hostelDoc)) {
        return res.status(403).json({
          success: false,
          code: 'HOSTEL_ACCESS_DENIED',
          message: 'You do not have access to create tickets for this hostel branch.',
        });
      }
      hostelId = hostelDoc._id;
      hostelCode = hostelDoc.code;
    }

    const ticketNumber = await generateTicketNumber();
    const now = new Date();
    const creatorRole = req.user?.role === 'warden' ? 'warden' : 'admin';

    const ticket = new SupportTicket({
      ticketNumber,
      organizationId: orgId,
      hostelId,
      hostelCode,
      createdBy: req.user._id,
      createdByRole: creatorRole,
      category: rawCategory,
      priority,
      status: 'OPEN',
      subject,
      description,
      attachments: [],
      messageCount: 0,
      lastMessageAt: now,
      lastMessageByRole: creatorRole,
      statusHistory: [],
    });

    appendStatusHistory(ticket, {
      fromStatus: null,
      toStatus: 'OPEN',
      reason: 'Ticket created',
      actorId: req.user._id,
      actorName: req.user.name || 'Hostel Staff',
      actorRole: creatorRole,
      isInternal: false,
      changedAt: now,
    });

    // Save ticket first to bind attachment ownerId cleanly
    await ticket.save();

    if (uploadedFiles.length > 0) {
      try {
        const storedAttachments = await storeSupportAttachments({
          files: uploadedFiles,
          organizationId: orgId,
          hostelId,
          ownerId: ticket._id,
          ownerModel: 'SupportTicket',
          ticketId: ticket._id,
          userId: req.user._id,
        });
        ticket.attachments = storedAttachments;
        await ticket.save();
      } catch (uploadErr) {
        // Roll back orphaned ticket if mandatory attachment validation failed
        await SupportTicket.deleteOne({ _id: ticket._id }).catch(() => {});
        return res.status(uploadErr.statusCode || 400).json({
          success: false,
          message: uploadErr.message || 'Attachment validation failed.',
        });
      }
    }

    let orgName = req.tenant?.organizationName || '';
    if (!orgName || orgName === 'Standalone') {
      const orgDoc = await Organization.findById(orgId).select('name').lean().catch(() => null);
      if (orgDoc?.name) orgName = orgDoc.name;
    }

    await dispatchSupportEventNotifications({
      req,
      eventType: 'CREATED',
      ticket,
      actorUser: req.user,
      targetSuperAdmins: true,
      organizationName: orgName,
      auditAction: 'SUPPORT_TICKET_CREATED',
      auditDescription: `Created support ticket ${ticket.ticketNumber} (${ticket.category}, ${ticket.priority}): ${ticket.subject}`,
      newValue: {
        ticketNumber: ticket.ticketNumber,
        category: ticket.category,
        priority: ticket.priority,
        status: ticket.status,
      },
    });

    return res.status(201).json({
      success: true,
      message: `Support ticket ${ticket.ticketNumber} created successfully.`,
      data: sanitizeTicketForRole(ticket, false),
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  } finally {
    cleanupTempFiles(uploadedFiles);
  }
};

// @desc    Get ticket detail + initial non-internal messages (tenant or super_admin)
// @route   GET /api/support-tickets/:id
// @access  Private (Admin / Warden / Super Admin)
const getTicketById = async (req, res) => {
  try {
    const ticketId = getTicketIdParam(req);
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ success: false, message: 'Invalid ticket ID format.' });
    }

    const ticket = await SupportTicket.findById(ticketId)
      .populate('organizationId', 'name slug contactEmail')
      .populate('hostelId', 'name code')
      .populate('createdBy', 'name email role')
      .populate('assignedTo', 'name email')
      .lean();

    if (!ticket) {
      return res.status(404).json({ success: false, message: 'Support ticket not found.' });
    }

    const access = checkTenantTicketAccess(req, ticket);
    if (!access.allowed) {
      return res.status(access.status).json({
        success: false,
        code: access.code,
        message: access.message,
      });
    }

    const msgFilter = access.isSuperAdmin
      ? { ticketId: ticket._id }
      : { ticketId: ticket._id, isInternal: false };

    const msgLimit = Math.min(Math.max(parseInt(req.query?.messageLimit, 10) || 50, 1), 100);
    const rawMessages = await SupportTicketMessage.find(msgFilter)
      .sort({ createdAt: 1, _id: 1 })
      .limit(msgLimit)
      .lean();

    const sanitizedMessages = (Array.isArray(rawMessages) ? rawMessages : [])
      .map((m) => sanitizeMessageForRole(m, access.isSuperAdmin, ticket._id))
      .filter(Boolean);

    const sanitizedTicket = sanitizeTicketForRole(ticket, access.isSuperAdmin);
    return res.status(200).json({
      success: true,
      data: {
        ...sanitizedTicket,
        messages: sanitizedMessages,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get paginated conversation messages for a ticket
// @route   GET /api/support-tickets/:id/messages
// @access  Private (Admin / Warden / Super Admin)
const getTicketMessages = async (req, res) => {
  try {
    const ticketId = getTicketIdParam(req);
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ success: false, message: 'Invalid ticket ID format.' });
    }

    const ticket = await SupportTicket.findById(ticketId)
      .select('_id organizationId hostelId hostelCode createdBy')
      .lean();
    if (!ticket) {
      return res.status(404).json({ success: false, message: 'Support ticket not found.' });
    }

    const access = checkTenantTicketAccess(req, ticket);
    if (!access.allowed) {
      return res.status(access.status).json({
        success: false,
        code: access.code,
        message: access.message,
      });
    }

    const msgFilter = access.isSuperAdmin
      ? { ticketId: ticket._id }
      : { ticketId: ticket._id, isInternal: false };

    const { page, limit, skip } = parsePagination(req.query, 30);
    const [rawMessages, total] = await Promise.all([
      SupportTicketMessage.find(msgFilter)
        .sort({ createdAt: 1, _id: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      SupportTicketMessage.countDocuments(msgFilter),
    ]);

    const messages = rawMessages
      .map((m) => sanitizeMessageForRole(m, access.isSuperAdmin, ticket._id))
      .filter(Boolean);

    return res.status(200).json({
      success: true,
      data: messages,
      pagination: getPaginationMeta(total, page, limit),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Add a tenant reply message to a ticket (isInternal strictly forced false)
// @route   POST /api/support-tickets/:id/messages
// @access  Private (Admin / Warden)
const addTicketMessage = async (req, res) => {
  const uploadedFiles = Array.isArray(req.files) ? req.files : [];
  try {
    const ticketId = getTicketIdParam(req);
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ success: false, message: 'Invalid ticket ID format.' });
    }

    const ticket = await SupportTicket.findById(ticketId);
    if (!ticket) {
      return res.status(404).json({ success: false, message: 'Support ticket not found.' });
    }

    const access = checkTenantTicketAccess(req, ticket);
    if (!access.allowed) {
      return res.status(access.status).json({
        success: false,
        code: access.code,
        message: access.message,
      });
    }

    if (ticket.status === 'CLOSED') {
      return res.status(400).json({
        success: false,
        code: 'TICKET_CLOSED',
        message: 'Closed tickets cannot receive new replies. Please create a new support ticket.',
      });
    }

    const bodyText = sanitizePlainText(req.body?.body ?? req.body?.message ?? '', 5000);
    if (!bodyText && uploadedFiles.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Reply message text or at least one attachment is required.',
      });
    }

    const senderRole = access.isSuperAdmin
      ? 'super_admin'
      : req.user?.role === 'warden'
      ? 'warden'
      : 'admin';

    // Non-super_admin users can NEVER create internal notes
    const isInternal = access.isSuperAdmin ? Boolean(req.body?.isInternal === true || req.body?.isInternal === 'true') : false;

    const msg = new SupportTicketMessage({
      ticketId: ticket._id,
      organizationId: ticket.organizationId,
      senderId: req.user._id,
      senderName: req.user.name || (senderRole === 'super_admin' ? 'Hosteliq Support' : 'Hostel Staff'),
      senderRole,
      body: bodyText || '[Attachment]',
      isInternal,
      attachments: [],
    });

    await msg.save();

    if (uploadedFiles.length > 0) {
      try {
        const storedAttachments = await storeSupportAttachments({
          files: uploadedFiles,
          organizationId: ticket.organizationId,
          hostelId: ticket.hostelId || null,
          ownerId: msg._id,
          ownerModel: 'SupportTicketMessage',
          ticketId: ticket._id,
          userId: req.user._id,
        });
        msg.attachments = storedAttachments;
        await msg.save();
      } catch (uploadErr) {
        await SupportTicketMessage.deleteOne({ _id: msg._id }).catch(() => {});
        return res.status(uploadErr.statusCode || 400).json({
          success: false,
          message: uploadErr.message || 'Attachment validation failed.',
        });
      }
    }

    const now = new Date();
    const updateOps = {
      $inc: { messageCount: 1 },
      $set: {
        lastMessageAt: now,
        lastMessageByRole: senderRole,
      },
    };

    // If tenant replies while waiting for hostel, automatically move back to IN_PROGRESS/OPEN
    let autoTransitionedFrom = null;
    let autoTransitionedTo = null;
    if (!access.isSuperAdmin && ticket.status === 'WAITING_FOR_HOSTEL') {
      autoTransitionedFrom = ticket.status;
      autoTransitionedTo = ticket.assignedTo ? 'IN_PROGRESS' : 'OPEN';
      ticket.status = autoTransitionedTo;
      appendStatusHistory(ticket, {
        fromStatus: autoTransitionedFrom,
        toStatus: autoTransitionedTo,
        reason: 'Hostel replied to ticket',
        actorId: req.user._id,
        actorName: req.user.name || 'Hostel Staff',
        actorRole: senderRole,
        isInternal: false,
        changedAt: now,
      });
      ticket.messageCount = Number(ticket.messageCount || 0) + 1;
      ticket.lastMessageAt = now;
      ticket.lastMessageByRole = senderRole;
      await ticket.save();
    } else if (!isInternal) {
      await SupportTicket.updateOne({ _id: ticket._id }, updateOps);
      ticket.messageCount = Number(ticket.messageCount || 0) + 1;
      ticket.lastMessageAt = now;
      ticket.lastMessageByRole = senderRole;
    }

    await dispatchSupportEventNotifications({
      req,
      eventType: 'REPLY',
      ticket,
      message: msg,
      actorUser: req.user,
      targetSuperAdmins: !access.isSuperAdmin,
      targetTenantUserIds: access.isSuperAdmin && !isInternal ? [ticket.createdBy] : [],
      auditAction: isInternal ? 'SUPPORT_TICKET_INTERNAL_NOTE_ADDED' : 'SUPPORT_TICKET_REPLIED',
      auditDescription: isInternal
        ? `Added internal note on ${ticket.ticketNumber}`
        : `Posted reply on ${ticket.ticketNumber}`,
    });

    if (autoTransitionedTo) {
      await dispatchSupportEventNotifications({
        req,
        eventType: 'STATUS_CHANGED',
        ticket,
        actorUser: req.user,
        fromStatus: autoTransitionedFrom,
        toStatus: autoTransitionedTo,
        reason: 'Hostel replied to waiting ticket',
        targetSuperAdmins: true,
        auditAction: 'SUPPORT_TICKET_STATUS_CHANGED',
        auditDescription: `Auto-transitioned ${ticket.ticketNumber} from ${autoTransitionedFrom} to ${autoTransitionedTo} on hostel reply`,
        oldValue: { status: autoTransitionedFrom },
        newValue: { status: autoTransitionedTo },
      });
    }

    return res.status(201).json({
      success: true,
      message: isInternal ? 'Internal note added.' : 'Reply posted successfully.',
      data: sanitizeMessageForRole(msg, access.isSuperAdmin, ticket._id),
      ticketStatus: ticket.status,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  } finally {
    cleanupTempFiles(uploadedFiles);
  }
};

// @desc    Tenant reopens an eligible RESOLVED ticket (within 14 days, max 2 reopens, reason required)
// @route   POST /api/support-tickets/:id/reopen
// @access  Private (Admin / Warden)
const reopenTicket = async (req, res) => {
  try {
    const ticketId = getTicketIdParam(req);
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ success: false, message: 'Invalid ticket ID format.' });
    }

    const ticket = await SupportTicket.findById(ticketId);
    if (!ticket) {
      return res.status(404).json({ success: false, message: 'Support ticket not found.' });
    }

    const access = checkTenantTicketAccess(req, ticket);
    if (!access.allowed) {
      return res.status(access.status).json({
        success: false,
        code: access.code,
        message: access.message,
      });
    }

    const eligibility = canTenantReopen(ticket);
    if (!eligibility.allowed) {
      return res.status(400).json({
        success: false,
        code: 'REOPEN_NOT_ALLOWED',
        message: eligibility.reason,
      });
    }

    const reason = sanitizePlainText(req.body?.reason || '', 1000);
    if (!reason || reason.length < 5) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a reason (at least 5 characters) to reopen this ticket.',
      });
    }

    const now = new Date();
    const prevStatus = ticket.status;
    const actorRole = req.user?.role === 'warden' ? 'warden' : 'admin';

    ticket.status = 'OPEN';
    ticket.reopenCount = Number(ticket.reopenCount || 0) + 1;
    ticket.lastReopenedAt = now;
    ticket.lastMessageAt = now;
    ticket.lastMessageByRole = actorRole;
    ticket.messageCount = Number(ticket.messageCount || 0) + 1;

    appendStatusHistory(ticket, {
      fromStatus: prevStatus,
      toStatus: 'OPEN',
      reason: `Reopened by hostel: ${reason}`,
      actorId: req.user._id,
      actorName: req.user.name || 'Hostel Staff',
      actorRole,
      isInternal: false,
      changedAt: now,
    });

    await ticket.save();

    await SupportTicketMessage.create({
      ticketId: ticket._id,
      organizationId: ticket.organizationId,
      senderId: req.user._id,
      senderName: req.user.name || 'Hostel Staff',
      senderRole: actorRole,
      body: `[Ticket Reopened] ${reason}`,
      isInternal: false,
      attachments: [],
    });

    await dispatchSupportEventNotifications({
      req,
      eventType: 'STATUS_CHANGED',
      ticket,
      actorUser: req.user,
      fromStatus: prevStatus,
      toStatus: 'OPEN',
      reason: `Reopened by hostel: ${reason}`,
      targetSuperAdmins: true,
      auditAction: 'SUPPORT_TICKET_REOPENED',
      auditDescription: `Reopened support ticket ${ticket.ticketNumber} (${ticket.reopenCount}/2): ${reason}`,
      oldValue: { status: prevStatus },
      newValue: { status: 'OPEN', reopenCount: ticket.reopenCount },
    });

    return res.status(200).json({
      success: true,
      message: `Ticket ${ticket.ticketNumber} reopened successfully.`,
      data: sanitizeTicketForRole(ticket, false),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Generate short-lived (300s) signed download URL for a ticket attachment
// @route   GET /api/support-tickets/:id/attachments/:mediaId
// @access  Private (Admin / Warden / Super Admin)
const getAttachmentUrl = async (req, res) => {
  try {
    const ticketId = getTicketIdParam(req);
    const mediaParam = getMediaIdParam(req);

    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ success: false, message: 'Invalid ticket ID format.' });
    }

    const ticket = await SupportTicket.findById(ticketId)
      .select('_id organizationId hostelId hostelCode createdBy attachments')
      .lean();

    if (!ticket) {
      return res.status(404).json({ success: false, message: 'Support ticket not found.' });
    }

    // Strict tenant boundary check MUST run before attachment metadata lookup
    const access = checkTenantTicketAccess(req, ticket);
    if (!access.allowed) {
      return res.status(access.status).json({
        success: false,
        code: access.code,
        message: access.message,
      });
    }

    const resolved = await resolveAttachmentForTicket({
      ticket,
      mediaParam,
      isSuperAdmin: access.isSuperAdmin,
    });

    if (resolved.error) {
      return res.status(resolved.error.status).json({
        success: false,
        code: resolved.error.code,
        message: resolved.error.message,
      });
    }

    const signedUrl = buildSignedSupportAttachmentUrl(resolved.filePath, SIGNED_URL_TTL_SECONDS);
    if (!signedUrl) {
      return res.status(404).json({
        success: false,
        message: 'Attachment storage path is unavailable.',
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        url: signedUrl,
        expiresIn: SIGNED_URL_TTL_SECONDS,
        fileId: resolved.fileId,
        fileName: resolved.fileName,
        mimeType: resolved.mimeType,
        size: resolved.size,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// Super Admin Platform Support Handlers
// Mounted on /api/super-admin/support-tickets
// ==========================================

// @desc    List all support tickets globally across organizations
// @route   GET /api/super-admin/support-tickets
// @access  Private (Super Admin)
const listAllTicketsSuperAdmin = async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== 'ALL') {
      const status = String(req.query.status).toUpperCase();
      if (TICKET_STATUSES.includes(status)) filter.status = status;
    }
    if (req.query.priority && req.query.priority !== 'ALL') {
      const priority = String(req.query.priority).toUpperCase();
      if (TICKET_PRIORITIES.includes(priority)) filter.priority = priority;
    }
    if (req.query.category && req.query.category !== 'ALL') {
      const category = String(req.query.category).toUpperCase();
      if (TICKET_CATEGORIES.includes(category)) filter.category = category;
    }
    if (req.query.organizationId && mongoose.Types.ObjectId.isValid(req.query.organizationId)) {
      filter.organizationId = new mongoose.Types.ObjectId(req.query.organizationId);
    }
    if (req.query.assignedTo === 'unassigned') {
      filter.assignedTo = null;
    } else if (req.query.assignedTo && mongoose.Types.ObjectId.isValid(req.query.assignedTo)) {
      filter.assignedTo = new mongoose.Types.ObjectId(req.query.assignedTo);
    }
    if (req.query.search && String(req.query.search).trim()) {
      const safeSearch = escapeRegex(req.query.search);
      if (safeSearch) {
        filter.$or = [
          { ticketNumber: { $regex: safeSearch, $options: 'i' } },
          { subject: { $regex: safeSearch, $options: 'i' } },
          { description: { $regex: safeSearch, $options: 'i' } },
        ];
      }
    }

    const { page, limit, skip } = parsePagination(req.query, 25);

    const [tickets, total, statusCounts, urgentOpenCount] = await Promise.all([
      SupportTicket.find(filter)
        .populate('organizationId', 'name slug contactEmail')
        .populate('hostelId', 'name code')
        .populate('createdBy', 'name email role')
        .populate('assignedTo', 'name email')
        .sort({ lastMessageAt: -1, createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      SupportTicket.countDocuments(filter),
      SupportTicket.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      SupportTicket.countDocuments({
        priority: 'URGENT',
        status: { $in: ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_HOSTEL'] },
      }),
    ]);

    const summary = {
      OPEN: 0,
      IN_PROGRESS: 0,
      WAITING_FOR_HOSTEL: 0,
      RESOLVED: 0,
      CLOSED: 0,
      URGENT_ACTIVE: urgentOpenCount,
    };
    for (const row of statusCounts) {
      if (row?._id && Object.prototype.hasOwnProperty.call(summary, row._id)) {
        summary[row._id] = row.count;
      }
    }

    return res.status(200).json({
      success: true,
      data: tickets.map((t) => sanitizeTicketForRole(t, true)),
      summary,
      pagination: getPaginationMeta(total, page, limit),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get full ticket detail including internal notes (Super Admin)
// @route   GET /api/super-admin/support-tickets/:id
// @access  Private (Super Admin)
const getTicketDetailSuperAdmin = async (req, res) => {
  return getTicketById(req, res);
};

// @desc    Get paginated ticket messages including internal notes (Super Admin)
// @route   GET /api/super-admin/support-tickets/:id/messages
// @access  Private (Super Admin)
const getTicketMessagesSuperAdmin = async (req, res) => {
  return getTicketMessages(req, res);
};

// @desc    Update ticket status, priority, assignee, or resolution (Super Admin)
// @route   PATCH /api/super-admin/support-tickets/:id
// @access  Private (Super Admin)
const updateTicketSuperAdmin = async (req, res) => {
  try {
    const ticketId = getTicketIdParam(req);
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res.status(400).json({ success: false, message: 'Invalid ticket ID format.' });
    }

    const ticket = await SupportTicket.findById(ticketId);
    if (!ticket) {
      return res.status(404).json({ success: false, message: 'Support ticket not found.' });
    }

    const prevStatus = ticket.status;
    const prevPriority = ticket.priority;
    const prevAssignee = ticket.assignedTo ? String(ticket.assignedTo) : null;
    const reason = sanitizePlainText(req.body?.reason || req.body?.comment || '', 1000);
    const now = new Date();

    let statusChanged = false;
    let priorityChanged = false;
    let assigneeChanged = false;

    if (req.body?.status !== undefined && req.body.status !== null && String(req.body.status).trim() !== '') {
      const nextStatus = String(req.body.status).toUpperCase().trim();
      if (!TICKET_STATUSES.includes(nextStatus)) {
        return res.status(400).json({ success: false, message: `Invalid status '${nextStatus}'.` });
      }
      if (nextStatus !== prevStatus) {
        if (!canTransitionStatus(prevStatus, nextStatus)) {
          return res.status(400).json({
            success: false,
            code: 'INVALID_STATUS_TRANSITION',
            message: `Cannot transition ticket from '${prevStatus}' to '${nextStatus}'. Allowed: ${(ALLOWED_TRANSITIONS[prevStatus] || []).join(', ') || 'none'}.`,
          });
        }
        ticket.status = nextStatus;
        statusChanged = true;

        if (nextStatus === 'RESOLVED') {
          ticket.resolution = {
            ...(ticket.resolution?.toObject ? ticket.resolution.toObject() : ticket.resolution || {}),
            summary: sanitizePlainText(req.body?.resolutionSummary || reason || ticket.resolution?.summary || '', 2000),
            resolvedBy: req.user._id,
            resolvedAt: now,
          };
        } else if (nextStatus === 'CLOSED') {
          ticket.resolution = {
            ...(ticket.resolution?.toObject ? ticket.resolution.toObject() : ticket.resolution || {}),
            summary: sanitizePlainText(req.body?.resolutionSummary || ticket.resolution?.summary || '', 2000),
            closedBy: req.user._id,
            closedAt: now,
          };
        }

        appendStatusHistory(ticket, {
          fromStatus: prevStatus,
          toStatus: nextStatus,
          reason: reason || (nextStatus === 'RESOLVED' ? ticket.resolution?.summary || '' : ''),
          actorId: req.user._id,
          actorName: req.user.name || 'Super Admin',
          actorRole: 'super_admin',
          isInternal: false,
          changedAt: now,
        });
      }
    }

    if (req.body?.priority !== undefined && String(req.body.priority).trim() !== '') {
      const nextPriority = String(req.body.priority).toUpperCase().trim();
      if (!TICKET_PRIORITIES.includes(nextPriority)) {
        return res.status(400).json({ success: false, message: `Invalid priority '${nextPriority}'.` });
      }
      if (nextPriority !== prevPriority) {
        ticket.priority = nextPriority;
        priorityChanged = true;
      }
    }

    if (req.body?.assignedTo !== undefined) {
      if (!req.body.assignedTo) {
        ticket.assignedTo = null;
        assigneeChanged = prevAssignee !== null;
      } else {
        if (!mongoose.Types.ObjectId.isValid(req.body.assignedTo)) {
          return res.status(400).json({ success: false, message: 'Invalid assignedTo user ID.' });
        }
        const assignee = await User.findById(req.body.assignedTo)
          .select('_id role isSuperAdmin isActive')
          .lean();
        if (!assignee || !assignee.isActive || (!assignee.isSuperAdmin && assignee.role !== 'super_admin')) {
          return res.status(400).json({
            success: false,
            message: 'Assigned user must be an active Super Admin.',
          });
        }
        ticket.assignedTo = assignee._id;
        assigneeChanged = prevAssignee !== String(assignee._id);
      }
    }

    if (!statusChanged && !priorityChanged && !assigneeChanged && req.body?.resolutionSummary === undefined) {
      return res.status(400).json({ success: false, message: 'No valid ticket updates provided.' });
    }

    if (!statusChanged && req.body?.resolutionSummary !== undefined) {
      ticket.resolution = {
        ...(ticket.resolution?.toObject ? ticket.resolution.toObject() : ticket.resolution || {}),
        summary: sanitizePlainText(req.body.resolutionSummary, 2000),
      };
    }

    await ticket.save();

    if (statusChanged) {
      await dispatchSupportEventNotifications({
        req,
        eventType: 'STATUS_CHANGED',
        ticket,
        actorUser: req.user,
        fromStatus: prevStatus,
        toStatus: ticket.status,
        reason: reason || (ticket.status === 'RESOLVED' ? ticket.resolution?.summary || '' : ''),
        targetTenantUserIds: [ticket.createdBy],
        auditAction: 'SUPPORT_TICKET_STATUS_CHANGED',
        auditDescription: `Support ticket ${ticket.ticketNumber} moved ${prevStatus} -> ${ticket.status}`,
        oldValue: { status: prevStatus, priority: prevPriority, assignedTo: prevAssignee },
        newValue: {
          status: ticket.status,
          priority: ticket.priority,
          assignedTo: ticket.assignedTo ? String(ticket.assignedTo) : null,
        },
      });
    } else if (priorityChanged || assigneeChanged) {
      await dispatchSupportEventNotifications({
        req,
        eventType: 'STATUS_CHANGED',
        ticket,
        actorUser: req.user,
        fromStatus: prevStatus,
        toStatus: ticket.status,
        reason: priorityChanged ? `Priority updated to ${ticket.priority}` : 'Ticket assignment updated',
        targetTenantUserIds: [],
        auditAction: assigneeChanged ? 'SUPPORT_TICKET_ASSIGNED' : 'SUPPORT_TICKET_UPDATED',
        auditDescription: `Support ticket ${ticket.ticketNumber} updated`,
        oldValue: { priority: prevPriority, assignedTo: prevAssignee },
        newValue: {
          priority: ticket.priority,
          assignedTo: ticket.assignedTo ? String(ticket.assignedTo) : null,
        },
      });
    }

    const refreshed = await SupportTicket.findById(ticket._id)
      .populate('organizationId', 'name slug contactEmail')
      .populate('hostelId', 'name code')
      .populate('createdBy', 'name email role')
      .populate('assignedTo', 'name email')
      .lean();

    return res.status(200).json({
      success: true,
      message: `Ticket ${ticket.ticketNumber} updated successfully.`,
      data: sanitizeTicketForRole(refreshed, true),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Super Admin replies to a ticket or posts an internal note
// @route   POST /api/super-admin/support-tickets/:id/messages
// @access  Private (Super Admin)
const replyTicketSuperAdmin = async (req, res) => {
  return addTicketMessage(req, res);
};

// @desc    Super Admin gets short-lived signed download URL for any ticket attachment
// @route   GET /api/super-admin/support-tickets/:id/attachments/:mediaId
// @access  Private (Super Admin)
const getTicketAttachmentSuperAdmin = async (req, res) => {
  return getAttachmentUrl(req, res);
};

module.exports = {
  // Tenant handlers (+ unit test aliases)
  listTickets,
  createTicket,
  getTicketById,
  getTicket: getTicketById,
  getTicketMessages,
  addTicketMessage,
  replyToTicket: addTicketMessage,
  createMessage: addTicketMessage,
  reopenTicket,
  getAttachmentUrl,
  getTicketAttachmentSignedUrl: getAttachmentUrl,
  getAttachmentSignedUrl: getAttachmentUrl,
  // Super Admin handlers
  listAllTicketsSuperAdmin,
  getTicketDetailSuperAdmin,
  getTicketMessagesSuperAdmin,
  updateTicketSuperAdmin,
  replyTicketSuperAdmin,
  getTicketAttachmentSuperAdmin,
};
