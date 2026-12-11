// Tests for tracker 2.7 (foundation): no names or repo in the public code, GitHub logins learned from the data,
// unknown assignees leave tasks alone, issues load incrementally with "since", ETag answers (304) are reused,
// board, roadmap and gates come from main and are fetched again only when a file changed, history gaps are filled.
// Run: node tests/foundation.js [path/to/index.html]   (needs playwright + chromium)
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
function check(cond, msg) { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; }

const html = fs.readFileSync(file, 'utf8');
check(/let cfg=Object\.assign\(\{user:"",token:"",repo:""/.test(html), 'public code has no default repo and no default user');
check(/const DEFAULT_PEOPLE=\[\{k:"",n:"offen"/.test(html), 'public code names no people');

const sub = (id, iss, extra) => Object.assign({id, t: 'Task ' + id, p: 0, w: 1, o: 'S', prio: 'M', iss, due: '', blk: false, note: ''}, extra || {});
let data = {schema: 3, meta: {title: 'T', release: '2027-02-04', created: '2026-12-01', issMark: 9, ghBackfill: '2026-12-01', ghClose2: '2026-12-01'},
  people: [{k: 'S', n: 'Sabine', c: '#111'}, {k: 'K', n: 'Karl', c: '#333'}, {k: 'A', n: 'Agent', c: '#444', agent: true}, {k: '', n: 'offen', c: '#222'}],
  areas: [{id: 'a1', t: 'Bereich', lane: 'game', tasks: [{id: 't1', t: 'T', d: '', subs: [
    sub('s1', '1', {ghA: 'S'}), sub('s2', '2', {ghA: 'S'}), sub('s3', '3', {o: 'K', ghA: 'K'}), sub('s4', '4', {o: 'K', ghA: 'K'}), sub('s5', '5', {o: 'S', ghA: 'S'})]}]}],
  milestones: [], history: [{d: '2026-12-01', all: 10, must: 10, ig: 5}, {d: '2026-12-03', all: 20, must: 20, ig: 5}], log: [], expenses: [], builds: [], agenda: [], links: [], ideas: []};
let sha = 's0', n = 0;
const I = (number, assg, extra) => Object.assign({number, title: 'Issue ' + number, state: 'open', state_reason: null, labels: [], user: {login: 'u-s'},
  assignees: assg.map(l => ({login: l})), body: '', updated_at: '2026-12-06T10:00:00Z', created_at: '2026-12-01T10:00:00Z'}, extra || {});
// #5 is assigned to someone the tracker does not know: the task must keep its person.
let issues = [I(1, ['u-s']), I(2, ['u-s']), I(3, ['u-k']), I(4, ['u-k']), I(5, ['stranger']),
  I(9, [], {labels: [{name: 'needs:karl'}]}), I(20, [], {pull_request: {merged_at: '2026-12-02T10:00:00Z'}, user: {login: 'u-k'}})];
const calls = [];
const md = {
  'ROADMAP.md': '## Weg zum Release\n| Datum | Meilenstein | Warum |\n| --- | --- | --- |\n| So 20.12. | **GATE 2** | x |\n',
  'QUALITY_GATES.md': '## 4 · Release-Blocker\nOffene P0/P1 · Soak grün\n',
  'DECISIONS.md': '| D-002 | 10.12.2026 | Zwei | w | a | K |\n| D-001 | 01.12.2026 | Eins | w | a | S |\n',
  'STATUS.md': '# Status\n## Aktuell\n- Alles gut\n'};
const board = {karten: {'sabine-a.md': '---\nwer: sabine\ndateien: game/a/**\nstand: 2026-12-10\n---\nx', 'karl-b.md': '---\nwer: karl\ndateien: game/a/b.gd\n---\ny'},
  fragen: {'2026-12-09-sabine-an-karl-x.md': '---\nvon: sabine\nan: karl\nstatus: offen\n---\nF'}, personen: {}};
const shaOf = t => 'b' + Buffer.from(t).toString('hex').slice(0, 12) + t.length;
const blobs = {}; for (const t of [...Object.values(md), ...Object.values(board.karten), ...Object.values(board.fragen)]) blobs[shaOf(t)] = t;

(async () => {
  const browser = await chromium.launch();
  const pg = await (await browser.newContext()).newPage();
  pg.on('pageerror', e => { console.error('page error', e.message); process.exitCode = 1; });
  await pg.route('https://api.github.com/**', async r => {
    const u = new URL(r.request().url()); const p = u.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, ''); const m = r.request().method();
    const j = (o, s = 200, h) => r.fulfill({status: s, contentType: 'application/json', headers: Object.assign({'access-control-expose-headers': 'ETag'}, h || {}), body: JSON.stringify(o)});
    calls.push(m + ' ' + p + u.search);
    if (p.startsWith('/contents/tracker/progress.json')) {
      if (m === 'GET') return j({sha, content: Buffer.from(JSON.stringify(data)).toString('base64')});
      const bd = JSON.parse(r.request().postData()); if (bd.sha !== sha) return j({message: 'conflict'}, 409);
      data = JSON.parse(Buffer.from(bd.content, 'base64').toString()); sha = 's' + (++n); return j({content: {sha}});
    }
    if (p === '/issues') {
      const since = u.searchParams.get('since');
      const list = since ? issues.filter(i => i.updated_at >= since) : issues;
      return j((+u.searchParams.get('page') || 1) === 1 ? JSON.parse(JSON.stringify(list)) : []);
    }
    if (p === '/contents/docs') {
      // Answers 304 when the client sends the ETag it got before.
      const et = '"docs-v1"'; if (r.request().headers()['if-none-match'] === et) return r.fulfill({status: 304, headers: {'access-control-expose-headers': 'ETag'}});
      return j(Object.entries(md).map(([name, t]) => ({type: 'file', name, path: 'docs/' + name, sha: shaOf(t)})), 200, {ETag: et});
    }
    const bm = /^\/contents\/docs\/board\/(\w+)$/.exec(p);
    if (bm) return j(Object.entries(board[bm[1]] || {}).map(([name, t]) => ({type: 'file', name, path: 'docs/board/' + bm[1] + '/' + name, sha: shaOf(t)})));
    const bl = /^\/git\/blobs\/(\w+)$/.exec(p); if (bl) return j({content: Buffer.from(blobs[bl[1]] || '').toString('base64')});
    if (p === '/actions/runs') return j({workflow_runs: []});
    if (p === '/actions/artifacts') return j({artifacts: [{id: 1, name: 'game-windows-test', expired: false, created_at: '2026-12-11T10:00:00Z', size_in_bytes: 5, workflow_run: {id: 7, head_branch: 'x', head_sha: 'abcdef123'}}]});
    return j([]);
  });
  await pg.route('http://local/**', r => require('./_serve.js')(r, file));
  await pg.goto('http://local/index.html');
  const before = await pg.evaluate(() => document.body.innerText);
  check(!/Sabine|Karl/.test(before), 'without token the page shows no names');
  await pg.evaluate(() => localStorage.setItem('wh_tracker_cfg', JSON.stringify({user: 'S', token: 'x', repo: 'o/r', branch: 'tracker-data', path: 'tracker/progress.json', poll: 0})));
  await pg.reload(); await pg.waitForTimeout(4000);
  const P = k => data.people.find(p => p.k === k);
  check(P('S').gh === 'u-s' && P('K').gh === 'u-k', 'GitHub logins are learned from tasks the tracker linked before');
  const s5 = data.areas[0].tasks[0].subs.find(s => s.id === 's5');
  check(s5.o === 'S' && s5.ghA === 'S', 'an unknown assignee leaves the task and its person alone');
  const st = await pg.evaluate(() => ({cards: board.cards.length, ov: board.overlaps.length, q: board.questions.filter(q => q.open).length, rm: roadmap.length, g: gates.length, dec: decisions.map(d => d.id).join(), status: statusMd.length > 0}));
  check(st.cards === 2 && st.ov === 1 && st.q === 1, 'board read from main: cards, overlap, open question');
  check(st.rm === 1 && st.g === 1 && st.dec === 'D-002,D-001' && st.status, 'roadmap, gates, decisions and status read from main');
  const needs = await pg.evaluate(() => needsGroups().map(g => g.p.n + ':' + g.items.length).join());
  check(needs === 'Karl:1', 'needs:<name> label is matched to the person');
  const merged = await pg.evaluate(() => live.issues['20'].merged);
  check(merged === '2026-12-02T10:00:00Z', 'merge time of PRs is kept from the issues list');
  const art = await pg.evaluate(() => live.artifacts.map(a => a.os + (a.test ? '-test' : '')).join());
  check(art === 'windows-test', 'test builds are found by name pattern');
  const hist = data.history.map(h => h.d + (h.f ? 'f' : ''));
  check(hist[1] === '2026-12-02f' && hist.length >= 4, 'history gaps are filled when the data is saved');
  // Second load: only changes since the last load, docs listing answered with 304 and no blob fetched again.
  calls.length = 0;
  await pg.evaluate(() => loadLive(true)); await pg.waitForTimeout(2500);
  const issCall = calls.find(c => c.startsWith('GET /issues'));
  check(!!issCall && /since=/.test(issCall), 'second load asks GitHub only for issues changed since the last load');
  check(!calls.some(c => c.startsWith('GET /git/blobs/')), 'unchanged docs are not downloaded again');
  const st2 = await pg.evaluate(() => decisions.length);
  check(st2 === 2, 'docs stay available when GitHub answers 304');
  // A board card changes: only that file is fetched again.
  board.karten['karl-b.md'] = '---\nwer: karl\ndateien: tools/z.py\n---\ny'; blobs[shaOf(board.karten['karl-b.md'])] = board.karten['karl-b.md'];
  calls.length = 0;
  await pg.evaluate(() => loadLive(true)); await pg.waitForTimeout(2500);
  const bl = calls.filter(c => c.startsWith('GET /git/blobs/'));
  const ov = await pg.evaluate(() => board.overlaps.length);
  check(bl.length === 1 && ov === 0, 'a changed board card is fetched again alone, overlap gone');
  // After a reload the cached docs are shown before GitHub answers.
  await pg.reload(); const quick = await pg.evaluate(() => board.cards.length + roadmap.length);
  check(quick === 3, 'docs from the last visit are there right after opening');
  await browser.close();
})();
