/**
 * File: Config.gs
 * Version: v3.6.3
 * Revision date: 2026-11-03
 * Changes (last 3 update days):
 *   2026-11-03 — Shorter "no thought today" text; WEB_APP_URL (the live /exec address used
 *                by the "Open the full app" link and Admin ▸ Embed Codes), set to the
 *                live deployment.
 *   2026-10-27 — SITE_BANNER_TEXT ("Demo site only" banner) and REQUIRE_STAFF_APPROVAL
 *                (false during build and testing).
 *   2026-10-22 — Today's club meetings settings (CLUB_CALENDAR_ID, CLUB_MEETING_TYPE_RULE,
 *                CLUB_MEETINGS_TITLE) and APP_CREDITS.
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['Config.gs'] = { version: 'v3.6.3', date: '2026-11-03' };

/**
 * ============================================================
 * Announcements Central — Configuration
 * ============================================================
 * Edit the values in this file to match your school's setup.
 * Everything else in the project reads from these constants.
 */

// If this script is BOUND to the spreadsheet (Extensions > Apps Script from
// inside the Sheet), leave SPREADSHEET_ID blank and it will use the active
// spreadsheet automatically. If this is a STANDALONE script project, paste
// the Spreadsheet ID here (the long string in the sheet's URL).
const SPREADSHEET_ID = '';

// Exact tab (sheet) names inside the spreadsheet.
const SHEET_NAMES = {
  ANNOUNCEMENTS: 'Announcements',
  ANCHORS: 'Anchors',
  // Columns: AdminEmail | Name | Comment (managed on Admin > Manage Admins).
  ADMINS: 'Admins',
  // Columns: Date | Title | Quote | Author. The row whose Date is today
  // becomes Sunny's Thought of the Day.
  THOUGHTS: "Sunny's Thoughts",
  // Staff approval (Access.gs). Created by setupStaffAccess(); approval is
  // only enforced once the Profiles tab exists.
  PROFILES: 'Profiles',
  LOG: 'Log'
};

// Email domains used to determine base role.
const TEACHER_DOMAIN = '@vbschools.com';
const STUDENT_DOMAIN = '@vbstudents.com';

// Maximum number of items shown on the Broadcast Script (Anchor) view.
const MAX_BROADCAST_SCRIPT_ITEMS = 12;

// Name of the Google Drive folder where uploaded images/video are stored.
// The folder is created automatically the first time it's needed.
const MEDIA_FOLDER_NAME = 'Announcements Central - Media';

// Max upload size (bytes) accepted for images/video. 20 MB default.
// Apps Script / google.script.run has practical payload limits, so keep
// this conservative. Increase with caution.
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

// How often (ms) the Today's Announcements / Broadcast Script pages should
// silently auto-refresh their data. Useful for unattended lobby TVs.
// Set to 0 to disable auto-refresh.
const AUTO_REFRESH_MS = 5 * 60 * 1000; // 5 minutes

// ---------- Google Docs mirror (DocExport.gs) ----------
// Names used when the two Docs are first created. Renaming a Doc in Drive
// later is fine; the script tracks them by ID, not name.
const DOC_TITLES = {
  TODAY: "SHS Today's Announcements",
  SCRIPT: 'SHS Broadcast Script'
};

// Hour (0-23, school time zone) for the automatic morning rebuild.
// Keep this before the 7:20am broadcast.
const DOC_DAILY_REBUILD_HOUR = 6;

// After a post / edit / delete, wait this long, then rebuild both Docs.
// Several changes inside the window share one rebuild.
const DOC_REBUILD_DELAY_MS = 60 * 1000; // 1 minute

// ---------- Broadcast Script wording (ScriptSegments.gs) ----------
// Sunny's Thought of the Day is read as: “Quote” — Author
// The opening is built as: GREETING + " Today is <Friday, October 9, 2026>."
// + " Today is an A-Day." / " Today is a B-Day." (from the A/B calendar).
const SCRIPT_TEXT = {
  GREETING: 'Good Morning Salem!',
  THOUGHT_TITLE: "Sunny's Thought of the Day",
  // Shown when no row in the Sunny's Thoughts tab has today's date (a crew
  // note tells the anchors to skip the section).
  THOUGHT_MISSING: '(No thought today.)',
  CLOSING: "Thanks for your attention. I'm ________ and I'm ________. Have a Great SunDevil Day!"
};

// A/B rotation calendar. Events titled like "A Day", "A-Day", or "Day B"
// are recognized. Run testABDay() in the editor to check what it finds.
const AB_CALENDAR_ID = 'pde0eo9to4td46nig0td4lv9td1va4jg@import.calendar.google.com';
const AB_CALENDAR_URL = 'https://calendar.google.com/calendar/embed?src=pde0eo9to4td46nig0td4lv9td1va4jg%40import.calendar.google.com&ctz=America%2FNew_York';

// ---------- Help ▸ About ----------
// One line per paragraph on the About page. Edit freely.
const APP_CREDITS = [
  'Announcements Central for Salem High School, Virginia Beach City Public Schools.',
  'Designed and maintained by Lee Cooper, Instructional Technology Specialist.',
  'Built with Google Apps Script, with development help from Claude (Anthropic).',
  'Replaces the earlier Power Apps announcements form and broadcast script.'
];

// ---------- Today's Club Meetings (ClubMeetings.gs) ----------
// The club calendar the Club Calendar Sponsor Console writes to (its
// Config.gs → CALENDAR_ID). Leave '' to turn the club meetings card off.
const CLUB_CALENDAR_ID = 'c_d31000bf227d32f0ab9492ea94a9e66b536140e86d088ff071a6ecb5be7cdb2c@group.calendar.google.com';

// Lunch / After School by start time. Keep in step with the Sponsor Console
// (MEETING_TYPE_RULE) and the Student Slideshow (CM_MEETING_TYPE_RULE).
const CLUB_MEETING_TYPE_RULE = { cutoff: '14:00', before: 'Lunch', after: 'After School' };

// Heading used on Today's Announcements, the Broadcast Script, and the Docs.
const CLUB_MEETINGS_TITLE = "Today's Club Meetings";

// ---------- Site banner ----------
// Shown across the top of every page for everyone (staff and students).
// GOING LIVE: change this to '' (two single quotes) and save; the banner
// disappears on the next page load.
const SITE_BANNER_TEXT = 'DEMO SITE ONLY — These announcements are for testing and may not be real.';

// ---------- Staff approval (Access.gs) ----------
// false while building and testing: every @vbschools.com teacher can post
// right away (no profile name or admin approval needed). Profiles, Staff
// Access, and the Log still work.
// GOING LIVE: set to true so new teachers need an admin's approval again.
const REQUIRE_STAFF_APPROVAL = false;

// ---------- Embedding (Google Sites, Canvas) ----------
// The LIVE web app address: Deploy ▸ Manage deployments ▸ Web app URL, in the
// Workspace form https://script.google.com/a/macros/vbschools.com/s/…/exec
// (that form avoids "unable to open the file" for people signed into more
// than one Google account). Never the /dev address — it only works for
// script editors. Used by the "Open the full app" link in embed mode and by
// Admin ▸ Embed Codes. If blank, the app tries to detect it.
const WEB_APP_URL = 'https://script.google.com/a/macros/vbschools.com/s/AKfycbxnJoPkVjdx-Paf8FMvbVg_sMTNpG_IJVn5I-N1KyOQ-esPLLYGj6ZVWFxWU3IqMlSL/exec';
