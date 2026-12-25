// Tests for tracker 2.13: (1) an open pull request raises a task only once per stage, what someone sets by hand afterwards
// stays, and ticks in the issue's checklist win; (2) days on which the figures were corrected are marked in the chart and
// left out of the pace and the forecast; (3) the chart says what "im Spiel testbar" counts.
// Run: node tests/progress_truth.js [path/to/index.html]   (needs playwright + chromium)
const {chromium} = require('playwright');
const path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
const L = require('../js/lib.js');
const today = new Date(); const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const ago = n => { const d = new Date(today); d.setDate(d.getDate() - n); return iso(d); };
function check(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; }

// Pace
const H = [{d: '2026-12-01', must: 10}, {d: '2026-12-02', must: 11}, {d: '2026-12-03', must: 12}, {d: '2026-12-04', must: 42}, {d: '2026-12-05', must: 43}];
const p0 = L.pace(H, []), p1 = L.pace(H, [{d: '2026-12-04'}]), p2 = L.pace(H, [{d: '2026-12-04'}], '2026-12-02');
check(p0.sum === 33 && p0.days === 4, 'pace: without marks every day counts');
check(p1.sum === 3 && p1.days === 3 && p1.rate === 1 && p1.skipped === 1, 'pace: a corrected day is left out');
check(p2.sum === 2 && p2.days === 2, 'pace: only days after the given date');
check(L.pace([], []).rate === 0, 'pace: empty history');
const z = L.pace([54.3, 54.7, 54.6, 54.6, 54.3].map((must, i) => ({d: '2026-12-0' + (i + 1), must})), []);
check(z.rate === 0 && z.sum === 0, 'pace: up and down to the same value is exactly 0 (no forecast like "Na.NaN.N")');

const sub = (id, iss, p, extra) => Object.assign({id, t: 'Task ' + id, p, w: 1, o: 'S', prio: 'M', iss, due: '', blk: false, note: ''}, extra || {});
let data = {schema: 3, meta: {title: 'T', release: ago(-40), releaseOpen: true, created: ago(20), issMark: 9, ghBackfill: '2026-12-01', ghClose2: '2026-12-01', ghSeen: {},
  histMarks: [{d: ago(3), t: 'Test-Korrektur'}]},
  people: [{k: 'S', n: 'Sabine', c: '#111', gh: 'user-s'}, {k: '', n: 'offen', c: '#222'}],
  areas: [{id: 'a1', t: 'Programmierung', lane: 'game', tasks: [{id: 't1', t: 'T', d: '', subs: [
    sub('fresh', '1', 0), sub('hand', '2', 30, {st: '', ghPr: 52, ghSt: 'review'}), sub('ticks', '3', 30, {ghCk: 30}), sub('test', '4', 0),
    sub('game', '', 80, {ig: 'ok'}), sub('half', '', 80, {ig: 'teil'})]}]}],
  milestones: [], log: [], expenses: [], builds: [], agenda: [], links: [],
  history: [{d: ago(8), all: 10, must: 10, ig: 5}, {d: ago(7), all: 10, must: 10, ig: 5}, {d: ago(6), all: 11, must: 11, ig: 5}, {d: ago(5), all: 12, must: 12, ig: 5}, {d: ago(4), all: 13, must: 13, ig: 5}, {d: ago(3), all: 40, must: 40, ig: 70}, {d: ago(2), all: 41, must: 41, ig: 70}, {d: ago(1), all: 42, must: 42, ig: 70}]};
let sha = 's0', n = 0;
const T = ago(1) + 'T10:00:00Z';
const I = (number, body) => ({number, title: 'Item ' + number, state: 'open', state_reason: null, labels: [], user: {login: 'user-s'}, assignees: [{login: 'user-s'}], body: body || '', updated_at: T, created_at: ago(9) + 'T10:00:00Z'});
const issues = [I(1), I(2), I(3, '- [x] a\n- [ ] b\n- [ ] c'), I(4)];
const P = (number, iss, draft) => ({number, title: 'Work ' + number, body: 'Refs #' + iss, draft: !!draft, user: {login: 'user-s'}, head: {ref: 'claude/x' + number}, base: {ref: 'main'}, labels: [], updated_at: T, created_at: T});
let prs = [P(51, 1, true), P(52, 2), P(53, 3)];
const closed = [Object.assign(P(54, 4), {merged_at: T, base: {ref: 'teststand-9'}})];
const s = id => data.areas[0].tasks[0].subs.find(x => x.id === id);
async function tab(browser) {
  const pg = await (await browser.newContext()).newPage();
  pg.on('pageerror', e => { console.error('page error', e.message); process.exitCode = 1; });
  await pg.route('https://api.github.com/**', async r => {
    const u = new URL(r.request().url()); const p = u.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, ''); const m = r.request().method();
    const j = (o, c = 200) => r.fulfill({status: c, contentType: 'application/json', body: JSON.stringify(o)});
    if (p.startsWith('/contents/tracker/progress.json')) {
      if (m === 'GET') return j({sha, content: Buffer.from(JSON.stringify(data)).toString('base64')});
      const bd = JSON.parse(r.request().postData()); if (bd.sha !== sha) return j({message: 'conflict'}, 409);
      data = JSON.parse(Buffer.from(bd.content, 'base64').toString()); sha = 's' + (++n); return j({content: {sha}});
    }
    if (p === '/issues') return j((+u.searchParams.get('page') || 1) === 1 ? issues : []);
    if (p === '/pulls') return j(u.searchParams.get('state') === 'open' ? prs : closed);
    if (p.startsWith('/contents/')) return j({content: Buffer.from('# x\n').toString('base64')});
    if (p === '/actions/runs') return j({workflow_runs: []}); if (p === '/actions/artifacts') return j({artifacts: []});
    return j([]);
  });
  await pg.route('http://local/**', r => require('./_serve.js')(r, file));
  await pg.goto('http://local/index.html');
  await pg.evaluate(() => localStorage.setItem('wh_tracker_cfg', JSON.stringify({user: 'S', token: 'x', repo: 'o/r', branch: 'tracker-data', path: 'tracker/progress.json', poll: 60})));
  await pg.reload(); await pg.waitForTimeout(3500); return pg;
}
(async () => {
  const browser = await chromium.launch();
  let pg = await tab(browser);
  check(s('fresh').p === 25 && s('fresh').st === 'doing', 'draft PR: first sight sets 25 % and in work');
  check(s('hand').p === 30 && s('hand').st === '', 'PR already seen: 30 % and the cleared state stay');
  check(s('ticks').p === 33 && s('ticks').st === 'review', 'ticks in the checklist win over the 60 % of a ready PR (' + s('ticks').p + ')');
  check(s('test').p === 0, 'a PR merged into a test branch does not raise the task');
  const ui1 = await pg.evaluate(() => { setTab('start'); const v = document.querySelector('#view'); return {txt: v.innerText, band: v.querySelectorAll('.hmark').length, need: v.querySelectorAll('.need').length, pace: (v.innerText.match(/Tempo seit Start [^\n]*/) || [''])[0]}; });
  check(ui1.band === 1 && /Stand korrigiert:.*Test-Korrektur/.test(ui1.txt), 'chart marks the corrected day and says why');
  check(ui1.need === 1 && /nötiges Tempo ab heute bis Arbeitsziel/.test(ui1.txt), 'needed pace starts today and ends at the target');
  check(/zählt nur die 2 Must-Punkte/.test(ui1.txt), 'chart says how many tasks "im Spiel" counts');
  check(/Darum kann diese Linie über dem Must-Fortschritt liegen/.test(ui1.txt), 'chart explains why it can be above the Must figure');
  await pg.evaluate(() => setTab('analysis')); await pg.waitForTimeout(400);
  const an = await pg.evaluate(() => document.querySelector('#view').innerText);
  check(/ohne 1 Korrekturtag\)/.test(an), 'analysis: the corrected day is left out of the 7-day figure');
  // The ready stage acts once; after a value set by hand nothing comes back.
  prs[0] = Object.assign(P(51, 1), {updated_at: iso(today) + 'T00:00:01Z'}); await pg.context().close();
  pg = await tab(browser); check(s('fresh').p === 60 && s('fresh').st === 'review', 'the same PR ready: 60 % and for review');
  s('fresh').p = 40; s('fresh').st = ''; sha = 's' + (++n); await pg.context().close();
  pg = await tab(browser); check(s('fresh').p === 40 && s('fresh').st === '', 'set to 40 % by hand: the next sync leaves it alone');
  await browser.close();
})();
