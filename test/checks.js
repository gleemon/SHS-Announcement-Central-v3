// Self-check for the server rules. Run: node test/checks.js  (not pushed to Apps Script)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');

const props = { TODAY_DOC_ID: 'saved' };
let triggers = 0;
const g = vm.createContext({
  console: { warn() {}, log() {} },
  Utilities: { getUuid: () => 'id', sleep() {} },
  LockService: { getScriptLock: () => ({ tryLock: () => false }) }, // a rebuild is running
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k], setProperty: (k, v) => { props[k] = v; } }) },
  ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ after: () => ({ create() { triggers++; } }) }) }) },
  DocumentApp: { openById() { throw new Error('unavailable'); }, create() { throw new Error('must not create'); } }
});
['Config', 'Sanitize', 'SheetService', 'Access', 'Api', 'DocExport'].forEach(f =>
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f + '.gs'), 'utf8'), g, { filename: f }));

// Sanitizer: only allowed tags survive, and leftovers can't form a tag.
assert.equal(g.sanitizeHtml_('<p>Hi <b>all</b></p>'), '<p>Hi <b>all</b></p>');
assert.equal(g.sanitizeHtml_('<a href="https://x.org" onclick="y">z</a>'),
  '<a href="https://x.org" target="_blank" rel="noopener noreferrer">z</a>');
['<<x>img src=q>', '<img src=q ', '<scr<!-- -->ipt>', '<b<img src=q>'].forEach(h =>
  assert.ok(!/<(?!\/?(b|p)>)/.test(g.sanitizeHtml_(h)), h));

// Posting and editing: bad dates refused, "=" text never a formula.
const saved = [], cells = {};
g.getMyRole = () => ({ isTeacher: true, canSubmit: true, email: 'a@example.com', realEmail: 'a@example.com' });
g.logAction_ = () => {};
g.getSheet_ = () => ({ appendRow: r => saved.push(r), getRange: (r, c) => ({ setValue: v => { cells[c] = v; }, getValue: () => 'Days' }) });
const post = p => g.submitAnnouncement(Object.assign({ title: 't', body: '=1+1', startDate: '2026-10-05', endDate: '2026-10-06' }, p));
post({});
assert.equal(saved[0][2], "'=1+1");
assert.throws(() => post({ startDate: '=1+1' }), /valid/);
assert.throws(() => post({ endDate: '2026-10-04' }), /before/);
assert.throws(() => post({ days: 'Fri' }), /chosen days/);
g.readAnnouncementRows_ = () => [['id', 't', 'b', '2026-10-05', '2026-10-06', '', '', '', 'a@example.com', '', 'Active', '', '', '']];
assert.throws(() => g.updateAnnouncement('id', { endDate: '2026-10-01' }), /before/);
g.updateAnnouncement('id', { body: '=2', days: ['Tue', 'Mon'] });
assert.equal(cells[3], "'=2");
assert.equal(cells[14], 'Mon,Tue');

// Docs: a change during a rebuild is still scheduled; a saved Doc is never replaced.
triggers = 0;
g.scheduleDocRebuild_();
assert.equal(triggers, 1);
assert.throws(() => g.getOrCreateDoc_('TODAY_DOC_ID', 't', g.PropertiesService.getScriptProperties()), /Script Properties/);
assert.equal(props.TODAY_DOC_ID, 'saved');
console.log('All checks passed.');
