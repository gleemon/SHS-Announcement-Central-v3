/**
 * File: Api.gs
 * Version: v3.6.1
 * Revision date: 2026-10-28
 * Changes (last 3 update days):
 *   2026-10-28 — Run days: posts and full edits accept Days (Mon–Fri, blank =
 *                every day), checked against Start / End; lists return days.
 *   2026-10-27 — deleteAnnouncements(ids) bulk delete; isDemo flag on All
 *                Announcements rows; "add your name" points to My Profile.
 *   2026-10-22 — getTodaysAnnouncements returns { items, clubMeetings }.
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['Api.gs'] = { version: 'v3.6.1', date: '2026-10-28' };

/**
 * ============================================================
 * Announcements Central — Client-Facing API
 * ============================================================
 * Every function here is called from the browser via google.script.run.
 * Each one re-derives the caller's role server-side — never trust role
 * information sent up from the client.
 */

/** Sorts ascending by EndDate ("ending today first, farther out below"). */
function byEndDateAscending_(list) {
  return list.slice().sort(function (a, b) {
    return dateOnly_(a.endDate).getTime() - dateOnly_(b.endDate).getTime();
  });
}

/**
 * For lists that include past, present, and future announcements together
 * (All Announcements / My Announcements): currently-active-or-upcoming items
 * come first, ending-soonest first (same rule as Today's Announcements).
 * Already-expired items are appended after, most-recently-expired first,
 * so browsing history doesn't bury what's actually running right now.
 */
function sortAdminList_(list) {
  const today = dateOnly_(new Date());
  const upcoming = [];
  const expired = [];
  list.forEach(function (a) {
    if (dateOnly_(a.endDate) >= today) upcoming.push(a); else expired.push(a);
  });
  upcoming.sort(function (a, b) { return dateOnly_(a.endDate) - dateOnly_(b.endDate); });
  expired.sort(function (a, b) { return dateOnly_(b.endDate) - dateOnly_(a.endDate); });
  return upcoming.concat(expired);
}

/** Labels column N "Days" the first time any announcement uses it. */
function ensureDaysHeader_(sheet) {
  const cell = sheet.getRange(1, COL.DAYS + 1);
  if (!cell.getValue()) cell.setValue('Days');
}

/** Teacher may change this post: admins always; owners only when approved. */
function canManagePost_(role, announcement) {
  if (role.isAdmin) return true;
  return role.isTeacher && role.canSubmit &&
    String(announcement.submitterEmail || '').toLowerCase() === role.email;
}

/** Clear message for a teacher who can't post yet. */
function notApprovedMessage_(role) {
  if (role.accessState === 'needsProfile') {
    return 'Please add your name on My Profile first. An admin will then approve your account for posting.';
  }
  if (role.accessState === 'pending') {
    return 'Your account is waiting for admin approval. You can post once an admin approves you.';
  }
  return 'You do not have permission to post announcements.';
}

/**
 * Today's Announcements — { items: Title + Body for anything active today,
 * clubMeetings: today's club meetings }.
 * Visible to all Teachers and all Students (including Anchors).
 */
function getTodaysAnnouncements() {
  getMyRole(); // any signed-in Teacher or Student may view this

  const today = getActiveAnnouncements_().filter(isActiveToday_);
  const sorted = byEndDateAscending_(today);

  return {
    items: sorted.map(function (a) {
      return { id: a.id, title: a.title, body: a.body };
    }),
    clubMeetings: getTodaysClubMeetings_()
  };
}

/**
 * All Announcements / Admin view — full detail on every active announcement.
 * Visible to Admins only.
 */
function getAllAnnouncementsFull() {
  const role = getMyRole();
  if (!role.canViewAll) {
    throw new Error('You do not have permission to view All Announcements.');
  }

  const all = getActiveAnnouncements_();
  const sorted = sortAdminList_(all);

  return sorted.map(function (a) {
    return {
      id: a.id,
      title: a.title,
      body: a.body,
      broadcastNotes: a.broadcastNotes,
      mediaUrl: a.mediaUrl,
      mediaType: a.mediaType,
      startDate: a.startDate,
      endDate: a.endDate,
      days: a.days,
      submitterEmail: a.submitterEmail,
      submitterName: displayNameFor_(a.submitterEmail),
      timestamp: a.timestamp,
      lastEditedBy: a.lastEditedBy,
      lastEditedAt: a.lastEditedAt,
      isDemo: isTestRowId_(a.id),
      canEdit: canManagePost_(role, a)
    };
  });
}

/**
 * Bulk soft-delete (Admin ▸ All Announcements). Admins only.
 * @param {string[]} ids
 * @return {{ deleted: number, missing: number }}
 */
function deleteAnnouncements(ids) {
  const role = getMyRole();
  if (!role.isAdmin) throw new Error('Only admins can delete in bulk.');
  ids = (ids || []).map(String).filter(String);
  if (!ids.length) return { deleted: 0, missing: 0 };
  if (ids.length > 500) throw new Error('Please delete 500 or fewer at a time.');

  const lock = LockService.getScriptLock();
  lock.waitLock(20 * 1000);
  let deleted = 0, missing = 0;
  const titles = [];
  try {
    const sheet = getSheet_(SHEET_NAMES.ANNOUNCEMENTS);
    const rows = readAnnouncementRows_();
    const now = new Date();
    ids.forEach(function (id) {
      const i = findAnnouncementRowIndex_(rows, id);
      if (i === -1 || String(rows[i][COL.STATUS]) === STATUS_DELETED) { missing++; return; }
      sheet.getRange(i + 2, COL.STATUS + 1).setValue(STATUS_DELETED);
      sheet.getRange(i + 2, COL.LAST_EDITED_BY + 1, 1, 2).setValues([[role.realEmail, now]]);
      titles.push(String(rows[i][COL.TITLE]));
      deleted++;
    });
  } finally {
    lock.releaseLock();
  }
  logAction_(role, 'BulkDelete', 'Success', deleted + ' deleted: ' + titles.join('; '));
  scheduleDocRebuild_();
  return { deleted: deleted, missing: missing };
}

/**
 * My Announcements — a Teacher's own submissions (any date), so they can
 * find and edit/delete things they've posted.
 */
function getMyAnnouncements() {
  const role = getMyRole();
  if (!role.isTeacher) {
    throw new Error('Only teachers can view My Announcements.');
  }

  const mine = getActiveAnnouncements_().filter(function (a) {
    return a.submitterEmail.toLowerCase() === role.email;
  });
  const sorted = sortAdminList_(mine);

  return sorted.map(function (a) {
    return {
      id: a.id, title: a.title, body: a.body, broadcastNotes: a.broadcastNotes,
      mediaUrl: a.mediaUrl, mediaType: a.mediaType,
      startDate: a.startDate, endDate: a.endDate, days: a.days, canEdit: role.canSubmit
    };
  });
}

/**
 * Broadcast Script — { segments, items }. segments = opening, Thought of
 * the Day, and closing (ScriptSegments.gs). items = Title + Body + Broadcast
 * Notes, priority-tiered and capped at MAX_BROADCAST_SCRIPT_ITEMS. Visible to Teachers, Admins, and
 * Anchors. Each item comes back with an `editFields` list telling the
 * client which fields (if any) the current user is allowed to change:
 *   - Admin                    -> full fields, any announcement
 *   - Approved teacher (owner) -> full fields
 *   - Anchor                   -> content fields only (title/body/notes)
 *   - Everyone else            -> view only (empty editFields)
 */
function getBroadcastScript() {
  const role = getMyRole();
  if (!role.isAnchor && !role.isTeacher) {
    throw new Error('Broadcast Script is only available to Teachers, Admins, and authorized News Anchors.');
  }

  const active = getActiveAnnouncements_();
  const tiered = computeBroadcastScript_(active);
  const fullFields = ['title', 'body', 'startDate', 'endDate', 'days', 'broadcastNotes'];
  const contentFields = ['title', 'body', 'broadcastNotes'];

  const items = tiered.map(function (a) {
    let editFields = [];
    if (canManagePost_(role, a)) editFields = fullFields;
    else if (role.isAnchor) editFields = contentFields;

    return {
      id: a.id, title: a.title, body: a.body, broadcastNotes: a.broadcastNotes,
      startDate: a.startDate, endDate: a.endDate, days: a.days || '',
      submitterName: displayNameFor_(a.submitterEmail),
      tier: a.tier, editFields: editFields
    };
  });

  return { segments: getBroadcastSegments_(), items: items };
}

/**
 * Submit a new announcement. Teachers and Admins only.
 * payload: { title, body, startDate, endDate, broadcastNotes,
 *            mediaBase64?, mediaFilename?, mediaMimeType? }
 */
function submitAnnouncement(payload) {
  const role = getMyRole();
  if (!role.isTeacher) throw new Error('Only teachers can submit announcements.');
  if (!role.canSubmit) throw new Error(notApprovedMessage_(role));

  const title = sanitizePlainText_(payload.title);
  const broadcastNotes = sanitizePlainText_(payload.broadcastNotes);
  const body = sanitizeHtml_(payload.body);
  const startDate = payload.startDate;
  const endDate = payload.endDate;

  if (!title) throw new Error('Title is required.');
  if (!body) throw new Error('Body is required.');
  if (!startDate || !endDate) throw new Error('Start and End dates are required.');
  if (dateOnly_(endDate) < dateOnly_(startDate)) {
    throw new Error('End Date cannot be before Start Date.');
  }
  const days = normalizeDays_(payload.days);
  if (!daysFitRange_(startDate, endDate, days)) {
    throw new Error('None of the chosen days fall between the Start and End dates.');
  }

  let mediaUrl = '';
  let mediaType = '';
  if (payload.mediaBase64 && payload.mediaFilename && payload.mediaMimeType) {
    const uploaded = uploadMedia_(payload.mediaBase64, payload.mediaFilename, payload.mediaMimeType);
    mediaUrl = uploaded.url;
    mediaType = uploaded.mediaType;
  }

  const sheet = getSheet_(SHEET_NAMES.ANNOUNCEMENTS);
  const id = Utilities.getUuid();
  const now = new Date();

  sheet.appendRow([
    id, sheetSafe_(title), body, startDate, endDate, sheetSafe_(broadcastNotes),
    mediaUrl, mediaType, role.email, now, STATUS_ACTIVE, '', '', days
  ]);
  if (days) ensureDaysHeader_(sheet);

  logAction_(role, 'Post', 'Success', title + ' (' + startDate + ' to ' + endDate + ')' +
    (role.viewingAs ? ' — posted as ' + role.email : ''));
  scheduleDocRebuild_();
  return { id: id };
}

/**
 * Update an existing announcement. Field-level permission is enforced here:
 *   - Admin              -> any field, any announcement
 *   - Approved teacher    -> any field, own announcement only
 *   - Anchor              -> title/body/broadcastNotes only, and only if
 *                            the announcement is active today
 */
function updateAnnouncement(id, updates) {
  const role = getMyRole();
  const sheet = getSheet_(SHEET_NAMES.ANNOUNCEMENTS);
  const rows = readAnnouncementRows_();
  const rowIndex = findAnnouncementRowIndex_(rows, id);
  if (rowIndex === -1) throw new Error('Announcement not found.');

  const row = rows[rowIndex];
  const existing = rowToAnnouncement_(row);
  if (existing.status === STATUS_DELETED) {
    throw new Error('This announcement has been deleted.');
  }

  const isOwner = existing.submitterEmail.toLowerCase() === role.email;
  const activeToday = isActiveToday_(existing);

  let allowedFields;
  if (canManagePost_(role, existing)) {
    allowedFields = ['title', 'body', 'startDate', 'endDate', 'days', 'broadcastNotes'];
  } else if (role.isAnchor && activeToday) {
    allowedFields = ['title', 'body', 'broadcastNotes'];
  } else if (role.isTeacher && isOwner && !role.canSubmit) {
    throw new Error(notApprovedMessage_(role));
  } else {
    throw new Error('You do not have permission to edit this announcement.');
  }

  // Validate everything before writing anything.
  if (allowedFields.indexOf('startDate') !== -1 && ('startDate' in updates || 'endDate' in updates)) {
    const newStart = 'startDate' in updates ? updates.startDate : existing.startDate;
    const newEnd = 'endDate' in updates ? updates.endDate : existing.endDate;
    if (!newStart || !newEnd) throw new Error('Start and End dates are required.');
    if (isNaN(dateOnly_(newStart).getTime()) || isNaN(dateOnly_(newEnd).getTime())) {
      throw new Error('Please choose valid Start and End dates.');
    }
    if (dateOnly_(newEnd) < dateOnly_(newStart)) throw new Error('End Date cannot be before Start Date.');
  }
  if (allowedFields.indexOf('days') !== -1 && ('days' in updates || 'startDate' in updates || 'endDate' in updates)) {
    const finalDays = 'days' in updates ? normalizeDays_(updates.days) : existing.days;
    const finalStart = 'startDate' in updates ? updates.startDate : existing.startDate;
    const finalEnd = 'endDate' in updates ? updates.endDate : existing.endDate;
    if (!daysFitRange_(finalStart, finalEnd, finalDays)) {
      throw new Error('None of the chosen days fall between the Start and End dates.');
    }
  }
  if ('title' in updates && allowedFields.indexOf('title') !== -1 && !sanitizePlainText_(updates.title)) {
    throw new Error('Title is required.');
  }
  if ('body' in updates && allowedFields.indexOf('body') !== -1 && !sanitizeHtml_(updates.body)) {
    throw new Error('Body is required.');
  }

  const sheetRow = rowIndex + 2; // +1 header, +1 for 1-based indexing

  allowedFields.forEach(function (field) {
    if (!(field in updates)) return;

    let value = updates[field];
    if (field === 'title' || field === 'broadcastNotes') {
      value = sheetSafe_(sanitizePlainText_(value));
    } else if (field === 'body') {
      value = sanitizeHtml_(value);
    }

    switch (field) {
      case 'title': sheet.getRange(sheetRow, COL.TITLE + 1).setValue(value); break;
      case 'body': sheet.getRange(sheetRow, COL.BODY + 1).setValue(value); break;
      case 'startDate': sheet.getRange(sheetRow, COL.START_DATE + 1).setValue(value); break;
      case 'endDate': sheet.getRange(sheetRow, COL.END_DATE + 1).setValue(value); break;
      case 'broadcastNotes': sheet.getRange(sheetRow, COL.BROADCAST_NOTES + 1).setValue(value); break;
      case 'days':
        value = normalizeDays_(value);
        sheet.getRange(sheetRow, COL.DAYS + 1).setValue(value);
        if (value) ensureDaysHeader_(sheet);
        break;
    }
  });

  sheet.getRange(sheetRow, COL.LAST_EDITED_BY + 1).setValue(role.realEmail);
  sheet.getRange(sheetRow, COL.LAST_EDITED_AT + 1).setValue(new Date());

  logAction_(role, 'Edit', 'Success', existing.title + ' [' + Object.keys(updates).filter(function (f) {
    return allowedFields.indexOf(f) !== -1;
  }).join(', ') + ']');
  scheduleDocRebuild_();
  return { success: true };
}

/**
 * Soft-delete an announcement. Approved teachers may delete their own;
 * Admins may delete any.
 */
function deleteAnnouncement(id) {
  const role = getMyRole();
  const sheet = getSheet_(SHEET_NAMES.ANNOUNCEMENTS);
  const rows = readAnnouncementRows_();
  const rowIndex = findAnnouncementRowIndex_(rows, id);
  if (rowIndex === -1) throw new Error('Announcement not found.');

  const existing = rowToAnnouncement_(rows[rowIndex]);
  const isOwner = existing.submitterEmail.toLowerCase() === role.email;

  if (!canManagePost_(role, existing)) {
    if (role.isTeacher && isOwner) throw new Error(notApprovedMessage_(role));
    throw new Error('You do not have permission to delete this announcement.');
  }

  const sheetRow = rowIndex + 2;
  sheet.getRange(sheetRow, COL.STATUS + 1).setValue(STATUS_DELETED);
  sheet.getRange(sheetRow, COL.LAST_EDITED_BY + 1).setValue(role.realEmail);
  sheet.getRange(sheetRow, COL.LAST_EDITED_AT + 1).setValue(new Date());

  logAction_(role, 'Delete', 'Success', existing.title);
  scheduleDocRebuild_();
  return { success: true };
}
