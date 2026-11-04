/**
 * File: Auth.gs
 * Version: v3.4.2
 * Revision date: 2026-10-27
 * Changes (v3.4.2):
 *   - No pending-approval badge while approval is turned off.
 * Changes (v3.4.1):
 *   - Admin roles carry demoEnabled (for the Admin menu's demo switch).
 * Changes (v1.3.3):
 *   - Teacher previews for Viewing as (teacherPreviewRole_): an approved
 *     teacher, or a teacher waiting for approval. No admin rights; the
 *     admin is the teacher (their own email).
 * Changes (v1.3.2):
 *   - Viewing as a student or news anchor returns that role exactly
 *     (studentPreviewRole_). Every role now has realIsAdmin, which admin
 *     tools check, so an admin can always switch back.
 * Changes (v1.3.1):
 *   - Roles now carry staff approval (accessState, from Access.gs) and
 *     Viewing as: an admin's role can point at another teacher (email)
 *     while realEmail and admin rights stay the admin's.
 *   - canSubmit requires approval. Removed the old "Rev 1.1" note.
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['Auth.gs'] = { version: 'v3.4.2', date: '2026-10-27' };

/**
 * ============================================================
 * Announcements Central — Authentication & Roles
 * ============================================================
 * No manual login. Identity comes entirely from the signed-in
 * Google account (Session.getActiveUser()), which works because
 * the web app is deployed with access limited to the VBCPS domain.
 *
 * Role rules:
 *   - Email ends in @vbschools.com  -> Teacher
 *       - also listed on Admins tab -> Admin (full access, always approved)
 *       - otherwise needs an approved profile to post (Access.gs)
 *   - Email ends in @vbstudents.com -> Student
 *       - also listed on Anchors tab -> Anchor (Broadcast Script + edit-today)
 *
 * role.email is who the app acts as (the viewed teacher while an admin is
 * Viewing as); role.realEmail is always the signed-in person.
 */

function getCurrentUserEmail_() {
  const email = Session.getActiveUser().getEmail();
  if (!email) {
    throw new Error(
      'We could not identify your Google account. Please make sure you are ' +
      'signed into your school Google account in this browser, then reload.'
    );
  }
  return email.toLowerCase().trim();
}

function isTeacherEmail_(email) {
  return email.indexOf(TEACHER_DOMAIN.toLowerCase()) !== -1 &&
    email.endsWith(TEACHER_DOMAIN.toLowerCase());
}

function isStudentEmail_(email) {
  return email.endsWith(STUDENT_DOMAIN.toLowerCase());
}

/** Checks column A of a tab for a matching email address. */
function isEmailListedInTab_(email, tabName) {
  const sheet = getSheet_(tabName);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  const values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < values.length; i++) {
    const rowEmail = String(values[i][0] || '').toLowerCase().trim();
    if (rowEmail && rowEmail === email) return true;
  }
  return false;
}

/**
 * Returns the current user's role object. Called by the client on load,
 * and internally by every server function that needs to check permissions.
 */
function getMyRole() {
  const realEmail = getCurrentUserEmail_();

  if (isTeacherEmail_(realEmail)) {
    const isAdmin = isEmailListedInTab_(realEmail, SHEET_NAMES.ADMINS);
    const viewingAs = isAdmin ? getViewAs_(realEmail) : '';
    if (viewingAs === VIEW_AS_STUDENT_ || viewingAs === VIEW_AS_ANCHOR_) {
      return studentPreviewRole_(realEmail, viewingAs);
    }
    if (viewingAs === VIEW_AS_TEACHER_ || viewingAs === VIEW_AS_TEACHER_PENDING_) {
      return teacherPreviewRole_(realEmail, viewingAs);
    }
    const email = viewingAs || realEmail;
    const accessState = accessState_(realEmail, isAdmin);
    const approved = accessState === 'approved';
    return {
      email: email,
      realEmail: realEmail,
      viewingAs: viewingAs,
      displayName: displayNameFor_(email),
      realDisplayName: displayNameFor_(realEmail),
      baseType: 'teacher',
      isTeacher: true,
      isStudent: false,
      isAdmin: isAdmin,
      realIsAdmin: isAdmin,
      isAnchor: false,
      accessEnabled: accessEnforced_(),
      accessState: accessState,
      viewedAccessState: viewingAs ? accessState_(viewingAs, false) : accessState,
      pendingCount: isAdmin ? countPendingStaff_() : 0,
      demoEnabled: isAdmin ? demoEnabled_() : true,
      canSubmit: approved,
      canViewAll: isAdmin,
      canEditAll: isAdmin
    };
  }

  if (isStudentEmail_(realEmail)) {
    const isAnchor = isEmailListedInTab_(realEmail, SHEET_NAMES.ANCHORS);
    return {
      email: realEmail,
      realEmail: realEmail,
      viewingAs: '',
      displayName: '',
      baseType: 'student',
      isTeacher: false,
      isStudent: true,
      isAdmin: false,
      realIsAdmin: false,
      isAnchor: isAnchor,
      accessEnabled: false,
      accessState: 'approved',
      canSubmit: false,
      canViewAll: false,
      canEditAll: false
    };
  }

  throw new Error(
    'Access denied. Announcements Central is only available to Salem High ' +
    'School staff (@vbschools.com) and students (@vbstudents.com).'
  );
}

/**
 * An admin previewing as a student ('student') or news anchor ('anchor').
 * Exactly the student/anchor role — no admin menus or rights — except
 * realIsAdmin stays true so the admin can switch back.
 */
function studentPreviewRole_(realEmail, kind) {
  const isAnchor = kind === VIEW_AS_ANCHOR_;
  return {
    email: realEmail,
    realEmail: realEmail,
    viewingAs: kind,
    displayName: isAnchor ? 'a news anchor' : 'a student',
    realDisplayName: displayNameFor_(realEmail),
    baseType: 'student',
    isTeacher: false,
    isStudent: true,
    isAdmin: false,
    realIsAdmin: true,
    isAnchor: isAnchor,
    accessEnabled: false,
    accessState: 'approved',
    viewedAccessState: 'approved',
    pendingCount: 0,
    canSubmit: false,
    canViewAll: false,
    canEditAll: false
  };
}

/**
 * An admin previewing as an ordinary teacher: 'teacher' (approved) or
 * 'teacher_pending' (waiting for approval). The admin is the teacher (their
 * own email, so posts are their own) with no admin rights, except
 * realIsAdmin stays true so they can switch back.
 */
function teacherPreviewRole_(realEmail, kind) {
  const approved = kind === VIEW_AS_TEACHER_;
  const state = approved ? 'approved' : 'pending';
  return {
    email: realEmail,
    realEmail: realEmail,
    viewingAs: kind,
    displayName: approved ? 'an approved teacher' : 'a teacher waiting for approval',
    realDisplayName: displayNameFor_(realEmail),
    baseType: 'teacher',
    isTeacher: true,
    isStudent: false,
    isAdmin: false,
    realIsAdmin: true,
    isAnchor: false,
    accessEnabled: accessEnforced_(),
    accessState: state,
    viewedAccessState: state,
    pendingCount: 0,
    canSubmit: approved,
    canViewAll: false,
    canEditAll: false
  };
}

/** Number of teachers waiting for approval (shown to admins). */
function countPendingStaff_() {
  if (!REQUIRE_STAFF_APPROVAL || !accessEnforced_()) return 0;
  const profiles = readProfiles_();
  return Object.keys(profiles).filter(function (e) {
    return profiles[e].displayName && !profiles[e].verified;
  }).length;
}
