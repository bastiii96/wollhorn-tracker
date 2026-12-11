// Regression test for tracker 2.6.0-2.6.2: GitHub issues are sorted into matching sections instead of
// piling up in "Neu aus GitHub – bitte einsortieren".
// Run: node tools/tracker/tests/issue_sort.js [path/to/index.html]   (needs playwright + chromium)
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');

const sub = (id, t, iss, extra) => Object.assign({id, t, p: 0, w: 1, o: 'A', prio: 'M', iss: iss || '', due: '', blk: false, note: ''}, extra || {});
let data = {schema: 3, meta: {title: 'T', release: '2026-12-28', created: '2026-12-01', issMark: 20, ghBackfill: '2026-12-01'},
  people: [{k: 'J', n: 'Joshua', c: '#000'}, {k: 'A', n: 'Game-Agent', c: '#111'}, {k: '', n: 'offen', c: '#222'}],
  areas: [
    {id: 'a1', t: 'Organisation', lane: 'orga', tasks: [{id: 'tp', t: 'Team und Planung', d: '', subs: [sub('o1', 'Rollen festlegen')]}]},
    {id: 'a3', t: 'Programmierung', lane: 'game', tasks: [
      {id: 'ghin-a3', t: 'Neu aus GitHub – bitte einsortieren', d: '', subs: [
        sub('gh10', 'Industrie: Färbekessel-Farbe im Spiel wählen', '10'),
        sub('gh11', 'Werkzeuge: Klingen schärfen', '11', {ghAuto: 'tw'}),
        sub('gh12', 'Etwas Unklares klären', '12')]},
      {id: 'tw', t: 'Werkzeuge', d: '', subs: [sub('w1', 'T0 Schere, T1 Schermaschine')]},
      {id: 'tf', t: 'Fabrik zum Selberbauen', d: '', subs: [sub('f1', 'Förderbänder und Weichen')]},
      {id: 'tm', t: 'Menüs', d: '', subs: [sub('m1', 'Hauptmenü überarbeiten', '5')]}]},
    {id: 'a4', t: 'Grafik', lane: 'studio', tasks: [
      {id: 'ghin-a4', t: 'Neu aus GitHub – bitte einsortieren', d: '', subs: [sub('gh13', 'Studio: Modelle für Maschinen der Industrie', '13')]},
      {id: 'gf', t: 'Fabrik', d: '', subs: [sub('g1', 'Maschinen-Modelle')]}]}],
  milestones: [], history: [], log: [], expenses: [], builds: [], agenda: [], links: []};
let sha = 's0', n = 0;
const I = (number, title, labels, body) => ({number, title, state: 'open', state_reason: null, labels: labels.map(name => ({name})), user: {login: 'bastiii96'}, assignees: [], body: body || '', updated_at: '2026-12-05T10:00:00Z', created_at: '2026-12-05T10:00:00Z'});
const issues = [
  I(5, 'Hauptmenü überarbeiten', ['lane:game']),
  I(10, 'Industrie: Färbekessel-Farbe im Spiel wählen', ['lane:game']),
  I(11, 'Werkzeuge: Klingen schärfen', ['lane:game']),
  I(12, 'Etwas Unklares klären', ['lane:game']),
  I(13, 'Studio: Modelle für Maschinen der Industrie', ['lane:studio', 'art']),
  I(21, 'Werkzeuge animiert im Takt', ['lane:game', 'P1']),
  I(22, 'Nacharbeiten zu #5: Namensschilder', ['lane:game']),
  I(23, 'Prozess: alte Branches aufräumen', ['lane:game']),
  I(24, 'Noch etwas Unklares', ['lane:game']),
];

function check(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; }
const taskOf = id => { for (const a of data.areas) for (const t of a.tasks) if (t.subs.some(s => s.id === id)) return t.id; return null; };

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
    if (p === '/issues') return j((+u.searchParams.get('page') || 1) === 1 ? issues : []);
    if (p.startsWith('/contents/')) return j({content: Buffer.from('# x\n').toString('base64')});
    if (p === '/actions/runs') return j({workflow_runs: []}); if (p === '/actions/artifacts') return j({artifacts: []});
    return j([]);
  });
  await pg.route('http://local/**', r => require('./_serve.js')(r, file));
  await pg.goto('http://local/index.html');
  await pg.evaluate(() => localStorage.setItem('wh_tracker_cfg', JSON.stringify({user: 'J', token: 'x', repo: 'o/r', branch: 'tracker-data', path: 'tracker/progress.json', poll: 60})));
  pg.on('console', m => { if (process.env.DBG) console.log('console', m.text()); });
  await pg.reload(); await pg.waitForTimeout(4000);
  if (process.env.DBG) console.log(JSON.stringify(data.log), await pg.evaluate(() => JSON.stringify(live.err)));
  check(taskOf('gh21') === 'tw', 'new issue "Werkzeuge animiert" goes straight to Werkzeuge');
  check(taskOf('gh22') === 'tm', 'new issue naming #5 goes next to #5 (Menüs)');
  check(taskOf('gh23') === 'tp', 'new process issue goes to Team und Planung');
  check(taskOf('gh24') === 'ghin-a3', 'unclear new issue stays in the inbox');
  check(taskOf('gh10') === 'tf', 'waiting inbox task about Industrie moves to Fabrik');
  check(taskOf('gh11') === 'ghin-a3', 'task moved back into the inbox by hand stays there');
  check(taskOf('gh12') === 'ghin-a3', 'unclear waiting task stays in the inbox');
  check(taskOf('gh13') === 'gf', 'studio issue moves to the studio Fabrik section');
  check(!data.areas[2].tasks.some(t => t.id === 'ghin-a4'), 'empty inbox section is removed');
  check(data.areas.flatMap(a => a.tasks).flatMap(t => t.subs).filter(s => s.iss === '21').length === 1, 'no duplicates');
  // 2.6.1: "Details" can create a new section and move the task there in one step.
  await pg.evaluate(() => { editSub('gh12'); });
  await pg.waitForSelector('#dAsk[open]');
  const last = await pg.evaluate(() => document.querySelectorAll('#askBody input,#askBody select,#askBody textarea').length - 1);
  await pg.fill('#askF' + (last - 1), 'Sonstiges');
  await pg.selectOption('#askF' + last, 'a1');
  await pg.click('#askOk'); await pg.waitForTimeout(2500);
  const ns = data.areas[0].tasks.find(t => t.t === 'Sonstiges');
  check(ns && ns.subs.some(s => s.id === 'gh12'), 'Details creates "Sonstiges" in another area (Organisation) and moves the task into it');
  await pg.evaluate(() => { editSub('gh24'); });
  await pg.waitForSelector('#dAsk[open]');
  await pg.fill('#askF' + (last - 1), 'sonstiges');
  await pg.selectOption('#askF' + last, 'a1');
  await pg.click('#askOk'); await pg.waitForTimeout(2500);
  check(data.areas[0].tasks.filter(t => /^sonstiges$/i.test(t.t)).length === 1 && taskOf('gh24') === ns.id, 'same name again reuses the section');
  // 2.6.2: a sorting op from a tab with old data must not undo newer manual sorting.
  const r = await pg.evaluate(() => {
    const mk = (where, extra) => ({areas: [{id: 'a', t: 'A', lane: 'game', tasks: [
      {id: 'ghin-a', t: 'in', d: '', subs: where === 'in' ? [Object.assign({id: 'x', t: 'X'}, extra || {})] : []},
      {id: 'f', t: 'F', d: '', subs: []},
      {id: 'm', t: 'M', d: '', subs: where === 'm' ? [{id: 'x', t: 'X'}] : []}]}]});
    const at = d => d.areas[0].tasks.find(t => t.subs.some(s => s.id === 'x')).id;
    const op = {k: 'amove', id: 'x', to: 'f', from: 'ghin-a'};
    const d1 = mk('in'); applyOp(d1, op); applyOp(d1, op);
    const d2 = mk('m'); applyOp(d2, op);
    const d3 = mk('in', {ghAuto: 'm'}); applyOp(d3, op);
    return [at(d1), d1.areas[0].tasks[1].subs[0].ghAuto, at(d2), at(d3)];
  });
  check(r[0] === 'f' && r[1] === 'f', 'auto move works once and marks the task');
  check(r[2] === 'm', 'auto move from an old tab leaves a task sorted by hand in place');
  check(r[3] === 'ghin-a', 'auto move leaves a task moved back into the inbox by hand');
  await browser.close();
})();
