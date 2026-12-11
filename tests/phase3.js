// Tests for tracker 2.9: schedule and gates from the docs, release blockers (P0/P1 checked automatically),
// Steam checklist, quality tab (grades, bugs, FPS, playtest questionnaire), decisions search, money tab with
// monthly subscriptions, forecast and the 80 % warning. Fictional names only.
// Run: node tests/phase3.js [path/to/index.html]   (needs playwright + chromium)
const {chromium} = require('playwright');
const path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
function check(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; }

const iso = d => d.toISOString().slice(0, 10); const day = n => iso(new Date(Date.now() + n * 864e5));
const de = s => s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4);
let data = {schema: 3, meta: {title: 'T', release: day(60), releaseOpen: true, releaseNote: 'offen bis zur ID', created: '2026-12-01', issMark: 99, ghBackfill: day(0), ghClose2: day(0), budget: 1000},
  people: [{k: 'S', n: 'Sabine', c: '#111', gh: 'u-s'}, {k: 'K', n: 'Karl', c: '#333', gh: 'u-k'}, {k: '', n: 'offen', c: '#222'}],
  areas: [{id: 'a1', t: 'Sabine · Werkzeuge', lane: 'game', owner: 'S', tasks: []}], milestones: [{id: 'm1', t: 'Eigener Termin', d: day(2)}], history: [], log: [],
  expenses: [{id: 'e1', t: 'Steam Direct', amt: 700, by: 'S', d: day(-3), cat: 'steam'}], builds: [], agenda: [], links: [], ideas: []};
const docs = {
  'ROADMAP.md': `# Roadmap\n## Erledigt\n| Datum | Was |\n| --- | --- |\n| ${de(day(-10))} | Alter Schritt |\n## Plan\n| Datum | Was |\n| --- | --- |\n| ${de(day(-2))} | Verpasster Schritt |\n| **${de(day(5))}** | **GATE 2 Erster Durchlauf** |\n| ${de(day(30))} | GATE 3 Inhaltsstopp |\n`,
  'QUALITY_GATES.md': '# Gates\n## 3 · Phasen-Ausgangskriterien\n- **Phase 1:** Prototyp spielbar.\n- **Phase 2:** Soak grün.\n\n## 4 · Release-Blocker\nOffene P0/P1 · Soak nicht grün · Store-Grafiken fehlen\n',
  'DECISIONS.md': '# D\n| ID | Datum | Entscheidung | Warum | Wer |\n| --- | --- | --- | --- | --- |\n| D-012 | 10.12.2026 | Budget 1.000 € gesamt, ersetzt D-005 | klar | Karl |\n| D-011 | 09.12.2026 | Keine Zonen mehr | einfacher | Sabine |\n| D-005 | 01.12.2026 | Budget 500 € | alt | Karl |\n'};
const issues = [{number: 1, title: 'Absturz', state: 'open', labels: [{name: 'bug'}, {name: 'P1'}], created_at: day(-1) + 'T10:00:00Z', updated_at: day(0) + 'T10:00:00Z', user: {login: 'u-s'}, assignees: []},
  {number: 2, title: 'Farbe', state: 'closed', labels: [{name: 'bug'}, {name: 'P3'}], created_at: day(-9) + 'T10:00:00Z', closed_at: day(-1) + 'T10:00:00Z', updated_at: day(-1) + 'T10:00:00Z', user: {login: 'u-k'}, assignees: [], state_reason: 'completed'}];
let sha = 's0', n = 0;
const blobs = {}; const shaOf = t => { const h = 'b' + Buffer.from(t).toString('hex').slice(-16) + t.length; blobs[h] = t; return h; };

(async () => {
  const browser = await chromium.launch();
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
    if (p === '/contents/tracker/umbau.json') return j({message: 'Not Found'}, 404);
    if (p === '/contents/docs') return j(Object.entries(docs).map(([name, t]) => ({type: 'file', name, path: 'docs/' + name, sha: shaOf(t)})));
    const bl = /^\/git\/blobs\/(\w+)$/.exec(p); if (bl) return j({content: Buffer.from(blobs[bl[1]] || '').toString('base64')});
    if (p === '/issues') return j(u.searchParams.get('page') > 1 ? [] : issues);
    if (p === '/actions/runs') return j({workflow_runs: []}); if (p === '/actions/artifacts') return j({artifacts: []});
    return j([]);
  });
  await pg.route('http://local/**', r => require('./_serve.js')(r, file));
  await pg.goto('http://local/index.html');
  await pg.evaluate(() => { localStorage.setItem('wh_tracker_cfg', JSON.stringify({user: 'S', token: 'x', repo: 'o/r', branch: 'tracker-data', path: 'tracker/progress.json', poll: 0})); localStorage.setItem('wh_dec_seen', '11'); });
  await pg.reload(); for (let i = 0; i < 20; i++) { await pg.waitForTimeout(500); if (await pg.evaluate(() => live.at > 0 && decisions.length > 0)) break; }
  const act = async (a, id) => pg.evaluate(([a, id]) => { const b = document.createElement('button'); b.dataset.act = a; if (id) b.dataset.id = id; document.body.appendChild(b); b.click(); b.remove(); }, [a, id]);
  const view = () => pg.innerText('#view');

  // --- Schedule and gates
  await pg.evaluate(() => setTab('plan')); let v = await view();
  check(/Release-Datum offen/.test(v) && /Gate 2/.test(v) && /Gate 3/.test(v), 'schedule shows open release date and gates from the roadmap');
  const lamps = await pg.$$eval('.lamp', ls => ls.map(l => l.title));
  check(lamps.includes('überfällig') && lamps.includes('als Nächstes') && lamps.includes('erledigt'), 'roadmap lines get traffic lights (done, overdue, next)');
  check(/Offene P0\/P1[\s\S]*1 offen/.test(v) && /automatisch/.test(v), 'release blocker "open P0/P1" is checked from the issues');
  check(/Phase 1/.test(await pg.innerHTML('#view')), 'phase exit criteria from the quality gates are listed');
  check(/Eigener Termin/.test(v), 'own dates still show as an addition');
  await pg.check('input[data-steam="appid"]'); await pg.waitForTimeout(2200);
  check(data.meta.steam && data.meta.steam.appid === day(0), 'ticking a Steam step stores the date');
  await pg.check('input[data-relblk^="soak"]'); await pg.waitForTimeout(2200);
  check(Object.values(data.meta.relBlk || {}).includes(day(0)), 'a manual release blocker can be ticked');

  // --- Quality
  await pg.evaluate(() => setTab('game')); v = await view();
  check(/P1 schwer\s*1/.test(v) && /P3 kosmetisch\s*0/.test(v), 'open bugs are counted by severity');
  check(/\+1 \/ −0|\+1 \/ −1/.test(v), 'weekly bug in/out is shown');
  check(/Archiv: Konzept gegen Spiel/.test(v), 'old concept-vs-game check is folded into an archive');
  await act('addGrade'); await pg.waitForSelector('#dAsk[open]');
  await pg.fill('#askF1', 'Bericht A'); await pg.fill('#askF2', 'Technik: 8/8\nKoop: 5/7\nunsinn');
  await pg.click('#askOk'); await pg.waitForTimeout(2200);
  const g = (data.grades || [])[0];
  check(g && g.g.length === 2 && g.g[1].a === 'Koop' && g.g[1].v === 5 && g.g[1].m === 7, 'grades are parsed from "Area: points/max" lines');
  v = await view(); check(/Technik[\s\S]*8\s*\/8/.test(v), 'grade table shows the entry');
  await act('addFps'); await pg.waitForSelector('#dAsk[open]');
  await pg.fill('#askF1', 'Laptop'); await pg.fill('#askF2', 'Dorf'); await pg.fill('#askF3', '48');
  await pg.click('#askOk'); await pg.waitForTimeout(2200);
  check((data.fps || []).length === 1 && data.fps[0].by === 'S', 'FPS measurement is stored with who measured');
  await act('addBuild'); await pg.waitForSelector('#dAsk[open]');
  await pg.fill('#askF6', 'Verstanden, was zu tun ist'); await pg.fill('#askF8', 'Wird zäh');
  await pg.click('#askOk'); await pg.waitForTimeout(2500);
  const b = (data.builds || [])[0];
  check(b && b.q10 === 'Verstanden, was zu tun ist' && b.q60 === 'Wird zäh', 'playtest stores the 10/30/60 minute questionnaire');
  check(/Nach 10 Minuten/.test(await view()), 'playtest card shows the questionnaire');

  // --- Decisions
  await pg.evaluate(() => setTab('dec')); v = await view();
  check(/ersetzt durch D-012/.test(v), 'replaced decision is marked with its successor');
  check(/D-012[\s\S]{0,40}neu/.test(v) && !/D-011[\s\S]{0,30}\bneu\b/.test(v.split('D-011')[1] ? 'D-011' + v.split('D-011')[1].slice(0, 30) : ''), 'only decisions newer than the last visit are "neu"');
  await pg.fill('#decq', 'zonen'); await pg.waitForTimeout(200);
  const vis = await pg.$$eval('#declist .decrow', rs => rs.filter(r => r.style.display !== 'none').map(r => r.innerText.slice(0, 5)));
  check(vis.length === 1 && vis[0] === 'D-011', 'search filters the list without reloading');
  check(await pg.evaluate(() => localStorage.getItem('wh_dec_seen')) === '12', 'the visit is remembered');

  // --- Money
  await act('addExpense'); await pg.waitForSelector('#dAsk[open]');
  await pg.fill('#askF0', 'Grafik-Abo'); await pg.fill('#askF1', '20'); await pg.selectOption('#askF6', 'm');
  await pg.click('#askOk'); await pg.waitForTimeout(2200);
  check(data.expenses.find(e => e.t === 'Grafik-Abo').rec === 'm', 'expense can be marked monthly');
  await pg.evaluate(() => setTab('money')); v = await view();
  const ms = await pg.evaluate(() => moneyStats());
  check(ms.perMonth === 20 && ms.ml >= 1 && Math.abs(ms.fc - (720 + 20 * ms.ml)) < 0.01, 'forecast adds the monthly subscriptions until the release');
  check(!/des Budgets sind ausgegeben/.test(v), 'no warning below 80 %');
  await act('addExpense'); await pg.waitForSelector('#dAsk[open]');
  await pg.fill('#askF0', 'Musik'); await pg.fill('#askF1', '100'); await pg.click('#askOk'); await pg.waitForTimeout(2200);
  v = await view();
  check(/82 % des Budgets sind ausgegeben/.test(v), 'warning from 80 % of the budget');
  check(/82 % des Budgets ausgegeben/.test(await pg.evaluate(() => attention().map(a => a.title).join('|'))), 'cockpit lists the budget warning');
  const id = data.expenses.find(e => e.t === 'Grafik-Abo').id; await act('endRec', id); await pg.waitForTimeout(2200);
  check(await pg.evaluate(() => moneyStats().perMonth) === 0, 'a cancelled subscription leaves the forecast');
  for (const t of ['start', 'mine', 'tasks', 'board', 'plan', 'game', 'dec', 'money', 'team', 'ideas', 'github', 'room']) await pg.evaluate(t => setTab(t), t);
  check(true, 'every tab renders');
  await browser.close();
})();
