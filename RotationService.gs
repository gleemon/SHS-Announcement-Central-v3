/**
 * File: RotationService.gs
 * Version: v3.3.1
 * Revision date: 2026-10-28
 * Changes (last 3 update days):
 *   2026-10-28 — Announcements limited to certain days are read on every one of their
 *                days (always included, Must Read). Uses isActiveToday_() for the day check.
 *   2026-10-09 — Version header (tier rotation and 12-item cap unchanged).
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['RotationService.gs'] = { version: 'v3.3.1', date: '2026-10-28' };

/**
 * ============================================================
 * Announcements Central — Broadcast Script Rotation
 * ============================================================
 * Ported from the school's existing Power App priority logic.
 *
 * For every announcement currently active (StartDate <= today <= EndDate):
 *
 *   Tier 1 — Ends today, OR starts today, OR       -> ALWAYS shown (no cap)
 *            limited to certain days (Days column) and today is one of them
 *   Tier 2 — Ends tomorrow                          -> ALWAYS shown (no cap)
 *   Tier 3 — (EndDate - today) is a multiple of 3   -> fills remaining slots,
 *                                                       earliest EndDate first
 *   Tier 4 — everything else                        -> fills any slots still
 *                                                       open, earliest EndDate first
 *
 * Max 12 items total, but the cap only ever trims Tier 3 / Tier 4.
 * Final display order: grouped by tier (1 -> 2 -> 3 -> 4), earliest EndDate
 * first within each tier.
 */

function byEndDateAsc_(a, b) {
  return dateOnly_(a.endDate).getTime() - dateOnly_(b.endDate).getTime();
}

function computeBroadcastScript_(announcements) {
  const today = dateOnly_(new Date());
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);

  const tier1 = [];
  const tier2 = [];
  const tier3 = [];
  const tier4 = [];

  announcements.forEach(function (a) {
    const start = dateOnly_(a.startDate);
    const end = dateOnly_(a.endDate);

    // Only announcements running today are candidates (dates and, if set, days).
    if (!isActiveToday_(a)) return;

    // Limited to certain days: read on every one of its days.
    if (a.days) {
      tier1.push(a);
      return;
    }

    if (sameDate_(end, today) || sameDate_(start, today)) {
      tier1.push(a);
      return;
    }
    if (sameDate_(end, tomorrow)) {
      tier2.push(a);
      return;
    }
    const daysToEnd = daysBetween_(today, end); // always > 1 here
    if (daysToEnd % 3 === 0) {
      tier3.push(a);
    } else {
      tier4.push(a);
    }
  });

  tier3.sort(byEndDateAsc_);
  tier4.sort(byEndDateAsc_);
  // Tier 1/2 ordering within their own tier is also earliest-EndDate-first
  // for a stable, predictable read order.
  tier1.sort(byEndDateAsc_);
  tier2.sort(byEndDateAsc_);

  const result = tier1.concat(tier2); // always included, uncapped
  let remaining = Math.max(0, MAX_BROADCAST_SCRIPT_ITEMS - result.length);

  const tier3Selected = tier3.slice(0, remaining);
  result.push.apply(result, tier3Selected);
  remaining = Math.max(0, MAX_BROADCAST_SCRIPT_ITEMS - result.length);

  const tier4Selected = tier4.slice(0, remaining);
  result.push.apply(result, tier4Selected);

  // Tag each item with its tier for optional display/debugging, then
  // return only the fields the Anchor view is allowed to see.
  const tiered = []
    .concat(tier1.map(function (a) { return withTier_(a, 1); }))
    .concat(tier2.map(function (a) { return withTier_(a, 2); }))
    .concat(tier3Selected.map(function (a) { return withTier_(a, 3); }))
    .concat(tier4Selected.map(function (a) { return withTier_(a, 4); }));

  return tiered.map(function (a) {
    return {
      id: a.id,
      title: a.title,
      body: a.body,
      broadcastNotes: a.broadcastNotes,
      startDate: a.startDate,
      endDate: a.endDate,
      days: a.days || '',
      submitterEmail: a.submitterEmail,
      tier: a.tier
    };
  });
}

function withTier_(announcement, tier) {
  const copy = {};
  for (const k in announcement) copy[k] = announcement[k];
  copy.tier = tier;
  return copy;
}
