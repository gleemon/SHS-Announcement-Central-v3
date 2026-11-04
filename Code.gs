/**
 * File: Code.gs
 * Version: v3.6.2
 * Revision date: 2026-11-03
 * Changes (last 3 update days):
 *   2026-11-03 — Embed mode: ?embed=1 (also true / yes) and ?view=<page>; embedded page
 *                views aren't logged as sign-ins; live /exec address passed to the page;
 *                getEmbedInfo() for Admin ▸ Embed Codes.
 *   2026-10-27 — Added SharePointImport.gs and TestData.gs to the version report.
 *   2026-10-22 — showFileVersions() and getAboutInfo() share collectFileVersions_();
 *                Help.html and ClubMeetings.gs in the version report.
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['Code.gs'] = { version: 'v3.6.2', date: '2026-11-03' };

/**
 * ============================================================
 * Announcements Central — Entry Point
 * ============================================================
 */

function doGet(e) {
  const params = (e && e.parameter) || {};
  const embed = isEmbedRequest_(e);

  // A fresh page load always starts as yourself (ends any Viewing as).
  // Staff/anchor sign-ins are logged, except embedded page views (Google
  // Sites / Canvas), which would flood the Log. Neither may block the page.
  try {
    const email = Session.getActiveUser().getEmail();
    if (email) {
      clearViewAs_(email.toLowerCase());
      if (!embed) logSignIn_(email);
    }
  } catch (err) {
    console.warn('doGet sign-in bookkeeping failed: ' + err);
  }

  // Embed mode and starting page, from the URL: …/exec?embed=1&view=today
  const template = HtmlService.createTemplateFromFile('Index');
  template.embed = embed;
  template.startView = /^[a-z-]{2,20}$/.test(String(params.view || '')) ? String(params.view) : '';
  template.liveUrl = liveWebAppUrl_();
  return template.evaluate()
    .setTitle('Salem High School Announcements Central')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** True for ?embed=1, ?embed=true, or ?embed=yes. */
function isEmbedRequest_(e) {
  const v = String(((e && e.parameter) || {}).embed || '').toLowerCase();
  return v === '1' || v === 'true' || v === 'yes';
}

/**
 * The live /exec address: Config.gs → WEB_APP_URL, or (if blank) the
 * running deployment's address when it is an /exec URL. '' if unknown.
 */
function liveWebAppUrl_() {
  const configured = String(WEB_APP_URL || '').trim();
  if (configured) return configured.replace(/\?.*$/, '');
  try {
    const url = ScriptApp.getService().getUrl() || '';
    return /\/exec$/.test(url) ? url : '';
  } catch (err) {
    return '';
  }
}

/** Admin ▸ Embed Codes: the live address and the pages ?view= can open. */
function getEmbedInfo() {
  const role = getMyRole();
  if (!role.realIsAdmin) throw new Error('Only admins can open Embed Codes.');
  const configured = String(WEB_APP_URL || '').trim();
  const url = liveWebAppUrl_();
  return {
    url: url,
    source: configured ? 'config' : (url ? 'detected' : ''),
    workspaceForm: /\/a\/macros\//.test(url),
    views: [
      { value: 'today',  label: "Today's Announcements (everyone)" },
      { value: 'script', label: 'Broadcast Script (staff and anchors)' },
      { value: 'submit', label: 'Post Announcement (staff)' },
      { value: 'mine',   label: 'My Announcements (staff)' }
    ]
  };
}

/**
 * Lets HTML files include other HTML files (partials) at template-eval time.
 * Usage in a template: <?!= include('Stylesheet'); ?>
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/** Returns the target Spreadsheet (bound or by ID). */
function getSpreadsheet_() {
  return SPREADSHEET_ID
    ? SpreadsheetApp.openById(SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
}

/** Returns a named sheet/tab, throwing a clear error if it's missing. */
function getSheet_(name) {
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(name);
  if (!sheet) {
    throw new Error(
      'Missing sheet tab "' + name + '". Check the SETUP_GUIDE and confirm ' +
      'your spreadsheet has tabs named exactly: Announcements, Anchors, Admins.'
    );
  }
  return sheet;
}

/**
 * ============================================================
 * File version report
 * ============================================================
 * Run from the Apps Script editor: choose showFileVersions in the
 * function dropdown, click Run, and open the Execution log.
 *
 *  - .gs files report the version they register right under their
 *    header (FILE_VERSIONS_). A file that doesn't register is an old copy.
 *  - .html files are read directly from their header comment.
 *
 * Safe to leave in place: it only writes to the log and returns nothing.
 */

// Every file that should exist in the project, in display order.
const PROJECT_GS_FILES_ = [
  'Code.gs', 'Config.gs', 'Auth.gs', 'SheetService.gs',
  'RotationService.gs', 'Sanitize.gs', 'DriveService.gs', 'Api.gs',
  'DocExport.gs', 'ScriptSegments.gs', 'Access.gs', 'ClubMeetings.gs',
  'TestData.gs', 'SharePointImport.gs'
];
const PROJECT_HTML_FILES_ = ['Index', 'Stylesheet', 'JavaScript', 'Help'];

/**
 * Every project file's version: [{ file, version, date, note }].
 * note is '' when the file is fine.
 */
function collectFileVersions_() {
  const registry = (typeof FILE_VERSIONS_ === 'object' && FILE_VERSIONS_) || {};
  const rows = [];

  PROJECT_GS_FILES_.forEach(function (name) {
    const entry = registry[name];
    rows.push(entry
      ? { file: name, version: entry.version, date: entry.date, note: '' }
      : { file: name, version: '?', date: '?', note: 'NO VERSION FOUND - outdated copy?' });
  });

  PROJECT_HTML_FILES_.forEach(function (name) {
    const fileName = name + '.html';
    let raw;
    try {
      raw = HtmlService.createTemplateFromFile(name).getRawContent();
    } catch (err) {
      rows.push({ file: fileName, version: '?', date: '?', note: 'FILE MISSING (check exact name)' });
      return;
    }
    const v = raw.match(/Version:\s*(v\d+\.\d+\.\d+)/);
    const d = raw.match(/Revision date:\s*(\d{4}-\d{2}-\d{2})/);
    rows.push({ file: fileName, version: v ? v[1] : '?', date: d ? d[1] : '?',
      note: v ? '' : 'NO VERSION FOUND - outdated copy?' });
  });

  // Anything registered that isn't in the expected list (e.g. a renamed file).
  Object.keys(registry).forEach(function (name) {
    if (PROJECT_GS_FILES_.indexOf(name) === -1) {
      rows.push({ file: name, version: registry[name].version, date: registry[name].date, note: 'not in expected file list' });
    }
  });
  return rows;
}

function showFileVersions() {
  const rows = collectFileVersions_().map(function (r) { return [r.file, r.version, r.date, r.note]; });

  const header = ['File', 'Version', 'Revised', 'Notes'];
  const widths = header.map(function (h, i) {
    return Math.max.apply(null, [h.length].concat(rows.map(function (r) { return String(r[i]).length; })));
  });
  const line = function (cells) {
    return cells.map(function (c, i) { return String(c).padEnd(widths[i]); }).join('  ').trimEnd();
  };

  const problems = rows.filter(function (r) { return r[3]; }).length;
  const out = [
    'Announcements Central - file versions',
    line(header),
    line(widths.map(function (w) { return '-'.repeat(w); }))
  ].concat(rows.map(line)).concat([
    '',
    problems ? problems + ' file(s) need attention.' : 'All files report a version.',
    'appsscript.json has no version header (JSON does not allow comments).'
  ]);
  console.log(out.join('\n'));
}

/** Help ▸ About: credits and the file version list. Any signed-in user. */
function getAboutInfo() {
  getMyRole(); // signed-in VBCPS users only
  const rows = collectFileVersions_();
  const majors = {};
  rows.forEach(function (r) {
    const m = String(r.version).match(/^v(\d+)\./);
    if (m) majors[m[1]] = true;
  });
  return {
    appName: 'Announcements Central',
    school: 'Salem High School',
    release: Object.keys(majors).length === 1 ? 'v' + Object.keys(majors)[0] : '',
    credits: APP_CREDITS,
    files: rows
  };
}
