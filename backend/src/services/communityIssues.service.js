'use strict';

const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const Student = require('../models/Student');
const { COMPLAINT_CATEGORIES, COMPLAINT_STATUSES, AFFECTED_SCOPES } = require('../models/Complaint');

const ACTIVE_COMMUNITY_STATUSES = Object.freeze(['pending', 'acknowledged', 'in_progress', 'reopened']);
const OPEN_GROUP_STATUSES = Object.freeze(['pending', 'acknowledged', 'reopened']);
const COMMON_ISSUE_CATEGORIES = new Set([
  'water',
  'electricity',
  'wifi',
  'maintenance',
  'mess',
  'washroom',
  'lift',
  'cleanliness',
  'security',
]);

const STOPWORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'in', 'on', 'at', 'of', 'to', 'for', 'and', 'or',
  'but', 'not', 'no', 'has', 'have', 'had', 'been', 'being', 'this', 'that', 'these', 'those',
  'there', 'here', 'from', 'with', 'about', 'very', 'please', 'pls', 'since', 'today', 'yesterday',
  'morning', 'evening', 'night', 'still', 'again', 'not', 'working', 'issue', 'problem', 'complaint',
  'hostel', 'room', 'my', 'our', 'we', 'i', 'it', 'its', 'some', 'all', 'any', 'need', 'needs', 'fix',
  'broken', 'down', 'out', 'stopped', 'stop', 'facing', 'same', 'also', 'too',
]);

const SYNONYM_MAP = Object.freeze({
  wi: 'wifi',
  fi: 'wifi',
  internet: 'wifi',
  network: 'wifi',
  broadband: 'wifi',
  router: 'wifi',
  net: 'wifi',
  power: 'electricity',
  light: 'electricity',
  lights: 'electricity',
  electric: 'electricity',
  electrical: 'electricity',
  current: 'electricity',
  blackout: 'outage',
  cut: 'outage',
  outage: 'outage',
  elevator: 'lift',
  lifts: 'lift',
  bathroom: 'washroom',
  bathrooms: 'washroom',
  toilet: 'washroom',
  toilets: 'washroom',
  restroom: 'washroom',
  restrooms: 'washroom',
  washrooms: 'washroom',
  tap: 'water',
  taps: 'water',
  tank: 'water',
  supply: 'supply',
  interruption: 'supply',
  meal: 'food',
  meals: 'food',
  breakfast: 'food',
  lunch: 'food',
  dinner: 'food',
  mess: 'food',
  garbage: 'cleanliness',
  dirty: 'cleanliness',
  cleaning: 'cleanliness',
  sweep: 'cleanliness',
  hygiene: 'cleanliness',
});

const SHARED_ISSUE_KEYWORD_REGEX =
  /\b(water|supply|electricity|power|outage|blackout|wi-?fi|internet|router|network|lift|elevator|washroom|bathroom|toilet|restroom|mess|food|meal|corridor|lobby|hall|terrace|stair|common|tank|motor|generator|geyser|floor|wing|block)\b/i;

function normalizeCategory(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (COMPLAINT_CATEGORIES.includes(clean)) return clean;
  if (clean === 'food') return 'mess';
  if (clean === 'power') return 'electricity';
  if (clean === 'internet') return 'wifi';
  return 'other';
}

function normalizeScope(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  return AFFECTED_SCOPES.includes(clean) ? clean : 'room';
}

function normalizeStatus(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'open') return 'pending';
  return COMPLAINT_STATUSES.includes(clean) ? clean : null;
}

function normalizeFloorToken(rawFloor, fallbackText = '') {
  const src = String(rawFloor || '').trim().toLowerCase();
  const tryParse = (text) => {
    if (!text) return '';
    if (/\b(ground|gf|gnd|0th)\b/.test(text)) return 'floor_0';
    if (/\b(basement|b1|lower)\b/.test(text)) return 'floor_b';
    if (/\b(terrace|roof|top)\b/.test(text)) return 'floor_roof';
    const m1 = text.match(/\b(\d{1,2})\s*(?:st|nd|rd|th)?\s*fl(?:oor|r)?\b/);
    if (m1) return `floor_${Number(m1[1])}`;
    const m2 = text.match(/\bfl(?:oor|r)?\s*[-#:]?\s*(\d{1,2})\b/);
    if (m2) return `floor_${Number(m2[1])}`;
    const m3 = text.match(/^f\s*(\d{1,2})$/);
    if (m3) return `floor_${Number(m3[1])}`;
    const m4 = text.match(/^(\d{1,2})$/);
    if (m4) return `floor_${Number(m4[1])}`;
    return '';
  };

  return tryParse(src) || tryParse(String(fallbackText || '').trim().toLowerCase());
}

function normalizeWingToken(text = '') {
  const clean = String(text || '').trim().toLowerCase();
  const m = clean.match(/\b(?:wing|block|tower)\s*[-#:]?\s*([a-z0-9])\b/);
  return m ? `wing_${m[1]}` : '';
}

function normalizeTextTokens(text = '') {
  const raw = String(text || '')
    .toLowerCase()
    .replace(/wi-fi/g, 'wifi')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const tokens = new Set();
  for (const word of raw) {
    if (word.length <= 1) continue;
    if (/^\d+$/.test(word)) continue;
    if (STOPWORDS.has(word)) continue;
    const mapped = SYNONYM_MAP[word] || word;
    if (STOPWORDS.has(mapped)) continue;
    tokens.add(mapped);
  }
  return tokens;
}

function inferFacilityToken(category, affectedFacility, title, description) {
  const src = String(affectedFacility || '').trim().toLowerCase();
  if (src) {
    const clean = src.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (clean) return clean;
  }
  const combined = `${title || ''} ${description || ''}`.toLowerCase();
  if (/\b(lift|elevator)\b/.test(combined)) return 'lift';
  if (/\b(washroom|bathroom|toilet|restroom)\b/.test(combined)) return 'washroom';
  if (/\b(wi-?fi|router|internet)\b/.test(combined)) return 'wifi';
  if (/\b(water|tap|tank|geyser|motor|pipeline)\b/.test(combined)) return 'water';
  if (/\b(electricity|power|outage|blackout|generator)\b/.test(combined)) return 'electricity';
  if (/\b(mess|food|meal|dining|canteen)\b/.test(combined)) return 'mess';
  if (/\b(corridor|lobby|hall|stair|terrace)\b/.test(combined)) return 'common_area';
  return normalizeCategory(category);
}

/**
 * Classifies whether a complaint is likely a shared/common hostel issue.
 * NEVER auto-publishes it — only flags `isPotentialCommon` and drives duplicate checks.
 */
function classifyPotentialCommon({
  category,
  title = '',
  description = '',
  affectedScope = 'room',
  affectedFloor = '',
  affectedFacility = '',
}) {
  const cat = normalizeCategory(category);
  const scope = normalizeScope(affectedScope);

  if (scope === 'floor' || scope === 'wing' || scope === 'common_area' || scope === 'hostel_wide') {
    return true;
  }
  if (affectedFloor && String(affectedFloor).trim()) return true;
  if (affectedFacility && String(affectedFacility).trim()) return true;
  if (COMMON_ISSUE_CATEGORIES.has(cat)) return true;
  return SHARED_ISSUE_KEYWORD_REGEX.test(`${title} ${description}`);
}

/**
 * Deterministic key used by MongoDB's unique partial index on active published
 * community issues to prevent concurrent duplicate publications.
 */
function buildIncidentKey({
  organizationId,
  hostel,
  hostelId,
  category,
  affectedFloor,
  affectedLocation,
  affectedFacility,
  title,
  description,
}) {
  const orgKey = String(organizationId || 'no_org').trim().toLowerCase();
  const hostelKey = String(hostelId || hostel || 'default').trim().toLowerCase();
  const catKey = normalizeCategory(category);
  const floorKey = normalizeFloorToken(affectedFloor, `${affectedLocation || ''} ${title || ''} ${description || ''}`) || 'any_floor';
  const wingKey = normalizeWingToken(`${affectedLocation || ''} ${title || ''} ${description || ''}`) || 'any_wing';
  const facilityKey = inferFacilityToken(catKey, affectedFacility, title, description);
  const topicTokens = [...normalizeTextTokens(`${title || ''}`)].sort().slice(0, 4).join('-') || 'general';
  return `${orgKey}:${hostelKey}:${catKey}:${wingKey}:${floorKey}:${facilityKey}:${topicTokens}`;
}

/**
 * Computes duplicate similarity score between a draft complaint and an existing
 * active community issue. Enforces hard separation for different floors or wings!
 */
function computeSimilarityScore(existing, draft) {
  const existingCat = normalizeCategory(existing.category);
  const draftCat = normalizeCategory(draft.category);

  const existingCombinedLoc = `${existing.affectedLocation || ''} ${existing.title || ''} ${existing.description || ''}`;
  const draftCombinedLoc = `${draft.affectedLocation || ''} ${draft.title || ''} ${draft.description || ''}`;

  const existingFloor = normalizeFloorToken(existing.affectedFloor, existingCombinedLoc);
  const draftFloor = normalizeFloorToken(draft.affectedFloor, draftCombinedLoc);

  // Hard separation: never merge two complaints explicitly targeting different floors
  if (existingFloor && draftFloor && existingFloor !== draftFloor) {
    return { score: 0, isLikelyMatch: false, reasons: ['different_floor'] };
  }

  const existingWing = normalizeWingToken(existingCombinedLoc);
  const draftWing = normalizeWingToken(draftCombinedLoc);
  if (existingWing && draftWing && existingWing !== draftWing) {
    return { score: 0, isLikelyMatch: false, reasons: ['different_wing'] };
  }

  const existingFacility = inferFacilityToken(existingCat, existing.affectedFacility, existing.title, existing.description);
  const draftFacility = inferFacilityToken(draftCat, draft.affectedFacility, draft.title, draft.description);

  const existingTokens = normalizeTextTokens(`${existing.title || ''} ${existing.description || ''} ${existing.affectedLocation || ''}`);
  const draftTokens = normalizeTextTokens(`${draft.title || ''} ${draft.description || ''} ${draft.affectedLocation || ''}`);

  let intersectionCount = 0;
  for (const token of draftTokens) {
    if (existingTokens.has(token)) intersectionCount += 1;
  }
  const unionSize = new Set([...existingTokens, ...draftTokens]).size || 1;
  const jaccard = intersectionCount / unionSize;
  const minSize = Math.min(existingTokens.size, draftTokens.size) || 1;
  const overlapCoeff = intersectionCount / minSize;
  const lexicalScore = 0.55 * overlapCoeff + 0.45 * jaccard;

  const reasons = [];
  let score = 0;

  if (existingCat === draftCat && draftCat !== 'other') {
    score += 0.30;
    reasons.push('same_category');
  } else if (existingCat !== draftCat && draftCat !== 'other' && existingCat !== 'other') {
    // Different concrete categories require very strong facility + lexical overlap
    if (existingFacility !== draftFacility || lexicalScore < 0.6) {
      return { score: 0, isLikelyMatch: false, reasons: ['different_category'] };
    }
  }

  if (existingFacility && draftFacility && existingFacility === draftFacility) {
    score += 0.16;
    reasons.push('same_facility');
  }

  if (existingFloor && draftFloor && existingFloor === draftFloor) {
    score += 0.18;
    reasons.push('same_floor');
  } else if (
    (existing.affectedScope === 'hostel_wide' || draft.affectedScope === 'hostel_wide') &&
    (!existingFloor || !draftFloor)
  ) {
    score += 0.08;
    reasons.push('hostel_wide_scope');
  }

  score += lexicalScore * 0.42;
  if (lexicalScore >= 0.35) {
    reasons.push('similar_description');
  }

  // Require meaningful lexical or facility similarity so same category alone NEVER merges unrelated issues
  const hasMeaningfulOverlap = Boolean(
    intersectionCount >= 1 ||
    (existingFloor && draftFloor && existingFloor === draftFloor && existingFacility === draftFacility)
  );
  const clamped = Math.min(1, Number(score.toFixed(3)));
  const isLikelyMatch = Boolean(hasMeaningfulOverlap && clamped >= 0.50);

  return { score: clamped, isLikelyMatch, reasons };
}

function getSafeFirstName(userObj) {
  const full = String(userObj?.name || '').trim();
  if (!full) return 'Resident';
  return full.split(/\s+/)[0] || 'Resident';
}

function formatPublicStatusLabel(status) {
  switch (status) {
    case 'pending': return 'Open';
    case 'acknowledged': return 'Acknowledged';
    case 'in_progress': return 'In Progress';
    case 'resolved': return 'Resolved';
    case 'reopened': return 'Reopened';
    case 'rejected': return 'Closed';
    default: return 'Open';
  }
}

function buildCommunicationTimeline(doc) {
  const history = Array.isArray(doc.statusHistory) ? doc.statusHistory : [];
  const reportedEntry = history.find((h) => h.newStatus === 'pending' && !h.previousStatus);
  const ackEntry = [...history].reverse().find((h) => h.newStatus === 'acknowledged');
  const progressEntry = [...history].reverse().find((h) => h.newStatus === 'in_progress');
  const resolvedEntry = [...history].reverse().find((h) => h.newStatus === 'resolved');
  const reopenedEntry = [...history].reverse().find((h) => h.newStatus === 'reopened');

  const isResolved = doc.status === 'resolved';
  const steps = [
    {
      key: 'reported',
      title: 'Issue reported',
      status: 'completed',
      description: 'A resident reported this issue.',
      timestamp: reportedEntry?.updatedAt || doc.createdAt || null,
    },
    {
      key: 'acknowledged',
      title: 'Administration acknowledged',
      status: ackEntry || ['acknowledged', 'in_progress', 'resolved', 'reopened'].includes(doc.status)
        ? 'completed'
        : 'pending',
      description: ackEntry?.note || (ackEntry ? 'Hostel administration acknowledged the issue.' : 'Awaiting administration acknowledgment.'),
      timestamp: ackEntry?.updatedAt || null,
    },
    {
      key: 'in_progress',
      title: 'Maintenance in progress',
      status: doc.status === 'in_progress'
        ? 'active'
        : progressEntry || isResolved
          ? 'completed'
          : 'pending',
      description: progressEntry?.note || (doc.status === 'in_progress' ? 'Maintenance team is working on this issue.' : isResolved ? 'Maintenance work completed.' : 'Awaiting maintenance team update.'),
      timestamp: progressEntry?.updatedAt || null,
    },
    {
      key: 'resolved',
      title: doc.status === 'reopened' ? 'Issue reopened' : 'Issue resolved',
      status: isResolved
        ? 'completed'
        : doc.status === 'reopened'
          ? 'active'
          : 'pending',
      description: isResolved
        ? (doc.resolutionSummary || resolvedEntry?.note || 'This issue has been marked resolved by administration.')
        : doc.status === 'reopened'
          ? (reopenedEntry?.note || 'Issue reopened for further investigation.')
          : 'Awaiting confirmation of resolution.',
      timestamp: isResolved ? (doc.resolvedAt || resolvedEntry?.updatedAt || null) : (reopenedEntry?.updatedAt || null),
    },
  ];

  return steps;
}

/**
 * STRICT privacy serializer for community issues visible to residents.
 * NEVER leaks phone, email, raw userId/studentId, private attachments, or other residents' identities.
 */
function sanitizeCommunityIssue(doc, viewerUser, options = {}) {
  const viewerId = viewerUser?._id ? String(viewerUser._id) : '';
  const reporterId = doc.userId && typeof doc.userId === 'object' && doc.userId._id
    ? String(doc.userId._id)
    : String(doc.userId || '');
  const confirmations = Array.isArray(doc.confirmations) ? doc.confirmations : [];
  const hasConfirmed = viewerId
    ? confirmations.some((c) => String(c.userId) === viewerId)
    : false;
  const isReporter = Boolean(viewerId && reporterId && viewerId === reporterId);
  const canWithdraw = Boolean(hasConfirmed && !isReporter);

  const publicReporterName = doc.displayReporterName
    ? getSafeFirstName(typeof doc.userId === 'object' ? doc.userId : doc.reporterUser)
    : 'Resident';

  const safeLocation =
    doc.affectedScope && doc.affectedScope !== 'room'
      ? (doc.affectedLocation || doc.affectedFloor || '')
      : '';

  const affectedResidentCount = Math.max(confirmations.length, 1);

  const payload = {
    _id: doc._id,
    title: doc.title,
    description: doc.description,
    category: normalizeCategory(doc.category),
    status: doc.status || 'pending',
    statusLabel: formatPublicStatusLabel(doc.status || 'pending'),
    affectedScope: doc.affectedScope || 'hostel_wide',
    affectedLocation: safeLocation,
    affectedFloor: doc.affectedFloor || '',
    affectedFacility: doc.affectedFacility || '',
    reporterDisplayName: publicReporterName,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    publishedAt: doc.publishedAt || doc.createdAt,
    resolvedAt: doc.resolvedAt || null,
    resolutionSummary: doc.resolutionSummary || null,
    reopenedAt: doc.reopenedAt || null,
    reopenCount: Number(doc.reopenCount || 0),
    latestAdminUpdate: doc.latestAdminUpdate || doc.adminReply || null,
    affectedResidentCount,
    linkedReportCount: Number(doc.linkedReportCount || 0),
    hasConfirmed,
    isReporter,
    canWithdraw,
  };

  if (options.includeDetails) {
    const rawHistory = Array.isArray(doc.statusHistory) ? doc.statusHistory : [];
    payload.statusHistory = rawHistory.map((h) => ({
      _id: h._id,
      previousStatus: h.previousStatus || null,
      newStatus: h.newStatus,
      newStatusLabel: formatPublicStatusLabel(h.newStatus),
      note: h.note || '',
      updatedByLabel: h.updatedByRole === 'student' ? 'Resident' : (h.updatedByRole === 'system' ? 'System' : 'Administration'),
      updatedAt: h.updatedAt,
    }));

    const rawUpdates = Array.isArray(doc.adminUpdates) ? doc.adminUpdates : [];
    payload.adminUpdates = rawUpdates.map((u) => ({
      _id: u._id,
      message: u.message,
      authorLabel: 'Administration',
      createdAt: u.createdAt,
    }));

    payload.timeline = buildCommunicationTimeline(doc);
  }

  return payload;
}

/**
 * Emits scoped Socket.IO real-time event and sends deduplicated in-app
 * notifications to affected residents (reporter + confirming residents).
 */
async function broadcastCommunityIssueEvent({
  io,
  issue,
  eventType,
  notificationTitle,
  notificationMessage,
  notificationType = 'info',
  excludeUserIds = [],
  notifyResidents = true,
  notifyWholeHostel = false,
}) {
  const orgId = issue.organizationId ? String(issue.organizationId) : null;
  const hostelCode = issue.hostel ? String(issue.hostel) : null;
  const hostelId = issue.hostelId ? String(issue.hostelId) : null;

  // Real-time Socket.IO event (NO PII, NO attachments!)
  if (io) {
    const socketPayload = {
      eventType,
      issueId: String(issue._id),
      hostel: hostelCode,
      hostelId,
      status: issue.status,
      statusLabel: formatPublicStatusLabel(issue.status),
      category: issue.category,
      affectedResidentCount: Math.max((issue.confirmations || []).length, 1),
      latestAdminUpdate: issue.latestAdminUpdate || issue.adminReply || null,
      updatedAt: issue.updatedAt || new Date(),
    };
    const rooms = new Set();
    if (hostelCode) rooms.add(`hostel:${hostelCode}`);
    if (hostelId) rooms.add(`hostel:${hostelId}`);
    if (orgId) rooms.add(`org:${orgId}`);
    for (const room of rooms) {
      io.to(room).emit('community-issue:updated', socketPayload);
    }
  }

  if (!notifyResidents || !notificationTitle || !notificationMessage) {
    return { notifiedCount: 0 };
  }

  const excluded = new Set(excludeUserIds.filter(Boolean).map((id) => String(id)));
  const recipients = new Set();

  if (notifyWholeHostel && orgId && mongoose.connection.readyState === 1) {
    const studentFilter = { organizationId: issue.organizationId, isActive: { $ne: false } };
    if (issue.hostelId) studentFilter.hostelId = issue.hostelId;
    else if (issue.hostel) studentFilter.hostel = issue.hostel;
    const hostelStudents = await Student.find(studentFilter).select('userId').limit(500).lean();
    for (const s of hostelStudents) {
      if (s.userId) recipients.add(String(s.userId));
    }
  } else {
    if (issue.userId) recipients.add(String(issue.userId));
    for (const c of issue.confirmations || []) {
      if (c.userId) recipients.add(String(c.userId));
    }
  }

  for (const ex of excluded) recipients.delete(ex);
  const recipientIds = [...recipients].filter((id) => mongoose.Types.ObjectId.isValid(id));
  if (recipientIds.length === 0) return { notifiedCount: 0 };

  const docs = recipientIds.map((uid) => ({
    organizationId: issue.organizationId || null,
    hostelId: issue.hostelId || null,
    userId: new mongoose.Types.ObjectId(uid),
    hostel: hostelCode || 'MAIN',
    title: notificationTitle,
    message: notificationMessage,
    type: notificationType,
    entityType: 'community_issue',
    entityId: issue._id,
    actionUrl: `/student/dashboard?issues=open&issueId=${String(issue._id)}`,
  }));

  if (mongoose.connection.readyState === 1) {
    await Notification.insertMany(docs, { ordered: false }).catch(() => {});
  }

  if (io) {
    for (const uid of recipientIds) {
      io.to(uid).emit('notification', {
        title: notificationTitle,
        message: notificationMessage,
        type: notificationType,
        entityType: 'community_issue',
        entityId: String(issue._id),
      });
    }
  }

  return { notifiedCount: recipientIds.length };
}

module.exports = {
  ACTIVE_COMMUNITY_STATUSES,
  OPEN_GROUP_STATUSES,
  COMMON_ISSUE_CATEGORIES,
  normalizeCategory,
  normalizeScope,
  normalizeStatus,
  normalizeFloorToken,
  normalizeWingToken,
  normalizeTextTokens,
  inferFacilityToken,
  classifyPotentialCommon,
  buildIncidentKey,
  computeSimilarityScore,
  formatPublicStatusLabel,
  buildCommunicationTimeline,
  sanitizeCommunityIssue,
  broadcastCommunityIssueEvent,
};
