/**
 * File: SharePointImport.gs
 * Version: v3.1.1
 * Revision date: 2026-10-27
 * Changes (v3.1.1):
 *   - New file. Admin ▸ Import from SharePoint: one-way sync from the
 *     Announcements v2 SharePoint list (CSV export) with ID-based dedup.
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['SharePointImport.gs'] = { version: 'v3.1.1', date: '2026-10-27' };

/**
 * ============================================================
 * Announcements Central — Import from SharePoint (Announcements v2)
 * ============================================================
 * One-way: SharePoint → this app. The browser reads the CSV, cleans each
 * row (same sanitizer and ALL-CAPS fix as posting), and sends the rows
 * here. Nothing is trusted from the browser: rows are re-validated and
 * re-sanitized, and the plan is recomputed when Import is clicked.
 *
 * MATCHING: by SharePoint's list item ID. Row "ID 57" is announcement
 * SP-57 here, so edits in SharePoint update it instead of duplicating it.
 *
 * RULES (decided 2026-10-27)
 *   - New ID              → added.
 *   - Known ID, changed   → updated; SharePoint wins (overwrites edits made
 *                           here; the preview flags those rows first).
 *                           Blank Broadcast Notes / Created By in SharePoint
 *                           never erase values that exist here.
 *   - Known ID, same      → left alone.
 *   - Deleted here        → stays deleted (not brought back).
 *   - Missing from export → left alone (imports never delete).
 *   - No title / dates    → skipped and listed.
 *   - Internal / External columns are ignored.
 *
 * ONE-TIME: the 16 rows imported by hand on 2026-10-27 have IDs SP-001 …
 * SP-016 (zero-padded, not real SharePoint IDs). The first import that
 * contains a matching title + start date re-keys each one to SP-<real ID>.
 */

const SP_PREFIX_ = 'SP-';
const SP_LEGACY_ID_ = /^SP-0\d+$/;          // SP-001 … (hand import)
const SP_IMPORTER_ = 'SharePoint import';   // LastEditedBy value for imported changes
const SP_MAX_ROWS_ = 2000;

/** Admin ▸ Import from SharePoint ▸ Preview. Changes nothing. */
function previewSharePointImport(rows) {
  requireImportAdmin_();
  return planSharePointImport_(rows).preview;
}

/** Admin ▸ Import from SharePoint ▸ Import. Returns the applied summary. */
function applySharePointImport(rows) {
  const role = requireImportAdmin_();
  const lock = LockService.getScriptLock();
  lock.waitLock(30 * 1000);
  try {
    const plan = planSharePointImport_(rows);
    const p = plan.preview;
    const work = p.counts.added + p.counts.updated + p.counts.rekeyed;
    if (!work) return { counts: p.counts, message: 'Nothing to import — everything already matches.' };

    const sheet = getSheet_(SHEET_NAMES.ANNOUNCEMENTS);
    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HHmm');
    const backup = sheet.copyTo(getSpreadsheet_());
    backup.setName(SHEET_NAMES.ANNOUNCEMENTS + ' backup ' + stamp);

    const now = new Date();
    plan.actions.forEach(function (a) {
      const r = a.incoming;
      if (a.kind === 'add') {
        sheet.appendRow([
          a.newId, sheetSafe_(r.title), r.body, r.start, r.end, sheetSafe_(r.notes),
          '', '', r.submitter, now, STATUS_ACTIVE, SP_IMPORTER_, now
        ]);
        return;
      }
      const sheetRow = a.rowIndex + 2;
      if (a.newId) sheet.getRange(sheetRow, COL.ID + 1).setValue(a.newId);          // legacy re-key
      if (a.kind === 'update') {
        sheet.getRange(sheetRow, COL.TITLE + 1, 1, 5).setValues([[
          sheetSafe_(r.title), r.body, r.start, r.end, sheetSafe_(a.finalNotes)
        ]]);
        if (a.finalSubmitter !== a.existing.submitterEmail) {
          sheet.getRange(sheetRow, COL.SUBMITTER_EMAIL + 1).setValue(a.finalSubmitter);
        }
        sheet.getRange(sheetRow, COL.LAST_EDITED_BY + 1, 1, 2).setValues([[SP_IMPORTER_, now]]);
      }
    });

    const c = p.counts;
    const message = 'Imported from SharePoint: ' + c.added + ' added, ' + c.updated + ' updated' +
      (c.rekeyed ? ', ' + c.rekeyed + ' matched to their SharePoint IDs' : '') +
      ', ' + c.unchanged + ' unchanged' + (c.skipped ? ', ' + c.skipped + ' skipped' : '') +
      '. Backup saved as tab "' + backup.getName() + '".';
    logAction_(role, 'SharePointImport', 'Success', message);
    scheduleDocRebuild_();
    return { counts: c, message: message };
  } finally {
    lock.releaseLock();
  }
}

function requireImportAdmin_() {
  const role = getMyRole();
  if (!role.isAdmin) throw new Error('Only admins can import from SharePoint.');
  return role;
}

/**
 * Works out what an import would do.
 * @param {Object[]} rows  [{ spId, title, body, start, end, notes, createdBy }]
 * @return {{ preview: Object, actions: Object[] }}
 */
function planSharePointImport_(rows) {
  if (!Array.isArray(rows)) throw new Error('No rows received. Choose the CSV file again.');
  if (rows.length > SP_MAX_ROWS_) throw new Error('That file has ' + rows.length + ' rows; the limit is ' + SP_MAX_ROWS_ + '.');

  const sheetRows = readAnnouncementRows_();
  const byId = {};
  const legacy = []; // unclaimed SP-0xx rows
  sheetRows.forEach(function (r, i) {
    const a = rowToAnnouncement_(r);
    const entry = { rowIndex: i, a: a };
    byId[String(a.id)] = entry;
    if (SP_LEGACY_ID_.test(String(a.id))) legacy.push(entry);
  });
  const nameToEmail = profileNameIndex_();

  const counts = { added: 0, updated: 0, rekeyed: 0, unchanged: 0, skipped: 0, deletedHere: 0, overwrites: 0 };
  const list = [];
  const actions = [];
  const seen = {};

  rows.forEach(function (raw, n) {
    const r = cleanIncomingRow_(raw, nameToEmail);
    const label = { line: n + 2, spId: r.spId, title: r.title || '(no title)', start: r.start, end: r.end };

    if (r.problem) { counts.skipped++; list.push(Object.assign(label, { kind: 'skip', reason: r.problem })); return; }
    if (seen[r.spId]) { counts.skipped++; list.push(Object.assign(label, { kind: 'skip', reason: 'ID ' + r.spId + ' appears twice in the file (the first one is used)' })); return; }
    seen[r.spId] = true;

    const id = SP_PREFIX_ + r.spId;
    let entry = byId[id];
    let rekeyFrom = '';
    if (!entry) {
      // One-time: claim a hand-imported SP-0xx row with the same title + start date.
      const key = matchKey_(r.title, r.start);
      const i = legacy.findIndex(function (e) { return matchKey_(e.a.title, e.a.startDate) === key; });
      if (i !== -1) { entry = legacy.splice(i, 1)[0]; rekeyFrom = entry.a.id; }
    }

    if (!entry) {
      counts.added++;
      actions.push({ kind: 'add', newId: id, incoming: r });
      list.push(Object.assign(label, { kind: 'add' }));
      return;
    }

    const ex = entry.a;
    if (ex.status === STATUS_DELETED) {
      counts.deletedHere++;
      list.push(Object.assign(label, { kind: 'deleted', reason: 'Deleted here — not brought back' }));
      return;
    }

    const finalNotes = r.notes || ex.broadcastNotes;
    const finalSubmitter = r.submitter || ex.submitterEmail;
    const changes = [];
    if (r.title !== ex.title) changes.push('title');
    if (normHtml_(r.body) !== normHtml_(ex.body)) changes.push('body');
    if (r.start !== ex.startDate) changes.push('start date');
    if (r.end !== ex.endDate) changes.push('end date');
    if (finalNotes !== ex.broadcastNotes) changes.push('broadcast notes');
    if (finalSubmitter !== ex.submitterEmail) changes.push('posted by');

    const editedHereBy = (ex.lastEditedBy && ex.lastEditedBy !== SP_IMPORTER_) ? ex.lastEditedBy : '';
    const action = {
      kind: changes.length ? 'update' : 'same', rowIndex: entry.rowIndex, existing: ex, incoming: r,
      newId: rekeyFrom ? id : '', finalNotes: finalNotes, finalSubmitter: finalSubmitter
    };
    if (rekeyFrom) counts.rekeyed++;
    if (changes.length) {
      counts.updated++;
      if (editedHereBy) counts.overwrites++;
      actions.push(action);
      list.push(Object.assign(label, {
        kind: 'update', changes: changes, rekeyFrom: rekeyFrom,
        overwrites: editedHereBy ? 'Overwrites changes made here by ' + editedHereBy : ''
      }));
    } else {
      counts.unchanged++;
      if (rekeyFrom) actions.push(action);
      list.push(Object.assign(label, { kind: 'same', rekeyFrom: rekeyFrom }));
    }
  });

  return { preview: { counts: counts, rows: list, total: rows.length }, actions: actions };
}

/** Validates and re-sanitizes one row from the browser. Adds .problem when unusable. */
function cleanIncomingRow_(raw, nameToEmail) {
  raw = raw || {};
  const r = {
    spId: String(raw.spId == null ? '' : raw.spId).trim(),
    title: sanitizePlainText_(raw.title).replace(/\s+/g, ' ').trim(),
    body: sanitizeHtml_(String(raw.body || '')).replace(/[\t\r\n]+/g, ' ').trim(),
    start: validIso_(raw.start),
    end: validIso_(raw.end),
    notes: sanitizePlainText_(raw.notes).replace(/\s+/g, ' ').trim(),
    submitter: '',
    problem: ''
  };
  const by = String(raw.createdBy || '');
  const email = by.match(/[^\s,;#<>"]+@[^\s,;#<>"]+\.[a-z]{2,}/i);
  if (email) r.submitter = email[0].toLowerCase();
  else if (by.trim()) r.submitter = nameToEmail[by.trim().toLowerCase()] || '';

  if (!/^\d+$/.test(r.spId)) r.problem = 'Missing or invalid SharePoint ID';
  else if (!r.title) r.problem = 'No title';
  else if (!htmlHasText_(r.body)) r.problem = 'No body text';
  else if (!r.start || !r.end) r.problem = 'Missing or unreadable Start / End date';
  else if (r.end < r.start) r.problem = 'End date is before Start date';
  return r;
}

function validIso_(s) {
  s = String(s || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = dateOnly_(s);
  return isNaN(d.getTime()) ? '' : toIsoDate_(d);
}

function htmlHasText_(html) {
  return String(html || '').replace(/<[^>]*>/g, '').replace(/&#?[a-z0-9]+;/gi, ' ').trim().length > 0;
}

/**
 * Comparable form of a body. Equivalent HTML written differently (e.g.
 * "&#58;" vs ":", "&#160;" vs "&nbsp;" vs a non-breaking space, extra
 * whitespace) compares equal, so only real edits count as changes.
 */
function normHtml_(html) {
  return String(html || '')
    .replace(/&#x([0-9a-f]+);/gi, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function (m, d) { return String.fromCharCode(Number(d)); })
    .replace(/&nbsp;/gi, ' ').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ').replace(/>\s+</g, '><').replace(/\s+</g, '<').replace(/>\s+/g, '>')
    .trim();
}

function matchKey_(title, start) {
  return String(title || '').toLowerCase().replace(/\s+/g, ' ').trim() + '|' + String(start || '');
}

/** display name (lowercase) → sign-in email, from the Profiles tab. */
function profileNameIndex_() {
  const map = {};
  try {
    const profiles = readProfiles_();
    Object.keys(profiles).forEach(function (email) {
      const n = (profiles[email].displayName || '').toLowerCase().trim();
      if (n && !map[n]) map[n] = email;
    });
  } catch (err) { /* no Profiles tab yet */ }
  return map;
}
