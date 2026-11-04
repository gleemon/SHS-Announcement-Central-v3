# Announcements Central — To-Do List

**File:** TODO.md &nbsp;|&nbsp; **Version:** v3.6.2 &nbsp;|&nbsp; **Revision date:** 2026-11-03

## Go-live checklist

- [ ] Remove the demo banner: `Config.gs → SITE_BANNER_TEXT = ''`.
- [ ] Turn staff approval back on: `Config.gs → REQUIRE_STAFF_APPROVAL = true`
      (then check Admin ▸ Staff Access for anyone waiting).
- [ ] Admin ▸ Disable Demo Announcements (or delete the TEST- / IMPORT- rows).
- [ ] Confirm the Today's Doc and Broadcast Script Doc rebuilt without demo rows.

## Up next

- [ ] Use Admin ▸ Embed Codes to update the Google Site and Canvas pages
      (WEB_APP_URL is set to the live deployment).
- [ ] Decide whether non-admins (teachers) should get Embed Codes too.

- [ ] **SharePoint export view:** add the ID and Created By columns and the
      End ≥ [Today] filter, then run the first Admin ▸ Import from SharePoint
      (it re-keys SP-001…SP-016 to their real IDs).
- [ ] **Cutover date:** pick the day teachers switch to posting here only;
      stop SharePoint imports after that.

- [ ] **Add 2026 dates to the Sunny's Thoughts tab** (Date column). Days with
      no matching row show a gray "skip this part" note in the script.

- [ ] **Images and videos on Today's Announcements** (web app and the
      Today's Announcements Doc only — not the Broadcast Script).
      - Images: shown inline below the body. In the app, served through the
        app itself (no Drive sharing needed; reduced size, enlarge on click).
        In the Doc, inserted as an embedded copy of the image.
      - Videos: a "Watch video" link to Drive's player (app and Doc).
      - Note: students reach the app inside VBCPS, so Drive "anyone at VBCPS
        with the link" sharing may already cover them — confirm with one
        student account before relying on it.
      - Note: the Today's Doc is Published to Web for Canvas. Check whether
        publishing is limited to VBCPS; if it isn't, embedded images are
        visible to anyone with the published link.
      - Consider a reminder on the Post form: only post photos of students
        with a media release.

## Thinking it over

- [ ] **Manual "refresh the Docs" option.** Docs already rebuild ~1 minute
      after any post/edit/delete and every morning at 6:00. Options:
      1. "Staff: refresh now" link in each Doc's header — opens the web app,
         checks the person is a teacher/admin, rebuilds both Docs.
         (Recommended; only teachers/admins can trigger it.)
      2. "Announcements → Rebuild Docs now" menu in the Google Sheet.
      3. A menu inside each Doc via a library (not recommended — extra setup,
         and only Doc editors would see it).
      Alternative: extra automatic rebuilds during the morning (e.g. every
      15 minutes, 6–8 AM) to pick up outside changes like the A/B calendar.
      Options 1 and 2 can be built together.

## Verify after deploying

- [ ] Run `testClubMeetings` (approve the Calendar permission if asked) and
      compare with the club calendar for today.

- [ ] Staff approval: paste all changed files, run `setupStaffAccess`, then
      check Admin › Staff Access, a pending teacher's view, and Viewing as.

- [ ] Run `testABDay`; its log now also shows today's Thought of the Day.

- [ ] Attach an image and a short video to a test post; confirm both
      preview in All Announcements.
- [ ] Today's Announcements Doc: in File › Share › Publish to web, keep
      "Automatically republish when changes are made" on, so the Canvas
      embed picks up each rebuild.

## From the code review (not yet done)

**Medium**
- [ ] Sanitize announcement bodies when they're read, so rows typed or
      pasted directly into the Sheet can't inject code.
- [ ] Cache Today's Announcements and role lookups to cut load time and
      stay under Apps Script's concurrent-execution limits.
- [ ] Media: allow replacing/removing an image after posting; move the
      Drive file to trash when its announcement is deleted.

**Low / housekeeping**
- [ ] Bring `SETUP_GUIDE.md` sections 3–4 up to date (tab names, Admin-only
      All Announcements, Today's as homepage, teachers see Broadcast Script).
- [ ] Replace the old "Rev 1.1" note in `Sanitize.gs` with a changelog line
      on its next real edit (`Auth.gs` and `SheetService.gs` are done).
- [ ] Use one label for crew notes everywhere ("Broadcast note:" vs
      "Anchor Notes:" vs "Note to the news crew").
- [ ] Optionally match the app's Broadcast Script item layout to the Doc's
      ("3 of 12", large title and text, quieter submitter line).
- [ ] Read the 20 MB upload limit from `Config.gs` in the browser instead
      of repeating it in `JavaScript.html`.
- [ ] Help for students (Help ▾ is currently staff and anchors only).
- [ ] Accessibility: screen-reader roles for tabs, labels tied to inputs,
      keyboard handling and focus for the edit dialog.

## Done

- [x] v1.2.2 high-priority fixes: Google Docs and Word/Outlook paste,
      private media upload, Drive image/video previews, posted-successfully
      banner, caps-fixer word fixes, processing state on all buttons.
- [x] File version report (`showFileVersions`).
- [x] Google Docs mirror for students and anchors.
- [x] Broadcast Script opening (date + A/B day), Thought of the Day
      placeholder, and closing.
- [x] A/B detection accepts events titled just "A" or "B" (confirm with
      `testABDay` after pasting ScriptSegments.gs v1.1.2).
- [x] Sunny's Thought of the Day reads today's row from the Sunny's
      Thoughts tab, read on air as “Quote” — Author.
- [x] Sunny's Thoughts re-dating tools (preview / assign, Monday–Friday).
- [x] Staff approval like the Club Sponsor Console: Profile tab, Staff
      Access, Manage Admins, Log tab, Viewing as, Admin ▾ menu.
- [x] Display names instead of emails on posts and in the Broadcast Script
      (resolves the "teacher emails visible to anchors" question).
- [x] Server validates edit dates before writing; titles/notes stored as
      plain text (never formulas).
- [x] Viewing as previews: Student, News Anchor, Teacher (approved),
      Teacher (not yet approved).
- [x] Alternating card colors; Broadcast Script full-width reading layout
      with Maximize and text size.
- [x] Help ▾ menu: Teacher, News Anchor, and Admin guides; About with
      credits and file versions.
- [x] Today's Club Meetings card from the club calendar: top of Today's
      Announcements, after Sunny's Thought in the Broadcast Script, and in
      both Docs.
- [x] Sample-data refresh: `previewTestDates` / `refreshTestDates`.
- [x] Cards in both Google Docs, matching the web app.
- [x] Embed mode (?embed=1, ?view=), "Open the full app" link, Admin ▸ Embed
      Codes, no sign-in logging for embedded views; Sunny's Thought shows every
      thought dated today (crew note when none).
- [x] "Runs on" certain weekdays (Mon–Fri) for announcements; read on every
      chosen day.
- [x] General Notes: Devos bullet; in-app links (replaces the old bit.ly).
- [x] Admin ▸ Import from SharePoint (one-way, ID-matched, preview first).
- [x] "My Profile ▾" menu; Admin ▸ All Announcements table with bulk delete;
      Admin ▸ Disable/Enable and Refresh Demo Announcements.
- [x] Student access: students use the web app through a Google Sites page
      embed (works natively; keep embedding allowed in `Code.gs`). The
      Today's Announcements Doc stays in use via Publish to Web in Canvas.
