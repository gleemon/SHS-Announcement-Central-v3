/**
 * File: ScriptSegments.gs
 * Version: v3.3.2
 * Revision date: 2026-11-03
 * Changes (last 3 update days):
 *   2026-11-03 — Sunny's Thought: every thought dated today is shown, in tab order; when
 *                none is dated today, a crew note says to skip the section.
 *   2026-10-22 — Broadcast segments include today's club meetings.
 *   2026-10-09 — New: opening (date + A/B day), Sunny's Thought of the Day from the
 *                Sunny's Thoughts tab, closing; A/B detection ("A", "B Day", ...);
 *                Sunny's Thoughts re-dating tools.
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['ScriptSegments.gs'] = { version: 'v3.3.2', date: '2026-11-03' };

/**
 * ============================================================
 * Announcements Central — Broadcast Script segments
 * ============================================================
 * Wording lives in Config.gs (SCRIPT_TEXT); the A/B rotation calendar is
 * Config.gs → AB_CALENDAR_ID / AB_CALENDAR_URL.
 *
 * Editor functions:
 *   testABDay() — prints today's events from the A/B calendar and which
 *                 day type was detected (it also clears the saved result).
 *   previewSunnysThoughtsDates() — shows how the Sunny's Thoughts tab would
 *                 be re-dated, without changing anything.
 *   assignSunnysThoughtsDates() — backs up the tab, then writes the new
 *                 Monday–Friday dates into its Date column. Run this once to confirm the
 *                 calendar is readable and its event titles are recognized.
 */

/**
 * Returns everything the opening/closing need, in display order:
 * {
 *   opening:  { text, dayType: 'A'|'B'|'', calendarUrl },
 *   thought:  { title, text, texts, isPlaceholder, crewNote } (Sunny's Thoughts tab),
 *   clubMeetings: today's club meetings (ClubMeetings.gs),
 *   closing:  { text }
 * }
 */
function getBroadcastSegments_() {
  const tz = Session.getScriptTimeZone();
  const today = new Date();
  const dateText = Utilities.formatDate(today, tz, 'EEEE, MMMM d, yyyy');
  const dayType = getABDayType_(today);

  const dayLine = dayType === 'A' ? 'Today is an A-Day.'
    : dayType === 'B' ? 'Today is a B-Day.'
    : 'Today is a ____-Day.';

  return {
    opening: {
      text: SCRIPT_TEXT.GREETING + ' Today is ' + dateText + '. ' + dayLine,
      dayType: dayType,
      calendarUrl: AB_CALENDAR_URL
    },
    thought: getThoughtOfTheDay_(today),
    clubMeetings: getTodaysClubMeetings_(),
    closing: {
      text: SCRIPT_TEXT.CLOSING
    }
  };
}

/* ---------- Sunny's Thought of the Day ---------- */

/**
 * Every row in the Sunny's Thoughts tab whose Date is `date`, in tab order.
 * Returns { title, text, texts, isPlaceholder, author, quote, crewNote }:
 *   texts — one “Quote” — Author line per thought dated today (all are read);
 *   text  — the first one (kept for older callers).
 *   None dated today: placeholder text, plus a crew note to skip the section.
 * Never throws: a missing tab or bad row just shows the "skip" note.
 */
function getThoughtOfTheDay_(date) {
  const missing = {
    title: SCRIPT_TEXT.THOUGHT_TITLE, text: SCRIPT_TEXT.THOUGHT_MISSING, texts: [SCRIPT_TEXT.THOUGHT_MISSING],
    isPlaceholder: true, author: '', quote: '',
    crewNote: "No Sunny's Thought is dated today on the Sunny's Thoughts tab. Skip this part."
  };
  try {
    const sheet = getSpreadsheet_().getSheetByName(SHEET_NAMES.THOUGHTS);
    if (!sheet || sheet.getLastRow() < 2) return missing;

    const target = toIsoDate_(date);
    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();
    const found = [];
    rows.forEach(function (r) {
      if (toIsoDate_(r[0]) !== target) return;
      const quote = cleanThoughtText_(r[2]).replace(/^["“”']+|["“”']+$/g, '').trim();
      if (!quote) return;
      found.push({ title: cleanThoughtText_(r[1]), quote: quote, author: cleanThoughtText_(r[3]) });
    });
    if (!found.length) return missing;

    const texts = found.map(function (t) { return '“' + t.quote + '”' + (t.author ? ' — ' + t.author : ''); });
    const titled = found.filter(function (t) { return t.title; })[0];
    return {
      title: (titled && titled.title) || SCRIPT_TEXT.THOUGHT_TITLE,
      text: texts[0],
      texts: texts,
      isPlaceholder: false,
      author: found[0].author,
      quote: found[0].quote,
      crewNote: ''
    };
  } catch (err) {
    console.warn("Could not read the Sunny's Thoughts tab: " + err);
  }
  return missing;
}

/** Trims and removes invisible zero-width characters (common in pasted text). */
function cleanThoughtText_(value) {
  return String(value == null ? '' : value).replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').trim();
}

/* ---------- Sunny's Thoughts: re-date onto school weekdays ----------
   The quote with the OLDEST current date gets the first new date, the next
   oldest gets the next weekday, and so on (Monday–Friday only; holidays are
   not skipped). Rows with a blank or unreadable date go last, in sheet
   order. Rows with no quote are left alone. Only the Date column changes;
   rows are not moved.

   Run previewSunnysThoughtsDates() first, then assignSunnysThoughtsDates(). */

// First date to assign: 'YYYY-MM-DD', or '' for today (next weekday if
// today is a weekend). Edit this before running if you want another start.
const THOUGHTS_FIRST_DATE = '';

function previewSunnysThoughtsDates() {
  redateSunnysThoughts_(false);
}

function assignSunnysThoughtsDates() {
  requireScriptOwner_();
  redateSunnysThoughts_(true);
}

function redateSunnysThoughts_(write) {
  const ss = getSpreadsheet_();
  const sheet = getSheet_(SHEET_NAMES.THOUGHTS);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) { console.log("The Sunny's Thoughts tab has no rows."); return; }

  const range = sheet.getRange(2, 1, lastRow - 1, 4);
  const rows = range.getValues();

  // Rows that have a quote, ordered by current date (oldest first).
  // Blank/unreadable dates go last; ties keep their sheet order.
  const order = rows
    .map(function (r, i) { return { i: i, iso: toIsoDate_(r[0]), quote: cleanThoughtText_(r[2]) }; })
    .filter(function (e) { return e.quote; })
    .sort(function (a, b) {
      if (a.iso && b.iso && a.iso !== b.iso) return a.iso < b.iso ? -1 : 1;
      if (a.iso && !b.iso) return -1;
      if (!a.iso && b.iso) return 1;
      return a.i - b.i;
    });
  if (!order.length) { console.log("No quotes found in the Sunny's Thoughts tab."); return; }

  // Assign consecutive Monday–Friday dates.
  const newDates = rows.map(function (r) { return [r[0]]; }); // untouched by default
  let d = firstThoughtDate_();
  order.forEach(function (e) {
    newDates[e.i] = [new Date(d.getFullYear(), d.getMonth(), d.getDate())];
    e.newIso = toIsoDate_(d);
    d = nextWeekday_(d);
  });

  const skipped = rows.length - order.length;
  const undated = order.filter(function (e) { return !e.iso; }).length;
  const sample = order.slice(0, 5).concat(order.length > 10 ? [null] : [], order.length > 5 ? order.slice(-3) : []);
  const lines = [
    (write ? 'Re-dating' : 'PREVIEW (nothing changed)') + " — Sunny's Thoughts",
    order.length + ' quotes get weekday dates from ' + order[0].newIso + ' to ' + order[order.length - 1].newIso + '.',
    undated ? undated + ' quote(s) had no readable date and were placed last.' : '',
    skipped ? skipped + ' row(s) with no quote were left unchanged.' : '',
    '',
    'Row  Old date     New date     Quote'
  ].filter(function (l, idx) { return l || idx === 4; });
  sample.forEach(function (e) {
    if (!e) { lines.push('...'); return; }
    lines.push(String(e.i + 2).padEnd(5) + (e.iso || '(none)').padEnd(13) + e.newIso.padEnd(13) +
      (e.quote.length > 45 ? e.quote.slice(0, 45) + '…' : e.quote));
  });

  if (write) {
    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HHmm');
    const backup = sheet.copyTo(ss);
    backup.setName(SHEET_NAMES.THOUGHTS + ' backup ' + stamp);
    sheet.getRange(2, 1, rows.length, 1).setValues(newDates).setNumberFormat('m/d/yyyy');
    lines.push('', 'Done. Backup saved as tab "' + backup.getName() + '" (delete it once you are happy).');
  } else {
    lines.push('', 'To apply, run assignSunnysThoughtsDates. A backup copy of the tab is made first.');
  }
  console.log(lines.join('\n'));
}

function firstThoughtDate_() {
  let d = THOUGHTS_FIRST_DATE ? dateOnly_(THOUGHTS_FIRST_DATE) : dateOnly_(new Date());
  if (isNaN(d.getTime())) throw new Error('THOUGHTS_FIRST_DATE must look like 2026-10-12.');
  while (d.getDay() === 0 || d.getDay() === 6) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  return d;
}

function nextWeekday_(d) {
  let n = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  while (n.getDay() === 0 || n.getDay() === 6) n = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
  return n;
}

/* ---------- A/B day lookup ---------- */

/**
 * 'A', 'B', or '' (not found / no school / calendar unreadable).
 * Cached per day so page loads and Doc rebuilds don't re-read the calendar.
 */
function getABDayType_(date) {
  const tz = Session.getScriptTimeZone();
  const key = 'abday_' + Utilities.formatDate(date, tz, 'yyyyMMdd');
  const cache = CacheService.getScriptCache();
  const cached = cache.get(key);
  if (cached !== null) return cached === '-' ? '' : cached;

  let titles = [];
  try {
    titles = getABCalendarTitlesForDay_(date);
  } catch (err) {
    console.warn('Could not read the A/B calendar: ' + err);
  }
  const type = detectABDayType_(titles);
  // Found: cache 6 hours. Not found: retry in 30 minutes (calendar may update).
  cache.put(key, type || '-', type ? 6 * 60 * 60 : 30 * 60);
  return type;
}

/**
 * Recognizes an event titled just "A" or "B" (how the rotation calendar
 * labels days), plus "A Day", "A-Day", "Day B", "B-DAY", etc.
 * Other events that happen to contain the letter (e.g. "B Lunch") are ignored.
 */
function detectABDayType_(titles) {
  for (let i = 0; i < titles.length; i++) {
    const t = String(titles[i] || '').trim();
    const m = t.match(/^([AB])[.!]?$/i) ||
      t.match(/\b([AB])[\s-]*day\b/i) || t.match(/\bday[\s-]*([AB])\b/i);
    if (m) return m[1].toUpperCase();
  }
  return '';
}

/** Event titles on the A/B calendar for the given day. */
function getABCalendarTitlesForDay_(date) {
  // 1) Calendar service (subscribes to the public calendar on first use).
  try {
    let cal = CalendarApp.getCalendarById(AB_CALENDAR_ID);
    if (!cal) {
      try { cal = CalendarApp.subscribeToCalendar(AB_CALENDAR_ID); } catch (e) { cal = null; }
    }
    if (cal) {
      return cal.getEventsForDay(date).map(function (ev) { return ev.getTitle(); });
    }
  } catch (err) {
    console.warn('Calendar service could not read the A/B calendar: ' + err);
  }

  // 2) Fallback: the calendar's public iCal feed.
  const url = 'https://calendar.google.com/calendar/ical/' +
    encodeURIComponent(AB_CALENDAR_ID) + '/public/basic.ics';
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) {
    throw new Error('iCal feed returned HTTP ' + res.getResponseCode());
  }
  return icsTitlesForDay_(res.getContentText(), date);
}

/** Minimal iCal reader: SUMMARY of each VEVENT whose start falls on `date`. */
function icsTitlesForDay_(ics, date) {
  const tz = Session.getScriptTimeZone();
  const target = Utilities.formatDate(date, tz, 'yyyyMMdd');
  const lines = ics.replace(/\r\n[ \t]/g, '').split(/\r?\n/); // unfold continuation lines
  const titles = [];
  let inEvent = false, start = '', summary = '';

  lines.forEach(function (line) {
    if (line === 'BEGIN:VEVENT') { inEvent = true; start = ''; summary = ''; return; }
    if (line === 'END:VEVENT') {
      if (inEvent && start === target) titles.push(summary);
      inEvent = false;
      return;
    }
    if (!inEvent) return;
    if (/^DTSTART/.test(line)) {
      const value = line.slice(line.indexOf(':') + 1);
      if (/^\d{8}$/.test(value)) {
        start = value;                                   // all-day: YYYYMMDD
      } else {
        const m = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
        if (m) {
          const d = m[7] === 'Z'
            ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]))
            : new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
          start = Utilities.formatDate(d, tz, 'yyyyMMdd');
        }
      }
    } else if (/^SUMMARY/.test(line)) {
      summary = line.slice(line.indexOf(':') + 1).replace(/\\([,;\\])/g, '$1');
    }
  });
  return titles;
}

/** Editor diagnostic: shows what the A/B lookup sees today. */
function testABDay() {
  const today = new Date();
  const tz = Session.getScriptTimeZone();
  let titles = [], error = '';
  try { titles = getABCalendarTitlesForDay_(today); } catch (err) { error = String(err); }
  const type = detectABDayType_(titles);
  CacheService.getScriptCache().remove('abday_' + Utilities.formatDate(today, tz, 'yyyyMMdd'));
  console.log([
    'A/B calendar check for ' + Utilities.formatDate(today, tz, 'EEEE, MMMM d, yyyy'),
    error ? 'Error reading calendar: ' + error : 'Events today: ' + (titles.length ? titles.join(' | ') : '(none)'),
    'Detected: ' + (type ? type + '-Day' : 'nothing (the script will show "Today is a ____-Day.")'),
    'Opening line: ' + getBroadcastSegments_().opening.text,
    'Thought of the Day: ' + getThoughtOfTheDay_(today).texts.join('  |  ') +
      (getThoughtOfTheDay_(today).crewNote ? '\n  Crew note: ' + getThoughtOfTheDay_(today).crewNote : '')
  ].join('\n'));
}
