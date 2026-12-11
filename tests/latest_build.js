// Regression test for tracker 2.6.4: the newest Windows build from main must be found even when
// many newer artifacts from other branches (test reports, thread builds) come first.
// Run: node tools/tracker/tests/latest_build.js [path/to/index.html]   (needs playwright + chromium)
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');

const data = {schema: 3, meta: {title: 'T', release: '2027-02-04', created: '2026-12-01', issMark: 1, ghBackfill: '2026-12-01',
    igCheck: {at: '2026-12-04', by: 'Claude', sha: 'aaaaaaa'}},
  people: [{k: 'S', n: 'Sebastian', c: '#111'}, {k: '', n: 'offen', c: '#222'}],
  areas: [{id: 'a1', t: 'Programmierung', lane: 'game', tasks: [{id: 't1', t: 'T', d: '', subs: [
    {id: 's1', t: 'Task', p: 0, w: 1, o: 'S', prio: 'M', iss: '', due: '', blk: false, note: ''}]}]}],
  milestones: [], history: [], log: [], expenses: [], builds: [], agenda: [], links: []};
const art = (id, name, branch, at, sha) => ({id, name, expired: false, created_at: at, size_in_bytes: 104857600,
  workflow_run: {id: id + 1000, head_branch: branch, head_sha: sha}});
// 40 newer artifacts from thread branches, then the main builds (like the real repo on 06.12.2026).
const noise = [];
for (let k = 0; k < 40; k++) noise.push(art(k, k % 3 ? 'test-reports' : 'wollhorn-windows', 'claude/thread-' + k, '2026-12-06T16:' + String(59 - k).padStart(2, '0') + ':00Z', 'f' + k));
const mainWin = art(900, 'wollhorn-windows', 'main', '2026-12-06T03:02:44Z', 'ad172c0aaaa');
const mainLin = art(901, 'wollhorn-linux', 'main', '2026-12-06T03:02:40Z', 'ad172c0aaaa');
const all = [...noise, mainWin, mainLin, art(902, 'wollhorn-windows', 'main', '2026-12-05T17:34:12Z', '5670a36aaaa')];

function check(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; }

(async () => {
  const browser = await chromium.launch();
  const pg = await (await browser.newContext()).newPage();
  pg.on('pageerror', e => { console.error('page error', e.message); process.exitCode = 1; });
  await pg.route('https://api.github.com/**', async r => {
    const u = new URL(r.request().url()); const p = u.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '');
    const j = o => r.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(o)});
    if (p.startsWith('/contents/tracker/progress.json')) return j({sha: 's0', content: Buffer.from(JSON.stringify(data)).toString('base64')});
    if (p.startsWith('/contents/')) return j({content: Buffer.from('# x\n').toString('base64')});
    if (p === '/actions/runs') return j({workflow_runs: []});
    if (p === '/actions/artifacts') {
      // Same behaviour as GitHub: optional exact name filter, newest first, page size per_page.
      const name = u.searchParams.get('name'); const n = +u.searchParams.get('per_page') || 30;
      return j({artifacts: all.filter(a => !name || a.name === name).slice(0, n)});
    }
    return j([]);
  });
  await pg.route('http://local/**', r => require('./_serve.js')(r, file));
  await pg.goto('http://local/index.html');
  await pg.evaluate(() => localStorage.setItem('wh_tracker_cfg', JSON.stringify({user: 'S', token: 'x', repo: 'o/r', branch: 'tracker-data', path: 'tracker/progress.json', poll: 60})));
  await pg.reload(); await pg.waitForTimeout(3000);
  const b = await pg.evaluate(() => latestBuild());
  check(!!b && b.branch === 'main' && b.sha === 'ad172c0', 'newest main Windows build is found behind 40 newer branch artifacts');
  const n = await pg.evaluate(() => live.artifacts.filter(a => a.branch === 'main' && /linux/.test(a.name)).length);
  check(n === 1, 'main Linux build is listed too');
  const over = await pg.evaluate(() => document.querySelector('#view').innerText);
  check(/Neuer Build seit der letzten Ingame-Prüfung/.test(over), 'overview hints at the new build since the last in-game check');
  await browser.close();
})();
