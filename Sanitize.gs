/**
 * File: Sanitize.gs
 * Version: v3.3.1
 * Revision date: 2026-12-30
 * Changes (last 3 update days):
 *   2026-12-30 — Stray "<" characters become text, so broken HTML can't form a new tag.
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['Sanitize.gs'] = { version: 'v3.3.1', date: '2026-12-30' };

/**
 * Rev 1.1 — 2026-09-17 — Added <p> (paragraph) and <div> to the allowed
 * tag set so paragraph breaks survive editing/saving, alongside bold,
 * italic, underline, lists, and links.
 */

/**
 * ============================================================
 * Announcements Central — Server-Side HTML Sanitizer
 * ============================================================
 * The rich text editor already sanitizes pasted HTML in the browser
 * (see sanitizePastedHtml in JavaScript.html). This is a second,
 * server-side pass so a malicious/direct API call can't smuggle in
 * anything beyond the approved formatting set:
 *   bold, italic, underline, bulleted/numbered lists, links, line breaks,
 *   and paragraph breaks.
 */

const ALLOWED_TAGS_ = ['B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'A', 'BR', 'P', 'DIV'];

function sanitizeHtml_(html) {
  if (!html) return '';

  // Strip script/style blocks (with content) and HTML comments outright.
  html = html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '');
  html = html.replace(/<!--[\s\S]*?-->|<[!?][^>]*>/g, '');

  // Walk every tag; drop anything not on the allow-list, strip all
  // attributes except a validated href on <a>. A "<" that isn't part of a
  // complete tag becomes text, so leftovers can't join up into a new tag.
  html = html.replace(/<\/?([a-zA-Z0-9]+)([^>]*)>|</g, function (match, tagName, attrs) {
    if (!tagName) return '&lt;';
    const tag = tagName.toUpperCase();
    if (ALLOWED_TAGS_.indexOf(tag) === -1) return '';

    const isClosing = match.charAt(1) === '/';
    if (isClosing) return '</' + tag.toLowerCase() + '>';

    if (tag === 'A') {
      const hrefMatch = attrs.match(/href\s*=\s*"([^"]*)"/i) || attrs.match(/href\s*=\s*'([^']*)'/i);
      let href = hrefMatch ? hrefMatch[1] : '#';
      if (!/^https?:\/\//i.test(href)) href = '#';
      return '<a href="' + href.replace(/"/g, '&quot;') + '" target="_blank" rel="noopener noreferrer">';
    }

    if (tag === 'BR') return '<br>';

    return '<' + tag.toLowerCase() + '>';
  });

  return html;
}

/** Plain-text-only sanitizer for single-line fields like Title / Broadcast Notes. */
function sanitizePlainText_(text) {
  if (!text) return '';
  return String(text).replace(/<[^>]*>/g, '').trim();
}
