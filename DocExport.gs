/**
 * File: DocExport.gs
 * Version: v3.6.1
 * Revision date: 2026-12-30
 * Changes (last 3 update days):
 *   2026-12-30 — Changes made during a rebuild get their own; a saved Doc is never replaced.
 *   2026-11-03 — Broadcast Script Doc: every Sunny's Thought dated today is shown; a crew
 *                note when none is dated today.
 *   2026-10-28 — Posted-by line shows run days for announcements limited to certain days.
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['DocExport.gs'] = { version: 'v3.6.1', date: '2026-12-30' };

/**
 * ============================================================
 * Announcements Central — Google Docs Mirror
 * ============================================================
 * Two Docs are created once and then rewritten in place, so their links
 * never change:
 *   - Today's Announcements: title + body of everything running today,
 *     same order as the app.
 *   - Broadcast Script: the same tiered 12-item rotation the app shows,
 *     with tier labels, submitter, dates, Anchor Notes, and body.
 *
 * Editor functions (choose in the function dropdown, then Run):
 *   setupAnnouncementDocs()    — run ONCE. Creates both Docs, builds them,
 *                                installs the daily rebuild, logs the links.
 *   rebuildAnnouncementDocs()  — rebuild both Docs right now.
 *   showAnnouncementDocLinks() — print both Doc links to the log.
 *
 * Automatic rebuilds:
 *   - Every morning at DOC_DAILY_REBUILD_HOUR (Config.gs).
 *   - About a minute after any post, edit, or delete in the app. Several
 *     changes in a row share one rebuild, and posting never waits on it.
 *
 * Sharing is manual: share both Docs as Viewer (and post the links in
 * Classroom, a bookmark, etc.). Anything typed into a Doc is overwritten
 * on the next rebuild.
 */

const DOC_PROP_TODAY_ = 'TODAY_DOC_ID';
const DOC_PROP_SCRIPT_ = 'SCRIPT_DOC_ID';

const TIER_STYLES_ = {
  1: { label: 'Must Read',      bg: '#2e7d32', fg: '#ffffff' },
  2: { label: 'Ends Tomorrow',  bg: '#cfe8fc', fg: '#0b3d63' },
  3: { label: 'In Rotation',    bg: '#1f3a68', fg: '#ffffff' },
  4: { label: 'If Time Allows', bg: '#e3e6ea', fg: '#3c434a' }
};

/* ---------- Editor entry points ---------- */

function setupAnnouncementDocs() {
  requireScriptOwner_();
  const props = PropertiesService.getScriptProperties();

  // Read the links now: the rebuild below saves and closes both Docs.
  const todayUrl = getOrCreateDoc_(DOC_PROP_TODAY_, DOC_TITLES.TODAY, props).getUrl();
  const scriptUrl = getOrCreateDoc_(DOC_PROP_SCRIPT_, DOC_TITLES.SCRIPT, props).getUrl();

  // Replace any earlier daily trigger so there is exactly one.
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'rebuildAnnouncementDocs') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('rebuildAnnouncementDocs')
    .timeBased().everyDays(1).atHour(DOC_DAILY_REBUILD_HOUR).create();

  rebuildAnnouncementDocs();

  console.log([
    'Announcement Docs are ready. Share both as Viewer, then post the links.',
    "Today's Announcements: " + todayUrl,
    'Broadcast Script:      ' + scriptUrl,
    'Daily rebuild scheduled around ' + DOC_DAILY_REBUILD_HOUR + ':00 (' +
      Session.getScriptTimeZone() + ').'
  ].join('\n'));
}

function rebuildAnnouncementDocs() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty(DOC_PROP_TODAY_) || !props.getProperty(DOC_PROP_SCRIPT_)) {
    console.log('Announcement Docs are not set up yet. Run setupAnnouncementDocs() first.');
    return;
  }

  // One rebuild at a time, so two overlapping runs can't interleave content.
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30 * 1000)) {
    console.warn('The script is busy (another rebuild or an import); trying again shortly.');
    scheduleDocRebuild_();
    return;
  }
  try {
    const announcements = getActiveAnnouncements_();
    const todayDoc = getOrCreateDoc_(DOC_PROP_TODAY_, DOC_TITLES.TODAY, props);
    const scriptDoc = getOrCreateDoc_(DOC_PROP_SCRIPT_, DOC_TITLES.SCRIPT, props);
    writeTodayDoc_(todayDoc, byEndDateAscending_(announcements.filter(isActiveToday_)), getTodaysClubMeetings_());
    writeScriptDoc_(scriptDoc, computeBroadcastScript_(announcements), getBroadcastSegments_());
  } finally {
    lock.releaseLock();
  }
}

function showAnnouncementDocLinks() {
  const props = PropertiesService.getScriptProperties();
  const ids = [props.getProperty(DOC_PROP_TODAY_), props.getProperty(DOC_PROP_SCRIPT_)];
  if (!ids[0] || !ids[1]) {
    console.log('Announcement Docs are not set up yet. Run setupAnnouncementDocs() first.');
    return;
  }
  console.log([
    "Today's Announcements: https://docs.google.com/document/d/" + ids[0] + '/edit',
    'Broadcast Script:      https://docs.google.com/document/d/' + ids[1] + '/edit'
  ].join('\n'));
}

/* ---------- Deferred rebuild after app changes ---------- */

/**
 * Called after every post / edit / delete. Schedules one rebuild about a
 * minute out (unless one is already pending). Never throws — a Doc problem
 * must never block an announcement from saving.
 */
function scheduleDocRebuild_() {
  try {
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty(DOC_PROP_TODAY_)) return; // Docs not set up yet

    // No lock here: a running rebuild holds it for a while, and waiting on it
    // used to drop this change. Worst case without it is one extra rebuild.
    const pending = ScriptApp.getProjectTriggers().some(function (t) {
      return t.getHandlerFunction() === 'runScheduledDocRebuild';
    });
    if (!pending) {
      ScriptApp.newTrigger('runScheduledDocRebuild')
        .timeBased().after(DOC_REBUILD_DELAY_MS).create();
    }
  } catch (err) {
    console.warn('Could not schedule a Doc rebuild: ' + err);
  }
}

/** Handler for the one-time trigger created by scheduleDocRebuild_(). */
function runScheduledDocRebuild() {
  // Remove the one-time trigger first, so a change made during this
  // rebuild can schedule the next one.
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'runScheduledDocRebuild') ScriptApp.deleteTrigger(t);
  });
  rebuildAnnouncementDocs();
}

/* ---------- Doc helpers ---------- */

function requireScriptOwner_() {
  const active = Session.getActiveUser().getEmail();
  const owner = Session.getEffectiveUser().getEmail();
  if (active && owner && active.toLowerCase() !== owner.toLowerCase()) {
    throw new Error('Only the script owner can run this from the Apps Script editor.');
  }
}

/** Opens the Doc stored under propKey, or creates it (next to the Sheet). */
function getOrCreateDoc_(propKey, title, props) {
  const id = props.getProperty(propKey);
  if (id) {
    // Never replace a saved Doc: shared links and the Canvas embed point at it.
    try {
      return DocumentApp.openById(id);
    } catch (err) {
      console.warn('Could not open ' + propKey + ' (' + err + '). Trying once more.');
    }
    Utilities.sleep(5000);
    try {
      return DocumentApp.openById(id);
    } catch (err) {
      throw new Error('Could not open the Doc saved as ' + propKey + ' (' + err + '). If it was deleted, remove ' +
        propKey + ' in Project Settings > Script Properties, then run setupAnnouncementDocs() for a new Doc and link.');
    }
  }
  const doc = DocumentApp.create(title);
  props.setProperty(propKey, doc.getId());
  try {
    const parents = DriveApp.getFileById(getSpreadsheet_().getId()).getParents();
    if (parents.hasNext()) DriveApp.getFileById(doc.getId()).moveTo(parents.next());
  } catch (err) {
    console.warn('Could not move ' + title + ' next to the spreadsheet: ' + err);
  }
  return doc;
}

/* ---------- Broadcast Script reading layout ----------
   Tuned for new anchors reading on air: large, well-spaced script text;
   everything that is NOT read aloud (tier, crew note, submitter, dates)
   is visually quieter and clearly labeled. */
const SCRIPT_LAYOUT_ = {
  titleSize: 18,        // announcement title
  bodySize: 15,         // text the anchor reads aloud
  bodyLineSpacing: 1.5,
  bodySpacingAfter: 10, // points between paragraphs
  noteSize: 11,
  metaSize: 9
};

/** Appends a paragraph and returns it. (Docs setters are not reliably
 * chainable — setText() returns nothing — so nothing here chains.) */
function addParagraph_(body, text, heading) {
  const para = body.appendParagraph(text);
  para.setHeading(heading || DocumentApp.ParagraphHeading.NORMAL);
  return para;
}

/** Clears the Doc and writes the shared header. Returns the body. */
function startDoc_(doc, heading) {
  const body = doc.getBody();
  body.clear();
  const tz = Session.getScriptTimeZone();
  const now = new Date();

  // clear() leaves one empty paragraph; reuse it as the title.
  const titlePara = body.getParagraphs()[0];
  titlePara.setText(heading);
  titlePara.setHeading(DocumentApp.ParagraphHeading.TITLE);
  addParagraph_(body, Utilities.formatDate(now, tz, 'EEEE, MMMM d, yyyy'), DocumentApp.ParagraphHeading.SUBTITLE);
  const note = addParagraph_(body,
    'Updated: ' + Utilities.formatDate(now, tz, 'MMM d, yyyy') + ' at ' + Utilities.formatDate(now, tz, 'h:mm a'));
  styleText_(note.editAsText(), { italic: true, size: 9, color: '#5b6570' });
  return body;
}

/* ---------- Cards ----------
   A card is a one-cell table: background color, border, and padding. Every
   writer below takes a "container", which is either the Doc body or a
   card's cell (both have appendParagraph / appendListItem). */

const CARD_STYLES_ = {
  plain:   { bg: '#ffffff', border: '#dfe3e8' },  // announcement (odd)
  alt:     { bg: '#eef3f9', border: '#d6e1ed' },  // announcement (even)
  section: { bg: '#ffffff', border: '#1f4e79' }   // Opening, Thought, Club Meetings, Closing
};

/** Starts a card and returns its cell (write into it like the body). */
function startCard_(body, style) {
  const table = body.appendTable([['']]);
  table.setBorderColor(style.border);
  table.setBorderWidth(1);
  const cell = table.getCell(0, 0);
  cell.setBackgroundColor(style.bg);
  cell.setPaddingTop(8);
  cell.setPaddingBottom(8);
  cell.setPaddingLeft(12);
  cell.setPaddingRight(12);
  return cell;
}

/** Tidies a finished card and leaves a small gap before the next one. */
function endCard_(body, cell) {
  // A new cell starts with one empty paragraph; drop it if we wrote below it.
  if (cell.getNumChildren() > 1) {
    const first = cell.getChild(0);
    if (first.getType() === DocumentApp.ElementType.PARAGRAPH && !first.asParagraph().getText()) {
      first.removeFromParent();
    }
  }
  const gap = body.appendParagraph('');
  gap.setHeading(DocumentApp.ParagraphHeading.NORMAL);
  gap.setSpacingAfter(0);
  gap.setSpacingBefore(0);
}

function cardStyleFor_(index) {
  return index % 2 === 0 ? CARD_STYLES_.plain : CARD_STYLES_.alt;
}

/**
 * Today's club meetings card, grouped by Lunch / After School:
 *   title, a bold group label, then one bullet per meeting
 *   ("Chess Club: Weekly meeting — Room 211").
 * forScript: script-sized text and a "No club meetings today." line when
 * there are none (the Today's Doc just leaves the card out).
 */
function appendClubMeetings_(body, clubs, forScript) {
  if (!clubs || !clubs.enabled) return;
  if (!clubs.count && !forScript) return;

  const card = startCard_(body, CARD_STYLES_.section);
  if (forScript) addScriptTitle_(card, clubs.title);
  else addParagraph_(card, clubs.title, DocumentApp.ParagraphHeading.HEADING2);
  const size = forScript ? SCRIPT_LAYOUT_.bodySize : 0;

  if (!clubs.count) {
    const none = addScriptLine_(card, clubs.error ? 'Club meetings could not be loaded today.' : 'No club meetings today.');
    none.editAsText().setItalic(true);
    none.editAsText().setForegroundColor('#8a939c');
  } else {
    clubs.groups.forEach(function (g) {
      const label = addParagraph_(card, g.when);
      label.editAsText().setBold(true);
      label.editAsText().setForegroundColor('#1f4e79');
      if (size) label.editAsText().setFontSize(size);
      label.setSpacingBefore(6);
      g.meetings.forEach(function (m) {
        const li = card.appendListItem(m.title + (m.location ? ' — ' + m.location : ''));
        li.setGlyphType(DocumentApp.GlyphType.BULLET);
        const t = li.editAsText();
        t.setBold(false);
        if (size) {
          t.setFontSize(size);
          li.setLineSpacing(SCRIPT_LAYOUT_.bodyLineSpacing);
        }
      });
    });
  }
  endCard_(body, card);
}

function writeTodayDoc_(doc, items, clubs) {
  const body = startDoc_(doc, "Salem High School — Today's Announcements");
  appendClubMeetings_(body, clubs, false);
  if (!items.length) {
    addParagraph_(body, 'No announcements today.');
  }
  items.forEach(function (a, i) {
    const card = startCard_(body, cardStyleFor_(i));
    addParagraph_(card, a.title, DocumentApp.ParagraphHeading.HEADING2);
    appendHtmlBody_(card, a.body);
    endCard_(body, card);
  });
  doc.saveAndClose();
}

/** Inserts a colored tier badge (e.g. " MUST READ ") into a Text range. */
function paintBadge_(text, start, badge, tier) {
  const end = start + badge.length - 1;
  text.setBackgroundColor(start, end, tier.bg);
  text.setForegroundColor(start, end, tier.fg);
  text.setBold(start, end, true);
}

/**
 * A title in the Broadcast Script: announcement titles and the Opening /
 * Sunny's Thought / Club Meetings / Closing headings all use this one style.
 * Heading 2 also lists it in the Doc outline. Returns the paragraph.
 */
function addScriptTitle_(container, text) {
  const para = addParagraph_(container, text, DocumentApp.ParagraphHeading.HEADING2);
  const t = para.editAsText();
  t.setFontSize(SCRIPT_LAYOUT_.titleSize);
  t.setBold(true);
  para.setSpacingAfter(6);
  return para;
}

/** Large, well-spaced read-aloud paragraph (opening, thought, closing). */
function addScriptLine_(container, text) {
  const para = addParagraph_(container, text);
  const t = para.editAsText();
  t.setFontSize(SCRIPT_LAYOUT_.bodySize);
  para.setLineSpacing(SCRIPT_LAYOUT_.bodyLineSpacing);
  para.setSpacingAfter(SCRIPT_LAYOUT_.bodySpacingAfter);
  return para;
}

/** Yellow "don't read on air" crew note. Optional link on part of the text. */
function addCrewNote_(container, message, linkText, linkUrl) {
  const label = 'Note to the news crew (don\'t read on air): ';
  const note = addParagraph_(container, label + message);
  const t = note.editAsText();
  t.setBackgroundColor('#fff8e6');
  t.setForegroundColor('#5c4a13');
  t.setFontSize(SCRIPT_LAYOUT_.noteSize);
  t.setItalic(label.length, t.getText().length - 1, true);
  t.setBold(0, label.length - 1, true);
  if (linkText && linkUrl) {
    const at = t.getText().indexOf(linkText);
    if (at !== -1) t.setLinkUrl(at, at + linkText.length - 1, linkUrl);
  }
  note.setSpacingAfter(8);
  return note;
}

function writeScriptDoc_(doc, items, segments) {
  const body = startDoc_(doc, 'Salem High School — Broadcast Script');
  const L = SCRIPT_LAYOUT_;

  // ---- Quick guide for anchors ----
  addParagraph_(body, 'How to read this script', DocumentApp.ParagraphHeading.HEADING3);
  [
    'Read top to bottom: the opening, Sunny\'s Thought of the Day, today\'s club meetings, each announcement, then the closing.',
    'For each announcement, read the title, then the large text below it.',
    'Yellow "Note to the news crew" lines are for you. Do not read them on air.',
    'Short on time? Always read MUST READ and ENDS TOMORROW. Read IN ROTATION and IF TIME ALLOWS in order until time runs out.'
  ].forEach(function (line) {
    const li = body.appendListItem(line);
    li.setGlyphType(DocumentApp.GlyphType.BULLET);
    styleText_(li.editAsText(), { size: 11 });
  });

  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  items.forEach(function (a) { counts[a.tier]++; });
  const legend = addParagraph_(body, '');
  const legendText = legend.editAsText();
  [1, 2, 3, 4].forEach(function (t, i) {
    const tier = TIER_STYLES_[t];
    const badge = ' ' + tier.label.toUpperCase() + ' ';
    const start = legendText.getText().length;
    legendText.appendText((i ? '    ' : '') + badge + ' ' + counts[t]);
    paintBadge_(legendText, start + (i ? 4 : 0), badge, tier);
  });
  styleText_(legendText, { size: 10 });

  const total = addParagraph_(body, items.length + ' announcement' + (items.length === 1 ? '' : 's') + ' today');
  styleText_(total.editAsText(), { size: 10, color: '#3c434a' });
  total.setSpacingAfter(10);

  // ---- Opening ----
  let card = startCard_(body, CARD_STYLES_.section);
  addScriptTitle_(card, 'Opening');
  addScriptLine_(card, segments.opening.text);
  if (!segments.opening.dayType) {
    addCrewNote_(card, "The A/B day wasn't found on the calendar. Check the rotation calendar before reading.",
      'rotation calendar', segments.opening.calendarUrl);
  }
  endCard_(body, card);

  // ---- Sunny's Thought of the Day ----
  card = startCard_(body, CARD_STYLES_.section);
  addScriptTitle_(card, segments.thought.title);
  (segments.thought.texts || [segments.thought.text]).forEach(function (line) {
    const thought = addScriptLine_(card, line);
    if (segments.thought.isPlaceholder) {
      thought.editAsText().setItalic(true);
      thought.editAsText().setForegroundColor('#8a939c');
    }
  });
  if (segments.thought.crewNote) addCrewNote_(card, segments.thought.crewNote);
  endCard_(body, card);

  // ---- Today's Club Meetings ----
  appendClubMeetings_(body, segments.clubMeetings, true);

  if (!items.length) {
    addParagraph_(body, 'No announcements to read today.');
  }

  items.forEach(function (a, i) {
    const tier = TIER_STYLES_[a.tier];
    const item = startCard_(body, cardStyleFor_(i));

    // "3 of 12   MUST READ" — position and priority at a glance.
    const pos = (i + 1) + ' of ' + items.length + '   ';
    const badge = ' ' + tier.label.toUpperCase() + ' ';
    const header = addParagraph_(item, pos + badge);
    const headerText = header.editAsText();
    styleText_(headerText, { size: 10, color: '#5b6570' });
    paintBadge_(headerText, pos.length, badge, tier);
    header.setSpacingAfter(2);

    // Title (read aloud). Heading style also lists it in the Doc outline.
    addScriptTitle_(item, a.title);

    // Crew note (NOT read aloud) — before the script so it's seen first.
    if (a.broadcastNotes) addCrewNote_(item, a.broadcastNotes);

    // Script text (read aloud) — large and well spaced.
    appendHtmlBody_(item, a.body, {
      size: L.bodySize, lineSpacing: L.bodyLineSpacing, spacingAfter: L.bodySpacingAfter
    });

    // Submitter and dates — reference only.
    const meta = ['Posted by ' + (displayNameFor_(a.submitterEmail) || 'unknown'),
      'runs ' + formatDocDate_(a.startDate) + ' – ' + formatDocDate_(a.endDate) +
        (a.days ? ' · ' + a.days.split(',').join(', ') + ' only' : '')].join('  •  ');
    const metaPara = addParagraph_(item, meta);
    styleText_(metaPara.editAsText(), { size: L.metaSize, color: '#8a939c' });
    metaPara.setSpacingAfter(2);
    endCard_(body, item);
  });

  // ---- Closing ----
  card = startCard_(body, CARD_STYLES_.section);
  addScriptTitle_(card, 'Closing');
  addScriptLine_(card, segments.closing.text);
  endCard_(body, card);

  const endPara = addParagraph_(body, '— End of today\'s script —');
  endPara.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  styleText_(endPara.editAsText(), { italic: true, size: 11, color: '#5b6570' });
  doc.saveAndClose();
}

function formatDocDate_(iso) {
  if (!iso) return '';
  return Utilities.formatDate(dateOnly_(iso), Session.getScriptTimeZone(), 'MMM d');
}

function styleText_(text, opts) {
  if (!text.getText().length) return;
  if (opts.italic) text.setItalic(true);
  if (opts.size) text.setFontSize(opts.size);
  if (opts.color) text.setForegroundColor(opts.color);
}

/* ---------- Announcement body HTML -> Doc paragraphs ---------- */

/**
 * Writes an announcement body (the app's limited HTML: p/div/br, b/strong,
 * i/em, u, ul/ol/li, a) into the Doc. Any other tag is ignored and its
 * text kept, so older imported content still reads correctly.
 *
 * @param {Body|TableCell} body  The Doc body or a card's cell.
 * @param {Object=} style  Optional { size, lineSpacing, spacingAfter }.
 */
function appendHtmlBody_(body, html, style) {
  style = style || {};
  htmlToBlocks_(html).forEach(function (block) {
    let para;
    if (block.listType) {
      para = body.appendListItem(block.text);
      para.setGlyphType(block.listType === 'ol' ? DocumentApp.GlyphType.NUMBER : DocumentApp.GlyphType.BULLET);
      para.setNestingLevel(block.level);
    } else {
      para = addParagraph_(body, block.text);
    }
    if (style.lineSpacing) para.setLineSpacing(style.lineSpacing);
    if (style.spacingAfter) para.setSpacingAfter(style.spacingAfter);

    const text = para.editAsText();
    text.setBold(false);
    text.setItalic(false);
    text.setUnderline(false);
    if (style.size) text.setFontSize(style.size);
    block.runs.forEach(function (r) {
      if (r.end < r.start) return;
      if (r.bold) text.setBold(r.start, r.end, true);
      if (r.italic) text.setItalic(r.start, r.end, true);
      if (r.underline) text.setUnderline(r.start, r.end, true);
      if (r.href) text.setLinkUrl(r.start, r.end, r.href);
    });
  });
}

/**
 * Parses body HTML into blocks:
 *   { text, listType: ''|'ul'|'ol', level, runs: [{start, end, bold, italic, underline, href}] }
 * Run offsets are inclusive character positions within block.text.
 */
function htmlToBlocks_(html) {
  const blocks = [];
  const listStack = [];
  let bold = 0, italic = 0, underline = 0;
  const hrefStack = [];
  let runs = [];          // pending runs: { text, bold, italic, underline, href }
  let inListItem = false;

  function flush() {
    let full = runs.map(function (r) { return r.text; }).join('');
    const lead = full.length - full.replace(/^\s+/, '').length;
    full = full.trim();
    if (full) {
      const out = [];
      let pos = -lead;
      runs.forEach(function (r) {
        const s = Math.max(pos, 0);
        const e = Math.min(pos + r.text.length, full.length) - 1;
        if ((r.bold || r.italic || r.underline || r.href) && e >= s) {
          out.push({ start: s, end: e, bold: r.bold, italic: r.italic, underline: r.underline, href: r.href });
        }
        pos += r.text.length;
      });
      const list = inListItem && listStack.length ? listStack[listStack.length - 1] : '';
      blocks.push({ text: full, listType: list, level: Math.max(listStack.length - 1, 0), runs: out });
    }
    runs = [];
  }

  String(html || '').replace(/<!--[\s\S]*?-->/g, '').split(/(<[^>]+>)/).forEach(function (token) {
    if (!token) return;
    const tagMatch = token.match(/^<\s*(\/?)\s*([a-zA-Z0-9]+)([^>]*)>$/);
    if (!tagMatch) {
      const text = decodeHtmlEntities_(token).replace(/\s+/g, ' ');
      if (text) {
        runs.push({
          text: text, bold: bold > 0, italic: italic > 0, underline: underline > 0,
          href: hrefStack.length ? hrefStack[hrefStack.length - 1] : ''
        });
      }
      return;
    }
    const closing = tagMatch[1] === '/';
    const tag = tagMatch[2].toLowerCase();
    switch (tag) {
      case 'b': case 'strong': bold += closing ? -1 : 1; bold = Math.max(bold, 0); break;
      case 'i': case 'em': italic += closing ? -1 : 1; italic = Math.max(italic, 0); break;
      case 'u': underline += closing ? -1 : 1; underline = Math.max(underline, 0); break;
      case 'a':
        if (closing) { hrefStack.pop(); }
        else {
          const m = tagMatch[3].match(/href\s*=\s*["']([^"']*)["']/i);
          const href = m && /^https?:\/\//i.test(m[1]) ? m[1] : '';
          hrefStack.push(href);
        }
        break;
      case 'br': case 'p': case 'div':
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6':
        flush();
        break;
      case 'ul': case 'ol':
        flush();
        if (closing) listStack.pop(); else listStack.push(tag);
        break;
      case 'li':
        flush();
        inListItem = !closing;
        break;
      default:
        break; // unknown tag: ignore it, keep its text
    }
  });
  flush();
  return blocks;
}

function decodeHtmlEntities_(s) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, code) {
    if (code.charAt(0) === '#') {
      const n = code.charAt(1).toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      if (n === 160) return ' ';
      return isNaN(n) ? m : String.fromCodePoint(n);
    }
    const v = named[code.toLowerCase()];
    return v === undefined ? m : v;
  });
}
