// Tests for tracker 2.11.1: Analysen tab shows values per day (switch to week), the last day is always labelled,
// key figures and the forecast are there, and the page raises no error.
// Run: node tests/analysis.js [path/to/index.html]   (needs playwright + chromium)
const {chromium} = require('playwright');
const path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
const today = new Date(); const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const ago = n => { const d = new Date(today); d.setDate(d.getDate() - n); return d; };
const sub = (id, p, extra) => Object.assign({id, t: 'Task ' + id, p, w: 1, o: 'S', prio: 'M', iss: '', due: '', blk: false, note: ''}, extra || {});
let data = {schema: 3, meta: {title: 'T', release: iso(ago(-40)), created: iso(ago(10)), issMark: 9, ghBackfill: '2026-12-01', ghClose2: '2026-12-01', ghSeen: {}, budget: 1000},
  people: [{k: 'S', n: 'Sabine', c: '#111', gh: 'user-s'}, {k: '', n: 'offen', c: '#222'}],
  areas: [{id: 'a1', t: 'Programmierung', lane: 'game', tasks: [{id: 't1', t: 'T', d: '', subs: [sub('a', 100, {doneAt: iso(ago(1)) + 'T10:00:00Z'}), sub('b', 40)]}]}],
  history: [{d: iso(ago(9)), all: 10, must: 10, ig: 5}, {d: iso(ago(2)), all: 30, must: 30, ig: 10}, {d: iso(today), all: 40, must: 40, ig: 12}],
  milestones: [], log: [], expenses: [{d: iso(ago(8)), amt: 100, t: 'x'}, {d: iso(ago(3)), amt: 50, t: 'y'}], builds: [], agenda: [], links: []};
let sha = 's0';
const I = (number, extra) => Object.assign({number, title: 'Item ' + number, state: 'open', state_reason: null, labels: [], user: {login: 'user-s'}, assignees: [], body: '',
  updated_at: iso(ago(1)) + 'T10:00:00Z', created_at: iso(ago(9)) + 'T10:00:00Z'}, extra || {});
const issues = [I(1, {labels: [{name: 'bug'}]}), I(2, {state: 'closed', closed_at: iso(ago(2)) + 'T10:00:00Z'}),
  I(3, {pull_request: {merged_at: iso(ago(1)) + 'T12:00:00Z'}, created_at: iso(ago(1)) + 'T08:00:00Z', state: 'closed', closed_at: iso(ago(1)) + 'T12:00:00Z'})];
function check(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; }
(async () => {
  const browser = await chromium.launch();
  const pg = await (await browser.newContext()).newPage();
  pg.on('pageerror', e => { console.error('page error', e.message); process.exitCode = 1; });
  await pg.route('https://api.github.com/**', async r => {
    const u = new URL(r.request().url()); const p = u.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, ''); const m = r.request().method();
    const j = (o, s = 200) => r.fulfill({status: s, contentType: 'application/json', body: JSON.stringify(o)});
    if (p.startsWith('/contents/tracker/progress.json')) { if (m === 'GET') return j({sha, content: Buffer.from(JSON.stringify(data)).toString('base64')}); return j({content: {sha: 'x'}}); }
    if (p === '/issues') return j((+u.searchParams.get('page') || 1) === 1 ? issues.map(i => Object.assign({}, i, {labels: i.labels.map(l => (l.name ? l : {name: l}))})) : []);
    if (p.startsWith('/contents/')) return j({content: Buffer.from('# x\n').toString('base64')});
    if (p === '/actions/runs') return j({workflow_runs: []}); if (p === '/actions/artifacts') return j({artifacts: []});
    return j([]);
  });
  await pg.route('http://local/**', r => require('./_serve.js')(r, file));
  await pg.goto('http://local/index.html');
  await pg.evaluate(() => localStorage.setItem('wh_tracker_cfg', JSON.stringify({user: 'S', token: 'x', repo: 'o/r', branch: 'tracker-data', path: 'tracker/progress.json', poll: 60})));
  await pg.reload(); await pg.waitForTimeout(3500);
  await pg.evaluate(() => { ui.anG = 'd'; ui.anR = 14; setTab('analysis'); }); await pg.waitForTimeout(500);
  const r = await pg.evaluate(() => ({svgs: document.querySelectorAll('#view svg').length, kpis: document.querySelectorAll('#view .kpi').length, txt: document.querySelector('#view').innerText}));
  check(r.svgs >= 7, 'seven charts are drawn (' + r.svgs + ')');
  check(r.kpis === 7, 'seven key figures (' + r.kpis + ')');
  check(/je Tag/.test(r.txt) && !/je Woche/.test(r.txt), 'default is per day');
  const dd = String(today.getDate()).padStart(2, '0') + '.' + String(today.getMonth() + 1).padStart(2, '0') + '.';
  const hasToday = await pg.evaluate(d => [...document.querySelectorAll('#view svg text')].some(t => t.textContent === d), dd);
  check(hasToday, 'the last axis label is today (' + dd + ')');
  check(/100 % am/.test(r.txt), 'forecast for Must is shown');
  // 2.11.1: team totals only, no person names or per-person charts in this tab
  check(!/Sabine|andere|je Person/.test(r.txt), 'no split per person in the analysis tab');
  const legend = await pg.evaluate(() => [...document.querySelectorAll('#view .legend span')].map(s => s.textContent));
  check(legend.includes('gemergte PRs') && legend.includes('erledigte Aufgaben'), 'merged PRs and finished tasks are team totals (' + legend.join('|') + ')');
  const tips = await pg.evaluate(() => [...document.querySelectorAll('#view svg title')].map(t => t.textContent));
  check(tips.some(t => /^gemergte PRs, .*: 1$/.test(t)), 'team total of merged PRs is counted');
  check(tips.some(t => /^erledigte Aufgaben, .*: 1$/.test(t)), 'team total of finished tasks is counted');
  await pg.evaluate(() => { ui.anG = 'w'; render(); }); await pg.waitForTimeout(300);
  const r2 = await pg.evaluate(() => ({txt: document.querySelector('#view').innerText, week: [...document.querySelectorAll('#view svg title')].some(t => /^Woche ab/.test(t.textContent) || /Woche ab /.test(t.textContent))}));
  check(/je Woche/.test(r2.txt), 'switch to week works');
  check(r2.week, 'week tooltips say "Woche ab"');
  await browser.close();
})();
