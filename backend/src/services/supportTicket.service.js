/**
 * Support Ticket Domain Service
 *
 * - Enforces canonical enums and ALLOWED_TRANSITIONS state machine.
 * - Enforces tenant reopen policy (RESOLVED within 14 days, max 2 reopens, reason required; CLOSED forbidden).
 * - Sanitizes ticket & message payloads by role (strips isInternal: true notes for non-super_admin).
 * - Generates globally unique atomic ticket numbers (SUP-YYYY-XXXXXX).
 * - Dispatches deduplicated in-app Notifications, Socket.IO room events, Resend emails via BullMQ, and AuditLog entries.
 */

const crypto = require('crypto');
const mongoose = require('mongoose');
const SupportTicket = require('../models/SupportTicket');
const InvoiceSequence = require('../models/InvoiceSequence');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { addEmailJob } = require('../queues/queueManager');
const { logAuditAction } = require('../middleware/audit.middleware');
const { getTrustedFrontendUrl } = require('../utils/email');

const TICKET_CATEGORIES = SupportTicket.TICKET_CATEGORIES;
const TICKET_PRIORITIES = SupportTicket.TICKET_PRIORITIES;
const TICKET_STATUSES = SupportTicket.TICKET_STATUSES;
const MAX_STATUS_HISTORY = SupportTicket.MAX_STATUS_HISTORY_ENTRIES || 50;

const REOPEN_WINDOW_DAYS = 14;
const MAX_TENANT_REOPENS = 2;

// Fixed sentinel ObjectId to generate globally unique sequential SUP-YYYY-XXXXXX numbers via InvoiceSequence
const PLATFORM_SUPPORT_SEQ_ORG_ID = new mongoose.Types.ObjectId('000000000000000000000001');

const ALLOWED_TRANSITIONS = Object.freeze({
  OPEN: Object.freeze(['IN_PROGRESS', 'WAITING_FOR_HOSTEL', 'RESOLVED', 'CLOSED']),
  IN_PROGRESS: Object.freeze(['OPEN', 'WAITING_FOR_HOSTEL', 'RESOLVED', 'CLOSED']),
  WAITING_FOR_HOSTEL: Object.freeze(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']),
  RESOLVED: Object.freeze(['OPEN', 'IN_PROGRESS', 'CLOSED']),
  CLOSED: Object.freeze([]),
});

function canTransitionStatus(fromStatus, toStatus) {
  if (!fromStatus || !toStatus) return false;
  const allowed = ALLOWED_TRANSITIONS[String(fromStatus).toUpperCase()];
  if (!allowed) return false;
  return allowed.includes(String(toStatus).toUpperCase());
}

function canTenantReopen(ticket, now = new Date()) {
  if (!ticket) {
    return { allowed: false, reason: 'Ticket not found.' };
  }
  const status = String(ticket.status || '').toUpperCase();
  if (status === 'CLOSED') {
    return {
      allowed: false,
      reason: 'Closed tickets cannot be reopened. Please create a new support ticket.',
    };
  }
  if (status !== 'RESOLVED') {
    return {
      allowed: false,
      reason: 'Only resolved tickets can be reopened.',
    };
  }
  const reopenCount = Number(ticket.reopenCount || 0);
  if (reopenCount >= MAX_TENANT_REOPENS) {
    return {
      allowed: false,
      reason: `Maximum reopen limit (${MAX_TENANT_REOPENS}) reached. Please open a new ticket.`,
    };
  }
  const resolvedAtRaw = ticket.resolution?.resolvedAt || ticket.updatedAt;
  if (!resolvedAtRaw) {
    return {
      allowed: false,
      reason: 'Resolution timestamp is unavailable; please open a new ticket.',
    };
  }
  const resolvedMs = new Date(resolvedAtRaw).getTime();
  if (Number.isNaN(resolvedMs)) {
    return { allowed: false, reason: 'Resolution timestamp is invalid.' };
  }
  const maxAgeMs = REOPEN_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  if (now.getTime() - resolvedMs > maxAgeMs) {
    return {
      allowed: false,
      reason: `Reopen window (${REOPEN_WINDOW_DAYS} days) has expired. Please open a new ticket.`,
    };
  }
  return { allowed: true };
}

function sanitizePlainText(input, maxLen = 2000) {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeAttachmentList(attachments = [], ticketId, isSuperAdmin = false) {
  if (!Array.isArray(attachments)) return [];
  return attachments.map((att) => {
    const id = att.mediaId ? String(att.mediaId) : String(att.fileId || '');
    const basePath = isSuperAdmin
      ? `/api/super-admin/support-tickets/${String(ticketId)}/attachments/${id}`
      : `/api/support-tickets/${String(ticketId)}/attachments/${id}`;
    return {
      mediaId: att.mediaId ? String(att.mediaId) : null,
      fileId: att.fileId,
      fileName: att.originalName || att.fileName || 'attachment',
      originalName: att.originalName || att.fileName || 'attachment',
      mimeType: att.mimeType || 'application/octet-stream',
      size: Number(att.size || 0),
      uploadedAt: att.uploadedAt || null,
      isPrivate: true,
      downloadEndpoint: basePath,
    };
  });
}

function sanitizeMessageForRole(message, isSuperAdmin = false, ticketId = null) {
  if (!message) return null;
  const plain = typeof message.toObject === 'function' ? message.toObject() : { ...message };
  if (!isSuperAdmin && plain.isInternal === true) {
    return null;
  }
  const effectiveTicketId = ticketId || plain.ticketId;
  return {
    _id: plain._id,
    ticketId: plain.ticketId,
    organizationId: plain.organizationId,
    senderId: plain.senderId,
    senderName: plain.senderName || (plain.senderRole === 'super_admin' ? 'Hosteliq Support' : 'Hostel Staff'),
    senderRole: plain.senderRole,
    body: plain.body,
    isInternal: isSuperAdmin ? Boolean(plain.isInternal) : false,
    attachments: sanitizeAttachmentList(plain.attachments, effectiveTicketId, isSuperAdmin),
    editedAt: plain.editedAt || null,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
}

function sanitizeTicketForRole(ticket, isSuperAdmin = false) {
  if (!ticket) return null;
  const plain = typeof ticket.toObject === 'function' ? ticket.toObject() : { ...ticket };
  delete plain.messages;

  const filteredHistory = Array.isArray(plain.statusHistory)
    ? plain.statusHistory
        .filter((entry) => isSuperAdmin || !entry?.isInternal)
        .map((entry) => ({
          fromStatus: entry.fromStatus || null,
          toStatus: entry.toStatus,
          reason: entry.reason || '',
          actorName: entry.actorName || '',
          actorRole: entry.actorRole || '',
          changedAt: entry.changedAt || null,
          ...(isSuperAdmin ? { isInternal: Boolean(entry.isInternal) } : {}),
        }))
    : [];

  return {
    ...plain,
    attachments: sanitizeAttachmentList(plain.attachments, plain._id, isSuperAdmin),
    statusHistory: filteredHistory,
  };
}

function appendStatusHistory(ticket, entry) {
  if (!Array.isArray(ticket.statusHistory)) {
    ticket.statusHistory = [];
  }
  ticket.statusHistory.push({
    fromStatus: entry.fromStatus || null,
    toStatus: entry.toStatus,
    reason: sanitizePlainText(entry.reason || '', 1000),
    actorId: entry.actorId || null,
    actorName: sanitizePlainText(entry.actorName || '', 120),
    actorRole: entry.actorRole || '',
    isInternal: Boolean(entry.isInternal),
    changedAt: entry.changedAt || new Date(),
  });
  if (ticket.statusHistory.length > MAX_STATUS_HISTORY) {
    ticket.statusHistory = ticket.statusHistory.slice(-MAX_STATUS_HISTORY);
  }
}

async function generateTicketNumber() {
  const year = new Date().getUTCFullYear();
  try {
    return await InvoiceSequence.getNextInvoiceNumber(PLATFORM_SUPPORT_SEQ_ORG_ID, 'SUP', year);
  } catch (err) {
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `SUP-${year}-${suffix}`;
  }
}

async function getActiveSuperAdmins() {
  return User.find({
    $or: [{ role: 'super_admin' }, { isSuperAdmin: true }],
    isActive: true,
  })
    .select('_id name email role isSuperAdmin')
    .lean();
}

function buildTicketActionUrl(ticketId, isSuperAdminRecipient) {
  const base = isSuperAdminRecipient ? '/super-admin/support' : '/admin/support';
  return `${base}?ticket=${String(ticketId)}`;
}

/**
 * Dispatches deduplicated in-app Notifications, Socket.IO events, and queued Resend emails.
 * Never throws so callers do not fail ticket writes due to transient messaging faults.
 */
async function dispatchSupportEventNotifications({
  req = null,
  eventType, // 'CREATED' | 'REPLY' | 'STATUS_CHANGED'
  ticket,
  message = null,
  actorUser,
  fromStatus = null,
  toStatus = null,
  reason = '',
  targetSuperAdmins = false,
  targetTenantUserIds = [],
  organizationName = '',
  auditAction = null,
  auditDescription = null,
  oldValue = null,
  newValue = null,
}) {
  try {
    if (auditAction) {
      await logAuditAction({
        req: req || { user: actorUser, headers: {} },
        action: auditAction,
        entityType: 'SupportTicket',
        entityId: String(ticket._id),
        description: auditDescription || `${auditAction} on ${ticket.ticketNumber}`,
        oldValue,
        newValue,
        actor: actorUser,
      });
    }

    // Internal notes never emit tenant notifications or emails
    const isInternalNote = Boolean(message?.isInternal);
    const recipientMap = new Map();

    if (targetSuperAdmins) {
      const admins = await getActiveSuperAdmins();
      for (const sa of admins) {
        if (!sa?._id) continue;
        const idStr = String(sa._id);
        if (actorUser?._id && idStr === String(actorUser._id)) continue;
        recipientMap.set(idStr, {
          userId: sa._id,
          email: sa.email || null,
          name: sa.name || 'Super Admin',
          isSuperAdmin: true,
        });
      }
    }

    if (!isInternalNote && Array.isArray(targetTenantUserIds) && targetTenantUserIds.length > 0) {
      const cleanIds = [...new Set(targetTenantUserIds.map((id) => String(id)).filter((id) => mongoose.Types.ObjectId.isValid(id)))];
      const filteredIds = cleanIds.filter((id) => !actorUser?._id || id !== String(actorUser._id));
      if (filteredIds.length > 0) {
        const tenantUsers = await User.find({ _id: { $in: filteredIds }, isActive: true })
          .select('_id name email role isSuperAdmin')
          .lean();
        for (const tu of tenantUsers) {
          const idStr = String(tu._id);
          if (!recipientMap.has(idStr)) {
            recipientMap.set(idStr, {
              userId: tu._id,
              email: tu.email || null,
              name: tu.name || 'Hostel Admin',
              isSuperAdmin: Boolean(tu.isSuperAdmin || tu.role === 'super_admin'),
            });
          }
        }
      }
    }

    const recipients = Array.from(recipientMap.values());
    const frontendUrl = getTrustedFrontendUrl(req);
    const statusLabel = (st) => String(st || '').replace(/_/g, ' ');

    let title = '';
    let notifBody = '';
    let notifType = 'info';

    if (eventType === 'CREATED') {
      title = `New Support Ticket ${ticket.ticketNumber}`;
      notifBody = `[${ticket.priority}] ${ticket.subject}${organizationName ? ` — ${organizationName}` : ''}`;
      notifType = ticket.priority === 'URGENT' ? 'warning' : 'info';
    } else if (eventType === 'REPLY') {
      title = `New Reply on ${ticket.ticketNumber}`;
      const preview = sanitizePlainText(message?.body || '', 160);
      notifBody = `${actorUser?.name || 'Support'}: ${preview}`;
      notifType = 'info';
    } else if (eventType === 'STATUS_CHANGED') {
      title = `Ticket ${ticket.ticketNumber}: ${statusLabel(toStatus || ticket.status)}`;
      notifBody = reason
        ? `${ticket.subject} — ${sanitizePlainText(reason, 200)}`
        : `Status changed from ${statusLabel(fromStatus)} to ${statusLabel(toStatus || ticket.status)}.`;
      notifType = (toStatus || ticket.status) === 'RESOLVED' ? 'success' : 'info';
    }

    if (recipients.length > 0) {
      await Notification.insertMany(
        recipients.map((r) => ({
          organizationId: ticket.organizationId || null,
          hostelId: ticket.hostelId || null,
          userId: r.userId,
          hostel: ticket.hostelCode || 'ALL',
          title,
          message: notifBody,
          type: notifType,
          isRead: false,
          entityType: 'SupportTicket',
          entityId: ticket._id,
          actionUrl: buildTicketActionUrl(ticket._id, r.isSuperAdmin),
        })),
        { ordered: false }
      ).catch((err) => {
        console.warn(`[SupportTicket] Notification insert warning: ${err.message}`);
      });

      const emailJobDedupeBucket = Math.floor(Date.now() / 60000);
      for (const r of recipients) {
        if (!r.email) continue;
        const actionUrl = `${frontendUrl}${buildTicketActionUrl(ticket._id, r.isSuperAdmin)}`;

        if (eventType === 'CREATED') {
          await addEmailJob(
            'SUPPORT_TICKET_CREATED',
            {
              to: r.email,
              recipientName: r.name,
              ticketNumber: ticket.ticketNumber,
              subject: ticket.subject,
              category: ticket.category,
              priority: ticket.priority,
              organizationName: organizationName || 'Hostel Organization',
              actionUrl,
              isSuperAdminRecipient: r.isSuperAdmin,
              correlationId: `sup-created-${ticket._id}-${r.userId}`,
            },
            { jobId: `support-created:${ticket._id}:${r.userId}` }
          ).catch(() => {});
        } else if (eventType === 'REPLY' && message) {
          await addEmailJob(
            'SUPPORT_TICKET_REPLY',
            {
              to: r.email,
              recipientName: r.name,
              ticketNumber: ticket.ticketNumber,
              subject: ticket.subject,
              senderName: actorUser?.name || (actorUser?.role === 'super_admin' ? 'Hosteliq Support' : 'Hostel Staff'),
              senderRole: actorUser?.role || 'super_admin',
              messagePreview: sanitizePlainText(message.body, 400),
              actionUrl,
              correlationId: `sup-reply-${message._id}-${r.userId}`,
            },
            { jobId: `support-reply:${message._id}:${r.userId}` }
          ).catch(() => {});
        } else if (eventType === 'STATUS_CHANGED') {
          const histKey = Array.isArray(ticket.statusHistory) ? ticket.statusHistory.length : emailJobDedupeBucket;
          await addEmailJob(
            'SUPPORT_TICKET_STATUS_CHANGED',
            {
              to: r.email,
              recipientName: r.name,
              ticketNumber: ticket.ticketNumber,
              subject: ticket.subject,
              fromStatus: fromStatus || '',
              toStatus: toStatus || ticket.status,
              reason: sanitizePlainText(reason || '', 400),
              actionUrl,
              correlationId: `sup-status-${ticket._id}-${toStatus || ticket.status}-${histKey}-${r.userId}`,
            },
            { jobId: `support-status:${ticket._id}:${toStatus || ticket.status}:${histKey}:${r.userId}` }
          ).catch(() => {});
        }
      }
    }

    // Real-time Socket.IO room notifications
    if (req?.io) {
      const socketPayload = {
        ticketId: String(ticket._id),
        ticketNumber: ticket.ticketNumber,
        status: ticket.status,
        priority: ticket.priority,
        eventType,
        organizationId: String(ticket.organizationId),
      };

      if (targetSuperAdmins || eventType === 'CREATED' || eventType === 'REPLY' || eventType === 'STATUS_CHANGED') {
        req.io.to('super_admin').emit('support-ticket-updated', socketPayload);
      }

      if (!isInternalNote && ticket.organizationId) {
        req.io.to(`org:${String(ticket.organizationId)}`).emit('support-ticket-updated', socketPayload);
      }

      for (const r of recipients) {
        req.io.to(String(r.userId)).emit('notification', {
          title,
          message: notifBody,
          type: notifType,
          entityType: 'SupportTicket',
          entityId: String(ticket._id),
          actionUrl: buildTicketActionUrl(ticket._id, r.isSuperAdmin),
        });
        req.io.to(String(r.userId)).emit('notifications-updated');
      }
    }
  } catch (err) {
    console.warn(`[SupportTicket] Non-fatal dispatch error for ${ticket?.ticketNumber}: ${err.message}`);
  }
}

module.exports = {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  ALLOWED_TRANSITIONS,
  REOPEN_WINDOW_DAYS,
  MAX_TENANT_REOPENS,
  MAX_STATUS_HISTORY,
  canTransitionStatus,
  canTransition: canTransitionStatus,
  canTenantReopen,
  sanitizePlainText,
  sanitizeAttachmentList,
  sanitizeMessageForRole,
  sanitizeTicketForRole,
  appendStatusHistory,
  generateTicketNumber,
  dispatchSupportEventNotifications,
};
