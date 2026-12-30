/**
 * File: SheetService.gs
 * Version: v3.5.1
 * Revision date: 2026-12-30
 * Changes (last 3 update days):
 *   2026-12-30 — Bodies are sanitized when read; validIso_() moved here from the import.
 *   2026-10-28 — Days column (N): an announcement can run only on chosen weekdays
 *                (Mon–Fri) between its Start and End. isActiveToday_() checks the day.
 *   2026-10-27 — Demo announcements hidden while turned off; old "Rev 1.1" note removed.
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['SheetService.gs'] = { version: 'v3.5.1', date: '2026-12-30' };

/**
 * ============================================================
 * Announcements Central — Sheet Data Access
 * ============================================================
 * Column layout of the "Announcements" tab (row 1 = headers):
 *   A: ID              F: BroadcastNotes   K: Status
 *   B: Title           G: MediaURL         L: LastEditedBy
 *   C: Body (HTML)     H: MediaType        M: LastEditedAt
 *   D: StartDate       I: SubmitterEmail
 *   E: EndDate         J: Timestamp        N: Days (blank = every day)
 */

const COL = {
  ID: 0, TITLE: 1, BODY: 2, START_DATE: 3, END_DATE: 4,
  BROADCAST_NOTES: 5, MEDIA_URL: 6, MEDIA_TYPE: 7,
  SUBMITTER_EMAIL: 8, TIMESTAMP: 9, STATUS: 10,
  LAST_EDITED_BY: 11, LAST_EDITED_AT: 12,
  DAYS: 13   // N: "Mon,Wed" = only those weekdays; blank = every day
};

const STATUS_ACTIVE = 'Active';
const STATUS_DELETED = 'Deleted';

/** Reads every row (minus header) from the Announcements tab as raw arrays. */
function readAnnouncementRows_() {
  const sheet = getSheet_(SHEET_NAMES.ANNOUNCEMENTS);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const lastCol = Math.max(sheet.getLastColumn(), 14);
  return sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
}

/** Converts a raw sheet row into a clean JS object for the client. */
function rowToAnnouncement_(row) {
  return {
    id: String(row[COL.ID]),
    title: String(row[COL.TITLE] || ''),
    body: sanitizeHtml_(String(row[COL.BODY] || '')), // rows can be typed straight into the Sheet
    startDate: toIsoDate_(row[COL.START_DATE]),
    endDate: toIsoDate_(row[COL.END_DATE]),
    broadcastNotes: String(row[COL.BROADCAST_NOTES] || ''),
    mediaUrl: String(row[COL.MEDIA_URL] || ''),
    mediaType: String(row[COL.MEDIA_TYPE] || ''),
    submitterEmail: String(row[COL.SUBMITTER_EMAIL] || ''),
    timestamp: toIsoDateTime_(row[COL.TIMESTAMP]),
    status: String(row[COL.STATUS] || STATUS_ACTIVE),
    lastEditedBy: String(row[COL.LAST_EDITED_BY] || ''),
    lastEditedAt: toIsoDateTime_(row[COL.LAST_EDITED_AT]),
    days: normalizeDays_(row[COL.DAYS])
  };
}

/* ---------- Run days (column N) ---------- */

const RUN_DAYS_ = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const WEEKDAY_NAMES_ = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * "mon, wed" / ["Mon","Wed"] / "Monday;Wednesday" → "Mon,Wed" (Mon–Fri
 * order, no repeats). Blank or nothing valid → "" (every day).
 */
function normalizeDays_(value) {
  const parts = Array.isArray(value) ? value : String(value == null ? '' : value).split(/[\s,;\/]+/);
  const picked = {};
  parts.forEach(function (p) {
    const key = String(p).trim().slice(0, 3).toLowerCase();
    RUN_DAYS_.forEach(function (d) { if (d.toLowerCase() === key) picked[d] = true; });
  });
  return RUN_DAYS_.filter(function (d) { return picked[d]; }).join(',');
}

/** True if the announcement runs on this date (in its range, and on one of its days). */
function runsOnDate_(announcement, date) {
  const day = dateOnly_(date);
  const start = dateOnly_(announcement.startDate);
  const end = dateOnly_(announcement.endDate);
  if (!(day >= start && day <= end)) return false;
  if (!announcement.days) return true;
  return announcement.days.split(',').indexOf(WEEKDAY_NAMES_[day.getDay()]) !== -1;
}

/** True if at least one of the chosen days falls between start and end. */
function daysFitRange_(startIso, endIso, days) {
  if (!days) return true;
  const start = dateOnly_(startIso), end = dateOnly_(endIso);
  for (let d = start, n = 0; d <= end && n < 7; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), n++) {
    if (days.split(',').indexOf(WEEKDAY_NAMES_[d.getDay()]) !== -1) return true;
  }
  return false;
}

/** Returns all Active announcements as clean objects. */
/**
 * All non-deleted announcements. Demo announcements (TestData.gs) are left
 * out while they're turned off, unless includeDemo is true.
 */
function getActiveAnnouncements_(includeDemo) {
  const hideDemo = !includeDemo && !demoEnabled_();
  return readAnnouncementRows_()
    .map(rowToAnnouncement_)
    .filter(function (a) {
      return a.status !== STATUS_DELETED && !(hideDemo && isTestRowId_(a.id));
    });
}

/** Finds the 0-based row index (within the raw rows array) for a given ID. */
function findAnnouncementRowIndex_(rows, id) {
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][COL.ID]) === String(id)) return i;
  }
  return -1;
}

function toIsoDate_(value) {
  if (!value) return '';
  const d = (value instanceof Date) ? value : new Date(value);
  if (isNaN(d.getTime())) return '';
  // Store/return as YYYY-MM-DD (date-only, no time/timezone drift)
  const y = d.getFullYear();
  const m = ('0' + (d.getMonth() + 1)).slice(-2);
  const day = ('0' + d.getDate()).slice(-2);
  return y + '-' + m + '-' + day;
}

/** Strict YYYY-MM-DD check for dates sent by the browser; '' if it isn't one. */
function validIso_(s) {
  s = String(s || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = dateOnly_(s);
  return isNaN(d.getTime()) ? '' : toIsoDate_(d);
}

/** Same idea as toIsoDate_, but for full timestamp columns (Timestamp,
 * LastEditedAt). Returns '' instead of throwing on blank/invalid values. */
function toIsoDateTime_(value) {
  if (!value) return '';
  const d = (value instanceof Date) ? value : new Date(value);
  if (isNaN(d.getTime())) return '';
  return d.toISOString();
}

/** Parses a YYYY-MM-DD (or Date) into a local midnight Date object. */
function dateOnly_(value) {
  if (value instanceof Date) {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  const str = String(value);
  const parts = str.split('-');
  if (parts.length === 3) {
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }
  const d = new Date(str);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function sameDate_(a, b) {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
}

function daysBetween_(from, to) {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

/** Runs today: Start ≤ today ≤ End, and today is one of its days (if limited). */
function isActiveToday_(announcement) {
  return runsOnDate_(announcement, new Date());
}
