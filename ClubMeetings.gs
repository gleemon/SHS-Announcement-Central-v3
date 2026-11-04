/**
 * File: ClubMeetings.gs
 * Version: v3.1.1
 * Revision date: 2026-10-22
 * Changes (v3.1.1):
 *   - New file. Today's club meetings from the SHS club calendar (the one
 *     the Club Calendar Sponsor Console writes to), grouped Lunch / After
 *     School with the same 2:00 PM rule as the console and the Student
 *     Slideshow. Shown on Today's Announcements, the Broadcast Script, and
 *     both Google Docs.
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['ClubMeetings.gs'] = { version: 'v3.1.1', date: '2026-10-22' };

/**
 * ============================================================
 * Announcements Central — Today's Club Meetings
 * ============================================================
 * Settings: Config.gs → CLUB_CALENDAR_ID, CLUB_MEETING_TYPE_RULE,
 * CLUB_MEETINGS_TITLE. Leave CLUB_CALENDAR_ID blank to turn this off.
 *
 * The calendar is read with the Calendar service (subscribing the script
 * owner to it on first use), falling back to its public iCal feed. The
 * day's list is cached for 15 minutes, so same-day changes show up soon
 * without re-reading the calendar on every page load.
 *
 * Editor function:
 *   testClubMeetings() — prints today's meetings as the app will show them.
 */

const CLUB_CACHE_SECONDS_ = 15 * 60;

/**
 * Today's club meetings, ready to display:
 * {
 *   enabled: bool,          // false when CLUB_CALENDAR_ID is blank
 *   title: string,          // CLUB_MEETINGS_TITLE
 *   groups: [{ when: 'Lunch'|'After School'|'All Day', meetings: [{ title, location }] }],
 *   count: number,
 *   error: string           // '' unless the calendar couldn't be read
 * }
 * Never throws.
 */
function getTodaysClubMeetings_() {
  const out = { enabled: !!CLUB_CALENDAR_ID, title: CLUB_MEETINGS_TITLE, groups: [], count: 0, error: '' };
  if (!out.enabled) return out;

  const tz = Session.getScriptTimeZone();
  const today = new Date();
  const key = 'clubs_' + Utilities.formatDate(today, tz, 'yyyyMMdd');
  const cache = CacheService.getScriptCache();
  const cached = cache.get(key);
  if (cached) {
    try { return JSON.parse(cached); } catch (e) { /* rebuild below */ }
  }

  let events;
  try {
    events = readClubEventsForDay_(today);
  } catch (err) {
    console.warn('Could not read the club calendar: ' + err);
    out.error = 'The club calendar could not be read.';
    return out; // not cached, so the next load tries again
  }

  const order = [CLUB_MEETING_TYPE_RULE.before, CLUB_MEETING_TYPE_RULE.after, 'All Day'];
  const byWhen = {};
  events
    .sort(function (a, b) { return (a.startMinutes - b.startMinutes) || a.title.localeCompare(b.title); })
    .forEach(function (ev) {
      const when = clubMeetingType_(ev);
      (byWhen[when] = byWhen[when] || []).push({ title: ev.title, location: ev.location });
    });
  out.groups = order.filter(function (w) { return byWhen[w]; })
    .map(function (w) { return { when: w, meetings: byWhen[w] }; });
  out.count = events.length;

  try { cache.put(key, JSON.stringify(out), CLUB_CACHE_SECONDS_); } catch (e) { /* too big to cache: fine */ }
  return out;
}

/** 'Lunch' / 'After School' by start time (CLUB_MEETING_TYPE_RULE), or 'All Day'. */
function clubMeetingType_(ev) {
  if (ev.allDay) return 'All Day';
  const parts = String(CLUB_MEETING_TYPE_RULE.cutoff).split(':');
  const cutoff = Number(parts[0]) * 60 + Number(parts[1] || 0);
  return ev.startMinutes < cutoff ? CLUB_MEETING_TYPE_RULE.before : CLUB_MEETING_TYPE_RULE.after;
}

/** [{ title, location, startMinutes, allDay }] for the given day. */
function readClubEventsForDay_(date) {
  const tz = Session.getScriptTimeZone();
  const minutesOf = function (d) {
    return Number(Utilities.formatDate(d, tz, 'H')) * 60 + Number(Utilities.formatDate(d, tz, 'm'));
  };

  // 1) Calendar service (subscribes the script owner on first use).
  try {
    let cal = CalendarApp.getCalendarById(CLUB_CALENDAR_ID);
    if (!cal) {
      try { cal = CalendarApp.subscribeToCalendar(CLUB_CALENDAR_ID); } catch (e) { cal = null; }
    }
    if (cal) {
      return cal.getEventsForDay(date).map(function (ev) {
        const allDay = ev.isAllDayEvent();
        return {
          title: cleanEventText_(ev.getTitle()),
          location: cleanEventText_(ev.getLocation()),
          startMinutes: allDay ? -1 : minutesOf(ev.getStartTime()),
          allDay: allDay
        };
      });
    }
  } catch (err) {
    console.warn('Calendar service could not read the club calendar: ' + err);
  }

  // 2) Fallback: the calendar's public iCal feed (the club calendar is public).
  const url = 'https://calendar.google.com/calendar/ical/' + encodeURIComponent(CLUB_CALENDAR_ID) + '/public/basic.ics';
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('iCal feed returned HTTP ' + res.getResponseCode());
  return icsEventsForDay_(res.getContentText(), date);
}

/** Minimal iCal reader for one day: SUMMARY, LOCATION, start time. Skips cancelled events. */
function icsEventsForDay_(ics, date) {
  const tz = Session.getScriptTimeZone();
  const target = Utilities.formatDate(date, tz, 'yyyyMMdd');
  const lines = ics.replace(/\r\n[ \t]/g, '').split(/\r?\n/);
  const events = [];
  let ev = null;

  lines.forEach(function (line) {
    if (line === 'BEGIN:VEVENT') { ev = { title: '', location: '', day: '', startMinutes: -1, allDay: false, cancelled: false }; return; }
    if (line === 'END:VEVENT') {
      if (ev && ev.day === target && !ev.cancelled) {
        events.push({ title: ev.title, location: ev.location, startMinutes: ev.startMinutes, allDay: ev.allDay });
      }
      ev = null;
      return;
    }
    if (!ev) return;
    const value = line.slice(line.indexOf(':') + 1);
    if (/^DTSTART/.test(line)) {
      if (/^\d{8}$/.test(value)) { ev.day = value; ev.allDay = true; return; }
      const m = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
      if (!m) return;
      const d = m[7] === 'Z'
        ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]))
        : new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]); // local (TZID) time
      ev.day = Utilities.formatDate(d, tz, 'yyyyMMdd');
      ev.startMinutes = Number(Utilities.formatDate(d, tz, 'H')) * 60 + Number(Utilities.formatDate(d, tz, 'm'));
    } else if (/^SUMMARY/.test(line)) {
      ev.title = cleanEventText_(unescapeIcs_(value));
    } else if (/^LOCATION/.test(line)) {
      ev.location = cleanEventText_(unescapeIcs_(value));
    } else if (/^STATUS:CANCELLED/.test(line)) {
      ev.cancelled = true;
    }
  });
  return events;
}

function unescapeIcs_(s) {
  return String(s).replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
}

function cleanEventText_(s) {
  return String(s == null ? '' : s).replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
}

/** Editor diagnostic: today's club meetings as the app will show them. */
function testClubMeetings() {
  const tz = Session.getScriptTimeZone();
  CacheService.getScriptCache().remove('clubs_' + Utilities.formatDate(new Date(), tz, 'yyyyMMdd'));
  const c = getTodaysClubMeetings_();
  const lines = ['Club meetings for ' + Utilities.formatDate(new Date(), tz, 'EEEE, MMMM d, yyyy')];
  if (!c.enabled) lines.push('Off: CLUB_CALENDAR_ID is blank in Config.gs.');
  else if (c.error) lines.push('Error: ' + c.error + ' (check that the calendar ID is right and the calendar is public or in your calendar list).');
  else if (!c.count) lines.push('No club meetings today.');
  c.groups.forEach(function (g) {
    lines.push(g.when + ':');
    g.meetings.forEach(function (m) { lines.push('  ' + m.title + (m.location ? '  —  ' + m.location : '')); });
  });
  console.log(lines.join('\n'));
}
