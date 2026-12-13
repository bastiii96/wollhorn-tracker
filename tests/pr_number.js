// Tests for tracker 2.10.1: a task whose number is a pull request is listed as contradiction (no closing event exists),
// "passt so" silences it, finished tasks are not listed, and a trailing "(#nr)" in a PR title counts as reference.
// Run: node tests/pr_number.js [path/to/index.html]   (needs playwright + chromium)
const {chromium} = require('playwright');
const path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
const sub = (id, iss, p, extra) => Object.assign({id, t: 'Task ' + id, p, w: 1, o: 'S', prio: 'M', iss, due: '', blk: false, note: ''}, extra || {});
let data = {schema: 3, meta: {title: 'T', release: '2027-02-04', created: '2026-12-01', issMark: 9, ghBackfill: '2026-12-01', ghClose2: '2026-12-01', ghSeen: {}},
  people: [{k: 'S', n: 'Sabine', c: '#111'}, {k: '', n: 'offen', c: '#222'}],
  areas: [{id: 'a1', t: 'Programmierung', lane: 'game', tasks: [{id: 't1', t: 'T', d: '', subs: [
    sub('pr_open', '7', 80), sub('pr_done', '7', 100), sub('real', '3', 10), sub('ack', '8', 50, {ghAck: 'pr'})]}]}],
  milestones: [], history: [], log: [], expenses: [], builds: [], agenda: [], links: []};
let sha = 's0', n = 0;
const I = (number, extra) => Object.assign({number, title: 'Item ' + number, state: 'open', state_reason: null, labels: [], user: {login: 'user-s'}, assignees: [], body: '',
  updated_at: '2026-12-06T10:00:00Z', created_at: '2026-12-01T10:00:00Z'}, extra || {});
const issues = [I(7, {state: 'closed', pull_request: {merged_at: '2026-12-02T10:00:00Z'}}), I(8, {pull_request: {merged_at: null}}), I(3)];
const prs = [{number: 50, title: 'fix(x): thing (#3)', user: {login: 'user-s'}, draft: false, head: {ref: 'claude/abc'}, body: '', updated_at: '2026-12-06T10:00:00Z', created_at: '2026-12-06T10:00:00Z', labels: []},
  {number: 51, title: 'fix(x): other (#99) and more', user: {login: 'user-s'}, draft: false, head: {ref: 'claude/abd'}, body: '', updated_at: '2026-12-06T10:00:00Z', created_at: '2026-12-06T10:00:00Z', labels: []}];
function check(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; }
(async () => {
  const browser = await chromium.launch();
  const pg = await (await browser.newContext()).newPage();
  pg.on('pageerror', e => { console.error('page error', e.message); process.exitCode = 1; });
  await pg.route('https://api.github.com/**', async r => {
    const u = new URL(r.request().url()); const p = u.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, ''); const m = r.request().method();
    const j = (o, s = 200) => r.fulfill({status: s, contentType: 'application/json', body: JSON.stringify(o)});
    if (p.startsWith('/contents/tracker/progress.json')) {
      if (m === 'GET') return j({sha, content: Buffer.from(JSON.stringify(data)).toString('base64')});
      const bd = JSON.parse(r.request().postData()); if (bd.sha !== sha) return j({message: 'conflict'}, 409);
      data = JSON.parse(Buffer.from(bd.content, 'base64').toString()); sha = 's' + (++n); return j({content: {sha}});
    }
    if (p === '/issues') return j((+u.searchParams.get('page') || 1) === 1 ? issues : []);
    if (p === '/pulls') return j(u.searchParams.get('state') === 'open' ? prs : []);
    if (p.startsWith('/contents/')) return j({content: Buffer.from('# x\n').toString('base64')});
    if (p === '/actions/runs') return j({workflow_runs: []}); if (p === '/actions/artifacts') return j({artifacts: []});
    return j([]);
  });
  await pg.route('http://local/**', r => require('./_serve.js')(r, file));
  await pg.goto('http://local/index.html');
  await pg.evaluate(() => localStorage.setItem('wh_tracker_cfg', JSON.stringify({user: 'S', token: 'x', repo: 'o/r', branch: 'tracker-data', path: 'tracker/progress.json', poll: 60})));
  await pg.reload(); await pg.waitForTimeout(3500);
  const mis = await pg.evaluate(() => [...eachSub(data)].filter(x => ghMismatch(x.s)).map(x => x.s.id));
  check(mis.join() === 'pr_open', 'open task with a PR number is listed (done and confirmed ones are not)');
  const txt = await pg.evaluate(() => ghMismatch(findNode(data, 'pr_open').node));
  check(/Pull Request \(gemergt\)/.test(txt), 'text says the number is a merged pull request');
  const refs = await pg.evaluate(() => live.prs.map(p => p.n + ':' + p.refs.join('+')));
  check(refs.includes('50:3'), 'trailing "(#3)" in the PR title counts as reference');
  check(refs.includes('51:'), '"(#99)" in the middle of a title does not');
  await pg.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'ghAck'; b.dataset.id = 'pr_open'; document.body.appendChild(b); b.click(); b.remove(); });
  await pg.waitForTimeout(1500);
  const mis2 = await pg.evaluate(() => [...eachSub(data)].filter(x => ghMismatch(x.s)).map(x => x.s.id));
  check(mis2.length === 0 && data.areas[0].tasks[0].subs[0].ghAck === 'pr', '"passt so" silences it');
  await browser.close();
})();
