/**
 * Timezone & DST-Aware Date Range Utility
 *
 * Uses native Intl.DateTimeFormat for exact IANA timezone validation and
 * DST-accurate UTC boundary computation without third-party tzdata packages.
 */

const DEFAULT_TIMEZONE = 'Asia/Kolkata';
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_CUSTOM_RANGE_DAYS = 366;

const formatterCache = new Map();

function getFormatter(timezone) {
  let fmt = formatterCache.get(timezone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    if (formatterCache.size < 100) {
      formatterCache.set(timezone, fmt);
    }
  }
  return fmt;
}

/**
 * Strips descriptive labels such as " (IST)" and validates via Intl.DateTimeFormat.
 * Always falls back to 'Asia/Kolkata' for missing or invalid inputs.
 */
function sanitizeTimezone(tz) {
  if (typeof tz !== 'string') return DEFAULT_TIMEZONE;
  const cleaned = tz.replace(/\s*\([^)]*\)\s*$/g, '').trim();
  if (!cleaned) return DEFAULT_TIMEZONE;
  try {
    getFormatter(cleaned);
    return cleaned;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function getLocalParts(utcDate, timezone) {
  const parts = getFormatter(timezone).formatToParts(utcDate);
  const out = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      out[part.type] = Number(part.value);
    }
  }
  // Guard edge case where some runtimes emit hour=24 at midnight
  if (out.hour === 24) out.hour = 0;
  return out;
}

function getTimezoneOffsetMs(utcDate, timezone) {
  const parts = getLocalParts(utcDate, timezone);
  const asUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    0
  );
  const truncatedUtcMs = Math.floor(utcDate.getTime() / 1000) * 1000;
  return asUtcMs - truncatedUtcMs;
}

function zonedMidnightToUtc(year, month, day, timezone) {
  const nominalUtcMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  let offset = getTimezoneOffsetMs(new Date(nominalUtcMs), timezone);
  let candidateMs = nominalUtcMs - offset;

  const adjustedOffset = getTimezoneOffsetMs(new Date(candidateMs), timezone);
  if (adjustedOffset !== offset) {
    candidateMs = nominalUtcMs - adjustedOffset;
    const finalOffset = getTimezoneOffsetMs(new Date(candidateMs), timezone);
    if (finalOffset !== adjustedOffset) {
      candidateMs = nominalUtcMs - finalOffset;
    }
  }

  return new Date(candidateMs);
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toDateKey(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function parseDateKey(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(DATE_KEY_RE);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function shiftCalendarDays(ymd, deltaDays) {
  const d = new Date(Date.UTC(ymd.year, ymd.month - 1, ymd.day + deltaDays));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

function getMondayOfWeek(ymd) {
  const dow = new Date(Date.UTC(ymd.year, ymd.month - 1, ymd.day)).getUTCDay(); // 0=Sun..6=Sat
  const daysSinceMonday = (dow + 6) % 7;
  return shiftCalendarDays(ymd, -daysSinceMonday);
}

function getLastDayOfMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function formatDateKeyUtcToTz(dateInput, tz) {
  const timezone = sanitizeTimezone(tz);
  const dateObj = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
  const validDate = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;
  const parts = getLocalParts(validDate, timezone);
  const ymd = { year: parts.year, month: parts.month, day: parts.day };
  const monday = getMondayOfWeek(ymd);

  return {
    dateKey: toDateKey(ymd.year, ymd.month, ymd.day),
    weekStartKey: toDateKey(monday.year, monday.month, monday.day),
    monthKey: `${ymd.year}-${pad2(ymd.month)}`,
  };
}

function normalizePreset(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (!value) return 'last_7_days';
  if (value === 'daily' || value === 'day') return 'day';
  if (value === 'today') return 'today';
  if (value === 'yesterday') return 'yesterday';
  if (value === 'last_7_days' || value === '7d') return 'last_7_days';
  if (value === 'this_week' || value === 'weekly' || value === 'week') return 'this_week';
  if (value === 'last_30_days' || value === '30d') return 'last_30_days';
  if (value === 'this_month' || value === 'monthly' || value === 'month') return 'this_month';
  if (value === 'custom') return 'custom';
  return 'last_7_days';
}

/**
 * Resolves tenant-timezone-accurate, DST-aware UTC date bounds.
 * Supports presets: today, yesterday, last_7_days, this_week (Mon-Sun),
 * last_30_days, this_month (calendar month), and custom (from/to).
 */
function resolveDateRange(options = {}) {
  const {
    preset,
    period,
    granularity,
    from,
    to,
    anchorDate,
    date,
    timezone: rawTimezone,
    now = new Date(),
  } = options;

  const timezone = sanitizeTimezone(rawTimezone);
  const resolvedPreset = normalizePreset(preset || period || (from && to ? 'custom' : granularity));

  const explicitAnchor = parseDateKey(anchorDate || date);
  const anchorParts = explicitAnchor || (() => {
    const p = getLocalParts(now instanceof Date ? now : new Date(now), timezone);
    return { year: p.year, month: p.month, day: p.day };
  })();

  let startYmd;
  let endYmd;

  if (resolvedPreset === 'today' || resolvedPreset === 'day') {
    startYmd = anchorParts;
    endYmd = anchorParts;
  } else if (resolvedPreset === 'yesterday') {
    startYmd = shiftCalendarDays(anchorParts, -1);
    endYmd = startYmd;
  } else if (resolvedPreset === 'last_7_days') {
    startYmd = shiftCalendarDays(anchorParts, -6);
    endYmd = anchorParts;
  } else if (resolvedPreset === 'this_week') {
    startYmd = getMondayOfWeek(anchorParts);
    endYmd = shiftCalendarDays(startYmd, 6);
  } else if (resolvedPreset === 'last_30_days') {
    startYmd = shiftCalendarDays(anchorParts, -29);
    endYmd = anchorParts;
  } else if (resolvedPreset === 'this_month') {
    startYmd = { year: anchorParts.year, month: anchorParts.month, day: 1 };
    endYmd = {
      year: anchorParts.year,
      month: anchorParts.month,
      day: getLastDayOfMonth(anchorParts.year, anchorParts.month),
    };
  } else if (resolvedPreset === 'custom') {
    const parsedFrom = parseDateKey(from);
    const parsedTo = parseDateKey(to);
    if (!parsedFrom || !parsedTo) {
      const err = new Error('Custom date range requires valid YYYY-MM-DD from and to parameters.');
      err.statusCode = 400;
      throw err;
    }
    const fromUtc = Date.UTC(parsedFrom.year, parsedFrom.month - 1, parsedFrom.day);
    const toUtc = Date.UTC(parsedTo.year, parsedTo.month - 1, parsedTo.day);
    if (fromUtc > toUtc) {
      const err = new Error('Custom range start date (from) cannot be after end date (to).');
      err.statusCode = 400;
      throw err;
    }
    const spanDays = Math.round((toUtc - fromUtc) / 86400000) + 1;
    if (spanDays > MAX_CUSTOM_RANGE_DAYS) {
      const err = new Error(`Custom date range cannot exceed ${MAX_CUSTOM_RANGE_DAYS} days.`);
      err.statusCode = 400;
      throw err;
    }
    startYmd = parsedFrom;
    endYmd = parsedTo;
  } else {
    startYmd = shiftCalendarDays(anchorParts, -6);
    endYmd = anchorParts;
  }

  const startUtc = zonedMidnightToUtc(startYmd.year, startYmd.month, startYmd.day, timezone);
  const nextDayAfterEnd = shiftCalendarDays(endYmd, 1);
  const endUtcExclusive = zonedMidnightToUtc(
    nextDayAfterEnd.year,
    nextDayAfterEnd.month,
    nextDayAfterEnd.day,
    timezone
  );
  const endUtc = new Date(endUtcExclusive.getTime() - 1);

  const startDateKey = toDateKey(startYmd.year, startYmd.month, startYmd.day);
  const endDateKey = toDateKey(endYmd.year, endYmd.month, endYmd.day);

  return {
    preset: resolvedPreset === 'day' ? (preset || period || 'today') : resolvedPreset,
    timezone,
    startUtc,
    endUtc,
    start: startUtc,
    end: endUtc,
    endUtcExclusive,
    startDateKey,
    endDateKey,
    from: startDateKey,
    to: endDateKey,
  };
}

function getStartOfTodayUtc(tz, now = new Date()) {
  const timezone = sanitizeTimezone(tz);
  const p = getLocalParts(now instanceof Date ? now : new Date(now), timezone);
  return zonedMidnightToUtc(p.year, p.month, p.day, timezone);
}

function listDateKeysInRange(startDateKey, endDateKey) {
  const start = parseDateKey(startDateKey);
  const end = parseDateKey(endDateKey);
  if (!start || !end) return [];
  const keys = [];
  let cursor = start;
  const endMs = Date.UTC(end.year, end.month - 1, end.day);
  let guard = 0;
  while (Date.UTC(cursor.year, cursor.month - 1, cursor.day) <= endMs && guard < 400) {
    keys.push(toDateKey(cursor.year, cursor.month, cursor.day));
    cursor = shiftCalendarDays(cursor, 1);
    guard += 1;
  }
  return keys;
}

module.exports = {
  DEFAULT_TIMEZONE,
  sanitizeTimezone,
  resolveDateRange,
  formatDateKeyUtcToTz,
  getStartOfTodayUtc,
  listDateKeysInRange,
  parseDateKey,
};
