// Regression test for tracker 2.5.3: the "this week" column in the schedule tab reused the
// class "now", which the team cards style as a two-column grid. Milestones then sat side by
// side and task titles wrapped one letter per line.
// Run: node tools/tracker/tests/schedule_layout.js [path/to/index.html]   (needs playwright + chromium)
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');

const iso = d => d.toISOString().slice(0, 10);
const mon = new Date(); mon.setHours(12, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
const sun = new Date(mon.getTime() + 6 * 864e5), nextSun = new Date(mon.getTime() + 13 * 864e5);
const sub = (id, t, due) => ({id, t, p: 0, w: 1, o: 'J', prio: 'M', iss: '', due, blk: false, note: ''});
const data = {schema: 3, meta: {title: 'T', release: '2026-12-28', created: '2026-12-01', issMark: 1, ghBackfill: '2026-12-01'},
  people: [{k: 'J', n: 'Joshua', c: '#c8862b'}, {k: '', n: 'offen', c: '#222'}],
  areas: [{id: 'a1', t: 'Orga', lane: 'orga', tasks: [{id: 't1', t: 'Team', d: '', subs: [
    sub('s1', 'Rollen und Aufgaben J/S/M festlegen', iso(sun)),
    sub('s2', 'Entscheidung: lizenziertes Paket oder Auftrag', iso(nextSun))]}]}],
  milestones: [{id: 'm1', t: 'Rollen-Entscheidung', d: iso(sun)}, {id: 'm2', t: 'Gate 1', d: iso(sun)},
    {id: 'm3', t: 'Gate 2 Durchstich', d: iso(nextSun)}],
  history: [], log: [], expenses: [], builds: [], agenda: [], links: []};

function check(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; }

(async () => {
  const browser = await chromium.launch();
  for (const width of [1400, 700, 380]) {
    const pg = await browser.newPage({viewport: {width, height: 900}});
    pg.on('pageerror', e => { console.error('page error', e.message); process.exitCode = 1; });
    await pg.route('https://api.github.com/**', async r => {
      const u = new URL(r.request().url()); const p = u.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '');
      const j = o => r.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(o)});
      if (p.startsWith('/contents/tracker/progress.json')) return j({sha: 's0', content: Buffer.from(JSON.stringify(data)).toString('base64')});
      if (p.startsWith('/contents/')) return j({content: Buffer.from('# x\n').toString('base64')});
      if (p === '/actions/runs') return j({workflow_runs: []}); if (p === '/actions/artifacts') return j({artifacts: []});
      return j([]);
    });
    await pg.route('http://local/**', r => require('./_serve.js')(r, file));
    await pg.goto('http://local/index.html#plan');
    await pg.evaluate(() => localStorage.setItem('wh_tracker_cfg', JSON.stringify({user: 'J', token: 'x', repo: 'o/r', branch: 'tracker-data', path: 'tracker/progress.json', poll: 60})));
    await pg.reload(); await pg.waitForSelector('.weeks .week .rows .li');
    const m = await pg.evaluate(() => [...document.querySelectorAll('.weeks .week')].slice(0, 2).map(w => {
      const r = el => el.getBoundingClientRect();
      const ms = [...w.querySelectorAll('.ms-line')].map(r), h = r(w.querySelector('h3')), note = r(w.querySelector('.note'));
      const li = w.querySelector('.rows .li'), tt = li && r(li.querySelector('.tt'));
      return {display: getComputedStyle(w).display, week: r(w).width, msStacked: ms.length > 1 && ms[1].top >= ms[0].bottom - 1,
        msFull: ms.every(x => x.width >= r(w).width * 0.8), headAbove: note.top >= h.bottom - 1, ttWidth: tt ? tt.width : 0, ttHeight: tt ? tt.height : 0};
    }));
    const [cur, next] = m;
    check(cur.display === next.display, `${width}px: this week uses the same layout as next week (${cur.display})`);
    check(cur.headAbove, `${width}px: date range sits below the heading`);
    check(cur.msStacked && cur.msFull, `${width}px: two milestones on the same day stack in full width`);
    check(cur.ttWidth >= cur.week * 0.4, `${width}px: task title gets a usable width (${Math.round(cur.ttWidth)} of ${Math.round(cur.week)} px)`);
    check(cur.ttHeight < 80, `${width}px: task title is not wrapped letter by letter (${Math.round(cur.ttHeight)} px high)`);
    await pg.close();
  }
  await browser.close();
})();
