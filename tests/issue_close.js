// Tests for tracker 2.6.4: closed issues are settled automatically, nobody has to confirm them.
// completed -> every linked task done; not planned -> task dropped (left out of progress); a one-time pass
// settles issues closed before the tracker saw them; a task reopened by hand is listed as contradiction and stays open.
// Run: node tools/tracker/tests/issue_close.js [path/to/index.html]   (needs playwright + chromium)
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');

const sub = (id, iss, p, extra) => Object.assign({id, t: 'Task ' + id, p, w: 1, o: 'S', prio: 'M', iss, due: '', blk: false, note: ''}, extra || {});
let data = {schema: 3, meta: {title: 'T', release: '2027-02-04', created: '2026-12-01', issMark: 9, ghBackfill: '2026-12-01',
    // #1 and #2 were already closed when the tracker first saw them (like the 21 cases on 06.12.2026). #3 to #5 are open.
    ghSeen: {'1': 'c', '2': 'x', '3': 'o', '4': 'o', '5': 'o'}},
  people: [{k: 'S', n: 'Sebastian', c: '#111'}, {k: '', n: 'offen', c: '#222'}],
  areas: [{id: 'a1', t: 'Programmierung', lane: 'game', tasks: [{id: 't1', t: 'T', d: '', subs: [
    sub('s1a', '1', 0), sub('s1b', '1', 40), sub('s2', '2', 75), sub('s3a', '3', 10), sub('s3b', '3', 60), sub('s4', '4', 30), sub('s5', '5', 100),
    sub('s6', '6', 0, {ghAck: 'c'})]}]}],
  milestones: [], history: [], log: [], expenses: [], builds: [], agenda: [], links: []};
let sha = 's0', n = 0;
const I = (number, state, reason) => ({number, title: 'Issue ' + number, state, state_reason: reason || null, labels: [], user: {login: 'bastiii96'}, assignees: [], body: '',
  updated_at: '2026-12-06T10:00:00Z', created_at: '2026-12-01T10:00:00Z'});
let issues = [I(1, 'closed', 'completed'), I(2, 'closed', 'not_planned'), I(3, 'open'), I(4, 'open'), I(5, 'open'), I(6, 'closed', 'completed')];
const S = id => data.areas[0].tasks[0].subs.find(s => s.id === id);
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
    if (p === '/issues') return j((+u.searchParams.get('page') || 1) === 1 ? JSON.parse(JSON.stringify(issues)) : []);
    if (p.startsWith('/contents/')) return j({content: Buffer.from('# x\n').toString('base64')});
    if (p === '/actions/runs') return j({workflow_runs: []}); if (p === '/actions/artifacts') return j({artifacts: []});
    return j([]);
  });
  await pg.route('http://local/**', r => require('./_serve.js')(r, file));
  await pg.goto('http://local/index.html');
  await pg.evaluate(() => localStorage.setItem('wh_tracker_cfg', JSON.stringify({user: 'S', token: 'x', repo: 'o/r', branch: 'tracker-data', path: 'tracker/progress.json', poll: 60})));
  await pg.reload(); await pg.waitForTimeout(3500);
  check(S('s1a').p === 100 && S('s1b').p === 100 && S('s1b').ghDone === 40, 'issue closed before the tracker saw it: both linked tasks done (one-time pass)');
  check(S('s2').drop === true && S('s2').p === 100, 'issue closed as not planned: task dropped');
  check(S('s6').p === 0, 'a task someone confirmed to differ (passt so) is left alone');
  check(!!data.meta.ghClose2, 'one-time pass is marked done');
  const agg = await pg.evaluate(() => [aggSubs(data.areas[0].tasks[0].subs).n, data.areas[0].tasks[0].subs.length]);
  check(agg[0] === agg[1] - 1, 'dropped task is left out of the progress figures');
  // Now issue #3 (collective, two tasks) is completed, #4 is dropped, #5 stays open although the task is done.
  issues = [I(1, 'closed', 'completed'), I(2, 'closed', 'not_planned'), I(5, 'open'), I(6, 'closed', 'completed'),
    Object.assign(I(3, 'closed', 'completed'), {updated_at: '2026-12-06T12:00:00Z'}), Object.assign(I(4, 'closed', 'not_planned'), {updated_at: '2026-12-06T12:00:00Z'})];
  await pg.evaluate(() => loadLive(true)); await pg.waitForTimeout(3500);
  check(S('s3a').p === 100 && S('s3b').p === 100, 'collective issue completed: every linked task done');
  check(S('s4').drop === true, 'issue closed as not planned later: task dropped');
  const mis = await pg.evaluate(() => [...eachSub(data)].filter(x => ghMismatch(x.s)).map(x => x.s.id));
  check(mis.length === 0, 'nothing left to confirm by hand (open issue with finished task is no contradiction)');
  // Someone reopens a task by hand: it stays open and shows as contradiction.
  await pg.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'reopen'; b.dataset.id = 's3a'; document.body.appendChild(b); b.click(); b.remove(); });
  await pg.waitForTimeout(2000); await pg.evaluate(() => loadLive(true)); await pg.waitForTimeout(3500);
  const mis2 = await pg.evaluate(() => [...eachSub(data)].filter(x => ghMismatch(x.s)).map(x => x.s.id));
  check(S('s3a').p === 75 && mis2.join() === 's3a', 'task reopened by hand stays open and is listed as contradiction');
  // Issue #4 reopened on GitHub: the dropped task comes back with its old progress.
  issues = issues.map(i => i.number === 4 ? Object.assign(I(4, 'open'), {updated_at: '2026-12-06T14:00:00Z'}) : i);
  await pg.evaluate(() => loadLive(true)); await pg.waitForTimeout(3500);
  check(S('s4').drop === false && S('s4').p === 30, 'reopened issue brings the dropped task back with its old progress');
  // A dropped task opened by hand comes back into the figures and is listed as contradiction.
  await pg.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'reopen'; b.dataset.id = 's2'; document.body.appendChild(b); b.click(); b.remove(); });
  await pg.waitForTimeout(2000); await pg.evaluate(() => loadLive(true)); await pg.waitForTimeout(3500);
  const mis3 = await pg.evaluate(() => [...eachSub(data)].filter(x => ghMismatch(x.s)).map(x => x.s.id));
  check(S('s2').drop === false && S('s2').p === 75 && mis3.includes('s2'), 'dropped task opened by hand counts again and is listed as contradiction');
  // An old tab reopened #4 but left drop set: the new tab clears it.
  issues = issues.map(i => i.number === 4 ? Object.assign(I(4, 'closed', 'not_planned'), {updated_at: '2026-12-06T15:00:00Z', closed_at: '2026-12-06T15:00:00Z'}) : i);
  await pg.evaluate(() => loadLive(true)); await pg.waitForTimeout(3500);
  check(S('s4').drop === true && S('s4').doneAt === '2026-12-06T15:00:00Z', 'done date is the closing date from GitHub');
  data.areas[0].tasks[0].subs.find(s => s.id === 's4').p = 30; data.meta.ghSeen['4'] = {s: 'o', u: '2026-12-06T16:00:00Z'}; sha = 'old' + n;
  issues = issues.map(i => i.number === 4 ? Object.assign(I(4, 'open'), {updated_at: '2026-12-06T16:00:00Z'}) : i);
  await pg.evaluate(() => loadRemote()); await pg.waitForTimeout(1500); await pg.evaluate(() => loadLive(true)); await pg.waitForTimeout(3500);
  check(S('s4').drop === false && S('s4').p === 30, 'open issue never leaves a task dropped (old tab case)');
  await pg.evaluate(() => setTab('tasks'));
  await browser.close();
})();
