/**
 * Database-Backed Deterministic Student Help Assistant Service ("Hosteliq Assistant")
 *
 * CRITICAL ARCHITECTURE RULES:
 * - ZERO calls to Gemini or any external generative AI API.
 * - Strictly read-only: NEVER initiates payments, modifies fees, approves leave, or edits records.
 * - Strictly tenant- & identity-scoped using backend authenticated req.user + req.organizationId.
 * - Never exposes guardian phone numbers, other students' data, admin records, or raw Mongo documents.
 */

const Student = require('../models/Student');
const Room = require('../models/Room');
const Hostel = require('../models/Hostel');
const Settings = require('../models/Settings');
const Fee = require('../models/Fee');
const FeePayment = require('../models/FeePayment');
const SecurityDeposit = require('../models/SecurityDeposit');
const LaundrySlot = require('../models/LaundrySlot');
const MessRequest = require('../models/MessRequest');
const Complaint = require('../models/Complaint');
const Suggestion = require('../models/Suggestion');
const Notification = require('../models/Notification');
const { resolveApplicablePolicies } = require('./hostelPolicy.service');

const FALLBACK_NOT_FOUND_REPLY =
  "I couldn't find this information in your current hostel records. Please contact your hostel administration.";

const QUICK_ACTIONS = [
  { id: 'MY_FEE_BALANCE', label: 'My Fee Balance' },
  { id: 'MY_PAYMENT_HISTORY', label: 'My Payment History' },
  { id: 'MY_ROOM_DETAILS', label: 'My Room Details' },
  { id: 'HOSTEL_RULES', label: 'Hostel Rules' },
  { id: 'HOSTEL_POLICIES', label: 'Hostel Policies' },
  { id: 'LAUNDRY_TIMINGS', label: 'Laundry Timings' },
  { id: 'MY_LEAVE_REQUESTS', label: 'My Leave Requests' },
  { id: 'MY_COMPLAINTS', label: 'My Complaints' },
  { id: 'HOSTEL_ANNOUNCEMENTS', label: 'Hostel Announcements' },
];

const INTENT_RULES = [
  {
    intent: 'MY_FEE_BALANCE',
    patterns: [
      /\bfee\s*(balance|due|pending|status|summary|remaining|amount|left)?\b/i,
      /\bwhen\s+is\s+my\s+(next\s+)?fee\b/i,
      /\b(overdue|late\s*fee|security\s*deposit|monthly\s*rent|how\s+much\s+(do\s+i\s+)?owe|outstanding)\b/i,
    ],
  },
  {
    intent: 'MY_PAYMENT_HISTORY',
    patterns: [
      /\b(payment\s*(history|record|list|status)|receipt|utr|transaction|last\s+paid|paid\s+history|invoice)\b/i,
    ],
  },
  {
    intent: 'MY_ROOM_DETAILS',
    patterns: [
      /\b(room|bed|allocation|occupancy|where\s+is\s+my\s+room|which\s+room|my\s+branch|hostel\s+address|warden\s+name)\b/i,
    ],
  },
  {
    intent: 'HOSTEL_RULES',
    patterns: [
      /\b(hostel\s*rules|rules\s*(and|&)\s*regulations|curfew|gate\s*closing|visitor\s*rule|code\s+of\s+conduct|discipline)\b/i,
    ],
  },
  {
    intent: 'HOSTEL_POLICIES',
    patterns: [
      /\b(hostel\s*polic|terms\s*(and|&)\s*conditions|refund\s*policy|notice\s*period|agreement|documents)\b/i,
    ],
  },
  {
    intent: 'LAUNDRY_TIMINGS',
    patterns: [
      /\b(laundry|washing\s*machine|wash\s*slot|slot\s*timings|laundry\s*booking)\b/i,
    ],
  },
  {
    intent: 'MY_LEAVE_REQUESTS',
    patterns: [
      /\b(leave|mess\s*off|mess\s*request|rebate|holiday|home\s*leave|out\s*pass)\b/i,
    ],
  },
  {
    intent: 'MY_COMPLAINTS',
    patterns: [
      /\b(complaint|suggestion|issue|repair|maintenance|ticket)\b/i,
    ],
  },
  {
    intent: 'HOSTEL_ANNOUNCEMENTS',
    patterns: [
      /\b(announcement|notice|notification|alert|update|bulletin)\b/i,
    ],
  },
];

function formatInr(num) {
  return `₹${Number(num || 0).toLocaleString('en-IN')}`;
}

function formatDateReadable(d) {
  if (!d) return '—';
  const parsed = new Date(d);
  if (isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function resolveIntent({ quickActionId = '', message = '' }) {
  if (quickActionId && QUICK_ACTIONS.some((q) => q.id === quickActionId)) {
    return quickActionId;
  }

  const text = String(message || '').trim();
  if (!text) return 'UNKNOWN';

  // Block sensitive cross-student or PII queries explicitly
  if (/(guardian|parent|father|mother)\s*(phone|mobile|number|contact)|other\s*student|all\s*students/i.test(text)) {
    return 'PRIVACY_RESTRICTED';
  }

  for (const rule of INTENT_RULES) {
    if (rule.patterns.some((rx) => rx.test(text))) {
      return rule.intent;
    }
  }
  return 'UNKNOWN';
}

async function resolveStudentScope(user, organizationId) {
  const query = { userId: user._id };
  if (organizationId) query.organizationId = organizationId;

  const student = await Student.findOne(query)
    .select('_id userId organizationId hostelId hostel name studentCode roomNo fees status')
    .lean();

  if (!student) return null;

  let hostelDoc = null;
  if (student.hostelId) {
    hostelDoc = await Hostel.findOne({ _id: student.hostelId, organizationId: student.organizationId })
      .select('_id name code address city wardenName settings')
      .lean();
  } else if (student.hostel && student.organizationId) {
    hostelDoc = await Hostel.findOne({ organizationId: student.organizationId, code: String(student.hostel).toUpperCase() })
      .select('_id name code address city wardenName settings')
      .lean();
  }

  return { student, hostelDoc };
}

async function handleStudentAssistantQuery({ user, organizationId, message = '', quickActionId = '' }) {
  const intent = resolveIntent({ quickActionId, message });

  if (intent === 'PRIVACY_RESTRICTED' || intent === 'UNKNOWN') {
    return {
      assistantName: 'Hosteliq Assistant',
      intent,
      reply: FALLBACK_NOT_FOUND_REPLY,
      source: 'database',
      structured: {
        summary: FALLBACK_NOT_FOUND_REPLY,
        status: 'Not Found',
        sourceName: 'Hostel Records',
        updatedAt: new Date().toISOString(),
      },
    };
  }

  const scope = await resolveStudentScope(user, organizationId);
  if (!scope || !scope.student) {
    return {
      assistantName: 'Hosteliq Assistant',
      intent,
      reply: FALLBACK_NOT_FOUND_REPLY,
      source: 'database',
      structured: {
        summary: FALLBACK_NOT_FOUND_REPLY,
        status: 'Unavailable',
        sourceName: 'Student Profile',
        updatedAt: new Date().toISOString(),
      },
    };
  }

  const { student, hostelDoc } = scope;
  const orgId = student.organizationId || organizationId;
  const branchId = hostelDoc?._id || student.hostelId || null;

  switch (intent) {
    case 'MY_FEE_BALANCE': {
      const [fees, deposits] = await Promise.all([
        Fee.find({ studentId: student._id, organizationId: orgId })
          .select('month amount discount lateFee paidAmount status dueDate')
          .sort({ dueDate: 1, month: -1 })
          .lean(),
        SecurityDeposit.find({ studentId: student._id, organizationId: orgId })
          .select('amount paidAmount status')
          .lean(),
      ]);

      if (fees.length === 0 && deposits.length === 0) {
        return {
          assistantName: 'Hosteliq Assistant',
          intent,
          reply: FALLBACK_NOT_FOUND_REPLY,
          source: 'database',
          structured: {
            summary: FALLBACK_NOT_FOUND_REPLY,
            status: 'No Fee Records',
            sourceName: 'Student Fee Ledger',
            actionLabel: 'Open Fee History',
            actionUrl: '/student/fee-history',
            updatedAt: new Date().toISOString(),
          },
        };
      }

      let totalPayable = 0;
      let totalPaid = 0;
      let nextDueFee = null;

      fees.forEach((f) => {
        const net = Math.max(0, Number(f.amount || 0) - Number(f.discount || 0) + Number(f.lateFee || 0));
        const paid = Math.max(0, Number(f.paidAmount || 0));
        totalPayable += net;
        totalPaid += paid;
        if (f.status !== 'paid' && !nextDueFee) {
          nextDueFee = f;
        }
      });

      const outstanding = Math.max(0, totalPayable - totalPaid);
      const depositTotal = deposits.reduce((s, d) => s + Number(d.amount || 0), 0);
      const depositPaid = deposits.reduce((s, d) => s + Number(d.paidAmount || 0), 0);
      const depositBalance = Math.max(0, depositTotal - depositPaid);

      const lines = [
        `**Fee Balance Summary:**`,
        `- **Hostel Fees Outstanding:** ${formatInr(outstanding)}`,
        `- **Total Hostel Fees Paid:** ${formatInr(totalPaid)} of ${formatInr(totalPayable)}`,
      ];
      if (nextDueFee) {
        lines.push(`- **Next Due:** ${nextDueFee.month} due on ${formatDateReadable(nextDueFee.dueDate)}`);
      }
      if (depositTotal > 0) {
        lines.push(`- **Security Deposit:** ${formatInr(depositPaid)} paid / ${formatInr(depositBalance)} pending`);
      }

      return {
        assistantName: 'Hosteliq Assistant',
        intent,
        reply: lines.join('\n'),
        source: 'database',
        structured: {
          summary: `Outstanding fee balance is ${formatInr(outstanding)}.`,
          status: outstanding === 0 ? 'All Settled' : 'Payment Due',
          value: formatInr(outstanding),
          date: nextDueFee?.dueDate ? formatDateReadable(nextDueFee.dueDate) : 'None pending',
          sourceName: 'Student Fee Ledger',
          actionLabel: 'View Fee History',
          actionUrl: '/student/fee-history',
          updatedAt: new Date().toISOString(),
        },
      };
    }

    case 'MY_PAYMENT_HISTORY': {
      const payments = await FeePayment.find({ studentId: student._id, organizationId: orgId })
        .select('amount paymentMode paymentDate receiptNo month securityDeposit')
        .sort({ paymentDate: -1, _id: -1 })
        .limit(5)
        .lean();

      if (payments.length === 0) {
        return {
          assistantName: 'Hosteliq Assistant',
          intent,
          reply: FALLBACK_NOT_FOUND_REPLY,
          source: 'database',
          structured: {
            summary: FALLBACK_NOT_FOUND_REPLY,
            status: 'No Payments Yet',
            sourceName: 'Payment History',
            actionLabel: 'Open Fee History',
            actionUrl: '/student/fee-history',
            updatedAt: new Date().toISOString(),
          },
        };
      }

      const latest = payments[0];
      const list = payments
        .map(
          (p) =>
            `- **${formatDateReadable(p.paymentDate)}**: ${formatInr(p.amount)} (${String(p.paymentMode || '').toUpperCase()}) • Receipt \`${p.receiptNo}\``
        )
        .join('\n');

      return {
        assistantName: 'Hosteliq Assistant',
        intent,
        reply: `**Recent Payments (${payments.length} latest):**\n${list}`,
        source: 'database',
        structured: {
          summary: `Last payment of ${formatInr(latest.amount)} on ${formatDateReadable(latest.paymentDate)}.`,
          status: 'Verified Receipt',
          value: formatInr(latest.amount),
          date: formatDateReadable(latest.paymentDate),
          sourceName: `Receipt ${latest.receiptNo}`,
          actionLabel: 'View All Receipts',
          actionUrl: '/student/fee-history',
          updatedAt: latest.paymentDate || new Date().toISOString(),
        },
      };
    }

    case 'MY_ROOM_DETAILS': {
      const room = student.roomNo
        ? await Room.findOne({
            organizationId: orgId,
            roomNumber: student.roomNo,
            ...(branchId ? { hostelId: branchId } : {}),
          })
            .select('roomNumber capacity occupiedCount status hostel')
            .lean()
        : null;

      const branchLabel = hostelDoc?.name || student.hostel || 'Assigned Hostel';
      if (!student.roomNo && !hostelDoc) {
        return {
          assistantName: 'Hosteliq Assistant',
          intent,
          reply: FALLBACK_NOT_FOUND_REPLY,
          source: 'database',
          structured: {
            summary: FALLBACK_NOT_FOUND_REPLY,
            status: 'Unassigned',
            sourceName: 'Room Allocation',
            actionLabel: 'View Profile',
            actionUrl: '/student/profile',
            updatedAt: new Date().toISOString(),
          },
        };
      }

      const lines = [
        `**Room & Branch Details:**`,
        `- **Hostel Branch:** ${branchLabel}`,
        `- **Room Number:** ${student.roomNo || 'Pending Allocation'}`,
      ];
      if (room) {
        lines.push(`- **Sharing Capacity:** ${room.occupiedCount}/${room.capacity} beds occupied`);
      }
      if (hostelDoc?.address) {
        lines.push(`- **Address:** ${hostelDoc.address}`);
      }

      return {
        assistantName: 'Hosteliq Assistant',
        intent,
        reply: lines.join('\n'),
        source: 'database',
        structured: {
          summary: `Room ${student.roomNo || 'Pending'} at ${branchLabel}.`,
          status: student.roomNo ? 'Allocated' : 'Pending',
          value: student.roomNo || 'Not Assigned',
          sourceName: 'Room Allocation',
          actionLabel: 'Open Profile',
          actionUrl: '/student/profile',
          updatedAt: new Date().toISOString(),
        },
      };
    }

    case 'HOSTEL_RULES':
    case 'HOSTEL_POLICIES': {
      const targetCategories =
        intent === 'HOSTEL_RULES'
          ? ['RULES_AND_REGULATIONS']
          : ['HOSTEL_POLICIES', 'TERMS_AND_CONDITIONS'];

      const [resolvedPolicies, settingsDoc] = await Promise.all([
        resolveApplicablePolicies(orgId, branchId, { includeContent: true }),
        Settings.findOne({
          organizationId: orgId,
          ...(branchId ? { hostelId: branchId } : {}),
        })
          .select('curfewTime gracePeriodDays lateFeePerDay')
          .lean(),
      ]);

      const docs = targetCategories.map((c) => resolvedPolicies[c]).filter(Boolean);
      if (docs.length === 0) {
        return {
          assistantName: 'Hosteliq Assistant',
          intent,
          reply: FALLBACK_NOT_FOUND_REPLY,
          source: 'database',
          structured: {
            summary: FALLBACK_NOT_FOUND_REPLY,
            status: 'Not Published',
            sourceName: 'Published Hostel Documents',
            actionLabel: 'View Documents',
            actionUrl: '/student/profile',
            updatedAt: new Date().toISOString(),
          },
        };
      }

      const sectionsSummary = docs.map((d) => {
        const previewClauses = [];
        for (const sec of d.structuredContent?.sections || []) {
          const pts = [...(sec.numberedPoints || []), ...(sec.bulletPoints || []), ...(sec.paragraphs || [])];
          for (const p of pts) {
            if (previewClauses.length < 3) previewClauses.push(p);
          }
          if (previewClauses.length >= 3) break;
        }
        return [
          `**${d.title}** (${d.versionLabel || `v${d.versionNumber}`} • Effective ${formatDateReadable(d.effectiveDate)}):`,
          ...previewClauses.map((p) => `- ${p}`),
        ].join('\n');
      });

      const curfewLine =
        intent === 'HOSTEL_RULES' && (settingsDoc?.curfewTime || hostelDoc?.settings?.curfewTime)
          ? `\n\n- **Configured Curfew Time:** ${settingsDoc?.curfewTime || hostelDoc?.settings?.curfewTime}`
          : '';

      const primaryDoc = docs[0];
      return {
        assistantName: 'Hosteliq Assistant',
        intent,
        reply: `${sectionsSummary.join('\n\n')}${curfewLine}`,
        source: 'database',
        structured: {
          summary: `${primaryDoc.title} (${primaryDoc.versionLabel || `v${primaryDoc.versionNumber}`})`,
          status: 'Published',
          value: primaryDoc.versionLabel || `v${primaryDoc.versionNumber}`,
          date: formatDateReadable(primaryDoc.effectiveDate),
          sourceName: primaryDoc.title,
          actionLabel: 'Read Full Documents',
          actionUrl: '/student/profile',
          updatedAt: primaryDoc.publishedAt || primaryDoc.updatedAt || new Date().toISOString(),
        },
      };
    }

    case 'LAUNDRY_TIMINGS': {
      const todayStr = new Date().toISOString().split('T')[0];
      const [settingsDoc, bookings] = await Promise.all([
        Settings.findOne({ organizationId: orgId, ...(branchId ? { hostelId: branchId } : {}) })
          .select('weeklyLaundrySlots laundrySlotsPerWeek')
          .lean(),
        LaundrySlot.find({
          organizationId: orgId,
          student: student._id,
          date: { $gte: todayStr },
        })
          .select('date timeSlot machineNumber status')
          .sort({ date: 1, timeSlot: 1 })
          .limit(3)
          .lean(),
      ]);

      const laundryCfg = hostelDoc?.settings?.laundry;
      const lines = ['**Laundry Schedule & Your Bookings:**'];
      if (laundryCfg) {
        lines.push(`- **Hours:** ${laundryCfg.openingTime || '06:00'} to ${laundryCfg.closingTime || '22:00'}`);
        lines.push(`- **Slot Duration:** ${laundryCfg.slotDurationMinutes || 60} mins`);
        lines.push(`- **Weekly Limit:** ${laundryCfg.maxBookingsPerWeek || settingsDoc?.weeklyLaundrySlots || 2} slot(s) per week`);
      }
      if (bookings.length > 0) {
        lines.push('\n**Upcoming / Active Bookings:**');
        bookings.forEach((b) => {
          lines.push(`- **${b.date}** (${b.timeSlot}) • Machine #${b.machineNumber} — *${b.status}*`);
        });
      } else {
        lines.push('\n- You have no upcoming laundry bookings.');
      }

      return {
        assistantName: 'Hosteliq Assistant',
        intent,
        reply: lines.join('\n'),
        source: 'database',
        structured: {
          summary: bookings[0]
            ? `Next slot: ${bookings[0].date} ${bookings[0].timeSlot} (${bookings[0].status})`
            : `Hours: ${laundryCfg?.openingTime || '06:00'} – ${laundryCfg?.closingTime || '22:00'}`,
          status: bookings[0]?.status || (laundryCfg?.isActive === false ? 'Paused' : 'Open'),
          value: bookings[0]?.timeSlot || `${laundryCfg?.slotDurationMinutes || 60}m slots`,
          date: bookings[0]?.date || 'Daily',
          sourceName: 'Laundry Schedule',
          actionLabel: 'Book / Manage Laundry',
          actionUrl: '/student/laundry',
          updatedAt: new Date().toISOString(),
        },
      };
    }

    case 'MY_LEAVE_REQUESTS': {
      const leaves = await MessRequest.find({
        organizationId: orgId,
        $or: [{ studentId: student._id }, { userId: user._id }],
      })
        .select('leavingDate returnDate status reason createdAt')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean();

      if (leaves.length === 0) {
        return {
          assistantName: 'Hosteliq Assistant',
          intent,
          reply: FALLBACK_NOT_FOUND_REPLY,
          source: 'database',
          structured: {
            summary: FALLBACK_NOT_FOUND_REPLY,
            status: 'No Requests',
            sourceName: 'Mess & Leave Requests',
            actionLabel: 'Apply for Leave',
            actionUrl: '/student/mess-off',
            updatedAt: new Date().toISOString(),
          },
        };
      }

      const latest = leaves[0];
      const list = leaves
        .map(
          (l) =>
            `- **${formatDateReadable(l.leavingDate)} → ${formatDateReadable(l.returnDate)}**: *${String(l.status).toUpperCase()}*`
        )
        .join('\n');

      return {
        assistantName: 'Hosteliq Assistant',
        intent,
        reply: `**Your Recent Leave Requests (${leaves.length}):**\n${list}`,
        source: 'database',
        structured: {
          summary: `Latest leave (${formatDateReadable(latest.leavingDate)} – ${formatDateReadable(latest.returnDate)}) is ${latest.status}.`,
          status: String(latest.status).toUpperCase(),
          date: formatDateReadable(latest.leavingDate),
          sourceName: 'Leave & Mess Records',
          actionLabel: 'Open Leave Management',
          actionUrl: '/student/mess-off',
          updatedAt: latest.createdAt,
        },
      };
    }

    case 'MY_COMPLAINTS': {
      const [complaints, suggestions] = await Promise.all([
        Complaint.find({ organizationId: orgId, userId: user._id })
          .select('title status createdAt')
          .sort({ createdAt: -1 })
          .limit(3)
          .lean(),
        Suggestion.find({ organizationId: orgId, userId: user._id })
          .select('title status createdAt')
          .sort({ createdAt: -1 })
          .limit(2)
          .lean(),
      ]);

      if (complaints.length === 0 && suggestions.length === 0) {
        return {
          assistantName: 'Hosteliq Assistant',
          intent,
          reply: FALLBACK_NOT_FOUND_REPLY,
          source: 'database',
          structured: {
            summary: FALLBACK_NOT_FOUND_REPLY,
            status: 'None Submitted',
            sourceName: 'Complaints & Suggestions',
            actionLabel: 'Submit Complaint',
            actionUrl: '/student/complaints',
            updatedAt: new Date().toISOString(),
          },
        };
      }

      const lines = [];
      if (complaints.length > 0) {
        lines.push('**Recent Complaints:**');
        complaints.forEach((c) => lines.push(`- ${c.title} — *${c.status}* (${formatDateReadable(c.createdAt)})`));
      }
      if (suggestions.length > 0) {
        lines.push('\n**Recent Suggestions:**');
        suggestions.forEach((s) => lines.push(`- ${s.title} — *${s.status}* (${formatDateReadable(s.createdAt)})`));
      }

      const latest = complaints[0] || suggestions[0];
      return {
        assistantName: 'Hosteliq Assistant',
        intent,
        reply: lines.join('\n'),
        source: 'database',
        structured: {
          summary: `Latest ticket "${latest.title}" is ${latest.status}.`,
          status: latest.status,
          date: formatDateReadable(latest.createdAt),
          sourceName: 'Student Tickets',
          actionLabel: 'View Complaints',
          actionUrl: '/student/complaints',
          updatedAt: latest.createdAt,
        },
      };
    }

    case 'HOSTEL_ANNOUNCEMENTS': {
      const notifications = await Notification.find({ userId: user._id, organizationId: orgId })
        .select('title message type isRead createdAt')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean();

      if (notifications.length === 0) {
        return {
          assistantName: 'Hosteliq Assistant',
          intent,
          reply: FALLBACK_NOT_FOUND_REPLY,
          source: 'database',
          structured: {
            summary: FALLBACK_NOT_FOUND_REPLY,
            status: 'No Notices',
            sourceName: 'Hostel Notifications',
            actionLabel: 'Open Notifications',
            actionUrl: '/student/notifications',
            updatedAt: new Date().toISOString(),
          },
        };
      }

      const latest = notifications[0];
      const list = notifications
        .map((n) => `- **${n.title}** (${formatDateReadable(n.createdAt)}): ${n.message}`)
        .join('\n');

      return {
        assistantName: 'Hosteliq Assistant',
        intent,
        reply: `**Latest Announcements & Alerts (${notifications.length}):**\n${list}`,
        source: 'database',
        structured: {
          summary: latest.title,
          status: latest.isRead ? 'Read' : 'Unread',
          date: formatDateReadable(latest.createdAt),
          sourceName: 'Hostel Announcements',
          actionLabel: 'View All Notifications',
          actionUrl: '/student/notifications',
          updatedAt: latest.createdAt,
        },
      };
    }

    default:
      return {
        assistantName: 'Hosteliq Assistant',
        intent: 'UNKNOWN',
        reply: FALLBACK_NOT_FOUND_REPLY,
        source: 'database',
        structured: {
          summary: FALLBACK_NOT_FOUND_REPLY,
          status: 'Not Found',
          sourceName: 'Hostel Records',
          updatedAt: new Date().toISOString(),
        },
      };
  }
}

module.exports = {
  QUICK_ACTIONS,
  FALLBACK_NOT_FOUND_REPLY,
  resolveIntent,
  handleStudentAssistantQuery,
};
