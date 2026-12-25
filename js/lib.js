// Pure helpers of the tracker (no DOM, no network): parsers for the project docs, board logic,
// history gap filling and daily figures computed from GitHub data. Loaded by index.html before the
// main script and usable from Node for tests (module.exports).
(function (root) {
  "use strict";
  const DAY = 864e5;
  const isoOf = dt => dt.getUTCFullYear() + "-" + String(dt.getUTCMonth() + 1).padStart(2, "0") + "-" + String(dt.getUTCDate()).padStart(2, "0");
  const addDays = (iso, n) => isoOf(new Date(Date.parse(iso + "T12:00:00Z") + n * DAY));
  const dayOf = ts => (ts ? String(ts).slice(0, 10) : "");

  // ---------- Markdown front matter (same rules as tools/board/board.py) ----------
  function frontMatter(text) {
    const lines = String(text || "").replace(/^﻿/, "").split(/\r?\n/);
    if (!lines.length || lines[0].trim() !== "---") return null;
    const meta = {};
    for (let i = 1; i < lines.length; i++) {
      const l = lines[i];
      if (l.trim() === "---") return { meta, body: lines.slice(i + 1).join("\n").trim() };
      const k = l.indexOf(":");
      if (k > 0) meta[l.slice(0, k).trim().toLowerCase()] = l.slice(k + 1).trim();
    }
    return null;
  }

  // ---------- Board: file patterns and overlaps (port of board.py) ----------
  const normPath = p => { p = String(p).trim().replace(/^`|`$/g, "").replace(/\\/g, "/"); while (p.startsWith("./")) p = p.slice(2); return p.replace(/\/+$/, ""); };
  const hasWild = p => /[*?[]/.test(p);
  function literalPrefix(p) {
    let cut = p.length;
    for (const ch of "*?[") { const i = p.indexOf(ch); if (i !== -1) cut = Math.min(cut, i); }
    let pre = p.slice(0, cut);
    if (cut < p.length) pre = pre.includes("/") ? pre.slice(0, pre.lastIndexOf("/")) : "";
    return pre.replace(/\/+$/, "");
  }
  const isSubtree = p => !hasWild(p) || (p.endsWith("/**") && !hasWild(p.slice(0, -3)));
  const subtreeRoot = p => (p.endsWith("/**") ? p.slice(0, -3) : p);
  function toRegex(p) {
    let out = "", i = 0;
    while (i < p.length) {
      if (p.startsWith("**/", i)) { out += "(?:.*/)?"; i += 3; }
      else if (p.startsWith("**", i)) { out += ".*"; i += 2; }
      else if (p[i] === "*") { out += "[^/]*"; i++; }
      else if (p[i] === "?") { out += "[^/]"; i++; }
      else { out += p[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); i++; }
    }
    return new RegExp("^" + out + "$");
  }
  const under = (a, b) => b === "" || a === b || a.startsWith(b + "/");
  const matches = (path, pat) => (isSubtree(pat) ? under(path, subtreeRoot(pat)) : toRegex(pat).test(path));
  function patternsOverlap(p, q) {
    p = normPath(p); q = normPath(q);
    if (isSubtree(p) && isSubtree(q)) { const a = subtreeRoot(p), b = subtreeRoot(q); return under(a, b) || under(b, a); }
    if (isSubtree(p)) [p, q] = [q, p];
    if (isSubtree(q)) {
      const rootP = subtreeRoot(q), prefix = literalPrefix(p);
      const last = rootP.includes("/") ? rootP.slice(rootP.lastIndexOf("/") + 1) : rootP;
      const isDir = q.endsWith("/**") || !last.includes(".");
      const deep = isDir && p.includes("**") && under(rootP, prefix);
      return matches(rootP, p) || under(prefix, rootP) || deep;
    }
    const a = literalPrefix(p), b = literalPrefix(q);
    return under(a, b) || under(b, a);
  }
  const patternsOf = card => String((card.meta && card.meta.dateien) || "").split(",").map(s => s.trim()).filter(Boolean).map(normPath);
  function overlaps(cards) {
    const found = [];
    for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i], b = cards[j];
      outer: for (const p of patternsOf(a)) for (const q of patternsOf(b)) if (patternsOverlap(p, q)) { found.push({ a: a.name, b: b.name, p, q }); break outer; }
    }
    return found;
  }
  // files: [{name, dir: "karten"|"fragen"|"personen", text}] -> {cards, questions, persons, overlaps}
  function parseBoard(files) {
    const out = { cards: [], questions: [], persons: [], overlaps: [] };
    for (const f of files || []) {
      if (!/\.md$/.test(f.name) || f.name.startsWith("_")) continue;
      const fm = frontMatter(f.text) || { meta: {}, body: String(f.text || "") };
      const e = { name: f.name, meta: fm.meta, body: fm.body, bad: !frontMatter(f.text) };
      if (f.dir === "karten") out.cards.push(e);
      else if (f.dir === "fragen") { const st = String(fm.meta.status || "").toLowerCase().trim();
        // Waiting for an answer: "offen" or no status. "info" needs no answer, "beantwortet"/"entschieden"/"erledigt" are closed.
        out.questions.push(Object.assign(e, { st, open: !st || st === "offen", info: st === "info" })); }
      else if (f.dir === "personen") out.persons.push(e);
    }
    out.overlaps = overlaps(out.cards);
    return out;
  }
  const splitNames = s => String(s || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);

  // ---------- Dates written in German docs ("Fr 08.01., 12:00", "Do 03.12.", "29.–31.01.", "So 06.12.2026") ----------
  // Year: the one that puts the date closest to the reference day (docs only name the year at year changes).
  function guessYear(d, m, ref) {
    const r = Date.parse((ref || "2026-12-01") + "T12:00:00Z"), y0 = new Date(r).getUTCFullYear();
    let best = y0, bd = Infinity;
    for (const y of [y0 - 1, y0, y0 + 1]) { const t = Date.UTC(y, m - 1, d, 12); const dd = Math.abs(t - r); if (dd < bd) { bd = dd; best = y; } }
    return best;
  }
  function parseDeDate(s, ref) {
    const t = String(s || "").replace(/\*\*/g, "");
    // Range "29.–31.01." -> start 29.01.; otherwise the first "dd.mm." with optional year.
    const rng = /(\d{1,2})\.\s*[–-]\s*(\d{1,2})\.(\d{1,2})\.(\d{4})?/.exec(t);
    const one = /(\d{1,2})\.(\d{1,2})\.(\d{4})?/.exec(t);
    let d, m, y;
    if (rng && (!one || rng.index <= one.index)) { d = +rng[1]; m = +rng[3]; y = rng[4] ? +rng[4] : 0; }
    else if (one) { d = +one[1]; m = +one[2]; y = one[3] ? +one[3] : 0; }
    else return "";
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return "";
    if (!y) y = guessYear(d, m, ref);
    return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  }

  // ---------- docs/ROADMAP.md: every table row with a date in the first column ----------
  function parseRoadmap(md, ref) {
    const rows = [];
    let section = "";
    for (const line of String(md || "").split(/\r?\n/)) {
      const h = /^##\s+(.*)/.exec(line);
      if (h) { section = h[1].trim(); continue; }
      if (!/^\|/.test(line) || /^\|\s*-{3}/.test(line)) continue;
      const c = line.split("|").slice(1, -1).map(x => x.trim());
      if (c.length < 2 || /^Datum$/i.test(c[0])) continue;
      const date = parseDeDate(c[0], ref);
      if (!date) continue;
      const title = c[1].replace(/\*\*/g, "").replace(/`/g, "");
      rows.push({ date, when: c[0].replace(/\*\*/g, ""), title, why: (c[2] || "").replace(/\*\*/g, ""), key: /\*\*/.test(c[0] + c[1]), done: /^erledigt/i.test(section), section,
        gate: (/GATE\s*(\d)/i.exec(title) || [])[1] || "" });
    }
    return rows;
  }

  // ---------- docs/QUALITY_GATES.md: "## n · Title" sections, bullet or "·"-separated items ----------
  function parseGates(md) {
    const secs = [];
    let cur = null;
    for (const line of String(md || "").split(/\r?\n/)) {
      const h = /^##\s+(?:(\d+)\s*·\s*)?(.*)/.exec(line);
      if (h) { cur = { n: h[1] || "", title: h[2].trim(), items: [], note: "" }; secs.push(cur); continue; }
      if (!cur) continue;
      const b = /^\s*[-*]\s+(.*)/.exec(line);
      if (b) { const tx = b[1].replace(/^\[[ xX]\]\s*/, ""); const m2 = /^\*\*([^*]+?):?\*\*:?\s*(.*)/.exec(tx); cur.items.push(m2 ? { k: m2[1].replace(/:$/, ""), t: m2[2] } : { k: "", t: tx, ck: /^\[[xX]\]/.test(b[1]) ? 1 : /^\[ \]/.test(b[1]) ? 0 : undefined }); }
      else if (/·/.test(line) && !/^\|/.test(line)) for (const t of line.split("·").map(x => x.trim()).filter(Boolean)) cur.items.push({ k: "", t });
      else if (line.trim() && !/^\|/.test(line) && !cur.items.length) cur.note += (cur.note ? " " : "") + line.trim();
    }
    return secs;
  }

  // ---------- docs/DECISIONS.md: table rows "| D-109 | 11.12.2026 | text | why | alternatives | by |" ----------
  function parseDecisions(md) {
    const out = [];
    for (const l of String(md || "").split(/\r?\n/)) {
      if (!/^\|\s*[DV]-\d+/.test(l)) continue;
      const c = l.split("|").slice(1, -1).map(x => x.trim());
      const iso = (/(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(c[1] || "") || []);
      const txt = c[2] || "";
      const repl = [...new Set([...txt.matchAll(/ersetz(?:t|en)\s+(?!durch)(D-\d+(?:\s*(?:,|und|bis)\s*D-\d+)*)/gi)].flatMap(m => m[1].match(/D-\d+/g)))];
      const by = [...new Set([...txt.matchAll(/ersetzt\s+durch\s+(D-\d+)/gi)].map(m => m[1]))];
      out.push({ id: c[0], date: c[1] || "", iso: iso[3] ? iso[3] + "-" + iso[2].padStart(2, "0") + "-" + iso[1].padStart(2, "0") : "", text: c[2] || "", why: c[3] || "", alt: c.length > 5 ? c[4] : "", by: c[c.length - 1] || "", replaces: repl, replacedBy: by });
    }
    return out;
  }

  // ---------- Progress ----------
  // 2.12: tasks that count for a progress figure. Dropped tasks never count. A finished task that came in as a
  // GitHub issue (id "gh<number>") does not count either, otherwise every small fix would weigh like a whole feature.
  // Open ones do count. If a topic holds nothing but finished issues, they count, so it shows 100 % and not 0 %.
  function countedSubs(subs) {
    const live = subs.filter(s => !s.drop);
    const left = live.filter(s => !(+s.p >= 100 && /^gh\d+$/.test(String(s.id || ""))));
    return left.length ? left : live;
  }

  // ---------- History: one point per day, gaps carried forward ----------
  // Progress values only change when the data file changes, and every change writes that day's point.
  // A day without a point therefore had the same values as the day before: the copy is exact, marked f:1.
  function fillHistory(h, today) {
    if (!Array.isArray(h) || !h.length) return h;
    h.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    const out = [h[0]];
    for (let i = 1; i < h.length; i++) {
      let prev = out[out.length - 1];
      if (h[i].d === prev.d) { out[out.length - 1] = h[i]; continue; }
      for (let d = addDays(prev.d, 1); d < h[i].d; d = addDays(d, 1)) out.push(Object.assign({}, prev, { d, f: 1 }));
      out.push(h[i]);
    }
    if (today) { const last = out[out.length - 1]; for (let d = addDays(last.d, 1); d < today; d = addDays(d, 1)) out.push(Object.assign({}, last, { d, f: 1 })); }
    h.length = 0; h.push(...out);
    return h;
  }

  // Pace of the Must figure in % per day. Days on which the figures were corrected (marks: [{d}]) are left out:
  // the step into such a day is a correction, not work. after: only days later than this date.
  // Returns {sum, days, rate, skipped}.
  function pace(h, marks, after) {
    const skip = new Set((marks || []).map(m => m.d)); const r = { sum: 0, days: 0, rate: 0, skipped: 0 };
    for (let i = 1; i < (h || []).length; i++) {
      const a = h[i - 1], b = h[i]; if ((after && b.d <= after) || a.must == null || b.must == null) continue;
      if (skip.has(b.d)) { r.skipped++; continue; }
      r.sum += b.must - a.must; r.days += Math.round((Date.parse(b.d + "T12:00:00Z") - Date.parse(a.d + "T12:00:00Z")) / 864e5);
    }
    r.sum = Math.round(r.sum * 10) / 10; // the values have one decimal: no floating point rest that looks like progress
    r.rate = r.days ? r.sum / r.days : 0; return r;
  }

  // ---------- Daily figures from GitHub, recomputed on every open (exact, nothing stored) ----------
  // issues: map n -> {pr, state, created, closed, merged, labels, user, reason}
  // Returns [{d, open, bugs, p01, opened, closed, merged, mergedBy:{login:n}}] for every day from..to.
  function ghDaily(issues, from, to) {
    const list = Object.values(issues || {});
    const days = [];
    for (let d = from; d <= to; d = addDays(d, 1)) days.push({ d, open: 0, bugs: 0, p01: 0, opened: 0, closed: 0, merged: 0, mergedBy: {} });
    const idx = {}; days.forEach((x, i) => (idx[x.d] = i));
    const n = days.length;
    const span = (startIso, endIso, f) => { // +1 for each day with start <= d < end
      let s = startIso < from ? 0 : idx[startIso]; if (s === undefined) return;
      let e = !endIso ? n : endIso < from ? 0 : idx[endIso] === undefined ? (endIso > to ? n : 0) : idx[endIso];
      for (let i = s; i < e; i++) f(days[i]);
    };
    for (const i of list) {
      const c = dayOf(i.created), cl = dayOf(i.closed);
      if (i.pr) { const m = dayOf(i.merged); if (m && idx[m] !== undefined) { const x = days[idx[m]]; x.merged++; x.mergedBy[i.user || "?"] = (x.mergedBy[i.user || "?"] || 0) + 1; } continue; }
      if (c && idx[c] !== undefined) days[idx[c]].opened++;
      if (cl && idx[cl] !== undefined) days[idx[cl]].closed++;
      if (!c || c > to) continue;
      const L = i.labels || [];
      // Open at the end of day d: created on or before d, not closed on or before d. Closing day counts as closed.
      span(c, cl, x => { x.open++; if (L.includes("bug")) x.bugs++; if (L.includes("P0") || L.includes("P1")) x.p01++; });
    }
    return days;
  }

  // ---------- Small mappings ----------
  // Build artifacts: "<name>-windows", "<name>-linux-test" -> {os, test}; logs and reports are no builds.
  function artifactKind(name) {
    const n = String(name || "").toLowerCase();
    if (/log|report|result|coverage/.test(n)) return null;
    const os = /windows|win64/.test(n) ? "windows" : /linux/.test(n) ? "linux" : "";
    return os ? { os, test: /(^|-)test($|-)/.test(n) } : null;
  }
  const lc = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  // Does a short name (board short names like "sabi") mean this person? Explicit aliases first, then name rules.
  function aliasMatch(short, p) {
    const s = lc(short), n = lc((p && p.n) || "").split(/\s+/)[0];
    if (!s || !p || !p.k) return false;
    if ((p.alias || []).map(lc).includes(s) || lc(p.gh) === s) return true;
    return n === s || (s.length >= 4 && n.includes(s)) || (s.length >= 4 && n.length >= 4 && n.slice(0, 3) === s.slice(0, 3));
  }
  const personFor = (short, people) => (people || []).find(p => aliasMatch(short, p)) || null;
  // Label "needs:<name>" -> person or null.
  const needsTarget = (label, people) => { const m = /^needs:(.+)$/i.exec(label || ""); return m ? personFor(m[1], people) || { k: "", n: m[1] } : null; };

  // GitHub logins of people, guessed from tasks the tracker already linked (task owner vs. issue assignee / PR author).
  // pairs: [[personKey, login], ...] -> {personKey: login} for clear winners (>= 2 hits and >= 2/3 of that person's hits).
  function inferLogins(pairs) {
    const c = {};
    for (const [k, l] of pairs) { if (!k || !l) continue; c[k] = c[k] || {}; c[k][l] = (c[k][l] || 0) + 1; }
    const out = {}, used = new Set();
    const cands = [];
    for (const [k, m] of Object.entries(c)) { const tot = Object.values(m).reduce((a, b) => a + b, 0); const [l, v] = Object.entries(m).sort((a, b) => b[1] - a[1])[0]; if (v >= 2 && v / tot >= 2 / 3) cands.push([v, k, l]); }
    cands.sort((a, b) => b[0] - a[0]);
    for (const [, k, l] of cands) if (!used.has(l)) { out[k] = l; used.add(l); }
    return out;
  }

  const lib = { frontMatter, normPath, patternsOverlap, overlaps, parseBoard, splitNames, parseDeDate, parseRoadmap, parseGates, parseDecisions,
    countedSubs, fillHistory, pace, ghDaily, artifactKind, aliasMatch, personFor, needsTarget, inferLogins, addDays, dayOf };
  root.TL = lib;
  if (typeof module !== "undefined" && module.exports) module.exports = lib;
})(typeof window !== "undefined" ? window : globalThis);
