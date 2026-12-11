// Tests for tracker 2.8: one-time rebuild of the areas from tracker/umbau.json (backup first, runs once),
// topics move with their tasks, tasks of removed people go to the area owner, PRs without an issue are listed
// and placed in the author's area, board tab and cockpit show the board, the release date can be "open".
// Run: node tests/areas.js [path/to/index.html]   (needs playwright + chromium)
const {chromium} = require('playwright');
const path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
function check(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; }

const sub = (id, o, extra) => Object.assign({id, t: 'Task ' + id, p: 0, w: 1, o, prio: 'M', iss: '', due: '', blk: false, note: ''}, extra || {});
let data = {schema: 3, meta: {title: 'T', release: '2027-02-04', created: '2026-12-01', issMark: 99, ghBackfill: '2026-12-01', ghClose2: '2026-12-01'},
  people: [{k: 'S', n: 'Sabine', c: '#111', gh: 'u-s'}, {k: 'K', n: 'Karl', c: '#333', gh: 'u-k'}, {k: 'A', n: 'Agent', c: '#444', agent: true}, {k: '', n: 'offen', c: '#222'}],
  areas: [
    {id: 'o1', t: 'Alt Eins', lane: 'game', tasks: [{id: 'tw', t: 'Werkzeuge', d: '', subs: [sub('w1', 'A'), sub('w2', 'S'), sub('zone', 'A', {t: 'Zone 7'})]},
      {id: 'tf', t: 'Fabrik', d: '', subs: [sub('f1', 'A'), sub('rope', 'A', {t: 'Seilbahn'})]}]},
    {id: 'o2', t: 'Alt Zwei', lane: 'orga', tasks: [{id: 'tr', t: 'Recht', d: '', subs: [sub('r1', 'A')]}, {id: 'tx', t: 'Unbekannt', d: '', subs: [sub('x1', 'A')]}]}],
  milestones: [], history: [], log: [], expenses: [], builds: [], agenda: [], links: [], ideas: []};
const spec = {id: 'test-1', title: 'Test-Umbau',
  areas: [{id: 'nS', t: 'Sabine · Werkzeuge', lane: 'game', owner: 'S'}, {id: 'nK', t: 'Karl · Fabrik', lane: 'game', owner: 'K', tasks: [{id: 'nK-rope', t: 'Seile', d: '', subs: []}]},
    {id: 'nR', t: 'Release', lane: 'orga', owner: ''}],
  moveTasks: {tw: 'nS', tf: 'nK', tr: 'nR'}, renameTasks: {tw: 'Werkzeuge (neu)'}, moveSubs: {rope: 'nK-rope'},
  subs: {zone: {drop: true, p: 100, note: 'Verworfen: keine Zonen'}}, dropPeople: ['A'],
  people: {S: {alias: ['sabi'], role: 'Werkzeuge'}, K: {alias: ['karli']}}, meta: {releaseOpen: true, releaseNote: 'offen'},
  items: {grades: [{id: 'g1', d: '2026-12-10', src: 'Bericht', g: [{a: 'Technik', v: 8, m: 8}]}], bogus: [{id: 'x'}]}};
let sha = 's0', n = 0; const writes = [];
const pr = (number, title, login, extra) => Object.assign({number, title, user: {login}, draft: false, created_at: '2026-12-10T10:00:00Z', updated_at: '2026-12-11T10:00:00Z',
  head: {ref: 'claude/x-' + number}, body: '', labels: []}, extra || {});
const prs = [pr(50, 'feat(tools): shears grip', 'u-s'), pr(51, 'fix: something', 'u-k'), pr(52, 'feat: linked', 'u-s', {body: 'Closes #3'})];
const board = {karten: {'sabi-a.md': '---\nwer: sabi\nthread: Werkzeug anfassen\nstatus: in Arbeit\ndateien: game/a/**\nstand: 2026-12-01\n---\nx'},
  fragen: {'2026-12-01-karli-an-sabi-x.md': '---\nvon: karli\nan: sabi\nthema: Griff?\nstatus: offen\n---\nF', '2026-12-02-karli-an-sabi-y.md': '---\nvon: karli\nan: sabi\nthema: FYI\nstatus: info\n---\nF'}, personen: {}};
const blobs = {}; const shaOf = t => { const h = 'b' + Buffer.from(t).toString('hex').slice(-16) + t.length; blobs[h] = t; return h; };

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
      writes.push('data:' + bd.message); data = JSON.parse(Buffer.from(bd.content, 'base64').toString()); sha = 's' + (++n); return j({content: {sha}});
    }
    if (p === '/contents/tracker/umbau.json') return j({content: Buffer.from(JSON.stringify(spec)).toString('base64')});
    if (p.startsWith('/contents/tracker/backup/')) {
      if (m === 'GET') return j({message: 'Not Found'}, writes.some(w => w.startsWith('backup')) ? 200 : 404);
      const bd = JSON.parse(r.request().postData()); writes.push('backup:' + JSON.parse(Buffer.from(bd.content, 'base64').toString()).areas.length); return j({content: {sha: 'b'}}, 201);
    }
    if (p === '/pulls') return j(u.searchParams.get('state') === 'open' ? prs : []);
    if (p === '/contents/docs') return j([]);
    const bm = /^\/contents\/docs\/board\/(\w+)$/.exec(p);
    if (bm) return j(Object.entries(board[bm[1]] || {}).map(([name, t]) => ({type: 'file', name, path: 'docs/board/' + bm[1] + '/' + name, sha: shaOf(t)})));
    const bl = /^\/git\/blobs\/(\w+)$/.exec(p); if (bl) return j({content: Buffer.from(blobs[bl[1]] || '').toString('base64')});
    if (p === '/actions/runs') return j({workflow_runs: []}); if (p === '/actions/artifacts') return j({artifacts: []});
    return j([]);
  });
  await pg.route('http://local/**', r => require('./_serve.js')(r, file));
  await pg.goto('http://local/index.html');
  await pg.evaluate(() => localStorage.setItem('wh_tracker_cfg', JSON.stringify({user: 'S', token: 'x', repo: 'o/r', branch: 'tracker-data', path: 'tracker/progress.json', poll: 0})));
  await pg.reload(); await pg.waitForTimeout(4500);
  const A = id => data.areas.find(a => a.id === id), T = id => data.areas.flatMap(a => a.tasks).find(t => t.id === id), Sb = id => data.areas.flatMap(a => a.tasks.flatMap(t => t.subs)).find(s => s.id === id);
  check(writes[0] === 'backup:2' && writes[1].includes('Umbau'), 'data is backed up (old version) before the rebuild is saved');
  check(data.areas.map(a => a.id).join() === 'nS,nK,nR', 'new areas created, old empty areas removed');
  check((data.grades || []).length === 1 && data.grades[0].g[0].a === 'Technik' && !data.bogus, 'extra entries (first grades) come along, unknown lists are ignored');
  check(A('nS').tasks.map(t => t.t).join() === 'Werkzeuge (neu)' && A('nK').tasks.map(t => t.id).join() === 'nK-rope,tf', 'topics moved with their tasks and renamed');
  check(T('nK-rope').subs.map(s => s.id).join() === 'rope', 'single task moved into a new topic');
  check(A('nR').tasks.map(t => t.id).join() === 'tr,tx', 'topic the plan does not name follows to an area of the same lane');
  check(Sb('w1').o === 'S' && Sb('f1').o === 'K' && Sb('rope').o === 'K' && Sb('r1').o === '' && Sb('w2').o === 'S', 'tasks of the removed agent go to the area owner, shared areas to nobody');
  check(Sb('zone').drop === true && !data.people.some(p => p.k === 'A'), 'listed task dropped, agent removed');
  check(data.people.find(p => p.k === 'S').alias.join() === 'sabi' && data.meta.releaseOpen === true && data.meta.migrations['test-1'], 'people, meta and done mark set');
  // Runs once: a second load changes nothing.
  const w = writes.length; await pg.reload(); await pg.waitForTimeout(3500);
  check(writes.length === w, 'rebuild runs only once');
  // PRs without issue
  const pl = await pg.evaluate(() => prsWithoutIssue().map(p => { const a = prPlace(p); return p.n + ':' + (a ? (a.task ? a.task.id : a.area.id) : '-'); }).join());
  check(pl === '50:tw,51:nK', 'PRs without issue listed (linked one left out), placed by author area and title');
  await pg.evaluate(() => { const sel = document.createElement('select'); sel.dataset.prtopic = '51'; sel.innerHTML = '<option value="nK-rope">x</option>'; document.body.appendChild(sel); sel.value = 'nK-rope'; sel.dispatchEvent(new Event('change', {bubbles: true})); });
  await pg.waitForTimeout(2500);
  const pl2 = await pg.evaluate(() => { const a = prPlace({n: 51, title: 'fix: something', user: 'u-k'}); return a.task.id + (a.man ? '!' : ''); });
  check(pl2 === 'nK-rope!' && data.meta.prTopic['51'] === 'nK-rope', 'topic chosen by hand is saved and wins');
  // Board and cockpit
  await pg.evaluate(() => setTab('board')); await pg.waitForTimeout(300);
  const bt = await pg.evaluate(() => document.querySelector('#view').innerText);
  check(/Karli → Sabine|karli → Sabine/i.test(bt) || /Karl → Sabine/.test(bt), 'board tab lists the open question with names');
  check(/1 warten auf Antwort/.test(bt) && /Werkzeug anfassen/.test(bt), 'info notes are not counted as waiting; cards shown per person');
  await pg.evaluate(() => setTab('start')); await pg.waitForTimeout(300);
  const ct = await pg.evaluate(() => document.querySelector('#view').innerText);
  check(/Release-Datum offen/.test(ct) && /Arbeitsziel/.test(ct), 'cockpit shows the open release date as working target');
  check(/Brett-Fragen seit über 2 Tagen offen/.test(ct) && /Wartet auf Sabine/.test(ct), 'cockpit lists old board questions and who is waited for');
  await pg.evaluate(() => setTab('tasks')); await pg.waitForTimeout(300);
  const tt = await pg.evaluate(() => document.querySelector('#view').innerText);
  check(/PRs ohne Issue/.test(tt), 'work tab shows the PRs without issue');
  await browser.close();
})();
