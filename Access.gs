/**
 * File: Access.gs
 * Version: v3.2.1
 * Revision date: 2026-10-27
 * Changes (v3.2.1):
 *   - Approval can be switched off (Config.gs → REQUIRE_STAFF_APPROVAL):
 *     every teacher is treated as approved; Staff Access says so.
 * Changes (v1.1.3):
 *   - Viewing as adds two teacher previews: "Teacher (approved)" and
 *     "Teacher (not yet approved)". The picker is grouped: Students,
 *     Teachers (the two previews), Specific teachers.
 *   - Log shows previews readably, e.g. "admin (as pending-teacher preview)".
 * Changes (v1.1.2):
 *   - Viewing as can now preview the student and news-anchor experience
 *     ("student" / "anchor"), not just a teacher. Student previews are
 *     faithful: no admin menus or rights until you return to yourself.
 *   - Admin-only functions check the real signed-in admin (realIsAdmin).
 * Changes (v1.1.1):
 *   - New file. Staff sign-in approval (adapted from the Club Sponsor
 *     Console): Profiles tab, needsProfile / pending / approved states,
 *     Staff Access and Manage Admins admin pages, Log tab, Viewing as,
 *     and the one-time setupStaffAccess() rollout helper.
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['Access.gs'] = { version: 'v3.2.1', date: '2026-10-27' };

/**
 * ============================================================
 * Announcements Central — Staff access, profiles, admins, log
 * ============================================================
 * ACCESS (teachers only; students and anchors are unchanged)
 * A teacher (@vbschools.com, not an admin) is in one of three states:
 *   needsProfile  no display name saved yet  -> can read, can't post
 *   pending       named, not yet approved    -> can read, can't post
 *   approved      named and Verified         -> full teacher access
 * Admins (Admins tab) are always approved.
 *
 * Reading (Today's Announcements, Broadcast Script) never needs approval.
 * Posting, editing, and deleting check approval on the server (Api.gs),
 * so hiding the Post tab isn't the only thing keeping a pending teacher out.
 *
 * Until the Profiles tab exists, approval is NOT enforced (everyone is
 * treated as approved), so deploying this before setupStaffAccess() can't
 * lock anyone out. Approval is also off while Config.gs →
 * REQUIRE_STAFF_APPROVAL is false (build and testing).
 *
 * ROLLOUT: run setupStaffAccess() once from the editor. It creates the
 * Profiles and Log tabs and approves everyone who has already posted.
 * They'll still be asked for their display name once, before posting.
 *
 * VIEWING AS: an admin can view the app as
 *   - any teacher with a profile, keeping admin rights. Posts made while
 *     viewing as a teacher are submitted as that teacher.
 *   - a preview role — student, news anchor, approved teacher, or teacher
 *     waiting for approval: an exact preview of what they see and can do;
 *     admin menus are hidden until you return to yourself. In the teacher
 *     previews you are the teacher, so anything you post is posted as you.
 * The Log records "admin (as …)". Reloading the page returns to yourself.
 */

const PROFILE_HEADERS_ = ['SignInEmail', 'DisplayName', 'ContactEmail', 'Verified', 'VerifiedBy', 'VerifiedAt', 'UpdatedAt'];
const PCOL_ = { EMAIL: 0, NAME: 1, CONTACT: 2, VERIFIED: 3, VERIFIED_BY: 4, VERIFIED_AT: 5, UPDATED_AT: 6 };
const LOG_HEADERS_ = ['Timestamp', 'Email', 'ActingAs', 'Action', 'Result', 'Details'];
const ADMIN_HEADERS_ = ['AdminEmail', 'Name', 'Comment'];
const VIEW_AS_SECONDS_ = 6 * 60 * 60;
// Viewing-as values for student previews (no "@", so never a real email).
const VIEW_AS_STUDENT_ = 'student';
const VIEW_AS_ANCHOR_ = 'anchor';
const VIEW_AS_TEACHER_ = 'teacher';
const VIEW_AS_TEACHER_PENDING_ = 'teacher_pending';
const VIEW_AS_PREVIEWS_ = [VIEW_AS_STUDENT_, VIEW_AS_ANCHOR_, VIEW_AS_TEACHER_, VIEW_AS_TEACHER_PENDING_];

/** Readable name of a viewing-as value, for the Log. */
function viewAsLabel_(value) {
  return {
    student: 'student preview', anchor: 'anchor preview',
    teacher: 'approved-teacher preview', teacher_pending: 'pending-teacher preview'
  }[value] || value;
}

/* ---------- Profiles ---------- */

var PROFILE_CACHE_ = null; // per-execution cache: { email: profile }

function profilesSheet_() {
  return getSpreadsheet_().getSheetByName(SHEET_NAMES.PROFILES);
}

/** Approval is enforced only once the Profiles tab exists. */
function accessEnforced_() {
  return !!profilesSheet_();
}

function readProfiles_() {
  if (PROFILE_CACHE_) return PROFILE_CACHE_;
  const map = {};
  const sheet = profilesSheet_();
  if (sheet && sheet.getLastRow() >= 2) {
    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, PROFILE_HEADERS_.length).getValues();
    rows.forEach(function (r, i) {
      const email = String(r[PCOL_.EMAIL] || '').toLowerCase().trim();
      if (!email || map[email]) return; // first row wins
      map[email] = {
        row: i + 2,
        signInEmail: email,
        displayName: String(r[PCOL_.NAME] || '').trim(),
        contactEmail: String(r[PCOL_.CONTACT] || '').trim(),
        verified: r[PCOL_.VERIFIED] === true || String(r[PCOL_.VERIFIED]).toUpperCase() === 'TRUE',
        verifiedBy: String(r[PCOL_.VERIFIED_BY] || ''),
        verifiedAt: toIsoDateTime_(r[PCOL_.VERIFIED_AT]),
        updatedAt: toIsoDateTime_(r[PCOL_.UPDATED_AT])
      };
    });
  }
  PROFILE_CACHE_ = map;
  return map;
}

function profileFor_(email) {
  return readProfiles_()[String(email || '').toLowerCase()] || null;
}

/** 'approved' | 'pending' | 'needsProfile' for a teacher email. */
function accessState_(email, isAdmin) {
  if (isAdmin || !REQUIRE_STAFF_APPROVAL || !accessEnforced_()) return 'approved';
  const p = profileFor_(email);
  if (!p || !p.displayName) return 'needsProfile';
  return p.verified ? 'approved' : 'pending';
}

/** Name to show for a submitter: profile name, else a name made from the email. */
function displayNameFor_(email) {
  const p = profileFor_(email);
  return (p && p.displayName) || friendlyNameFromEmail_(email);
}

/** "jennifer.mechling@vbschools.com" -> "Jennifer Mechling". */
function friendlyNameFromEmail_(email) {
  const local = String(email || '').split('@')[0];
  if (!local) return '';
  return local.split(/[._-]+/).filter(String).map(function (w) {
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' ');
}

/** Profile of the effective user (the viewed teacher while Viewing as). */
function getMyProfile() {
  const role = getMyRole();
  if (!role.isTeacher) throw new Error('Profiles are for staff accounts.');
  const p = profileFor_(role.email);
  return {
    signInEmail: role.email,
    displayName: p ? p.displayName : '',
    contactEmail: p ? p.contactEmail : '',
    accessState: (role.viewingAs && VIEW_AS_PREVIEWS_.indexOf(role.viewingAs) === -1)
      ? accessState_(role.email, false)   // a specific teacher
      : role.accessState,                 // yourself, or a preview role
    accessEnabled: accessEnforced_()
  };
}

function saveMyProfile(input) {
  const role = getMyRole();
  if (!role.isTeacher) throw new Error('Profiles are for staff accounts.');
  if (!accessEnforced_()) throw new Error('Profiles are not set up yet. Ask an admin to run setupStaffAccess.');

  const name = sanitizePlainText_(input && input.displayName).slice(0, 60);
  const contact = sanitizePlainText_(input && input.contactEmail).toLowerCase();
  if (!name) throw new Error('Please enter your display name.');
  if (contact && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) {
    throw new Error('That contact email doesn\'t look right.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10 * 1000);
  try {
    PROFILE_CACHE_ = null;
    const sheet = profilesSheet_();
    const existing = profileFor_(role.email);
    const now = new Date();
    if (existing) {
      sheet.getRange(existing.row, PCOL_.NAME + 1, 1, 2).setValues([[sheetSafe_(name), sheetSafe_(contact)]]);
      sheet.getRange(existing.row, PCOL_.UPDATED_AT + 1).setValue(now);
    } else {
      sheet.appendRow([role.email, sheetSafe_(name), sheetSafe_(contact), false, '', '', now]);
    }
    PROFILE_CACHE_ = null;
  } finally {
    lock.releaseLock();
  }
  logAction_(role, 'SaveProfile', 'Success', 'Name: ' + name + (contact ? ', contact: ' + contact : ''));
  return getMyProfile();
}

/* ---------- Staff Access (admins) ---------- */

/** The signed-in person is an admin (even while previewing as a student). */
function requireRealAdmin_() {
  const role = getMyRole();
  if (!role.realIsAdmin) throw new Error('Only admins can do that.');
  return role;
}

function getStaffAccessList() {
  requireRealAdmin_();
  const out = { pending: [], approved: [], accessEnabled: accessEnforced_(), approvalRequired: !!REQUIRE_STAFF_APPROVAL };
  const profiles = readProfiles_();
  Object.keys(profiles).forEach(function (email) {
    const p = profiles[email];
    const item = {
      email: email, displayName: p.displayName, contactEmail: p.contactEmail,
      verifiedBy: p.verifiedBy, verifiedAt: p.verifiedAt, updatedAt: p.updatedAt
    };
    (p.verified ? out.approved : out.pending).push(item);
  });
  const byName = function (a, b) {
    return (a.displayName || a.email).toLowerCase() < (b.displayName || b.email).toLowerCase() ? -1 : 1;
  };
  out.pending.sort(byName);
  out.approved.sort(byName);
  return out;
}

/**
 * Approves (approve=true) or revokes (false) a teacher. Approving an email
 * with no profile yet pre-approves it: they're asked for their name once.
 */
function setStaffAccess(email, approve) {
  const role = requireRealAdmin_();
  if (!accessEnforced_()) throw new Error('Staff access is not set up yet. Run setupStaffAccess first.');
  email = String(email || '').toLowerCase().trim();
  if (!isTeacherEmail_(email)) throw new Error('Enter a ' + TEACHER_DOMAIN + ' email address.');

  const lock = LockService.getScriptLock();
  lock.waitLock(10 * 1000);
  try {
    PROFILE_CACHE_ = null;
    const sheet = profilesSheet_();
    const p = profileFor_(email);
    const now = new Date();
    if (p) {
      sheet.getRange(p.row, PCOL_.VERIFIED + 1, 1, 3).setValues([[!!approve, role.realEmail, now]]);
    } else if (approve) {
      sheet.appendRow([email, '', '', true, role.realEmail, now, now]);
    } else {
      throw new Error('No profile found for ' + email + '.');
    }
    PROFILE_CACHE_ = null;
  } finally {
    lock.releaseLock();
  }
  logAction_(role, approve ? 'ApproveStaff' : 'RevokeStaff', 'Success', email);
  return getStaffAccessList();
}

/* ---------- Manage Admins (admins) ---------- */

function getAdminList() {
  const role = requireRealAdmin_();
  const sheet = getSheet_(SHEET_NAMES.ADMINS);
  const last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, 3).getValues()
    .map(function (r, i) {
      const email = String(r[0] || '').toLowerCase().trim();
      return { row: i + 2, email: email, name: String(r[1] || ''), comment: String(r[2] || ''), isYou: email === role.realEmail };
    })
    .filter(function (a) { return a.email; });
}

function addAdmin(input) {
  const role = requireRealAdmin_();
  const email = String(input && input.email || '').toLowerCase().trim();
  const name = sanitizePlainText_(input && input.name).slice(0, 60);
  const comment = sanitizePlainText_(input && input.comment).slice(0, 120);
  if (!isTeacherEmail_(email)) throw new Error('Admins must have a ' + TEACHER_DOMAIN + ' email address.');
  if (getAdminList().some(function (a) { return a.email === email; })) throw new Error(email + ' is already an admin.');

  ensureAdminHeaders_();
  getSheet_(SHEET_NAMES.ADMINS).appendRow([email, sheetSafe_(name), sheetSafe_(comment)]);
  logAction_(role, 'AddAdmin', 'Success', email);
  return getAdminList();
}

function removeAdmin(email) {
  const role = requireRealAdmin_();
  email = String(email || '').toLowerCase().trim();
  if (email === role.realEmail) throw new Error("You can't remove yourself.");

  const lock = LockService.getScriptLock();
  lock.waitLock(10 * 1000);
  try {
    const admins = getAdminList();
    if (admins.length <= 1) throw new Error("You can't remove the last admin.");
    const match = admins.filter(function (a) { return a.email === email; });
    if (!match.length) throw new Error(email + ' is not an admin.');
    // Delete bottom-up so row numbers stay valid.
    match.sort(function (a, b) { return b.row - a.row; }).forEach(function (a) {
      getSheet_(SHEET_NAMES.ADMINS).deleteRow(a.row);
    });
  } finally {
    lock.releaseLock();
  }
  logAction_(role, 'RemoveAdmin', 'Success', email);
  return getAdminList();
}

function ensureAdminHeaders_() {
  const sheet = getSheet_(SHEET_NAMES.ADMINS);
  const header = sheet.getRange(1, 1, 1, 3).getValues()[0];
  if (!header[1]) sheet.getRange(1, 2).setValue(ADMIN_HEADERS_[1]);
  if (!header[2]) sheet.getRange(1, 3).setValue(ADMIN_HEADERS_[2]);
}

/* ---------- Viewing as (admins) ---------- */

function viewAsKey_(adminEmail) {
  return 'viewas_' + String(adminEmail || '').toLowerCase();
}

function getViewAs_(adminEmail) {
  return CacheService.getScriptCache().get(viewAsKey_(adminEmail)) || '';
}

function clearViewAs_(email) {
  try { CacheService.getScriptCache().remove(viewAsKey_(email)); } catch (err) { /* ignore */ }
}

/**
 * Viewing-as choices, grouped for the header picker:
 * [{ label, options: [{ value, label }] }]
 */
function listViewAsOptions() {
  requireRealAdmin_();
  const profiles = readProfiles_();
  const people = Object.keys(profiles)
    .filter(function (e) { return profiles[e].displayName; })
    .map(function (e) { return { value: e, label: profiles[e].displayName }; })
    .sort(function (a, b) { return a.label.toLowerCase() < b.label.toLowerCase() ? -1 : 1; });
  const groups = [
    { label: 'Students', options: [
      { value: VIEW_AS_STUDENT_, label: 'Student' },
      { value: VIEW_AS_ANCHOR_, label: 'News Anchor' }
    ] },
    { label: 'Teachers', options: [
      { value: VIEW_AS_TEACHER_, label: 'Teacher (approved)' },
      { value: VIEW_AS_TEACHER_PENDING_, label: 'Teacher (not yet approved)' }
    ] }
  ];
  if (people.length) groups.push({ label: 'Specific teachers', options: people });
  return groups;
}

/**
 * Starts viewing as a preview role (VIEW_AS_PREVIEWS_) or a specific
 * teacher (email); '' returns to yourself. Returns the new role.
 */
function setViewAs(value) {
  const role = requireRealAdmin_();
  value = String(value || '').toLowerCase().trim();
  const cache = CacheService.getScriptCache();
  if (!value || value === role.realEmail) {
    cache.remove(viewAsKey_(role.realEmail));
    logAction_(role, 'ViewAs', 'Stopped', '');
  } else if (VIEW_AS_PREVIEWS_.indexOf(value) !== -1) {
    cache.put(viewAsKey_(role.realEmail), value, VIEW_AS_SECONDS_);
    logAction_(role, 'ViewAs', 'Started', viewAsLabel_(value));
  } else {
    if (!isTeacherEmail_(value) || !profileFor_(value)) throw new Error('No staff profile found for ' + value + '.');
    cache.put(viewAsKey_(role.realEmail), value, VIEW_AS_SECONDS_);
    logAction_(role, 'ViewAs', 'Started', value);
  }
  return getMyRole();
}

/* ---------- Log ---------- */

/**
 * Appends one row to the Log tab. Never throws (logging must never block
 * an action). Skipped if the Log tab doesn't exist yet.
 * @param {Object|string} roleOrEmail  role from getMyRole(), or an email
 */
function logAction_(roleOrEmail, action, result, details) {
  try {
    const sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.LOG);
    if (!sheet) return;
    const email = typeof roleOrEmail === 'string' ? roleOrEmail : roleOrEmail.realEmail;
    const actingAs = (typeof roleOrEmail === 'object' && roleOrEmail.viewingAs)
      ? 'admin (as ' + viewAsLabel_(roleOrEmail.viewingAs) + ')'
      : (typeof roleOrEmail === 'object' ? roleLabel_(roleOrEmail) : '');
    sheet.appendRow([new Date(), email, actingAs, action, result, sheetSafe_(String(details || '').slice(0, 500))]);
  } catch (err) {
    console.warn('Log write failed: ' + err);
  }
}

function roleLabel_(role) {
  if (role.isAdmin) return 'admin';
  if (role.isTeacher) return 'teacher' + (role.accessState !== 'approved' ? ' (' + role.accessState + ')' : '');
  if (role.isAnchor) return 'anchor';
  return 'student';
}

/** Logs a sign-in for staff and anchors (not every student page load). */
function logSignIn_(email) {
  try {
    email = String(email || '').toLowerCase();
    if (!email) return;
    if (isTeacherEmail_(email)) {
      const isAdmin = isEmailListedInTab_(email, SHEET_NAMES.ADMINS);
      logAction_(email, 'SignIn', 'Success', isAdmin ? 'admin' : 'teacher (' + accessState_(email, false) + ')');
    } else if (isStudentEmail_(email) && isEmailListedInTab_(email, SHEET_NAMES.ANCHORS)) {
      logAction_(email, 'SignIn', 'Success', 'anchor');
    }
  } catch (err) {
    console.warn('Sign-in log failed: ' + err);
  }
}

/** Stops a typed value from being read as a formula (=, +, -, @). */
function sheetSafe_(value) {
  const s = String(value == null ? '' : value);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/* ---------- One-time rollout (editor) ---------- */

/**
 * Run once from the editor. Safe to re-run: it never un-approves anyone.
 *   1. Creates the Profiles and Log tabs (if missing) and adds Name /
 *      Comment headers to the Admins tab.
 *   2. Approves everyone who has already posted an announcement, so
 *      current teachers keep posting (they'll be asked for a name once).
 * Creating the Profiles tab is what turns approval on.
 */
function setupStaffAccess() {
  requireScriptOwner_();
  const ss = getSpreadsheet_();
  const notes = [];

  let log = ss.getSheetByName(SHEET_NAMES.LOG);
  if (!log) {
    log = ss.insertSheet(SHEET_NAMES.LOG);
    log.getRange(1, 1, 1, LOG_HEADERS_.length).setValues([LOG_HEADERS_]).setFontWeight('bold');
    log.setFrozenRows(1);
    notes.push('Created the ' + SHEET_NAMES.LOG + ' tab.');
  }

  ensureAdminHeaders_();

  let sheet = profilesSheet_();
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAMES.PROFILES);
    sheet.getRange(1, 1, 1, PROFILE_HEADERS_.length).setValues([PROFILE_HEADERS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    notes.push('Created the ' + SHEET_NAMES.PROFILES + ' tab (approval is now on).');
  }

  PROFILE_CACHE_ = null;
  const existing = readProfiles_();
  const now = new Date();
  const owner = Session.getEffectiveUser().getEmail();
  const posters = {};
  readAnnouncementRows_().forEach(function (r) {
    const email = String(r[COL.SUBMITTER_EMAIL] || '').toLowerCase().trim();
    if (isTeacherEmail_(email)) posters[email] = true;
  });

  const newRows = [];
  let approvedExisting = 0;
  Object.keys(posters).sort().forEach(function (email) {
    const p = existing[email];
    if (!p) {
      newRows.push([email, '', '', true, 'setup (' + owner + ')', now, now]);
    } else if (!p.verified) {
      sheet.getRange(p.row, PCOL_.VERIFIED + 1, 1, 3).setValues([[true, 'setup (' + owner + ')', now]]);
      approvedExisting++;
    }
  });
  if (newRows.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, PROFILE_HEADERS_.length).setValues(newRows);
  }
  PROFILE_CACHE_ = null;

  notes.push('Approved ' + (newRows.length + approvedExisting) + ' teacher(s) who have already posted ' +
    '(' + newRows.length + ' new profile row(s), ' + approvedExisting + ' existing).');
  notes.push('Admins on the ' + SHEET_NAMES.ADMINS + ' tab are always approved.');
  logAction_(owner, 'SetupStaffAccess', 'Success', notes.join(' '));
  console.log(['Staff access setup'].concat(notes).join('\n'));
}
