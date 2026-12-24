const Organization = require('../models/Organization');
const Hostel = require('../models/Hostel');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const FeatureUsageDaily = require('../models/FeatureUsageDaily');
const { resolveDateRange } = require('../utils/timezone');
const { isValidFeatureKey } = require('../constants/featureRegistry');
const mongoose = require('mongoose');

const CSV_FORMULA_PREFIX = /^[=+\-@\t\r]/;

function escapeCsv(val) {
  if (val === null || val === undefined) return '""';
  let str = String(val);
  // Neutralize CSV formula injection (Excel/Sheets DDE/formula execution)
  if (CSV_FORMULA_PREFIX.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

async function writeChunkWithBackpressure(res, chunk, state) {
  if (state.closed || res.destroyed || res.writableEnded) return false;
  const ok = res.write(chunk);
  if (!ok) {
    await new Promise((resolve) => {
      const cleanup = () => {
        res.removeListener('drain', onDrain);
        res.removeListener('close', onClose);
        resolve();
      };
      const onDrain = () => cleanup();
      const onClose = () => {
        state.closed = true;
        cleanup();
      };
      res.once('drain', onDrain);
      res.once('close', onClose);
    });
  }
  return !state.closed && !res.destroyed;
}

async function streamCursorRows(res, headerLine, cursor, rowFormatter) {
  const state = { closed: false };
  const onDisconnect = () => {
    state.closed = true;
    cursor.close().catch(() => {});
  };
  if (typeof res.once === 'function') {
    res.once('close', onDisconnect);
  }

  try {
    if (!(await writeChunkWithBackpressure(res, headerLine, state))) return;
    for await (const doc of cursor) {
      if (state.closed || res.destroyed) break;
      const line = rowFormatter(doc);
      if (!(await writeChunkWithBackpressure(res, line, state))) break;
    }
    if (!state.closed && !res.destroyed && !res.writableEnded) {
      res.end();
    }
  } finally {
    if (typeof res.removeListener === 'function') {
      res.removeListener('close', onDisconnect);
    }
    await cursor.close().catch(() => {});
  }
}

const reportExportService = {
  async streamReportToCsv(reportType, query, res) {
    // Graceful fallback if called as (reportType, res)
    if (!res && query && typeof query.setHeader === 'function') {
      res = query;
      query = {};
    }

    const filename = `${reportType}_export_${Date.now()}.csv`;
    if (reportType === 'organizations') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      const cursor = Organization.find({ isDeleted: false }).sort({ createdAt: -1 }).lean().cursor();
      await streamCursorRows(
        res,
        'Organization Name,Slug,Contact Email,Phone,City,Status,Created At\n',
        cursor,
        (doc) =>
          [
            escapeCsv(doc.name),
            escapeCsv(doc.slug),
            escapeCsv(doc.contactEmail),
            escapeCsv(doc.phone),
            escapeCsv(doc.city),
            escapeCsv(doc.status),
            escapeCsv(doc.createdAt ? new Date(doc.createdAt).toISOString() : ''),
          ].join(',') + '\n'
      );
      return;
    }

    if (reportType === 'hostels') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      const cursor = Hostel.find({ isDeleted: false }).sort({ createdAt: -1 }).lean().cursor();
      await streamCursorRows(
        res,
        'Hostel Name,Code,Organization ID,Address,Capacity,Total Rooms,Gender Type,Status\n',
        cursor,
        (doc) =>
          [
            escapeCsv(doc.name),
            escapeCsv(doc.code),
            escapeCsv(doc.organizationId),
            escapeCsv(doc.address),
            escapeCsv(doc.capacity),
            escapeCsv(doc.totalRooms),
            escapeCsv(doc.genderType),
            escapeCsv(doc.status),
          ].join(',') + '\n'
      );
      return;
    }

    if (reportType === 'users') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      const cursor = User.find().select('-password -refreshTokens').sort({ createdAt: -1 }).lean().cursor();
      await streamCursorRows(
        res,
        'Name,Email,Username,Role,Organization ID,Status,Created At\n',
        cursor,
        (doc) =>
          [
            escapeCsv(doc.name),
            escapeCsv(doc.email),
            escapeCsv(doc.username),
            escapeCsv(doc.role),
            escapeCsv(doc.activeOrganizationId),
            escapeCsv(doc.isActive ? 'Active' : 'Deactivated'),
            escapeCsv(doc.createdAt ? new Date(doc.createdAt).toISOString() : ''),
          ].join(',') + '\n'
      );
      return;
    }

    if (reportType === 'audit_logs') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      const cursor = AuditLog.find().sort({ createdAt: -1 }).limit(5000).lean().cursor();
      await streamCursorRows(
        res,
        'Timestamp,Actor Name,Actor Email,Action,Entity Type,Entity ID,Organization ID,IP Address\n',
        cursor,
        (doc) =>
          [
            escapeCsv(doc.createdAt ? new Date(doc.createdAt).toISOString() : ''),
            escapeCsv(doc.actorName),
            escapeCsv(doc.actorEmail),
            escapeCsv(doc.action),
            escapeCsv(doc.entityType),
            escapeCsv(doc.entityId),
            escapeCsv(doc.organizationId),
            escapeCsv(doc.ipAddress),
          ].join(',') + '\n'
      );
      return;
    }

    if (reportType === 'feature_usage' || reportType === 'feature-usage') {
      const range = resolveDateRange({
        preset: query?.preset || query?.period || 'last_30_days',
        from: query?.from,
        to: query?.to,
        timezone: query?.timezone,
      });
      const filter = {
        dateKey: { $gte: range.startDateKey, $lte: range.endDateKey },
      };
      if (query?.organizationId && mongoose.Types.ObjectId.isValid(String(query.organizationId))) {
        filter.organizationId = new mongoose.Types.ObjectId(String(query.organizationId));
      }
      if (query?.hostelId && mongoose.Types.ObjectId.isValid(String(query.hostelId))) {
        filter.hostelId = new mongoose.Types.ObjectId(String(query.hostelId));
      }
      if (query?.featureKey && isValidFeatureKey(String(query.featureKey).trim().toLowerCase())) {
        filter.featureKey = String(query.featureKey).trim().toLowerCase();
      }

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      const cursor = FeatureUsageDaily.find(filter)
        .sort({ dateKey: -1, totalEvents: -1 })
        .lean()
        .cursor();
      await streamCursorRows(
        res,
        'Date,Week Start,Month,Timezone,Organization ID,Hostel ID,Feature Key,Opens,Clicks,Actions,Total Events\n',
        cursor,
        (doc) =>
          [
            escapeCsv(doc.dateKey),
            escapeCsv(doc.weekStartKey),
            escapeCsv(doc.monthKey),
            escapeCsv(doc.timezone),
            escapeCsv(doc.organizationId || ''),
            escapeCsv(doc.hostelId || ''),
            escapeCsv(doc.featureKey),
            escapeCsv(doc.opens ?? 0),
            escapeCsv(doc.clicks ?? 0),
            escapeCsv(doc.actions ?? 0),
            escapeCsv(doc.totalEvents ?? 0),
          ].join(',') + '\n'
      );
      return;
    }

    throw new Error(`Unsupported report type '${reportType}'`);
  },
};

module.exports = { reportExportService, escapeCsv };
