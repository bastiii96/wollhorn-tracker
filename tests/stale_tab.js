// Regression test for tracker 2.5.1: a browser tab with older GitHub data must not undo
// what a tab with newer data already synced (issue reopen / PR state flip-flop).
// Run: node tools/tracker/tests/stale_tab.js [path/to/index.html]   (needs playwright + chromium)
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');

const sub = {id: 's1', t: 'Task for #1', p: 40, w: 1, o: 'S', prio: 'M', iss: '1', due: '', blk: false, note: ''};
let data = {schema: 3, meta: {title: 'T', release: '2026-12-28', created: '2026-12-01', issMark: 2, ghBackfill: '2026-12-01'},
  people: [{k: 'J', n: 'Joshua', c: '#000'}, {k: 'S', n: 'Sebastian', c: '#111'}, {k: '', n: 'offen', c: '#222'}],
  areas: [{id: 'a1', t: 'Programmierung', lane: 'game', tasks: [{id: 't1', t: 'T', d: '', subs: [sub,
    {id: 's2', t: 'Task for #2', p: 0, w: 1, o: '', prio: 'M', iss: '2', due: '', blk: false, note: ''},
    {id: 's6', t: 'Task for #6', p: 0, w: 1, o: 'S', prio: 'M', iss: '6', due: '', blk: false, note: ''}]}]}],
  milestones: [], history: [], log: [], expenses: [], builds: [], agenda: [], links: []};
let sha = 's0', n = 0;
const issues = [
  {number: 1, title: 'Issue one', state: 'open', state_reason: null, labels: [], user: {login: 'bastiii96'}, assignees: [], body: '', updated_at: '2026-12-05T10:00:00Z', created_at: '2026-12-01T10:00:00Z'},
  {number: 6, title: 'Issue six', state: 'open', state_reason: null, labels: [], user: {login: 'bastiii96'}, assignees: [], body: '', updated_at: '2026-12-05T10:00:00Z', created_at: '2026-12-01T10:00:00Z'},
  {number: 2, title: 'Issue two', state: 'open', state_reason: null, labels: [], user: {login: 'bastiii96'}, assignees: [], body: '', updated_at: '2026-12-05T10:00:00Z', created_at: '2026-12-01T10:00:00Z'},
];
let prs = [{number: 3, title: 'Work', body: 'Closes #2', draft: true, user: {login: 'bastiii96'}, head: {ref: 'game/2-work'}, labels: [], created_at: '2026-12-05T10:00:00Z', updated_at: '2026-12-05T10:00:00Z'}];

async function tab(browser, who) {
  const ctx = await browser.newContext(); const pg = await ctx.newPage();
  pg.on('pageerror', e => { console.error('page error', e.message); process.exitCode = 1; });
  await pg.route('https://api.github.com/**', async r => {
    const u = new URL(r.request().url()); const p = u.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, ''); const m = r.request().method();
    const j = (o, s = 200) => r.fulfill({status: s, contentType: 'application/json', body: JSON.stringify(o)});
    if (p.startsWith('/contents/tracker/progress.json')) {
      if (m === 'GET') return j({sha, content: Buffer.from(JSON.stringify(data)).toString('base64')});
      const bd = JSON.parse(r.request().postData()); if (bd.sha !== sha) return j({message: 'conflict'}, 409);
      data = JSON.parse(Buffer.from(bd.content, 'base64').toString()); sha = 's' + (++n); return j({content: {sha}});
    }
    if (p === '/issues') return j((+u.searchParams.get('page') || 1) === 1 ? JSON.parse(JSON.stringify(issues)) : []);
    if (p === '/pulls') return j(u.searchParams.get('state') === 'open' ? JSON.parse(JSON.stringify(prs)) : []);
    if (p.startsWith('/contents/')) return j({content: Buffer.from('# x\n').toString('base64')});
    if (p === '/actions/runs') return j({workflow_runs: []}); if (p === '/actions/artifacts') return j({artifacts: []});
    return j([]);
  });
  await pg.route('http://local/**', r => require('./_serve.js')(r, file));
  await pg.goto('http://local/index.html');
  await pg.evaluate(w => localStorage.setItem('wh_tracker_cfg', JSON.stringify({user: w, token: 'x', repo: 'o/r', branch: 'tracker-data', path: 'tracker/progress.json', poll: 60})), who);
  await pg.reload(); await pg.waitForTimeout(3000); return pg;
}
const s = id => data.areas[0].tasks[0].subs.find(x => x.id === id);
function check(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; }

(async () => {
  const browser = await chromium.launch();
  const A = await tab(browser, 'J');
  check(s('s2').st === 'doing', 'draft PR sets task #2 to doing');
  const now = () => new Date().toISOString();
  // GitHub moves on: issue 1 closed, PR 3 ready, new PR 7 for issue 6. Tab B sees it.
  prs.push({number: 7, title: 'More', body: 'Closes #6', draft: true, user: {login: 'bastiii96'}, head: {ref: 'game/6-more'}, labels: [], created_at: now(), updated_at: now()});
  Object.assign(issues[0], {state: 'closed', state_reason: 'completed', updated_at: '2026-12-05T12:00:00Z'});
  Object.assign(prs[0], {draft: false, updated_at: '2026-12-05T12:00:00Z'});
  await tab(browser, 'S');
  check(s('s1').p === 100, 'closed issue sets task #1 to 100 %');
  check(s('s2').st === 'review', 'ready PR sets task #2 to review');
  // Tab A still holds the old GitHub data and polls the data file.
  await A.evaluate(() => loadRemote()); await A.waitForTimeout(2500);
  check(s('s1').p === 100, 'old tab does not reopen task #1');
  check(s('s2').st === 'review', 'old tab does not flip task #2 back to doing');
  check(s('s6').st === 'doing' && String(s('s6').ghPr) === '7', 'old tab does not drop the new PR 7');
  const C = await tab(browser, 'J');
  check(s('s6').st === 'doing', 'fresh tab keeps PR 7 in work');
  prs = prs.filter(p => p.number !== 7); await new Promise(r => setTimeout(r, 50));
  await tab(browser, 'S');
  check(s('s6').st === '' && !s('s6').ghPr, 'closed PR 7 clears the state');
  await new Promise(r => setTimeout(r, 50));
  prs.push({number: 7, title: 'More', body: 'Closes #6', draft: true, user: {login: 'bastiii96'}, head: {ref: 'game/6-more'}, labels: [], created_at: now(), updated_at: now()});
  await tab(browser, 'J');
  check(s('s6').st === 'doing', 'reopened PR 7 sets the state again');
  await browser.close();
})();
