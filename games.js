// Offline games for the Tools tab (v18.9): Snake and Chess (chess.js draws the board), two links to free game sites, and the leaderboard screen. v17.5: a finished game can report a score (opts.onScore) and offer a challenge (opts.onChallenge).
// Part 1 (GamesX) is pure logic, node-testable (tests/games.test.js). Part 2 (GamesUI) draws into one host element.
// Everything runs on the phone: state lives in localStorage '953-games'. Only a finished game's score (and a challenge you send) goes to the house board, when you are signed in.
// v18.9: the Snake drawing, glide and sounds are adapted from Pocket Snake (https://github.com/Csoki-007/pocket-snake, commit 33c692247ca3d947e0cffa0dadb8c62293868115), used under its MIT licence:
/*
MIT License

Copyright (c) 2026 Marton Dániel (Csoki-007)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
(function (root) {
  'use strict';

  // ---------- seeded random ----------
  const hashSeed = s => { s = String(s); let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; };
  const rng = seed => { let a = (typeof seed === 'number' ? seed : hashSeed(seed)) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const manilaDate = now => new Date((now == null ? Date.now() : now) + 8 * 3600e3).toISOString().slice(0, 10);
  const range = n => Array.from({ length: n }, (_, i) => i);
  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

  // ---------- Snake (v18.8): 16x16, speeds up every 5 food ----------
  const SNK_N = 16, SNK_DIRS = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }, SNK_OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
  function snkFood(st) {
    const used = new Set(st.body.map(p => p[0] * SNK_N + p[1])), free = range(SNK_N * SNK_N).filter(i => !used.has(i));
    if (!free.length) { st.food = null; return; }
    const i = free[Math.floor(rng('snk|' + st.seed + '|' + st.k)() * free.length)]; st.k++; st.food = [(i / SNK_N) | 0, i % SNK_N];
  }
  function snkNew(seed) { const st = { body: [[8, 4], [8, 3], [8, 2]], dir: 'right', nd: 'right', q: [], food: null, eaten: 0, sc: 0, over: false, seed: String(seed), k: 0 }; snkFood(st); return st; }
  function snkTurn(st, d) { // v18.8.1: up to 2 turns wait in st.q (each judged against the one before it), so two quick swipes between steps both count
    if (!SNK_DIRS[d]) return false; const q = st.q || (st.q = []), last = q.length ? q[q.length - 1] : st.nd;
    if (d === SNK_OPP[last] || (!q.length && d === SNK_OPP[st.dir])) return false; if (d === last) return true;
    if (q.length < 2) { q.push(d); st.nd = q[0]; } return true;
  }
  function snkStep(st) { // {ate, over}
    if (st.over) return { ate: false, over: true };
    if (st.q && st.q.length) st.nd = st.q.shift(); st.dir = st.nd; const [dr, dc] = SNK_DIRS[st.dir], h = st.body[0], nr = h[0] + dr, nc = h[1] + dc;
    if (nr < 0 || nc < 0 || nr >= SNK_N || nc >= SNK_N) { st.over = true; return { ate: false, over: true }; }
    const ate = !!st.food && st.food[0] === nr && st.food[1] === nc;
    if ((ate ? st.body : st.body.slice(0, -1)).some(p => p[0] === nr && p[1] === nc)) { st.over = true; return { ate: false, over: true }; } // the tail cell is free unless we grow
    st.body.unshift([nr, nc]); if (!ate) st.body.pop();
    else { st.eaten++; st.sc = st.body.length - 3; snkFood(st); if (!st.food) st.over = true; }
    return { ate, over: st.over };
  }
  const snkSpeed = eaten => Math.max(70, 170 - 12 * Math.floor(eaten / 5)); // ms per step
  const snkPips = eaten => Math.min(4, 1 + (Math.floor(eaten / 5) >> 1)); // the 4-pip Speed tile: a new pip every 10 food

  // ---------- storage: validated, a bad game resets alone ----------
  // The nine games removed in v18.9 leave their saved data in place: loadStore passes any other top-level object through untouched, so nothing a housemate saved is ever wiped.
  const KEY = (() => { try { return /[?&]demo/.test(location.search) ? '953-games-demo' : '953-games'; } catch (e) { return '953-games'; } })();  // demo play never mixes into real stats
  const cleanSnake = o => ({ best: o && isInt(o.best, 0, 253) ? o.best : 0, snd: !!(o && o.snd === true) }); // snd: sound, off until the player turns it on
  function loadStore(raw) {
    let o = null; try { if (typeof raw === 'string' && raw.length <= 200000) o = JSON.parse(raw); } catch (e) { o = null; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
    const st = { v: 1 }; for (const k of Object.keys(o)) if (/^[a-z0-9]{2,8}$/.test(k) && o[k] && typeof o[k] === 'object' && k !== 'snake') st[k] = o[k];
    st.snake = cleanSnake(o.snake && typeof o.snake === 'object' ? o.snake : null);
    st.fx = typeof o.fx === 'string' && /^\d{4}-\d\d-\d\d$/.test(o.fx) ? o.fx : ''; // the day the Games home last played its entrance
    return st;
  }
  const serialize = store => JSON.stringify(store);

  // v18.9: the nine removed games keep their keys, so a past score or an open challenge still reads (fmt: seconds as m:ss for Sudoku, Minesweeper, Word search)
  const fmt = t => { t = Math.floor(t); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  const plural = (v, one, many) => v + ' ' + (v === 1 ? one : many);
  const scoreText = (g, v) => g === 'g48' || g === 'block' || g === 'snake' || g === 'sol' || g === 'tongits' ? plural(v, 'point', 'points') : g === 'word' ? plural(v, 'try', 'tries') : /^mem_/.test(g) ? plural(v, 'move', 'moves') : fmt(v);

  const GamesX = { scoreText, KEY, hashSeed, rng, manilaDate, loadStore, serialize, SNK_N, snkNew, snkTurn, snkStep, snkSpeed, snkPips, snkFood };
  if (typeof module !== 'undefined' && module.exports) module.exports = GamesX;
  root.GamesX = GamesX;

  // ================= Part 2: UI (browser only) =================
  if (typeof document === 'undefined') return;
  const X = GamesX;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // art for the big cards: drawn for 953, no image files, no other site's logo or art
  const ART = {
    snake: '<svg viewBox="0 0 358 248" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><radialGradient id="gm-sg" cx="30%" cy="10%" r="90%"><stop offset="0" stop-color="#2a4a6e"/><stop offset="1" stop-color="#15233a"/></radialGradient><pattern id="gm-sp" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0V22" fill="none" stroke="rgba(255,255,255,.06)" stroke-width="1"/></pattern></defs><rect width="358" height="248" fill="url(#gm-sg)"/><rect width="358" height="248" fill="url(#gm-sp)"/><path d="M-10 66 H120 V110 H220 V44 H300" fill="none" stroke="#2f8a5b" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/><path d="M-10 66 H120 V110 H220 V44 H300" fill="none" stroke="#3fae6f" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/><rect x="290" y="34" width="22" height="22" rx="6" fill="#7fd8a3"/><circle cx="305" cy="40" r="2.2" fill="#15233a"/><circle cx="305" cy="50" r="2.2" fill="#15233a"/><circle cx="330" cy="120" r="16" fill="#c19a4b" opacity=".18"/><circle cx="325" cy="121" r="7" fill="#e8665a"/><circle cx="335" cy="121" r="7" fill="#e8665a"/></svg>',
    chess: '<svg viewBox="0 0 358 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><pattern id="gm-cb" width="60" height="60" patternUnits="userSpaceOnUse" patternTransform="rotate(-12)"><rect width="60" height="60" fill="#efe6d2"/><rect width="30" height="30" fill="#7d93b2"/><rect x="30" y="30" width="30" height="30" fill="#7d93b2"/></pattern><linearGradient id="gm-cf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#15233a" stop-opacity="0"/><stop offset="1" stop-color="#15233a" stop-opacity=".35"/></linearGradient></defs><rect width="358" height="300" fill="url(#gm-cb)"/><rect width="358" height="300" fill="url(#gm-cf)"/><text x="250" y="120" font-size="110" fill="#15233a" opacity=".9">&#9822;</text><text x="40" y="95" font-size="70" fill="#fff" opacity=".85">&#9819;</text></svg>',
    woc: '<svg viewBox="0 0 170 196" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="170" height="196" fill="#256b4c"/><circle cx="85" cy="40" r="120" fill="#2f8a5b" opacity=".5"/><g transform="translate(85 72)"><rect x="-26" y="-38" width="52" height="74" rx="7" fill="#fff" transform="rotate(-22)"/><rect x="-26" y="-38" width="52" height="74" rx="7" fill="#fff"/><rect x="-26" y="-38" width="52" height="74" rx="7" fill="#fff" transform="rotate(22)"/><text x="10" y="6" font-size="30" fill="#b3261e" transform="rotate(22)" text-anchor="middle">&#9829;</text><text x="0" y="6" font-size="30" fill="#15233a" text-anchor="middle">&#9824;</text></g></svg>',
    poki: '<svg viewBox="0 0 170 196" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="170" height="196" fill="#2f6fb0"/><circle cx="30" cy="30" r="46" fill="#e2c47e" opacity=".55"/><circle cx="150" cy="70" r="40" fill="#7fd8a3" opacity=".5"/><circle cx="90" cy="150" r="60" fill="#22365a" opacity=".4"/><g transform="translate(85 70)"><rect x="-42" y="-20" width="84" height="40" rx="20" fill="#fff"/><rect x="-28" y="-3" width="18" height="6" rx="3" fill="#15233a"/><rect x="-22" y="-9" width="6" height="18" rx="3" fill="#15233a"/><circle cx="20" cy="-5" r="5" fill="#b3261e"/><circle cx="30" cy="5" r="5" fill="#2f6fb0"/></g></svg>',
    cup: '<svg width="38" height="38" viewBox="0 0 34 34" aria-hidden="true"><path d="M10 6 H24 V13 A7 7 0 0 1 10 13 Z" fill="#c19a4b"/><rect x="15" y="20" width="4" height="5" fill="#c19a4b"/><rect x="10" y="25" width="14" height="4" rx="1" fill="#15233a"/></svg>'
  };
  const SND_ON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11"/></svg>';
  const SND_OFF = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
  const ARROW = { up: 'M12 19V5M5 12l7-7 7 7', down: 'M12 5v14M5 12l7 7 7-7', left: 'M19 12H5M12 5l-7 7 7 7', right: 'M5 12h14M12 5l7 7-7 7' };
  const CSS = `.gm{--ease:cubic-bezier(.16,1,.3,1);--e2:0 0 0 1px rgba(21,35,58,.06),0 2px 4px rgba(21,35,58,.05),0 12px 28px -8px rgba(21,35,58,.20);padding:16px;display:flex;flex-direction:column;gap:12px;color:#15233a;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.gm :where(button){font:inherit;color:inherit;cursor:pointer;touch-action:manipulation}
.gm-top{display:flex;align-items:center;gap:8px}.gm-top h2{flex:1;margin:0;font-size:17px;font-weight:800;text-align:center}
.gm-btn{border:0;border-radius:14px;padding:0 14px;min-height:44px;background:#efebe2;font-weight:600;font-size:14px;box-sizing:border-box}
.gm-btn.pri{background:#15233a;color:#fff}.gm-btn[aria-pressed=true]{background:#15233a;color:#fff}.gm-btn:disabled{opacity:.4}
.gm-snd{width:44px;padding:0;display:flex;align-items:center;justify-content:center}
.gm-note{font-size:12px;color:#5d6472;text-align:center}
.gm-sec{font-size:12px;font-weight:800;letter-spacing:.08em;color:#5d6472;margin:4px 2px -6px}
.gm-win{background:linear-gradient(140deg,#1f8a3c,#1f63b4);color:#fff;border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:8px;font-weight:600}.gm-win .gm-btn{background:rgba(255,255,255,.2);color:#fff}
.gm-hc{position:relative;border-radius:24px;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end;box-shadow:var(--e2);color:#15233a;text-decoration:none;box-sizing:border-box}
.gm a.gm-hc,.gm a.gm-hc:hover,.gm a.gm-hc:focus,.gm a.gm-hc:visited{color:#15233a;text-decoration:none}/* the app's a:hover gold must not reach the tile */
.gm a.gm-link:hover,.gm a.gm-link:focus{color:#15233a}
.gm-sn{min-height:248px}.gm-ch{min-height:300px}
.gm-hc>svg{position:absolute;inset:0;width:100%;height:100%}
.gm-fr{position:relative;margin:10px;padding:16px;border-radius:18px;display:flex;flex-direction:column;gap:12px;background:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.6)}
@supports ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){.gm-fr{background:rgba(255,255,255,.72);-webkit-backdrop-filter:blur(14px) saturate(1.4);backdrop-filter:blur(14px) saturate(1.4)}}
.gm-ti{display:flex;flex-direction:column;gap:3px;text-align:left}.gm-ti b{font-size:19px;font-weight:800;display:flex;gap:8px;align-items:center}.gm-ti span.s{font-size:13px;color:#2b3646;line-height:1.35}
button.gm-ti{border:0;background:none;padding:0;min-height:44px;justify-content:center;width:100%;color:inherit}
.gm-pill{border-radius:999px;padding:2px 9px;font-size:11px;font-weight:700;background:#fbf5e8;color:#7a5718}.gm-pill.on{background:#c19a4b;color:#15233a}
.gm-go-btn{border:0;border-radius:14px;min-height:50px;background:#15233a;color:#fff;font-weight:700;font-size:15px}
.gm-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.gm-3.two{grid-template-columns:repeat(2,minmax(0,1fr))}
.gm-3 .gm-go-btn{font-size:13px;padding:0 4px}.gm-3 .gm-go-btn.alt{background:rgba(21,35,58,.08);color:#15233a}
a.gm-link{display:flex;align-items:center;justify-content:space-between;min-height:50px;padding:0 14px;border-radius:14px;border:2px solid #15233a;font-weight:700;font-size:14px;text-decoration:none;color:#15233a;box-sizing:border-box}
.gm-2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.gm-lk{min-height:196px}.gm-lk .gm-fr{margin:8px;padding:12px;gap:2px;border-radius:16px}.gm-lk b{font-size:15px;display:flex;justify-content:space-between;gap:4px}.gm-lk .s{font-size:12px;color:#2b3646}
.gm-lb{border:0;border-radius:24px;padding:18px 16px;background:#fff;box-shadow:var(--e2);display:flex;gap:14px;align-items:center;text-align:left;min-height:76px;width:100%;box-sizing:border-box}.gm-lb .t{display:flex;flex-direction:column;gap:2px}.gm-lb b{font-size:15px}.gm-lb small{font-size:12.5px;color:#5d6472}
.gm-in{animation:gm-up 200ms var(--ease) both;animation-delay:calc(var(--k)*40ms)}
.gm-st{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.gm-tile{background:#fff;border-radius:14px;padding:8px 12px;box-shadow:0 0 0 1px rgba(21,35,58,.06),0 1px 2px rgba(21,35,58,.05)}
.gm-tile i{display:block;font-style:normal;font-size:11px;font-weight:700;letter-spacing:.06em;color:#5d6472}.gm-tile b{display:block;font-size:22px;font-weight:800;font-variant-numeric:tabular-nums}
.gm-pips{display:flex;gap:3px;margin-top:9px}.gm-pips span{flex:1;height:6px;border-radius:3px;background:rgba(21,35,58,.12)}.gm-pips span.on{background:#c19a4b}
.gm-sb{position:relative;width:100%;aspect-ratio:1/1;border-radius:20px;overflow:hidden;background:#15233a;box-shadow:var(--e2);touch-action:none}
.gm-snk{display:block;width:100%;height:100%}
.gm-sov{position:absolute;inset:0;width:100%;border:0;background:rgba(21,35,58,.5);color:#fff;font-weight:800;font-size:17px;border-radius:0}.gm-sov[hidden]{display:none}
.gm-flash{position:absolute;inset:0;background:#b3261e;pointer-events:none;animation:gm-flash 220ms ease-out both}
.gm-over{position:absolute;left:0;right:0;bottom:0;background:#fff;border-radius:20px 20px 0 0;padding:16px;display:flex;flex-direction:column;gap:10px;box-shadow:0 -8px 24px -12px rgba(21,35,58,.35)}
.gm-over.slide{animation:gm-sheet 280ms cubic-bezier(.32,.72,0,1) both}.gm-over b{font-size:19px;font-weight:800}.gm-over .sub{font-size:14px;color:#5d6472}
.gm-over .gm-go-btn.alt{background:#efebe2;color:#15233a}
.gm-shake{animation:gm-shake 220ms ease-out}
.gm-sdp{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;width:228px;max-width:100%;margin:0 auto}.gm-sdp button{border:0;border-radius:14px;min-height:56px;background:#fff;color:#15233a;box-shadow:0 0 0 1px rgba(21,35,58,.06),0 1px 2px rgba(21,35,58,.05),0 6px 14px -10px rgba(21,35,58,.22);display:flex;align-items:center;justify-content:center}
@keyframes gm-up{from{opacity:0;transform:translateY(6px)}}
@keyframes gm-fade{from{opacity:0}}
@keyframes gm-flash{from{opacity:.4}to{opacity:0}}
@keyframes gm-sheet{from{transform:translateY(100%)}}
@keyframes gm-shake{0%,100%{transform:none}20%{transform:translateX(-6px)}45%{transform:translateX(6px)}70%{transform:translateX(-3px)}}
.gm.gm-still{animation:none}.gm.gm-c{padding:14px}/* the chess board needs every pixel: 8 squares of 44 px or more at 390 */
.gm-rm .gm-in{animation-name:gm-fade}.gm-rm .gm-shake{animation:none}.gm-rm .gm-over.slide{animation:gm-fade 280ms ease-out both}`;

  let inst = null, snkKeep = null, actx = null; // snkKeep: an unfinished Snake game survives leaving the Games screen (kept paused)
  function unmount() {
    if (!inst) return; const G = inst; inst = null;
    snkKeep = G.snk && !G.snk.over && G.snkStarted ? G.snk : null; snkRunning(G, false);
    if (actx && actx.state === 'running') actx.suspend().catch(() => {}); // tone() resumes it when sound is next needed
    save(G); G.off.forEach(f => f()); if (root.Chess953) root.Chess953.unmount(); const s = document.getElementById('gm-css'); if (s) s.remove(); try { G.host.innerHTML = ''; } catch (e) { /* host already gone */ }
  }
  const reported = new WeakSet();
  // a finished game: tell the app once (it sends the score to the house board when signed in) and remember it for the Challenge button
  function report(G, key, value, obj) { if (obj) { if (reported.has(obj)) return; reported.add(obj); } G.fin = { view: G.view, key, value }; if (G.opts.onScore) { try { G.opts.onScore(key, value); } catch (e) { /* the board is optional */ } } }
  function save(G) { try { localStorage.setItem(X.KEY, X.serialize(G.store)); } catch (e) { /* storage full or blocked: play on without saving */ } }
  // no movement when the phone asks for reduced motion or the app's Calm switch is on: the cards, sheet and flash then only fade, and the canvas effects stand still
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches || localStorage.getItem('953-fx-calm') === '1'; } catch (e) { return false; } };
  const online = () => navigator.onLine !== false;

  function mount(host, opts) {
    unmount();
    let raw = null; try { raw = localStorage.getItem(X.KEY); } catch (e) { raw = null; }
    const G = { host, store: X.loadStore(raw), view: 'home', msg: '', off: [], track: opts && opts.track, opts: opts || {}, acc: 0, lastT: 0, raf: 0, snkRun: false };
    freshRun(G); inst = G;
    const today = X.manilaDate(); G.fx = G.store.fx !== today; if (G.fx) { G.store.fx = today; save(G); } // the home settles in once per day
    if (!document.getElementById('gm-css')) { const st = document.createElement('style'); st.id = 'gm-css'; st.textContent = CSS; document.head.appendChild(st); }
    const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); G.off.push(() => t.removeEventListener(ev, fn, o)); };
    on(host, 'click', e => onClick(G, e));
    on(host, 'pointerdown', e => onDown(G, e));
    on(host, 'pointerup', e => onUp(G, e));
    on(host, 'pointercancel', () => { G.ss = null; });
    on(document, 'keydown', e => onKey(G, e));
    on(document, 'visibilitychange', () => { if (document.hidden && G.view === 'snake' && G.snkRun) { snkRunning(G, false); snkUi(G); } });
    on(window, 'pagehide', () => save(G));
    const net = () => { if (G.view === 'home') render(G); }; // the two link tiles follow the connection
    on(window, 'online', net); on(window, 'offline', net);
    render(G);
  }

  function render(G) {
    const S = G.store, v = G.view; G.rm = reduced();
    if (v !== 'snake') snkRunning(G, false);
    let h = '';
    if (v === 'home') h = homeHtml(S, G);
    else {
      h = '<div class="gm-top"><button class="gm-btn" data-a="home" aria-label="Back to Games">‹ Games</button><h2>' + (v === 'chess' ? 'Chess' : 'Snake') + '</h2>' +
        (v === 'chess' ? '<span style="min-width:72px"></span>' : '<button class="gm-btn gm-snd" data-a="snd" aria-label="Sound" aria-pressed="' + S.snake.snd + '">' + (S.snake.snd ? SND_ON : SND_OFF) + '</button>') + '</div>';
      h += v === 'chess' ? '<div data-chess-host="1"></div>' : snakeHtml(G);
    }
    if (v !== 'chess' && root.Chess953) root.Chess953.unmount();
    G.host.innerHTML = '<div class="gm' + (G.rm ? ' gm-rm' : '') + (G.drawn || G.rm ? ' gm-still' : '') + (v === 'chess' ? ' gm-c' : '') + '">' + h + '</div>'; G.drawn = true; // the app lets a screen rise once as it opens; the games draw again and again, so they only rise the first time
    if (v === 'chess') { const ch = G.host.querySelector('[data-chess-host]'); if (root.Chess953 && ch) root.Chess953.mount(ch, { onChallenge: G.opts.onChallenge && (k => G.opts.onChallenge(k, 0)), track: G.track }); else if (ch) ch.textContent = 'Chess could not load. Reload the app.'; } // only the chess area: the ‹ Games button stays
    if (v === 'snake') drawSnake(G, 1);
  }

  function homeHtml(S, G) {
    const fx = G.fx; G.fx = false; let k = 0;
    const inn = () => fx ? ' gm-in" style="--k:' + (k++) : '';   // the entrance: first open of the day, 40 ms apart
    const best = S.snake.best, chessOn = !!(root.Chess953 && root.Chess953.inProgress && root.Chess953.inProgress()), net = online();
    const snake = '<div class="gm-hc gm-sn' + inn() + '" data-gm="snake">' + ART.snake + '<div class="gm-fr"><div class="gm-ti"><b>Snake <span class="gm-pill">New look</span></b><span class="s">Smooth moves, sound, speeds up as you grow.' + (best ? ' Best ' + best + '.' : '') + '</span></div>' +
      '<button class="gm-go-btn" data-a="open" data-g="snake" aria-label="Play Snake">Play</button></div></div>';
    const chess = '<div class="gm-hc gm-ch' + inn() + '" data-gm="chess">' + ART.chess + '<div class="gm-fr"><button class="gm-ti" data-a="open" data-g="chess"><b>Chess' + (chessOn ? ' <span class="gm-pill on">Continue</span>' : '') + '</b><span class="s">' + (chessOn ? 'Your game is saved. Tap to pick it up.' : 'Offline against the computer, or share the phone.') + '</span></button>' +
      '<div class="gm-3' + (G.opts.onChallenge ? '' : ' two') + '"><button class="gm-go-btn" data-a="chip" data-c="cpu">Computer</button><button class="gm-go-btn alt" data-a="chip" data-c="two" aria-label="2 players on this phone">2 players</button>' + (G.opts.onChallenge ? '<button class="gm-go-btn alt" data-a="chip" data-c="chal" aria-label="Housemate challenge on Lichess">Housemate</button>' : '') + '</div>' +
      '<a class="gm-link" href="https://www.chess.com/play" target="_blank" rel="noopener">Play online at chess.com <span aria-hidden="true">↗</span></a></div></div>';
    const site = (art, name, sub, url) => {
      const body = '<div class="gm-fr"><b>' + name + (net ? ' <span aria-hidden="true">↗</span>' : '') + '</b><span class="s">' + (net ? sub : 'Needs internet') + '</span></div>';
      return net ? '<a class="gm-hc gm-lk' + inn() + '" href="' + url + '" target="_blank" rel="noopener" data-gm="link">' + art + body + '</a>' : '<div class="gm-hc gm-lk' + inn() + '" data-gm="link" data-offline="1">' + art + body + '</div>';
    };
    return '<div class="gm-note">' + (G.opts.onScore ? 'Two offline games. Finished games add to the house leaderboard.' : 'Two offline games. Scores stay on this phone.') + '</div>' +
      '<div class="gm-sec">PLAY OFFLINE</div>' + snake + chess +
      '<div class="gm-sec">PLAY ONLINE · FREE, NEEDS INTERNET</div><div class="gm-2">' + site(ART.woc, 'World of Card Games', 'Solitaire, Hearts, Spades', 'https://worldofcardgames.com/') + site(ART.poki, 'Poki', 'Hundreds of games. Has ads.', 'https://poki.com/') + '</div>' +
      '<p class="gm-note" style="margin:-4px 0 0;text-align:left">Opens in your browser. Not run by 953.</p>' +
      (G.opts.onBoard ? '<button class="gm-lb' + inn() + '" data-a="board" aria-label="Leaderboard and challenges">' + ART.cup + '<span class="t"><b>Leaderboard and challenges</b><small>Steps, Snake scores and chess wins in the house</small></span></button>' : '');
  }

  // ----- entry points: open a game, the chess shortcuts, a fresh round -----
  const rseed = () => String(Math.floor(Math.random() * 1e9));
  const freshRun = G => { G.pk = 0; G.sr = { prev: null, pop: 0, fl: null, crash: false }; G.won = false; };
  function openChess(G) { G.view = 'chess'; G.msg = ''; G.fin = null; if (G.track) G.track('chess'); render(G); }
  function chip(G, c) {
    if (c === 'chal') { if (G.opts.onChallenge) G.opts.onChallenge('chess', 0); return; }
    const saved = !!(root.Chess953 && root.Chess953.inProgress()); openChess(G);
    const q = sel => G.host.querySelector(sel), seg = re => Array.from(G.host.querySelectorAll('[aria-pressed]')).find(b => re.test((b.getAttribute('aria-label') || '') + ' ' + b.textContent));
    if (c === 'two' && !saved && root.Chess953 && root.Chess953.newGame) { root.Chess953.newGame('two'); return; } // nothing to lose: start the mode the chip names
    if (!q('[data-ch="start"]')) { const nb = q('[data-ch="new"]'); if (nb) nb.click(); } // a game is saved: show the picker (its Back to my game button keeps it), never resume it silently
    const sg = seg(c === 'two' ? /2 players/i : /Computer Easy/i); if (sg) sg.click(); // the picker's own segments; the older picker has none and keeps its buttons
    else if (c === 'two' && !saved) { const btn = q('[data-ch="start"][data-mode="two"]'); if (btn) btn.click(); }
  }
  function openSnake(G) {
    G.view = 'snake'; G.msg = ''; G.fin = null; snkRunning(G, false);
    if (!G.snk || G.snk.over) { const kept = snkKeep && !snkKeep.over; G.snk = kept ? snkKeep : X.snkNew(rseed()); G.snkStarted = !!kept; } // a game that was left running is kept paused; one never started stays unstarted
    freshRun(G);
    if (G.track) G.track('snake'); save(G); render(G);
  }
  function newRound(G) {
    G.msg = ''; G.fin = null; snkKeep = null; // a New game never brings back a kept one
    snkRunning(G, false); G.snk = X.snkNew(rseed()); G.snkStarted = false; freshRun(G); save(G); render(G);
  }

  // ----- Snake: the loop, drawing and sounds are adapted from Pocket Snake (MIT, notice at the top of this file) -----
  const tone = (G, type, f, d, g) => {
    if (!G.store.snake.snd) return;
    try {
      if (!actx) { const A = root.AudioContext || root.webkitAudioContext; if (!A) return; actx = new A(); }
      if (actx.state === 'suspended') actx.resume().catch(() => {});
      const o = actx.createOscillator(), v = actx.createGain(), n = actx.currentTime;
      o.type = type; o.frequency.setValueAtTime(f, n); v.gain.setValueAtTime(0.0001, n); v.gain.exponentialRampToValueAtTime(g, n + 0.01); v.gain.exponentialRampToValueAtTime(0.0001, n + d);
      o.connect(v); v.connect(actx.destination); o.start(n); o.stop(n + d + 0.03);
    } catch (e) { /* no audio on this phone */ }
  };
  const sfx = {
    eat: G => { tone(G, 'square', 520, 0.08, 0.08); setTimeout(() => tone(G, 'square', 700, 0.07, 0.05), 35); },
    crash: G => { tone(G, 'sawtooth', 180, 0.16, 0.08); setTimeout(() => tone(G, 'triangle', 110, 0.2, 0.06), 55); },
    win: G => { tone(G, 'triangle', 660, 0.12, 0.06); setTimeout(() => tone(G, 'triangle', 880, 0.18, 0.05), 50); }
  };
  function snkRunning(G, on) {
    cancelAnimationFrame(G.raf); G.raf = 0; G.snkRun = !!(on && G.snk && !G.snk.over);
    if (G.snkRun) { const was = G.snkStarted; G.snkStarted = true; G.acc = was && G.pk ? Math.min(.999, G.pk) * X.snkSpeed(G.snk.eaten) : 0; G.lastT = 0; G.raf = requestAnimationFrame(t => snkFrame(G, t)); }
  }
  function snkFrame(G, t) { // fixed steps from an accumulator; the drawing glides between them
    G.raf = 0; if (inst !== G || G.view !== 'snake' || !G.snk || !G.snkRun) return;
    G.acc += G.lastT ? Math.min(100, t - G.lastT) : 0; G.lastT = t;
    let ms = X.snkSpeed(G.snk.eaten);
    while (G.acc >= ms) { G.acc -= ms; snkTick(G); if (!G.snkRun) return; ms = X.snkSpeed(G.snk.eaten); }
    drawSnake(G, G.acc / ms); G.raf = requestAnimationFrame(tt => snkFrame(G, tt));
  }
  function snkTick(G) {
    const st = G.snk, R = G.sr, S = G.store.snake; R.prev = st.body.map(p => p.slice()); const r = X.snkStep(st);
    if (r.ate) { if (!r.over) { sfx.eat(G); R.pop = performance.now(); } R.fl = { r: st.body[0][0], c: st.body[0][1], t: performance.now() }; }
    const q = s => G.host.querySelector(s), sc = q('[data-snk-score]'), bs = q('[data-snk-best]'); if (sc) sc.textContent = st.sc; if (bs) bs.textContent = Math.max(S.best, st.sc);
    const pips = q('.gm-pips'); if (pips) pips.querySelectorAll('span').forEach((p, i) => p.classList.toggle('on', i < X.snkPips(st.eaten)));
    if (r.over) {
      snkRunning(G, false); G.msg = ''; G.won = r.ate; R.crash = !r.ate; if (r.ate) sfx.win(G); else sfx.crash(G);
      if (st.sc > S.best) { S.best = st.sc; G.msg = ' New best!'; } if (st.sc > 0) report(G, 'snake', st.sc, st); save(G); render(G);
    }
  }
  function snkUi(G) { // pause / resume without redrawing the page
    const b = G.host.querySelector('.gm-sov'); if (!b) return; b.hidden = G.snkRun; b.textContent = G.snkStarted ? 'Paused. Tap to resume' : 'Tap to start';
  }
  function snakeHtml(G) {
    const st = G.snk || (G.snk = X.snkNew(rseed())), S = G.store.snake, R = G.sr, crash = R.crash; R.crash = false;
    let h = '<div class="gm-st"><div class="gm-tile"><i>SCORE</i><b data-snk-score>' + st.sc + '</b></div><div class="gm-tile"><i>BEST</i><b data-snk-best>' + Math.max(S.best, st.sc) + '</b></div><div class="gm-tile"><i>SPEED</i><div class="gm-pips" role="img" aria-label="Speed ' + X.snkPips(st.eaten) + ' of 4">' + [1, 2, 3, 4].map(i => '<span' + (i <= X.snkPips(st.eaten) ? ' class="on"' : '') + '></span>').join('') + '</div></div></div>';
    h += '<div class="gm-sb' + (crash ? ' gm-shake' : '') + '" data-nogesture="1" data-board="1"><canvas class="gm-snk" width="320" height="320" role="img" aria-label="Snake board, score ' + st.sc + '"></canvas>';
    if (!st.over) h += '<button class="gm-sov" data-a="snkgo"' + (G.snkRun ? ' hidden' : '') + '>' + (G.snkStarted ? 'Paused. Tap to resume' : 'Tap to start') + '</button>';
    else h += (crash ? '<i class="gm-flash"></i>' : '') + '<div class="gm-over' + (crash ? ' slide' : '') + '" role="status"><b>' + (G.won ? 'You filled the board' : 'Game over') + '</b><span class="sub">Score ' + st.sc + ' · Best ' + Math.max(S.best, st.sc) + (G.msg ? '.' + esc(G.msg) : '') + '</span><button class="gm-go-btn" data-a="new">Play again</button>' + (G.opts.onChallenge && G.fin && G.fin.view === 'snake' ? '<button class="gm-go-btn alt" data-a="chal">Challenge a housemate</button>' : '') + '</div>';
    h += '</div>';
    if (!st.over) h += '<p class="gm-note">Swipe on the board or use the arrows. Tap the board to pause.</p><div class="gm-sdp" data-nogesture="1" role="group" aria-label="Steer">' + [0, 'up', 0, 'left', 'down', 'right'].map(d => d ? '<button data-a="sd" data-d="' + d + '" aria-label="Turn ' + d + '"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + ARROW[d] + '"/></svg></button>' : '<span></span>').join('') + '</div>';
    return h;
  }
  function drawSnake(G, k) {
    G.pk = k; // a resumed game starts its glide here, so the first frame equals the paused frame
    const cv = G.host.querySelector('canvas.gm-snk'), st = G.snk; if (!cv || !st) return;
    const px = Math.round((cv.clientWidth || 320) * Math.min(3, Math.max(1, root.devicePixelRatio || 1))); if (cv.width !== px) { cv.width = px; cv.height = px; } // sharp on phones with a device pixel ratio above 1
    const x = cv.getContext && cv.getContext('2d'); if (!x) return;
    const N = X.SNK_N, W = cv.width, u = W / N, R = G.sr, now = performance.now(), calm = G.rm, C = (r, c) => [(c + .5) * u, (r + .5) * u];
    x.clearRect(0, 0, W, W); x.fillStyle = '#15233a'; x.fillRect(0, 0, W, W);
    const gr = x.createRadialGradient(W / 2, 0, 0, W / 2, 0, W * .8); gr.addColorStop(0, '#22365a'); gr.addColorStop(1, '#15233a'); x.fillStyle = gr; x.fillRect(0, 0, W, W);
    x.strokeStyle = 'rgba(255,255,255,.05)'; x.lineWidth = 1; x.beginPath(); for (let i = 1; i < N; i++) { x.moveTo(i * u, 0); x.lineTo(i * u, W); x.moveTo(0, i * u); x.lineTo(W, i * u); } x.stroke();
    if (st.food) { // gold glow, then the apple: two lobes, stem and leaf; it pops in from .9
      const [ax, ay] = C(st.food[0], st.food[1]), p = calm ? 1 : Math.min(1, (now - R.pop) / 160), s = .9 + .1 * (1 - Math.pow(1 - p, 3)), r = u * .26;
      x.fillStyle = 'rgba(193,154,75,' + (.18 * p) + ')'; x.beginPath(); x.arc(ax, ay, u * .7, 0, 7); x.fill();
      x.save(); x.translate(ax, ay); x.scale(s, s); x.fillStyle = '#e8665a'; x.beginPath(); x.arc(-r * .45, r * .02, r, 0, 7); x.arc(r * .45, r * .02, r, 0, 7); x.arc(0, r * .28, r * .95, 0, Math.PI); x.closePath(); x.fill();
      x.strokeStyle = '#7a5718'; x.lineWidth = Math.max(2, u * .05); x.lineCap = 'round'; x.beginPath(); x.moveTo(0, -r * 1.2); x.lineTo(r * .1, -r * 1.75); x.stroke();
      x.fillStyle = '#7fd8a3'; x.beginPath(); x.ellipse(r * .62, -r * 1.05, r * .5, r * .26, -.55, 0, 7); x.fill(); x.restore();
    }
    // body slides from where each segment was to where it is now; the head is drawn at once and the neck catches up first
    const P = st.body.map((cur, i) => { if (!i || !R.prev) return C(cur[0], cur[1]); const pv = R.prev[i] || cur, kk = i === 1 ? Math.min(1, k + .28) : k, a = C(pv[0], pv[1]), b = C(cur[0], cur[1]); return [a[0] + (b[0] - a[0]) * kk, a[1] + (b[1] - a[1]) * kk]; });
    x.lineCap = 'round'; x.lineJoin = 'round';
    [[u * .74, '#2f8a5b'], [u * .56, '#3fae6f']].forEach(([w, col]) => { x.strokeStyle = col; x.lineWidth = w; for (let i = 0; i < P.length - 1; i++) { x.beginPath(); x.moveTo(P[i][0], P[i][1]); x.lineTo(P[i + 1][0], P[i + 1][1]); x.stroke(); } });
    for (let i = P.length - 1; i >= 0; i--) { const s = i ? u * .56 : u * .88; x.fillStyle = i ? '#3fae6f' : '#7fd8a3'; x.beginPath(); if (x.roundRect) x.roundRect(P[i][0] - s / 2, P[i][1] - s / 2, s, s, u * (i ? .2 : .24)); else x.rect(P[i][0] - s / 2, P[i][1] - s / 2, s, s); x.fill(); }
    const [dr, dc] = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[st.dir] || [0, 1], hx = P[0][0], hy = P[0][1], fx = dc, fy = dr, sx = -fy, sy = fx, tb = [hx + fx * u * .4, hy + fy * u * .4], tt = [tb[0] + fx * u * .2, tb[1] + fy * u * .2], sp = u * .08;
    x.strokeStyle = '#e8665a'; x.lineWidth = Math.max(1.5, u * .05); x.beginPath(); x.moveTo(tb[0], tb[1]); x.lineTo(tt[0], tt[1]); x.moveTo(tt[0], tt[1]); x.lineTo(tt[0] - fx * sp + sx * sp, tt[1] - fy * sp + sy * sp); x.moveTo(tt[0], tt[1]); x.lineTo(tt[0] - fx * sp - sx * sp, tt[1] - fy * sp - sy * sp); x.stroke();
    x.fillStyle = '#15233a'; x.beginPath(); [1, -1].forEach(sd => { const ex = hx + fx * u * .13 + sx * u * .16 * sd, ey = hy + fy * u * .13 + sy * u * .16 * sd, er = Math.max(2, u * .07); x.moveTo(ex + er, ey); x.arc(ex, ey, er, 0, 7); }); x.fill();
    if (R.fl && now - R.fl.t < 400) { const p = (now - R.fl.t) / 400, [fx0, fy0] = C(R.fl.r, R.fl.c); x.globalAlpha = 1 - p; x.fillStyle = '#e2c47e'; x.font = '800 ' + Math.round(u * .6) + 'px system-ui,sans-serif'; x.textAlign = 'center'; x.fillText('+1', fx0, fy0 - u * .5 - (calm ? 0 : 8 * p * (root.devicePixelRatio || 1))); x.globalAlpha = 1; }
    cv.setAttribute('aria-label', 'Snake board, score ' + st.sc);
  }
  function snkInput(G, d) {
    const st = G.snk; if (!st || st.over || G.view !== 'snake') return;
    const ok = X.snkTurn(st, d) || d === st.dir;
    if (ok && !G.snkRun) { snkRunning(G, true); snkUi(G); }
  }
  function onKey(G, e) {
    G.tapFlag = false;
    if (e.ctrlKey || e.metaKey || e.altKey || G.view !== 'snake' || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || '')) return;
    const d = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key];
    if (d) { e.preventDefault(); snkInput(G, d); }
    else if (e.key === ' ' && (e.target || {}).tagName !== 'BUTTON' && G.snk && !G.snk.over) { e.preventDefault(); snkRunning(G, !G.snkRun); snkUi(G); }
  }
  function onDown(G, e) { G.tapFlag = false; G.ss = G.view === 'snake' && e.target.closest && e.target.closest('.gm-sb') ? { x: e.clientX, y: e.clientY, cv: !!e.target.closest('canvas') } : null; }
  function onUp(G, e) {
    const s = G.ss; G.ss = null; if (!s || G.view !== 'snake') return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= 24) { G.tapFlag = true; snkInput(G, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')); }
    else if (s.cv && G.snkRun) { G.tapFlag = true; snkRunning(G, false); snkUi(G); } // a tap on the running board pauses it
  }

  function onClick(G, e) {
    const b = e.target.closest && e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'home') { G.view = 'home'; G.msg = ''; G.fin = null; save(G); return render(G); }
    if (a === 'board') { if (G.opts.onBoard) G.opts.onBoard(); return; }
    if (a === 'chal') { if (G.fin && G.opts.onChallenge) G.opts.onChallenge(G.fin.key, G.fin.value); return; }
    if (a === 'chip') return chip(G, b.dataset.c);
    if (a === 'open') return b.dataset.g === 'chess' ? openChess(G) : openSnake(G);
    if (a === 'new') return newRound(G);
    if (a === 'snkgo') { if (G.tapFlag) { G.tapFlag = false; return; } snkRunning(G, !G.snkRun); return snkUi(G); } // the click that follows a swipe or a pausing tap is swallowed once (a flag, not a timer)
    if (a === 'sd') return snkInput(G, b.dataset.d);
    if (a === 'snd') { const S = G.store.snake; S.snd = !S.snd; save(G); b.setAttribute('aria-pressed', S.snd); b.innerHTML = S.snd ? SND_ON : SND_OFF; if (S.snd) sfx.eat(G); }
  }

  // ===== v17.5 lane B: Leaderboard and challenges screen (mountBoard). The app passes rpc(name, args) -> Promise; nothing here talks to the database itself. =====
  const GAME_LABEL = { chess: 'Chess', g48: '2048', sdk_easy: 'Sudoku (easy)', sdk_medium: 'Sudoku (medium)', sdk_hard: 'Sudoku (hard)', mine_s: 'Minesweeper (small)', mine_m: 'Minesweeper (medium)', mine_l: 'Minesweeper (large)', mem_s: 'Memory match (small)', mem_m: 'Memory match (medium)', mem_l: 'Memory match (large)', ws: 'Word search', block: 'Block puzzle', word: 'Daily word', snake: 'Snake', sol: 'Solitaire', tongits: 'Tong-its' };
  const BOARD_GAMES = ['snake']; // v18.9: only Snake posts new scores; GAME_LABEL and scoreText keep every old key so past scores and challenges still read
  const CHESS_TIMES = [[503, '5+3', 300, 3], [1005, '10+5', 600, 5], [1510, '15+10', 900, 10]];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const expiryText = at => { const t = Date.parse(at); if (!Number.isFinite(t)) return 'within 7 days'; const d = X.manilaDate(t + 7 * 864e5).split('-'); return 'on ' + MONTHS[+d[1] - 1] + ' ' + (+d[2]); }; // the server expires an open challenge 7 days after it was made
  const clockText = t => Math.floor(t / 100) + '+' + (t % 100);
  const BOARD_CSS = `.gm-tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.gm-tabs .gm-btn{padding:0 2px;font-size:13px}
.gm-rows{background:#fff;border-radius:16px;padding:2px 14px;box-shadow:0 1px 0 rgba(21,35,58,.08)}.gm-rows>div{display:flex;align-items:center;gap:10px;min-height:44px;padding:8px 0;border-bottom:1px solid rgba(21,35,58,.07);font-size:14px}.gm-rows>div:last-child{border-bottom:0}
.gm-rows .n{width:22px;font-weight:700;opacity:.55;text-align:right}.gm-rows .t{flex:1;min-width:0}.gm-rows .v{font-weight:700;font-variant-numeric:tabular-nums}.gm-rows .me{background:rgba(193,154,75,.16);margin:0 -14px;padding-left:14px;padding-right:14px}
.gm-chal{background:#fff;border-radius:16px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;box-shadow:0 1px 0 rgba(21,35,58,.08);font-size:14px}.gm-chal .r{display:flex;gap:8px;flex-wrap:wrap}.gm-chal .r>*{flex:1 1 auto}
.gm-chal select{border:1px solid rgba(21,35,58,.15);border-radius:11px;padding:11px;font-size:15px;background:#fff;color:#15233a;min-height:44px;width:100%;box-sizing:border-box}
a.gm-btn{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;box-sizing:border-box}`;
  let binst = null;
  function unmountBoard() {
    if (!binst) return; const B = binst; binst = null; B.dead = true;
    B.host.removeEventListener('click', B.onClick); B.host.removeEventListener('change', B.onChange); try { B.host.innerHTML = ''; } catch (e) { /* host already gone */ }
  }
  function mountBoard(host, opts) {
    unmountBoard(); opts = opts || {};
    if (!document.getElementById('gm-css')) { const st = document.createElement('style'); st.id = 'gm-css'; st.textContent = CSS; document.head.appendChild(st); }
    if (!document.getElementById('gm-bcss')) { const st = document.createElement('style'); st.id = 'gm-bcss'; st.textContent = BOARD_CSS; document.head.appendChild(st); }
    const pre = opts.pre && BOARD_GAMES.indexOf(opts.pre.key) >= 0 && opts.pre.value ? opts.pre : null; // score challenges only for games still in the app
    const B = { host, rpc: opts.rpc, flash: opts.flash || (() => {}), tab: opts.tab || 'chal', data: {}, msg: '', busy: false, pre, dead: false, form: { opp: '', game: pre ? pre.key : '503' }, link: null };
    binst = B;
    host.addEventListener('click', B.onClick = e => bClick(B, e));
    host.addEventListener('change', B.onChange = e => { const t = e.target; if (t && t.dataset && t.dataset.f) B.form[t.dataset.f] = t.value; });
    bLoad(B);
  }
  const bErr = e => { const m = String(e && e.message || ''); return m && !/^HTTP \d+|Failed to fetch|NetworkError/i.test(m) ? m : 'Could not reach the server. Check your internet and try again.'; };
  async function bLoad(B) {
    const tab = B.tab; B.busy = true; bRender(B);
    try {
      if (tab === 'steps') { const [rows, on] = await Promise.all([B.rpc('board_steps', {}), B.rpc('my_board_prefs', {})]); B.data.steps = rows || []; B.data.stepsOn = on === true; }
      else if (tab === 'games') B.data.games = (await B.rpc('board_games', {})) || [];
      else if (tab === 'chess') B.data.chess = (await B.rpc('board_chess', {})) || [];
      else { const [mine, roster] = await Promise.all([B.rpc('my_challenges', {}), B.rpc('challenge_roster', {})]); B.data.mine = mine || []; B.data.roster = roster || []; }
    } catch (e) { B.msg = bErr(e); }
    if (B.dead) return; B.busy = false; bRender(B);
  }
  function bRender(B) {
    if (B.dead) return;
    const T = [['chal', 'Challenges'], ['steps', 'Steps'], ['games', 'Snake'], ['chess', 'Chess']];
    let h = '<div class="gm"><div class="gm-tabs" role="tablist" aria-label="Leaderboard sections">' + T.map(([k, l]) => '<button class="gm-btn' + (B.tab === k ? ' pri' : '') + '" role="tab" aria-selected="' + (B.tab === k) + '" data-b="tab" data-t="' + k + '">' + l + '</button>').join('') + '</div>';
    h += '<div class="gm-note" role="status" aria-live="polite">' + (B.busy ? 'Loading...' : esc(B.msg)) + '</div>';
    if (B.link) h += '<div class="gm-win"><div>' + esc(B.link.text) + '</div><a class="gm-btn" href="' + esc(B.link.url) + '" target="_blank" rel="noopener">' + esc(B.link.label) + '</a></div>';
    const D = B.data;
    if (B.tab === 'steps' && D.steps) {
      h += '<button class="gm-btn' + (D.stepsOn ? ' pri' : '') + '" data-b="stepsToggle" aria-pressed="' + D.stepsOn + '">Show my steps on the house board: ' + (D.stepsOn ? 'on' : 'off') + '</button>';
      h += '<div class="gm-note">' + (D.stepsOn ? 'Housemates see your name and your steps this week. Turn it off and your steps are deleted from the board.' : 'Off by default. Turn it on and housemates see your name and your steps this week. Nothing else.') + '</div>';
      h += D.steps.length ? '<div class="gm-rows" aria-label="Steps this week">' + D.steps.map((r, i) => '<div' + (r.me ? ' class="me"' : '') + '><span class="n">' + (i + 1) + '</span><span class="t">' + esc(r.name) + (r.me ? ' (you)' : '') + '</span><span class="v">' + Number(r.steps).toLocaleString() + '</span></div>').join('') + '</div>' : '<div class="gm-note">No one has shared steps this week yet.</div>';
    } else if (B.tab === 'games' && D.games) {
      const g = BOARD_GAMES[0], rows = D.games.filter(r => r.game === g);
            h += rows.length ? '<div class="gm-rows" aria-label="Best this month">' + rows.map((r, i) => '<div' + (r.me ? ' class="me"' : '') + '><span class="n">' + (i + 1) + '</span><span class="t">' + esc(r.name) + (r.me ? ' (you)' : '') + '</span><span class="v">' + scoreText(g, r.best) + '</span></div>').join('') + '</div><div class="gm-note">Best this month. Finish a Snake game while signed in to appear here.</div>' : '<div class="gm-note">No Snake scores this month yet.</div>';
    } else if (B.tab === 'chess' && D.chess) {
      h += D.chess.length ? '<div class="gm-rows" aria-label="Chess results"><div><span class="n"></span><span class="t"><b>Player</b></span><span class="v">W-D-L</span></div>' + D.chess.map((r, i) => '<div' + (r.me ? ' class="me"' : '') + '><span class="n">' + (i + 1) + '</span><span class="t">' + esc(r.name) + (r.me ? ' (you)' : '') + '</span><span class="v">' + r.wins + '-' + r.draws + '-' + r.losses + '</span></div>').join('') + '</div><div class="gm-note">Counts finished chess challenges between housemates.</div>' : '<div class="gm-note">No finished chess challenges yet. Challenge a housemate!</div>';
    } else if (B.tab === 'chal' && D.mine) h += challengeHtml(B);
    h += '</div>';
    B.host.innerHTML = h;
  }
  function challengeHtml(B) {
    const D = B.data, f = B.form; let h = '';
    const open = D.mine.filter(c => c.status === 'open'), done = D.mine.filter(c => c.status === 'done').slice(0, 10);
    h += '<div class="gm-chal"><b>Challenge a housemate</b>';
    if (!D.roster.length) h += '<div class="gm-note">No housemates with the app to challenge yet.</div>';
    else {
      h += '<select data-f="opp" aria-label="Housemate"><option value="">Choose a housemate</option>' + D.roster.map(r => '<option value="' + r.id + '"' + (String(r.id) === String(f.opp) ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') + '</select>';
      h += '<select data-f="game" aria-label="Game">' + (B.pre ? '<option value="' + esc(B.pre.key) + '"' + (f.game === B.pre.key ? ' selected' : '') + '>' + esc(GAME_LABEL[B.pre.key] || B.pre.key) + ': beat ' + scoreText(B.pre.key, B.pre.value) + '</option>' : '') +
        CHESS_TIMES.map(t => '<option value="' + t[0] + '"' + (String(t[0]) === String(f.game) ? ' selected' : '') + '>Chess on Lichess, ' + t[1] + '</option>').join('') + '</select>';
      h += '<button class="gm-btn pri" data-b="send"' + (B.busy ? ' disabled' : '') + '>Send challenge</button>';
      h += '<div class="gm-note">Chess games are played on Lichess (a free chess site). You play White. Score challenges finish when your housemate finishes the same game.</div>';
    }
    h += '</div>';
    if (open.length) h += '<div class="gm-chal"><b>Open challenges</b>' + open.map(c => {
      const chess = c.game === 'chess', what = chess ? 'chess (' + clockText(c.target) + ')' : esc(GAME_LABEL[c.game] || c.game);
      return '<div style="border-top:1px solid rgba(21,35,58,.07);padding-top:8px"><div>' + (c.i_sent ? 'You challenged <b>' + esc(c.other_name) + '</b> to ' + what : '<b>' + esc(c.other_name) + '</b> challenged you to ' + what) + (chess ? '' : ': ' + (c.i_sent ? 'your score ' : 'beat ') + scoreText(c.game, c.target)) + '</div><div class="r">' +
        (chess ? '<a class="gm-btn pri" href="' + esc(c.play_url) + '" target="_blank" rel="noopener">' + (c.i_sent ? 'Open my game' : 'Play now') + '</a><button class="gm-btn" data-b="check" data-id="' + c.id + '" data-lid="' + esc(c.lichess_id) + '">Check the result</button>' : '<span class="gm-note" style="flex:2;align-self:center;text-align:left">' + (BOARD_GAMES.indexOf(c.game) < 0 ? 'This game is no longer in the app. The challenge expires ' + expiryText(c.created_at) + '.' : c.i_sent ? 'Waiting for them to finish the same game.' : 'Your next finished game of this kind settles it.') + '</span>') +
        '<button class="gm-btn" data-b="cancel" data-id="' + c.id + '">' + (c.i_sent ? 'Cancel' : 'Decline') + '</button></div></div>';
    }).join('') + '</div>';
    if (done.length) h += '<div class="gm-chal"><b>Finished</b>' + done.map(c => '<div>' + (c.result === 'won' ? 'You won' : c.result === 'lost' ? 'You lost' : 'Draw') + ' against ' + esc(c.other_name) + ' in ' + esc(GAME_LABEL[c.game] || c.game) + '</div>').join('') + '</div>';
    return h;
  }
  async function bClick(B, e) {
    const b = e.target.closest && e.target.closest('[data-b]'); if (!b || B.dead) return; const a = b.dataset.b;
    if (a === 'tab') { B.tab = b.dataset.t; B.link = null; B.msg = ''; return bLoad(B); }
    if (B.busy) return;
    const run = async fn => { B.busy = true; B.msg = ''; bRender(B); try { await fn(); } catch (x) { B.msg = bErr(x); B.busy = false; if (!B.dead) bRender(B); return; } B.busy = false; if (B.dead) return; await bLoad(B); };
    if (a === 'stepsToggle') return run(async () => { await B.rpc('board_set_steps', { p_on: !B.data.stepsOn }); });
    if (a === 'cancel') return run(async () => { await B.rpc('challenge_cancel', { p_id: +b.dataset.id }); B.link = null; B.flash('Done.'); });
    if (a === 'check') return run(async () => {
      let r; try { r = await fetch('https://lichess.org/game/export/' + encodeURIComponent(b.dataset.lid), { headers: { Accept: 'application/json' } }); } catch (x) { throw new Error('Could not reach Lichess. Check your internet and try again.'); }
      if (r.status === 404) throw new Error('The game has not started yet.');
      if (!r.ok) throw new Error('Lichess did not answer. Try again in a minute.');
      const j = await r.json();
      if (j.status === 'created' || j.status === 'started') throw new Error('The game is not finished yet.');
      const res = await B.rpc('challenge_settle', { p_id: +b.dataset.id, p_status: j.status || null, p_winner: j.winner || null });
      B.link = null; B.msg = res === 'won' ? 'You won! Well played.' : res === 'lost' ? 'You lost this one.' : res === 'draw' ? 'It was a draw.' : res === 'expired' ? 'This challenge ran out of time.' : 'The game was cancelled.'; B.flash(B.msg);
    });
    if (a === 'send') return run(async () => {
      const f = B.form, opp = +f.opp; if (!opp) throw new Error('Choose a housemate first.');
      const chess = CHESS_TIMES.find(t => String(t[0]) === String(f.game));
      if (!chess) { await B.rpc('challenge_create', { p_opponent: opp, p_game: B.pre.key, p_lichess_id: null, p_url_white: null, p_url_black: null, p_target: B.pre.value }); B.flash('Challenge sent.'); B.pre = null; f.game = '503'; return; }
      let r; try { r = await fetch('https://lichess.org/api/challenge/open', { method: 'POST', body: new URLSearchParams({ 'clock.limit': String(chess[2]), 'clock.increment': String(chess[3]), name: '953 C. Aragon', rated: 'false' }) }); } catch (x) { throw new Error('Could not reach Lichess. Check your internet and try again.'); }
      if (!r.ok) throw new Error('Lichess did not answer. Try again in a minute.');
      const j0 = await r.json(), j = j0.challenge || j0;
      await B.rpc('challenge_create', { p_opponent: opp, p_game: 'chess', p_lichess_id: j.id, p_url_white: j.urlWhite, p_url_black: j.urlBlack, p_target: chess[0] });
      B.link = { text: 'Challenge sent. You play White. Open your game now, or later from this list.', url: j.urlWhite, label: 'Open my game on Lichess' }; B.flash('Challenge sent.');
    });
  }

  root.GamesUI = { mount, unmount, mountBoard, unmountBoard };
})(typeof window !== 'undefined' ? window : globalThis);
