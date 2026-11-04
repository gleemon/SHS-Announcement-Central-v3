/**
 * File: TestData.gs
 * Version: v3.2.1
 * Revision date: 2026-10-27
 * Changes (v3.2.1):
 *   - Demo announcements switch: demoEnabled_() / setDemoEnabled(). When off,
 *     sample rows are hidden everywhere (getActiveAnnouncements_ skips them).
 *   - refreshDemoAnnouncements(): Admin ▸ Refresh Demo Announcements runs the
 *     date refresh from the app (admins; no backup tab from the menu).
 *   - The refresh returns its report (shift, rows, message) as well as logging it.
 * Changes (v3.1.1):
 *   - New file. previewTestDates() / refreshTestDates(): move the sample
 *     announcements (IDs starting TEST- or IMPORT-) so they line up with
 *     today, keeping the tier spread the sample file was designed with.
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['TestData.gs'] = { version: 'v3.2.1', date: '2026-10-27' };

/**
 * ============================================================
 * Announcements Central — Refresh sample data
 * ============================================================
 * Test_Announcements.tsv was built around one "test day" so that it shows
 * every Broadcast Script tier, the 12-item cap, future rows, and an expired
 * row. As real days pass, those dates go stale. These tools shift every
 * sample row by the same number of days so the test day becomes today.
 *
 *   previewTestDates()  — shows the shift and the resulting tiers; changes nothing.
 *   refreshTestDates()  — backs up the Announcements tab, then writes the new dates.
 *   Admin ▸ Refresh Demo Announcements (web app) does the same refresh,
 *   without a backup tab (it only moves sample rows' dates).
 *
 * DEMO SWITCH: Admin ▸ Disable / Enable Demo Announcements hides or shows
 * every sample row everywhere (app, Broadcast Script, Docs). Stored in
 * Script Properties (DEMO_ENABLED); on by default.
 *
 * Only rows whose ID starts with one of TEST_ID_PREFIXES_ are touched.
 * Real announcements are never changed.
 *
 * How the shift is found: the sample row TEST_ANCHOR_ID_ ("Early Dismissal
 * Today") is a one-day announcement on the test day, so its Start Date IS
 * the test day. If that row is missing, the last refresh date (saved in
 * Script Properties) is used, then TEST_DESIGNED_FOR_.
 */

const TEST_ID_PREFIXES_ = ['TEST-', 'IMPORT-'];
const TEST_ANCHOR_ID_ = 'TEST-03';
const TEST_DESIGNED_FOR_ = '2026-10-09';        // the day Test_Announcements.tsv was built for
const TEST_BASE_PROP_ = 'TEST_DATA_BASE_DATE';
const DEMO_ENABLED_PROP_ = 'DEMO_ENABLED';

function previewTestDates() {
  console.log(refreshTestDates_(false, true).message);
}

function refreshTestDates() {
  requireScriptOwner_();
  console.log(refreshTestDates_(true, true).message);
}

/* ---------- Demo switch ---------- */

var DEMO_ENABLED_CACHE_ = null; // per-execution

/** True unless an admin has turned demo announcements off. */
function demoEnabled_() {
  if (DEMO_ENABLED_CACHE_ === null) {
    DEMO_ENABLED_CACHE_ = PropertiesService.getScriptProperties().getProperty(DEMO_ENABLED_PROP_) !== 'false';
  }
  return DEMO_ENABLED_CACHE_;
}

/** Number of sample rows in the sheet (any status except Deleted). */
function countDemoRows_() {
  return readAnnouncementRows_().filter(function (r) {
    return isTestRowId_(r[COL.ID]) && String(r[COL.STATUS]) !== STATUS_DELETED;
  }).length;
}

/** Admin ▸ Enable / Disable Demo Announcements. Returns the new role. */
function setDemoEnabled(on) {
  const role = requireRealAdmin_();
  PropertiesService.getScriptProperties().setProperty(DEMO_ENABLED_PROP_, on ? 'true' : 'false');
  DEMO_ENABLED_CACHE_ = !!on;
  logAction_(role, on ? 'EnableDemo' : 'DisableDemo', 'Success', countDemoRows_() + ' sample row(s)');
  scheduleDocRebuild_();
  return getMyRole();
}

/** Admin ▸ Refresh Demo Announcements. Returns { shift, count, message }. */
function refreshDemoAnnouncements() {
  const role = requireRealAdmin_();
  const result = refreshTestDates_(true, false);
  if (result.count) {
    logAction_(role, 'RefreshDemo', 'Success', result.count + ' sample rows shifted ' + result.shift + ' day(s)');
  }
  return { shift: result.shift, count: result.count, message: result.summary };
}

function isTestRowId_(id) {
  id = String(id || '');
  return TEST_ID_PREFIXES_.some(function (p) { return id.indexOf(p) === 0; });
}

function addDays_(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

/**
 * Shared by the editor tools and the Admin menu.
 * @param {boolean} write   false = preview only
 * @param {boolean} backup  copy the Announcements tab before writing
 * @return {{shift:number, count:number, message:string, summary:string}}
 */
function refreshTestDates_(write, backup) {
  const sheet = getSheet_(SHEET_NAMES.ANNOUNCEMENTS);
  const rows = readAnnouncementRows_();
  const tests = [];
  rows.forEach(function (r, i) {
    if (isTestRowId_(r[COL.ID])) tests.push({ index: i, row: r });
  });
  if (!tests.length) {
    const none = 'No demo announcements found (IDs starting with ' + TEST_ID_PREFIXES_.join(' or ') + '). Nothing to do.';
    return { shift: 0, count: 0, message: none, summary: none };
  }

  // Work out the current test day.
  let base = '', baseFrom = '';
  const anchor = tests.filter(function (t) { return String(t.row[COL.ID]) === TEST_ANCHOR_ID_; })[0];
  if (anchor && toIsoDate_(anchor.row[COL.START_DATE])) {
    base = toIsoDate_(anchor.row[COL.START_DATE]);
    baseFrom = TEST_ANCHOR_ID_ + "'s Start Date";
  } else {
    const saved = PropertiesService.getScriptProperties().getProperty(TEST_BASE_PROP_);
    base = saved || TEST_DESIGNED_FOR_;
    baseFrom = saved ? 'the last refresh' : 'the date the sample file was built for';
  }

  const today = dateOnly_(new Date());
  const shift = daysBetween_(dateOnly_(base), today);

  // New dates for every sample row (rows with an unreadable date are left alone).
  const plan = tests.map(function (t) {
    const s = toIsoDate_(t.row[COL.START_DATE]);
    const e = toIsoDate_(t.row[COL.END_DATE]);
    return {
      index: t.index,
      id: String(t.row[COL.ID]),
      title: String(t.row[COL.TITLE] || ''),
      oldStart: s, oldEnd: e,
      newStart: s ? addDays_(dateOnly_(s), shift) : null,
      newEnd: e ? addDays_(dateOnly_(e), shift) : null
    };
  });

  // What today's views will look like after the shift.
  const shifted = {};
  plan.forEach(function (p) { shifted[p.id] = p; });
  const after = getActiveAnnouncements_(true).map(function (a) {
    const p = shifted[a.id];
    if (!p || !p.newStart || !p.newEnd) return a;
    const copy = {};
    for (const k in a) copy[k] = a[k];
    copy.startDate = toIsoDate_(p.newStart);
    copy.endDate = toIsoDate_(p.newEnd);
    return copy;
  });
  const sampleAfter = after.filter(function (a) { return isTestRowId_(a.id); });
  const runningToday = sampleAfter.filter(isActiveToday_).length;
  const script = computeBroadcastScript_(after);
  const tierCount = { 1: 0, 2: 0, 3: 0, 4: 0 };
  script.forEach(function (a) { if (isTestRowId_(a.id)) tierCount[a.tier]++; });

  const lines = [
    (write ? 'Refreshing' : 'PREVIEW (nothing changed)') + ' — sample announcement dates',
    plan.length + ' sample rows found. Test day was ' + base + ' (from ' + baseFrom + ').',
    shift === 0
      ? 'The sample data already lines up with today. No change needed.'
      : 'Shifting every sample row ' + (shift > 0 ? 'forward ' : 'back ') + Math.abs(shift) + ' day(s) so the test day becomes ' + toIsoDate_(today) + '.',
    '',
    'After the shift (sample rows only):',
    '  Running today on Today\'s Announcements: ' + runningToday,
    '  Broadcast Script: Must Read ' + tierCount[1] + ', Ends Tomorrow ' + tierCount[2] +
      ', In Rotation ' + tierCount[3] + ', If Time Allows ' + tierCount[4] + ' (12-item cap applies)',
    '',
    'ID           Old start → end           New start → end           Title'
  ];
  plan.slice(0, 8).forEach(function (p) {
    lines.push(p.id.padEnd(13) + (p.oldStart + ' → ' + p.oldEnd).padEnd(26) +
      ((p.newStart ? toIsoDate_(p.newStart) : '?') + ' → ' + (p.newEnd ? toIsoDate_(p.newEnd) : '?')).padEnd(26) +
      (p.title.length > 34 ? p.title.slice(0, 34) + '…' : p.title));
  });
  if (plan.length > 8) lines.push('... and ' + (plan.length - 8) + ' more');

  let summary = shift === 0
    ? 'Demo announcements already line up with today. Nothing changed.'
    : plan.length + ' demo announcements moved ' + (shift > 0 ? 'forward ' : 'back ') + Math.abs(shift) +
      ' day(s) so they line up with today. Running today: ' + runningToday + '.';

  if (write && shift !== 0) {
    let backupName = '';
    if (backup) {
      const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HHmm');
      const copy = sheet.copyTo(getSpreadsheet_());
      copy.setName(SHEET_NAMES.ANNOUNCEMENTS + ' backup ' + stamp);
      backupName = copy.getName();
    }

    plan.forEach(function (p) {
      if (!p.newStart || !p.newEnd) return;
      sheet.getRange(p.index + 2, COL.START_DATE + 1, 1, 2)
        .setValues([[p.newStart, p.newEnd]])
        .setNumberFormat('yyyy-mm-dd');
    });
    PropertiesService.getScriptProperties().setProperty(TEST_BASE_PROP_, toIsoDate_(today));
    scheduleDocRebuild_();
    if (backup) {
      logAction_(Session.getEffectiveUser().getEmail(), 'RefreshTestDates', 'Success',
        plan.length + ' sample rows shifted ' + shift + ' day(s) to ' + toIsoDate_(today));
    }
    lines.push('', 'Done.' + (backupName ? ' Backup saved as tab "' + backupName + '" (delete it once you are happy).' : ''),
      'The Google Docs will rebuild in about a minute.');
    if (!demoEnabled_()) summary += ' (Demo announcements are currently turned off.)';
  } else if (write) {
    lines.push('', 'Nothing written.');
  } else if (shift !== 0) {
    lines.push('', 'To apply, run refreshTestDates. A backup copy of the Announcements tab is made first.');
  }
  return { shift: shift, count: plan.length, message: lines.join('\n'), summary: summary };
}
