// Unit tests for js/lib.js (pure helpers, no browser). Run: node tests/lib.js
const L = require('../js/lib.js');
const assert = require('assert');
let n = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; n++; };

// The page loads lib.js with its version in the address. Without it a browser mixes a new page with its cached old
// lib.js right after an update and stays empty (happened with 2.12.0).
{ const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), ver = fs.readFileSync(path.join(root, 'version.txt'), 'utf8').trim();
  ok(html.includes('TRACKER_VERSION="' + ver + '"') && html.includes('<script src="js/lib.js?v=' + ver + '">'), 'version: page, version.txt and lib.js address carry the same number'); }

// Progress: finished GitHub issues do not count
const ids = a => L.countedSubs(a).map(s => s.id).join();
ok(ids([{id: 'a', p: 100}, {id: 'gh1', p: 100}, {id: 'gh2', p: 40}, {id: 'b', p: 0}]) === 'a,gh2,b', 'progress: finished issue left out, open issue and hand-made tasks count');
ok(ids([{id: 'a', p: 50, drop: true}, {id: 'gh3', p: 0, drop: true}, {id: 'b', p: 10}]) === 'b', 'progress: dropped tasks never count');
ok(ids([{id: 'gh1', p: 100}, {id: 'gh2', p: 100}, {id: 'c', p: 0, drop: true}]) === 'gh1,gh2', 'progress: a topic with finished issues only counts them (100 %)');
ok(ids([{id: 'xgh1', p: 100, iss: '7'}, {id: 'ghost', p: 100}]) === 'xgh1,ghost', 'progress: hand-made task linked to an issue still counts');
ok(ids([]) === '', 'progress: empty topic');

// Dates in German docs
ok(L.parseDeDate('Fr 08.01., 12:00', '2026-12-11') === '2027-01-08', 'date without year after new year goes to next year');
ok(L.parseDeDate('So 06.12.2026') === '2026-12-06', 'date with year');
ok(L.parseDeDate('29.–31.01.', '2026-12-11') === '2027-01-29', 'range starts at its first day');
ok(L.parseDeDate('31.05.–03.06.', '2026-12-11') === '2027-05-31', 'range across months starts at its first day');
ok(L.parseDeDate('ab 05.02.', '2026-12-11') === '2027-02-05', 'text before the date');
ok(L.parseDeDate('offen') === '', 'no date');

// Roadmap
const rm = L.parseRoadmap(['## Erledigt', '| Datum | Meilenstein |', '| --- | --- |', '| Do 03.12. | GATE 0 beantwortet |', '', '## Weg zum Release',
  '| Datum | Meilenstein | Warum |', '| --- | --- | --- |', '| **Fr 18.12.** | **Schnittlinie 1** | Grund |', '| So 20.12. | **GATE 2 „Durchstich“** | x |', '| 24.–27.12. | Weihnachten | – |'].join('\n'), '2026-12-11');
ok(rm.length === 4, 'roadmap: four dated rows');
ok(rm[0].done && rm[0].gate === '0', 'roadmap: rows under "Erledigt" are done, gate number read');
ok(rm[1].key && rm[1].title === 'Schnittlinie 1' && !rm[1].done, 'roadmap: bold rows are key dates, markdown removed');
ok(rm[2].gate === '2' && rm[3].date === '2026-12-24', 'roadmap: gate 2 and range date');

// Gates
const g = L.parseGates('# T\n## 1 · Definition of Done\n- [ ] Tests grün\n- [x] Doku\n## 3 · Phasen\n- **Phase 1:** Alles da\n## 4 · Release-Blocker\nOffene P0/P1 · Soak grün · FPS-Ziel');
ok(g.length === 3 && g[0].items.length === 2 && g[0].items[1].ck === 1, 'gates: checklist items with state');
ok(g[1].items[0].k === 'Phase 1' && g[1].items[0].t === 'Alles da', 'gates: bold key and text');
ok(g[2].items.length === 3, 'gates: items separated by middle dots');

// Decisions
const d = L.parseDecisions('| D-099 | 08.12.2026 | Budget 2.000 €, ersetzt D-050 | w | a | J |\n| D-050 | 02.12.2026 | (Betrag ersetzt durch D-099) Budget | w | a | J |\n| x | y |');
ok(d.length === 2 && d[0].iso === '2026-12-08', 'decisions: rows and ISO date');
ok(d[0].replaces.join() === 'D-050' && d[1].replacedBy.join() === 'D-099' && !d[1].replaces.length, 'decisions: replaces vs. replaced by');

// History gaps are carried forward and marked
const h = L.fillHistory([{d: '2026-12-09', all: 2}, {d: '2026-12-07', all: 1}, {d: '2026-12-11', all: 3}], '2026-12-13');
ok(h.map(x => x.d).join() === '2026-12-07,2026-12-08,2026-12-09,2026-12-10,2026-12-11,2026-12-12', 'history: one point per day up to yesterday');
ok(h[1].all === 1 && h[1].f === 1 && !h[2].f && h[3].all === 2, 'history: gap copies the day before and is marked');

// Daily GitHub figures
const iss = {
  1: {n: 1, pr: false, created: '2026-12-05T10:00:00Z', closed: '2026-12-07T10:00:00Z', labels: ['bug']},
  2: {n: 2, pr: false, created: '2026-12-06T10:00:00Z', closed: null, labels: ['P1']},
  3: {n: 3, pr: true, created: '2026-12-06T10:00:00Z', merged: '2026-12-07T09:00:00Z', user: 'u1'},
  4: {n: 4, pr: true, created: '2026-12-06T10:00:00Z', merged: '', user: 'u2'}};
const dd = L.ghDaily(iss, '2026-12-05', '2026-12-08');
ok(dd.map(x => x.open).join() === '1,2,1,1', 'daily: open issues per day (closing day counts as closed)');
ok(dd.map(x => x.bugs).join() === '1,1,0,0' && dd.map(x => x.p01).join() === '0,1,1,1', 'daily: bugs and P0/P1');
ok(dd[2].merged === 1 && dd[2].mergedBy.u1 === 1 && dd[1].opened === 1 && dd[2].closed === 1, 'daily: merged PRs by author, opened and closed');
const dd2 = L.ghDaily(iss, '2026-12-08', '2026-12-09');
ok(dd2[0].open === 1, 'daily: issues created before the range still count');

// Board
const files = [
  {dir: 'karten', name: 'a-x.md', text: '---\nwer: a\ndateien: game/world/**, docs/x.md\nstand: 2026-12-10\n---\n**Was:** x'},
  {dir: 'karten', name: 'b-y.md', text: '---\nwer: b\ndateien: game/world/dorf/*.gd\n---\ny'},
  {dir: 'karten', name: 'c-z.md', text: '---\nwer: c\ndateien: tools/y.py\n---\nz'},
  {dir: 'fragen', name: '2026-12-09-a-an-b-t.md', text: '---\nvon: a\nan: b, c\nstatus: offen\n---\nF'},
  {dir: 'fragen', name: '2026-12-08-b-an-a-t.md', text: '---\nvon: b\nan: a\nstatus: beantwortet\n---\nF'},
  {dir: 'karten', name: '_vorlage_karte.md', text: '---\nwer: x\n---'}];
const b = L.parseBoard(files);
ok(b.cards.length === 3 && b.questions.length === 2, 'board: templates skipped');
ok(b.overlaps.length === 1 && b.overlaps[0].a === 'a-x.md' && b.overlaps[0].b === 'b-y.md', 'board: overlap like board.py');
ok(b.questions.filter(q => q.open).length === 1 && !b.questions[1].open && L.splitNames(b.questions[0].meta.an).join() === 'b,c', 'board: open questions and several recipients');
ok(L.patternsOverlap('game/a/**', 'game') && !L.patternsOverlap('game/a/**', 'game/b/x.gd') && L.patternsOverlap('game/**/*.gd', 'game/a'), 'board: pattern rules');

// People
const P = [{k: 'S', n: 'Sabine'}, {k: 'M', n: 'Mara'}, {k: 'J', n: 'Jonas', alias: ['jo']}];
ok(L.personFor('sabi', P).k === 'S' && L.personFor('marz', P).k === 'M' && L.personFor('jo', P).k === 'J', 'people: board short names and aliases');
ok(L.personFor('zoe', P) === null, 'people: unknown name');
ok(L.needsTarget('needs:mara', P).k === 'M' && L.needsTarget('bug', P) === null && L.needsTarget('needs:valve', P).n === 'valve', 'people: needs labels');
const lg = L.inferLogins([['S', 'u-s'], ['S', 'u-s'], ['S', 'other'], ['J', 'u-j'], ['J', 'u-j'], ['M', 'u-m'], ['M', 'x'], ['M', 'y']]);
ok(lg.S === 'u-s' && lg.J === 'u-j' && !lg.M, 'people: logins only for clear winners');
ok(JSON.stringify(L.inferLogins([['S', 'u'], ['S', 'u'], ['J', 'u'], ['J', 'u'], ['J', 'u']])) === '{"J":"u"}', 'people: one login never goes to two people');

// Builds
ok(JSON.stringify(L.artifactKind('game-windows-test')) === '{"os":"windows","test":true}' && L.artifactKind('smoke-windows-logs') === null && L.artifactKind('test-reports') === null, 'builds: names');
console.log(n + ' checks');
