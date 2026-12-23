const mongoose = require('mongoose');

function collectCandidateIdentifiers(target) {
  const candidates = [];
  if (target === null || target === undefined) return candidates;

  if (
    typeof target === 'string' ||
    target instanceof mongoose.Types.ObjectId ||
    mongoose.isValidObjectId?.(target)
  ) {
    const str = String(target).trim();
    if (str) candidates.push(str);
    return candidates;
  }

  if (typeof target === 'object') {
    if (target.hostelId) candidates.push(String(target.hostelId).trim());
    if (target.hostel) candidates.push(String(target.hostel).trim());
    if (target.code) candidates.push(String(target.code).trim());
    if (target.name) candidates.push(String(target.name).trim());
    // Only treat _id as a hostel ID when the object is a Hostel document
    if (
      target._id &&
      (target.code !== undefined || target.laundryConfig !== undefined || target.floors !== undefined)
    ) {
      candidates.push(String(target._id).trim());
    }
  }

  return candidates.filter(Boolean);
}

function getAllowedEntries(req) {
  const user = req?.user;
  const tenant = req?.tenant;
  if (!user) return { unrestricted: false, entries: [] };

  if (tenant?.isSuperAdmin || user.isSuperAdmin || user.role === 'super_admin') {
    return { unrestricted: true, entries: ['all'] };
  }
  if (user.isPrimaryAdmin || ['OWNER', 'ORGANIZATION_OWNER'].includes(tenant?.role)) {
    return { unrestricted: true, entries: ['all'] };
  }

  const rawAccess =
    Array.isArray(tenant?.hostelAccess) && tenant.hostelAccess.length > 0
      ? tenant.hostelAccess
      : Array.isArray(user.hostels) && user.hostels.length > 0
      ? user.hostels
      : [];

  const normalized = rawAccess.map((v) => String(v || '').trim()).filter(Boolean);

  if (normalized.some((v) => v.toLowerCase() === 'all')) {
    return { unrestricted: true, entries: ['all'] };
  }

  if (user.activeHostelId) {
    const ahId = String(user.activeHostelId).trim();
    if (ahId && !normalized.includes(ahId)) {
      normalized.push(ahId);
    }
  }

  if (normalized.length === 0 && user.role === 'admin') {
    return { unrestricted: true, entries: ['all'] };
  }

  return { unrestricted: false, entries: normalized };
}

/**
 * Verifies whether req.user / req.tenant is permitted to access target hostel or branch-scoped record.
 */
function assertHostelAccess(req, target) {
  if (!req?.user) return false;
  const { unrestricted, entries } = getAllowedEntries(req);
  if (unrestricted) return true;
  if (entries.length === 0) return false;

  const candidates = collectCandidateIdentifiers(target);
  if (candidates.length === 0) return false;

  const lowerEntries = new Set(entries.map((e) => e.toLowerCase()));
  return candidates.some((c) => lowerEntries.has(c.toLowerCase()));
}

/**
 * Returns structured branch scope constraints for list queries when user is branch-restricted.
 */
function getScopedHostelFilter(req) {
  const { unrestricted, entries } = getAllowedEntries(req);
  if (unrestricted) return null;

  const objectIds = [];
  const codes = [];
  for (const entry of entries) {
    if (/^[0-9a-fA-F]{24}$/.test(entry)) {
      objectIds.push(new mongoose.Types.ObjectId(entry));
    } else {
      codes.push(entry, entry.toUpperCase());
    }
  }

  return {
    entries,
    objectIds,
    codes: [...new Set(codes)],
  };
}

module.exports = {
  assertHostelAccess,
  getScopedHostelFilter,
  getAllowedEntries,
};
