# Announcements Central — Setup Guide

**Version:** v3.2.2 &nbsp;|&nbsp; **Revision date:** 2026-10-09

This is a Google Apps Script web app. Since you're working in the browser-based
Apps Script editor (no clasp/Node), everything below is copy-paste.

---

## 1. Create the Google Sheet

Create a new Google Sheet named **Announcements Central**, with exactly these
three tabs (tab names are case-sensitive and must match exactly):

### Tab: `Announcements`
Row 1 (headers), columns A–M:

| A | B | C | D | E | F | G | H | I | J | K | L | M |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ID | Title | Body | StartDate | EndDate | BroadcastNotes | MediaURL | MediaType | SubmitterEmail | Timestamp | Status | LastEditedBy | LastEditedAt |

Leave the rest of the rows empty — the app fills them in. Format columns D
and E (StartDate/EndDate) as **Date** if you want them to look clean when you
glance at the raw sheet (not required for the app to work).

### Tab: `Anchors`
| A | B | C |
|---|---|---|
| Email | Name | Active |

One row per authorized student anchor, e.g. `jane.doe@vbstudents.com`.
Only column A (Email) is read by the app — B and C are for your own reference.

### Tab: `Admins`
| A | B |
|---|---|
| Email | Name |

One row per authorized admin, e.g. `your.name@vbschools.com`. Only column A
is read by the app.

---

## 2. Create the Apps Script project

1. In the Sheet, go to **Extensions > Apps Script**. This creates a script
   *bound* to the spreadsheet, which is the simplest option — the app will
   find the spreadsheet automatically, no ID needed.
2. Delete the default empty `Code.gs` content.
3. Create each file below (**File > New > Script** for `.gs` files, **File >
   New > HTML** for `.html` files) and paste in the matching content:
   - `Code.gs`
   - `Config.gs`
   - `Auth.gs`
   - `SheetService.gs`
   - `RotationService.gs`
   - `Api.gs`
   - `Sanitize.gs`
   - `DriveService.gs`
   - `Index.html`
   - `Stylesheet.html`
   - `JavaScript.html`
4. Open **Project Settings** (gear icon) and confirm the **appsscript.json**
   manifest is visible (check "Show appsscript.json manifest file in editor").
   Replace its contents with the provided `appsscript.json`.
5. Save the project (name it "Announcements Central").

> **Since the script is bound to the Sheet**, leave `SPREADSHEET_ID = ''` in
> `Config.gs` — it will use the active spreadsheet automatically.

---

## 3. Deploy as a web app

1. Click **Deploy > New deployment**.
2. Click the gear icon next to "Select type" and choose **Web app**.
3. Settings:
   - **Execute as:** Me (your account)
   - **Who has access:** Anyone within Virginia Beach City Public Schools
     (this restricts the app to `@vbschools.com` / `@vbstudents.com` accounts —
     the same domain-restriction pattern used by your Club Sign-Up system)
4. Click **Deploy**, then **Authorize access** and approve the permissions
   (Sheets, Drive) when prompted.
5. Copy the **Web app URL** — this is the link you'll share with teachers,
   students, and anchors (e.g. pin it in Google Classroom, the student portal,
   or as a Chromebook bookmark).

### Re-deploying after future edits
Any time you change the code, you must create a **new version**:
**Deploy > Manage deployments > Edit (pencil icon) > Version: New version
> Deploy**. Editing the files alone does *not* update the live app.

---

## 4. First-run checklist

- [ ] Open the Web app URL while signed into a **teacher** `@vbschools.com`
      account. Confirm you see: Submit New / My Announcements / All
      Announcements / Today's Announcements tabs.
- [ ] Submit a test announcement with today's date as both Start and End.
      Confirm it appears on **Today's Announcements**.
- [ ] Add your own email to the `Admins` tab. Reload the app and confirm the
      **All Announcements** view now shows an **Edit** button on *every*
      announcement, not just your own.
- [ ] Add a test student email to the `Anchors` tab. Open the app signed in
      as that student (or have them test) and confirm they land on **Today's
      Announcements** by default, with an additional **Broadcast Script**
      tab.
- [ ] On Broadcast Script, confirm the test announcement shows a **Must
      Read** badge (since it starts and ends today) and that the Edit button
      only offers Title/Body/Broadcast Notes.
- [ ] Test the rich text editor: bold/italic/underline/lists/link buttons,
      and paste some formatted text copied from a Google Doc or webpage —
      confirm it's cleaned up to only the allowed formatting.
- [ ] Test an image upload on a new announcement, confirm it displays in
      All Announcements.
- [ ] Delete your test announcement(s) from My Announcements when done.

---

## 5. Editing the "General Notes" block

The instructional text at the bottom of the Submit form (Channel 21 info,
Room 403, contact names, etc.) is intentionally hardcoded rather than
editable from within the app. To change it, edit the
`renderGeneralNotesHtml()` function near the top of `JavaScript.html`, then
redeploy a new version (Section 3).

---

## 6. How the Broadcast Script rotation works (for reference)

Every announcement currently running (`StartDate <= today <= EndDate`) is
sorted into one of four tiers:

1. **Must Read** — ends today, or starts today. Always shown, no cap.
2. **Ends Tomorrow** — always shown, no cap.
3. **In Rotation** — `(EndDate − today)` is a multiple of 3 days. Fills
   remaining slots (up to 12 total), earliest End Date first.
4. **If Time Allows** — everything else. Fills any slots still open under
   the cap of 12, earliest End Date first.

The on-screen order groups Tier 1 first, then 2, then 3, then 4 — with
earliest End Date first inside each tier. This mirrors the priority logic
from the previous Power App version, so a long-running announcement won't
be read out loud every single day, but will always get read on its first
and last day, plus a heads-up the day before it ends.

---

## 7. Known limitations / notes

- The rich text editor uses the browser's built-in `execCommand` API, which
  is officially deprecated by browser vendors but still works reliably in
  current Chrome/ChromeOS (which is what Chromebooks run). If Chrome ever
  removes it, the editor would need to be swapped for a small JS library —
  flag this to me if formatting buttons stop working after a future
  ChromeOS update.
- Uploaded media is capped around 20 MB per file (`Config.gs ->
  MAX_UPLOAD_BYTES`) to stay well within Apps Script's practical payload
  limits for `google.script.run` calls.
- Today's Announcements and Broadcast Script silently auto-refresh every 5
  minutes (`Config.gs -> AUTO_REFRESH_MS`), which is useful if either page
  is left open on an unattended lobby TV or in the news studio.
- Soft delete only: deleted announcements are marked `Status = Deleted`
  rather than removed from the sheet, so you always have a paper trail. You
  can manually delete old rows from the sheet periodically if it gets long.

---

## 8. Student access workaround: Google Docs mirror

While student accounts can't open the web app, `DocExport.gs` keeps two
Google Docs in sync with the app:

- **Today's Announcements** — title and body of everything running today.
- **Broadcast Script** — the same 12-item tiered rotation as the app, with
  tier labels, submitter, dates, Anchor Notes, and body.

**One-time setup**

1. Paste in `DocExport.gs` (new file) plus the updated `Config.gs`,
   `Code.gs`, and `Api.gs`, then save.
2. In the editor, choose **setupAnnouncementDocs** in the function dropdown
   and click **Run**. Approve the new permissions (Docs, triggers).
3. Copy the two links from the Execution log. The Docs are created in the
   same Drive folder as the spreadsheet.
4. Share both Docs as **Viewer**: Today's Announcements with students,
   Broadcast Script with your anchors. Post the links in Classroom or as a
   bookmark. The links never change.
5. Deploy a new version of the web app so posting schedules rebuilds.

**When the Docs update**

- Every morning around 6:00 AM (`Config.gs → DOC_DAILY_REBUILD_HOUR`).
- About a minute after any post, edit, or delete in the app. Several quick
  changes share one rebuild, and posting never waits for it.
- Any time you run **rebuildAnnouncementDocs** from the editor.

Run **showAnnouncementDocLinks** any time you need the links again.
Anything typed directly into either Doc is overwritten on the next rebuild,
so corrections still go through the app.
