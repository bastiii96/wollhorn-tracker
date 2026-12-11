// Tests for tracker 2.6.4: idea board (add, vote from two tabs, meeting, task) and expense categories with overviews.
// Run: node tools/tracker/tests/ideas_expenses.js [path/to/index.html]   (needs playwright + chromium)
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');

let data = {schema: 3, meta: {title: 'T', release: '2027-02-04', created: '2026-12-01', issMark: 1, ghBackfill: '2026-12-01'},
  people: [{k: 'J', n: 'Jonas', c: '#000'}, {k: 'S', n: 'Sabine', c: '#111'}, {k: 'M', n: 'Mara', c: '#333'}, {k: '', n: 'offen', c: '#222'}],
  areas: [{id: 'a1', t: 'Programmierung', lane: 'game', tasks: [{id: 't1', t: 'Werkzeuge', d: '', subs: []}]},
    {id: 'a2', t: 'Grafik', lane: 'studio', tasks: [{id: 't2', t: 'Figuren', d: '', subs: []}]}],
  milestones: [], history: [], log: [], builds: [], agenda: [], links: [],
  // Old entries without category (as in the real data on 06.12.2026).
  expenses: [{id: 'e1', t: 'Higgsfield Credits', amt: 13.99, by: 'S', d: '2026-12-06', note: ''},
    {id: 'e2', t: 'Anthropic Claude SUB für MAX', amt: 101.07, by: 'S', d: '2026-12-05', note: ''}]};
let sha = 's0', n = 0;

function check(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; }

async function tab(browser, who) {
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
    if (p.startsWith('/contents/')) return j({content: Buffer.from('# x\n').toString('base64')});
    if (p === '/actions/runs') return j({workflow_runs: []}); if (p === '/actions/artifacts') return j({artifacts: []});
    return j([]);
  });
  await pg.route('http://local/**', r => require('./_serve.js')(r, file));
  await pg.goto('http://local/index.html');
  await pg.evaluate(who => localStorage.setItem('wh_tracker_cfg', JSON.stringify({user: who, token: 'x', repo: 'o/r', branch: 'tracker-data', path: 'tracker/progress.json', poll: 60})), who);
  await pg.reload(); await pg.waitForTimeout(2500);
  return pg;
}
const act = (pg, a, id) => pg.evaluate(([a, id]) => { const b = document.createElement('button'); b.dataset.act = a; if (id) b.dataset.id = id; document.body.appendChild(b); b.click(); b.remove(); }, [a, id]);
const idea = () => (data.ideas || [])[0];

(async () => {
  const browser = await chromium.launch();
  const s = await tab(browser, 'S');
  // --- Idea board
  await s.evaluate(() => setTab('ideas'));
  check(/Noch keine Ideen/.test(await s.innerText('#view')), 'empty idea board explains what to do');
  await act(s, 'addIdea'); await s.waitForSelector('#dAsk[open]');
  await s.fill('#askF0', 'Schafglocke als Teamruf'); await s.fill('#askF1', 'Alle hören, wo das Schaf ist'); await s.selectOption('#askF2', 'a1');
  await s.click('#askOk'); await s.waitForTimeout(2000);
  check(idea() && idea().t === 'Schafglocke als Teamruf' && idea().by === 'S' && idea().st === 'new' && idea().area === 'a1', 'idea is saved with author, Gewerk and state "new"');
  const view = await s.innerText('#view');
  check(/Neu\s*1/.test(view) && /Schafglocke als Teamruf/.test(view), 'idea shows in column "Neu"');
  check(/Ideen\s*1/.test(await s.innerText('#tabs')), 'tab badge counts new ideas');
  // Two people vote at the same time from two tabs: both votes survive.
  const m = await tab(browser, 'M');
  const id = idea().id;
  await Promise.all([act(s, 'voteIdea', id), act(m, 'voteIdea', id)]); await s.waitForTimeout(4000);
  check(idea().v_S === true && idea().v_M === true, 'votes from two tabs at the same time are both kept');
  await act(s, 'voteIdea', id); await s.waitForTimeout(2000);
  check(idea().v_S === false && idea().v_M === true, 'second click takes the own vote back');
  // Put it on the next meeting.
  await act(s, 'ideaAgenda', id); await s.waitForTimeout(2000);
  check(data.agenda.length === 1 && data.agenda[0].t === 'Idee: Schafglocke als Teamruf' && idea().agenda === data.agenda[0].id && idea().st === 'talk', 'idea goes onto the meeting agenda and moves to "Wird besprochen"');
  // Turn it into a task.
  await act(s, 'ideaTask', id); await s.waitForSelector('#dAsk[open]');
  check(await s.inputValue('#askF1') === 't1', 'task dialog offers the idea\'s Gewerk first');
  await s.click('#askOk'); await s.waitForTimeout(2000);
  const sub = data.areas[0].tasks[0].subs[0];
  check(sub && sub.t === 'Schafglocke als Teamruf' && idea().task === sub.id && idea().st === 'yes' && /Ideenboard/.test(sub.note), 'accepted idea becomes a task and links to it');
  await s.evaluate(() => { loadRemote(); }); await s.waitForTimeout(1500); await s.evaluate(() => setTab('ideas'));
  check(/Angenommen\s*1/.test(await s.innerText('#view')) && /zur Aufgabe/.test(await s.innerText('#view')), 'board shows it under "Angenommen" with a link to the task');
  // --- Expenses
  await s.evaluate(() => setTab('money'));
  let room = await s.innerText('#view');
  check(/Ausgaben nach Kategorie/.test(room) && /KI-Dienste & Abos/.test(room) && /115,06/.test(room), 'old entries are guessed as KI-Dienste & Abos, total 115,06 €');
  check(/geschätzt/.test(room), 'guessed categories are marked');
  await act(s, 'addExpense'); await s.waitForSelector('#dAsk[open]');
  await s.fill('#askF0', 'Steam Direct Gebühr'); await s.fill('#askF1', '92,50'); await s.selectOption('#askF2', 'J');
  await s.click('#askOk'); await s.waitForTimeout(2000);
  const st = data.expenses.find(e => e.t === 'Steam Direct Gebühr');
  check(st && st.cat === 'steam' && st.by === 'J' && st.amt === 92.5, 'new expense gets a category automatically (Steam)');
  await act(s, 'addExpense'); await s.waitForSelector('#dAsk[open]');
  await s.fill('#askF0', 'Musikpaket'); await s.fill('#askF1', '20'); await s.selectOption('#askF2', 'M'); await s.selectOption('#askF4', 'audio');
  await s.click('#askOk'); await s.waitForTimeout(2000);
  check(data.expenses.find(e => e.t === 'Musikpaket').cat === 'audio', 'chosen category is stored');
  room = await s.innerText('#view');
  const rows = await s.$$eval('table.t', ts => ts.map(t => t.innerText));
  const per = rows.find(t => /^Person/.test(t)) || '';
  check(/Sabine[^\n]*115,06/.test(per) && /Jonas[^\n]*92,50/.test(per) && /Mara[^\n]*20,00/.test(per) && /Summe[^\n]*227,56/.test(per), 'who paid what: per person and total 227,56 €');
  const cat = rows.find(t => /^Kategorie\s+Betrag/.test(t)) || '';
  check(/KI-Dienste & Abos\s[\s\S]*115,06[\s\S]*51 %/.test(cat) && /Steam & Veröffentlichung[\s\S]*92,50/.test(cat), 'category overview with sum and share');
  await s.click('tr[data-v="steam"]'); await s.waitForTimeout(300);
  const list = (await s.$$eval('table.t', ts => ts.map(t => t.innerText))).find(t => /^Datum/.test(t));
  check(/Steam Direct/.test(list) && !/Higgsfield/.test(list), 'clicking a category filters the expense list');
  await act(s, 'editExpense', 'e1'); await s.waitForSelector('#dAsk[open]');
  await s.selectOption('#askF4', 'art'); await s.click('#askOk'); await s.waitForTimeout(2000);
  check(data.expenses.find(e => e.id === 'e1').cat === 'art', 'category can be changed afterwards');
  // An unknown category value (newer version, hand edit) falls back to a known one and keeps the sums consistent.
  const r = await s.evaluate(() => [expCat({t: 'x', cat: '__proto__'}), expCat({t: 'Meshy Credits', cat: 'neu'}), expCat({t: 'y', cat: 'audio'})]);
  check(r[0] === 'other' && r[1] === 'ki' && r[2] === 'audio', 'unknown category values fall back to the guess');
  // Every tab renders without errors.
  for (const t of ['start', 'mine', 'tasks', 'board', 'game', 'plan', 'dec', 'money', 'team', 'ideas', 'github', 'room']) await s.evaluate(t => setTab(t), t);
  await browser.close();
})();
