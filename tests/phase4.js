// Tests for tracker 2.10: market & marketing framework (analyses, comparison games, plan, store checklist,
// wishlist numbers, fests, read-only docs) and the analysis charts. Fictional data only.
// Run: node tests/phase4.js [path/to/index.html]   (needs playwright + chromium)
const {chromium} = require('playwright');
const path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
function check(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; }
const iso = d => d.toISOString().slice(0, 10); const day = n => iso(new Date(Date.now() + n * 864e5));
let data = {schema: 3, meta: {title: 'T', release: day(60), created: day(-30), issMark: 99, ghBackfill: day(0), ghClose2: day(0), budget: 1000},
  people: [{k: 'S', n: 'Sabine', c: '#111', gh: 'u-s'}, {k: 'K', n: 'Karl', c: '#333', gh: 'u-k'}, {k: '', n: 'offen', c: '#222'}],
  areas: [], milestones: [], history: [{d: day(-3), all: 10, must: 20, ig: 5}, {d: day(-1), all: 12, must: 25, ig: 6}], log: [],
  expenses: [{id: 'e1', t: 'A', amt: 100, by: 'S', d: day(-20)}, {id: 'e2', t: 'B', amt: 50, by: 'K', d: day(-2)}], builds: [], agenda: [], links: [], ideas: []};
const docs = {'MARKETING_PLAN.md': '# Plan\n## Kanäle\n- Kurzvideos jede Woche\n', 'DECISIONS.md': `| ID | Datum | Entscheidung | Warum | Wer |\n| --- | --- | --- | --- | --- |\n| D-002 | ${day(-1).split('-').reverse().join('.')} | Zwei | x | K |\n`};
const pr = (n, login, c, m) => ({number: n, title: 'pr ' + n, state: 'closed', pull_request: {merged_at: m + 'T12:00:00Z'}, labels: [], created_at: c + 'T12:00:00Z', closed_at: m + 'T12:00:00Z', updated_at: m + 'T12:00:00Z', user: {login}, assignees: []});
const issues = [pr(10, 'u-s', day(-2), day(-1)), pr(11, 'u-k', day(-3), day(-1)), pr(12, 'u-s', day(-10), day(-8)),
  {number: 1, title: 'bug', state: 'open', labels: [{name: 'bug'}], created_at: day(-1) + 'T10:00:00Z', updated_at: day(-1) + 'T10:00:00Z', user: {login: 'u-s'}, assignees: []}];
let sha = 's0', n = 0; const blobs = {}; const shaOf = t => { const h = 'b' + Buffer.from(t).toString('hex').slice(-16) + t.length; blobs[h] = t; return h; };
(async () => {
  const browser = await chromium.launch(); const pg = await (await browser.newContext({viewport: {width: 1440, height: 900}})).newPage();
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
  await pg.evaluate(() => localStorage.setItem('wh_tracker_cfg', JSON.stringify({user: 'S', token: 'x', repo: 'o/r', branch: 'tracker-data', path: 'tracker/progress.json', poll: 0})));
  await pg.reload(); for (let i = 0; i < 20; i++) { await pg.waitForTimeout(500); if (await pg.evaluate(() => live.at > 0 && decisions.length > 0)) break; }
  const add = async (kind, vals, sel) => { await pg.evaluate(k => { const b = document.createElement('button'); b.dataset.act = 'mkAdd'; b.dataset.kind = k; document.body.appendChild(b); b.click(); b.remove(); }, kind);
    await pg.waitForSelector('#dAsk[open]'); for (const [i, v] of Object.entries(vals)) await pg.fill('#askF' + i, v); for (const [i, v] of Object.entries(sel || {})) await pg.selectOption('#askF' + i, v);
    await pg.click('#askOk'); await pg.waitForTimeout(2200); };
  await pg.evaluate(() => setTab('market')); let v = await pg.innerText('#view');
  check(/Marktanalysen/.test(v) && /Vergleichsspiele/.test(v) && /Fest-Kalender/.test(v) && /Wunschlisten/.test(v), 'market tab shows all sections as a framework');
  check(/Marketing-Plan/.test(v) && /docs\/MARKETING_PLAN\.md/.test(v), 'existing marketing doc is shown read-only');
  await add('market', {0: 'Genre-Check', 2: 'https://example.org/x', 3: 'Koop-Spiele wachsen'});
  check((data.market || [])[0] && data.market[0].sum === 'Koop-Spiele wachsen' && Array.isArray(data.market[0].files), 'market analysis is stored');
  await add('rivals', {0: 'Beispielspiel', 1: 'https://store.example/1', 2: '9,99 €'});
  await add('mktplan', {0: 'Kurzvideos', 1: '2 pro Woche'}, {3: 'K', 4: 'run'});
  check(data.rivals.length === 1 && data.mktplan[0].o === 'K' && data.mktplan[0].st === 'run', 'comparison game and plan entry are stored');
  await add('wish', {1: '1.200'}); await add('wish', {0: day(3), 1: '1500'});
  check(data.wish.map(w => w.v).join() === '1200,1500', 'wishlist numbers are parsed');
  v = await pg.innerText('#view'); check(/\+300/.test(v), 'wishlist shows the change since the last number');
  await add('fests', {0: 'Beispiel-Fest', 1: day(40)}, {3: 'apply'});
  check(/Beispiel-Fest[\s\S]*angemeldet/.test(await pg.innerText('#view')), 'fest appears in the calendar with its state');
  await pg.check('input[data-store="trailer"]'); await pg.waitForTimeout(2200);
  check(data.meta.store && data.meta.store.trailer === day(0), 'store checklist stores the date');
  const id = data.rivals[0].id;
  await pg.evaluate(id => { const b = document.createElement('button'); b.dataset.act = 'mkEdit'; b.dataset.id = id; document.body.appendChild(b); b.click(); b.remove(); }, id);
  await pg.waitForSelector('#dAsk[open]'); await pg.fill('#askF2', '14,99 €'); await pg.click('#askOk'); await pg.waitForTimeout(2200);
  check(data.rivals[0].price === '14,99 €' && data.rivals[0].t === 'Beispielspiel', 'entries can be changed');
  // --- Analysis
  await pg.evaluate(() => setTab('analysis')); v = await pg.innerText('#view');
  check(/Offene Issues und Bugs/.test(v) && /Durchlaufzeit PR/.test(v) && /Budget-Verlauf/.test(v), 'analysis tab renders its charts');
  // 2.11.1: merged PRs are a team total, no split per person (2 by Sabine + 1 by another login)
  const merged = await pg.$$eval('rect title', ts => ts.map(t => t.textContent).filter(x => /^gemergte PRs/.test(x)).map(x => +x.split(': ')[1]).reduce((a, b) => a + b, 0));
  check(merged === 3, 'merged PRs are counted for the whole team (3, got ' + merged + ')');
  check(!(await pg.$$eval('rect title', ts => ts.some(t => /^Sabine/.test(t.textContent)))), 'no bar per person');
  check(await pg.$$eval('#view svg polyline', ps => ps.length) >= 5, 'line charts are drawn');
  await pg.selectOption('#anR', '14'); await pg.waitForTimeout(300);
  check(await pg.evaluate(() => ui.anR) === 14, 'time range can be chosen');
  await pg.selectOption('#anG', 'w'); await pg.waitForTimeout(300);
  check(await pg.evaluate(() => ui.anG) === 'w', 'day / week can be chosen');
  const tabs = await pg.$$eval('#tabs a', as => { const t = document.querySelector('#tabs'); return {n: as.length, rows: 1, sw: t.scrollWidth - t.clientWidth}; });
  check(tabs.n === 14 && tabs.sw <= 0, `all ${tabs.n} tabs fit without page scrolling (${tabs.rows} row(s))`);
  await browser.close();
})();
