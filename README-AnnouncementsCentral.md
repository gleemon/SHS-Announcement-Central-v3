# Announcements Central

FILE: README-AnnouncementsCentral.md
REVISION: v3.5.4
Last updated: 2026-11-03

A Google Apps Script web app where Salem High School staff post daily announcements, students read Today's Announcements, and the news crew reads the Broadcast Script for the 7:20 AM broadcast on Channel 21. It replaces the Power Apps version. All data lives in one Google Sheet; the script is bound to that Sheet.

- **Deployment:** Web app, *Execute as: Me*, *Who has access: Anyone within VBCPS*. Identity comes from the signed-in Google account; there is no separate login.
- **Staff approval:** teachers save a display name on their Profile and are approved by an admin before they can post (see Staff access). Reading never needs approval.
- **Student access:** students use the web app through a Google Sites page that embeds it (embedding must stay allowed in `Code.gs`). The Today's Announcements Doc is also Published to Web and embedded in Canvas (see Google Docs mirror).
- **Data:** one Google Sheet with the tabs listed under Where the data lives.

## Files

| File | Version | What it does |
|---|---|---|
| Code.gs | v3.6.2 | Web app entry (`doGet`, `include`), spreadsheet helpers, `showFileVersions()`, About data |
| Config.gs | v3.6.3 | All school-specific settings (see below) |
| Auth.gs | v3.4.2 | Works out each user's role: domain, Admins / Anchors tabs, approval state, Viewing as |
| Access.gs | v3.2.1 | Staff approval: profiles, Staff Access, Manage Admins, Viewing as, Log, `setupStaffAccess()` |
| SheetService.gs | v3.4.1 | Reads the Announcements tab (hides demo rows when off); date helpers |
| RotationService.gs | v3.3.1 | Broadcast Script tier rotation and 12-item cap |
| Sanitize.gs | v3.2.1 | Server-side HTML clean-up for announcement bodies |
| DriveService.gs | v3.2.2 | Image/video uploads to Drive (approved teachers only) |
| Api.gs | v3.6.1 | Everything the browser calls: read, post, edit, delete |
| TestData.gs | v3.2.1 | Demo announcements: on/off switch and date refresh |
| SharePointImport.gs | v3.1.1 | Admin ▸ Import from SharePoint: one-way sync from Announcements v2 (CSV), matched by SharePoint ID |
| ClubMeetings.gs | v3.1.1 | Today's club meetings from the Sponsor Console's club calendar |
| DocExport.gs | v3.5.2 | Google Docs mirror of Today's Announcements and the Broadcast Script |
| ScriptSegments.gs | v3.3.2 | Broadcast Script opening (date + A/B day), Sunny's Thought of the Day, closing; Sunny's Thoughts re-dating tools |
| Index.html | v3.6.3 | Page shell; startup check (shows why the app didn't start instead of loading forever) ; site banner |
| Help.html | v3.4.2 | Help ▾ guides: Teacher, News Anchor, Admin (edit the wording here) |
| Stylesheet.html | v3.7.2 | All styles |
| JavaScript.html | v3.7.4 | Browser code: tabs and dropdown menus, rich text editor, paste clean-up, caps fixer, views |
| appsscript.json | — | Manifest (no header; JSON doesn't allow comments) |

**Demo announcements:** rows whose ID starts with `TEST-` or `IMPORT-`. Admin ▸ Disable Demo Announcements hides them everywhere (app, Broadcast Script, Docs) until re-enabled; real announcements should use other IDs (e.g. `SP-` for the SharePoint import).

Reference only (not pasted into Apps Script): `README-AnnouncementsCentral.md`, `SETUP_GUIDE.md`, `TODO.md`, `Test_Announcements.tsv` (30 sample rows; paste at cell A1 of the Announcements tab, then run `refreshTestDates()` to line them up with today).

Run `showFileVersions()` in the editor to confirm every file in the project matches the table above.

## Embedding (Google Sites, Canvas)

**Admin ▸ Embed Codes** builds copy-ready code (Canvas HTML; Google Sites URL and iframe) from the live address, with a frame-height chooser and Copy buttons.

**Embed addresses use only `?embed=1`.** Longer addresses (extra parameters such as `&view=`) break under the district's Securly filter ("too many redirects"), so embedded pages open on Today's Announcements. `?view=` still works for links opened directly, not inside Securly-filtered embeds.

- `?embed=1` (also `true` / `yes`) — no title bar, transparent background, tighter spacing and tabs, slimmer banner. Staff and anchors get an **Open the full app ↗** link (new tab). Embedded page views aren't logged as sign-ins.
- `?view=<page>` — opens that page first when the person can open it (otherwise Today's Announcements): `today`, `script`, `submit`, `mine`, `profile`, `all`, `access`, `admins`, `import`, `embed`.
- **Live address:** `Config.gs → WEB_APP_URL` — the Workspace form `https://script.google.com/a/macros/vbschools.com/s/…/exec`, never `/dev`. If blank, the app uses the running deployment's `/exec` address when it can detect it.
- **Known limits:** "refused to connect" in a frame = not signed in to Google in that browser; a blank frame = the browser (or the Canvas Student phone app) blocks Google's cookies inside other sites. The Canvas code includes an "open in a new tab" link for both. Maximize only fills the frame.

## Layout

```
Header:  Salem High School — Announcements Central     name • role   Viewing as ▾ (admins: Students / Teachers / Specific teachers)

Today's Announcements (home, everyone)
Post Announcement          all @vbschools.com
Broadcast Script           all @vbschools.com and anchors (Anchors tab)
My Profile ▾               My Announcements · My Profile          (staff)
Admin ▾ (admins)           All Announcements · Staff Access (pending count) · Manage Admins ·
                           Import from SharePoint · Embed Codes ·
                           Disable/Enable Demo Announcements · Refresh Demo Announcements
Help ▾ (staff, anchors)    Teacher Guide · News Anchor Guide · Admin Guide · About
                           (each person sees the guides for their role; admins see all)

Students see only Today's Announcements (no tab bar).
Reading never needs a profile or approval. Before approval, Post Announcement
shows "add your name" (link to My Profile) or "waiting for approval".
```

Every action button dims, disables, and shows a spinner while it works, then re-enables when the action finishes. Cards alternate white and light blue on Today's Announcements, the Broadcast Script (announcements only), and All Announcements.

## Roles and access

| Role | Who | Can do |
|---|---|---|
| Teacher | any @vbschools.com account | Read Today's and Broadcast Script. Once approved: post; edit/delete own announcements (all fields) |
| Admin | @vbschools.com listed on the Admins tab | Always approved. Everything a teacher can, plus All Announcements, Staff Access, Manage Admins, Viewing as; edit/delete any announcement |
| Student | any @vbstudents.com account | View Today's Announcements |
| Anchor | @vbstudents.com listed on the Anchors tab | View Today's and Broadcast Script; edit title, body, and broadcast notes of any announcement running today |

Roles are checked on the server for every action, never trusted from the page.

## Staff access

Adapted from the Club Sponsor Console. Students and anchors are not affected.

- **States:** a non-admin teacher is *Profile needed* (no display name yet), *Waiting for approval* (named, not approved), or *Approved*. Only approved teachers can post, edit, or delete; everyone can read.
- **My Profile** (Profile ▾): display name (shown on announcements and in the Broadcast Script instead of the email) and an optional contact email. Changing a name updates every post, since names are looked up when shown.
- **Approving:** Admin › Staff Access. Approve or revoke anyone; "Approve someone by email" pre-approves a teacher before they sign in (they're asked for their name once). The Admin menu shows how many are waiting.
- **Admins** (Admins tab: AdminEmail, Name, Comment) are managed on Admin › Manage Admins. You can't remove yourself or the last admin.
- **Viewing as:** admins pick from the header picker:
  - **Students › Student / News Anchor:** an exact preview of what students or anchors see and can do (anchors can edit today's announcements). Admin menus are hidden until you return.
  - **Teachers › Teacher (approved) / Teacher (not yet approved):** an exact preview of an ordinary teacher, with no admin tools. You are the teacher: in the approved preview, anything you post is a real announcement posted as you; in the not-yet-approved preview, posting is locked.
  - **Specific teachers › (anyone with a display name):** see the app as them, keeping admin rights. Posts made while viewing as a teacher are posted as that teacher.
  - The Log records "admin (as …)". "Return to myself" or reloading the page returns to yourself. If the page you were on doesn't exist in the new view, you land on Today's Announcements.
- **Build and testing:** while `Config.gs → REQUIRE_STAFF_APPROVAL` is `false`, every teacher can post without a profile name or approval (Staff Access says so). Set it to `true` for go-live.
- **Server-enforced:** posting, editing, and deleting check approval on the server, not just in the menus. Until the Profiles tab exists, approval isn't enforced, so deploying first can't lock anyone out.
- **Rollout:** run `setupStaffAccess()` once. It creates the Profiles and Log tabs and approves everyone who has already posted.

## Posting an announcement

- **Fields:** Title (required, 255 max), Body (required, rich text), Broadcast Notes (255 max, crew only), Start and End dates (required), optional image or video (about 20 MB max).
- **Runs on:** every day from Start to End (default), or only certain weekdays (Mon–Fri). A day-limited announcement appears on Today's Announcements and the Broadcast Script only on its days, and is read on every one of them. At least one chosen day must fall between Start and End.
- **Rich text:** bold, italic, underline, bulleted and numbered lists, links, paragraphs. Nothing else is kept.
- **Paste clean-up:** pasted text from Google Docs, Word, Outlook, or web pages is reduced to the formatting above. Google Docs' hidden all-bold wrapper is removed; real bold/italic/underline is kept.
- **Caps fixer:** ALL-CAPS titles, bodies, and notes become sentence case. School acronyms (VHSL, NHS, PSAT…) stay uppercase; days, months, Salem, and SunDevil(s) are capitalized. May/March are only capitalized before a date number; SAT/ACT only before words like "test" or "scores". Word lists are at the top of the caps section in JavaScript.html.
- **Media:** saved to the Drive folder "Announcements Central - Media", shared as "anyone at VBCPS with the link". Images preview with Drive's thumbnail; videos use Drive's player; an "Open in Google Drive" link is always shown. Media appears only in All Announcements and My Announcements.
- **Deleting** marks the row Deleted; it stays in the Sheet.
- **Edits** are checked on the server (dates present and in order, title and body not empty) before anything is written. Titles and notes are stored as plain text, never as formulas.

## Help

**Help ▾** appears for staff and anchors (students keep a single page with no menus).

- **Teacher Guide:** getting started, posting, when announcements are read, editing. Teachers who haven't added a name or aren't approved yet see a callout at the top telling them what to do next.
- **News Anchor Guide:** reading the script, Maximize and text size, the colored tags, crew notes, fixing typos.
- **Admin Guide:** Staff Access, Manage Admins, All Announcements, Viewing as, and the editor tools.
- **About:** credits (`Config.gs → APP_CREDITS`) and the live file version list (same data as `showFileVersions`).

Guide wording lives in `Help.html`. Viewing-as previews show the guides for the previewed role.

## Views

| View | Shows | Order |
|---|---|---|
| Today's Announcements | Title and body of everything running today (Start ≤ today ≤ End, and today is one of its days if limited) | Ending soonest first |
| My Announcements | A teacher's own posts, all fields, any date | Current and upcoming first (ending soonest), then expired (most recent first) |
| All Announcements | Table of every announcement (Admins): select box, title and preview, dates, posted by, status (Running today / Upcoming / Expired), Edit and Delete links; Select all + Delete selected for bulk deletes | Same as My Announcements |
| Broadcast Script | The read-aloud script (below) | Opening, thought, tiered announcements, closing |

## Broadcast Script

Same content in the web app and the Broadcast Script Doc.

1. **Opening:** "Good Morning Salem! Today is Friday, October 9, 2026. Today is a B-Day." The A/B day comes from the rotation calendar (event titled "A" or "B"; "A Day", "Day B", etc. also work). If none is found, it reads "Today is a ____-Day." with a crew note linking to the calendar.
2. **Sunny's Thought of the Day:** every row in the Sunny's Thoughts tab dated today, in tab order, each read as “Quote” — Author. If none is dated today, it shows "(No thought today.)" with a crew note to skip it.
3. **Announcements:** up to 12, by tier:

| Tier | Badge | Rule | Cap |
|---|---|---|---|
| 1 | Must Read (green) | Ends today or starts today, or limited to certain days and today is one of them | Always shown |
| 2 | Ends Tomorrow (light blue) | Ends tomorrow | Always shown |
| 3 | In Rotation (dark blue) | Days until End is a multiple of 3 | Fills open slots, earliest End first |
| 4 | If Time Allows (light gray) | Everything else running today | Fills any slots left, earliest End first |

   Tiers 1 and 2 can push the total past 12; only tiers 3 and 4 are capped. Display order is by tier, then earliest End date. The rotation counts calendar days, so a rotation day that falls on a weekend is skipped (same as the Power App).

4. **Closing:** "Thanks for your attention. I'm ________ and I'm ________. Have a Great SunDevil Day!"

The Opening, Sunny's Thought of the Day, and Closing headings use the same title style as the announcement titles (app and Doc). Wording for the greeting, thought fallback, and closing is in `Config.gs → SCRIPT_TEXT`.

**Reading layout (web app):** the Broadcast Script uses the full screen width with large text (22 px by default). The toolbar has **A− / A+** (16–42 px, remembered on that device) and **Maximize**, which hides the header and tabs so the script fills the window and asks the browser for full screen when it's allowed. **Esc** or **Exit Maximize** returns to normal; switching pages also exits.

## Today's Club Meetings

Read from the club calendar the Club Calendar Sponsor Console writes to (`Config.gs → CLUB_CALENDAR_ID`; leave blank to turn off). Grouped **Lunch** / **After School** by start time (2:00 PM cutoff, `CLUB_MEETING_TYPE_RULE`, same as the console and the Student Slideshow); each line is the full calendar title and its location.

- **Today's Announcements** (app and Doc): first card, only when there are meetings.
- **Broadcast Script** (app and Doc): right after Sunny's Thought of the Day; says "No club meetings today." when there are none.
- Cached for 15 minutes. If the calendar can't be read, everything else still loads. Run `testClubMeetings()` to see what it finds.
- The script owner's account reads the calendar (subscribes to it automatically on first use; falls back to the public iCal feed).

## Import from SharePoint (transition from Announcements v2)

One-way sync while both systems run: Admin ▸ Import from SharePoint, choose the CSV exported from the SharePoint list, review the preview, click **Import**.

- **Export view:** show the **ID** and **Created By** columns; filter **End ≥ [Today]**; Export ▸ Export to CSV.
- **Matching:** SharePoint ID → `SP-<ID>` here, so edits in SharePoint update the same announcement.
- **Rules:** new IDs are added; changed rows are updated and **SharePoint wins** (the preview flags rows that overwrite edits made here); unchanged rows are left alone; rows **deleted here stay deleted**; imports **never delete**; rows missing a title, body, or dates are skipped and listed. Blank Broadcast Notes / Created By never erase values here. Internal / External are ignored.
- **Created By:** an email in the value is used; otherwise the name is matched to a display name on the Profiles tab.
- **Cleanup:** bodies get the same sanitizer and ALL-CAPS fix as posting. Each import makes a backup tab, is logged, and rebuilds the Docs.
- **One-time:** the hand-imported rows `SP-001`…`SP-016` are matched by title + start date on the first import and switched to their real SharePoint IDs.

## Google Docs mirror

Two Docs, rewritten in place so their links never change. Both sit in the same Drive folder as the Sheet.

- **Today's Announcements Doc:** title and body of everything running today. Published to Web and embedded in Canvas; keep "Automatically republish when changes are made" on so each rebuild shows up.
- **Broadcast Script Doc:** formatted for new anchors: a short "How to read this script" guide and tier legend; each item shows "3 of 12" with its badge, a large title, the crew note marked "don't read on air", 15 pt script text at 1.5 spacing, and a small posted-by/dates line; "End of today's script" at the bottom. Share as Viewer with anchors.

**Cards:** like the web app, each announcement sits in its own card (a one-cell table), alternating white and light blue; club meetings and the Broadcast Script's Opening, Thought, and Closing are cards with a blue border. Card colors are in `CARD_STYLES_` in DocExport.gs.

Sharing is manual. Anything typed into either Doc is overwritten on the next rebuild. Layout sizes are in `SCRIPT_LAYOUT_` in DocExport.gs.

**Setup (once):** run `setupAnnouncementDocs()`. It creates the Docs (or uses existing ones whose IDs are already in Script Properties), builds them, installs the daily rebuild, and logs both links. To use Docs you already have, add `TODAY_DOC_ID` and `SCRIPT_DOC_ID` under Project Settings › Script Properties first. Every rebuild erases those Docs' contents.

**Rebuilds:** every morning at 6:00 AM, about a minute after any post, edit, or delete (several changes share one rebuild; posting never waits for it), or on demand with `rebuildAnnouncementDocs()`.

## Sunny's Thoughts

- **Tab columns:** Date · Title · Quote · Author. The row whose Date is today is used. Dates can be real dates or text like 10/9/2026. Invisible characters in author names and extra quotation marks are removed.
- **Re-dating:** `previewSunnysThoughtsDates()` shows the plan; `assignSunnysThoughtsDates()` backs up the tab, then gives each quote a Monday–Friday date, oldest current date first. Blank dates go last; rows with no quote are left alone; holidays are not skipped. Start date: `THOUGHTS_FIRST_DATE` in ScriptSegments.gs ('' = today, or the next weekday).

## Where the data lives

| Tab | Holds |
|---|---|
| Announcements | One row per announcement, columns A–N: ID, Title, Body (HTML), StartDate, EndDate, BroadcastNotes, MediaURL, MediaType, SubmitterEmail, Timestamp, Status (Active/Deleted), LastEditedBy, LastEditedAt, Days (e.g. `Mon,Wed`; blank = every day) |
| Anchors | Column A: student emails allowed to use the Broadcast Script (B and C are for your reference) |
| Admins | AdminEmail, Name, Comment (managed on Admin › Manage Admins) |
| Profiles | SignInEmail, DisplayName, ContactEmail, Verified, VerifiedBy, VerifiedAt, UpdatedAt (created by `setupStaffAccess()`) |
| Log | Timestamp, Email, ActingAs, Action, Result, Details: staff and anchor sign-ins, posts, edits, deletes, profile saves, approvals, admin changes, Viewing as |
| Sunny's Thoughts | Date, Title, Quote, Author |

Tab names must match exactly (`Config.gs → SHEET_NAMES`).

## Config.gs settings

`SPREADSHEET_ID` (blank when bound to the Sheet), `SHEET_NAMES`, `TEACHER_DOMAIN`, `STUDENT_DOMAIN`, `MAX_BROADCAST_SCRIPT_ITEMS` (12), `MEDIA_FOLDER_NAME`, `MAX_UPLOAD_BYTES` (20 MB), `AUTO_REFRESH_MS` (5 min for Today's and Broadcast Script), `DOC_TITLES`, `DOC_DAILY_REBUILD_HOUR` (6), `DOC_REBUILD_DELAY_MS` (1 min), `SCRIPT_TEXT`, `AB_CALENDAR_ID`, `AB_CALENDAR_URL`, `APP_CREDITS`, `CLUB_CALENDAR_ID`, `CLUB_MEETING_TYPE_RULE`, `CLUB_MEETINGS_TITLE`, `WEB_APP_URL` (live /exec address for embeds), `SITE_BANNER_TEXT` (the "Demo site only" banner across every page; set to `''` to go live), `REQUIRE_STAFF_APPROVAL` (false during build and testing; true for go-live).

**Script Properties:** `TODAY_DOC_ID`, `SCRIPT_DOC_ID` (set by `setupAnnouncementDocs()`).

## Triggers

- **Daily Doc rebuild:** `rebuildAnnouncementDocs`, around 6:00 AM (installed by `setupAnnouncementDocs()`; rerunning setup never duplicates it).
- **After changes:** a one-time `runScheduledDocRebuild` trigger, created by posts/edits/deletes and removed when it runs.

Project time zone: Eastern Time – New York.

## Editor tools

Run from the Apps Script editor (function dropdown › Run, then check the Execution log).

- `showFileVersions()`: every file's version and revision date; flags outdated or missing files.
- `setupStaffAccess()`: one-time rollout of staff approval (safe to re-run; never un-approves anyone).
- `setupAnnouncementDocs()`, `rebuildAnnouncementDocs()`, `showAnnouncementDocLinks()`: Google Docs mirror.
- `testClubMeetings()`: today's club meetings as the app will show them.
- `testABDay()`: today's events on the rotation calendar, the detected A/B day, the opening line, and today's thought. Also clears the saved A/B result.
- `previewSunnysThoughtsDates()`, `assignSunnysThoughtsDates()`: re-date the Sunny's Thoughts tab.
- `previewTestDates()`, `refreshTestDates()` (also Admin ▸ Refresh Demo Announcements, without the backup tab): shift the sample rows (IDs starting TEST- or IMPORT-) so the test day is today, keeping every tier, the 12-item cap, future rows, and the expired row. Backs up the Announcements tab first; real announcements are never changed.

The first run of a new feature may ask for new permissions (Docs, triggers, Calendar, external requests).

The Log tab grows with every staff sign-in and change; clear out old rows now and then.

## Versioning

Each file has its own version, **v3.D.R**: D goes up on the first edit of a day (R restarts at 1), and R goes up with each further revision that day. The major (3) is set by Lee. Never bump a version just to change versioning info. Every file starts with a header (file name, version, revision date, and a short summary of changes for the file's last 3 update days). Each .gs file also registers its version in `FILE_VERSIONS_` right under the header; `showFileVersions()` reads those and the HTML headers. A .gs file without that line is an old copy.

## Roadmap

See `TODO.md` for the full list. Highlights:

- Images inline and video links on Today's Announcements (web app and Today's Doc).
- A manual "refresh the Docs" option (staff link in the Docs and/or a Sheet menu) — under consideration.
- Code review follow-ups: sanitizing bodies when read, caching, replacing/removing media.
- V3: package with the Club Calendar Console, the Student Slideshow, Lunch Pre-Order and others.
