// v18.2 lane B: personal birthday cards.
// greeting(): pure. Member data + year -> {title, text, palette}; the choice is seeded by member and year, so it never changes on a re-render
// and two members on the same day get different text (their names) and, with `taken`, different colours.
// snapshot(): the card as one PNG (v19, Send to the GC). The v18.2 clip recorder (record, canRecord) went with the Save card clip button.
// Browser: window.V182B. Node tests: require('./birthday-card.js').
(function (g) {
  'use strict';
  // white text on both stops of every gradient is at least 4.5:1 (checked in tests/unit/v182-b-greeting.unit.mjs)
  var PALETTES = [
    { id: 'navy', from: '#15233a', to: '#3b5a8c', glow: '#e2c47e' },
    { id: 'plum', from: '#4a1d5c', to: '#8a3f7f', glow: '#f2c1e6' },
    { id: 'teal', from: '#0b4f52', to: '#1f7f7b', glow: '#9fe8de' },
    { id: 'ember', from: '#6b2410', to: '#b4521f', glow: '#ffd1a1' },
    { id: 'forest', from: '#12432b', to: '#2f7d52', glow: '#b8f0c8' },
    { id: 'rose', from: '#7a1f47', to: '#c0457a', glow: '#ffc4dc' },
    { id: 'indigo', from: '#26237a', to: '#5a55c9', glow: '#c9c6ff' },
    { id: 'cocoa', from: '#4a3210', to: '#8f6112', glow: '#f5d9a0' }
  ];
  // {n} first name, {v} vessel, {b} back date, {d} where their department works ("on deck"). A template is used only when every token it holds is known.
  // v19 voice: every line says "you", uses contractions, gives one small real detail (the vessel, the date home, the cake), stays at 120 characters or fewer
  // with 2 emoji at most, and never says "Happy birthday" (the sign above it already does). Every line is about the celebrant: never their years in the house (owner decision 2026-11-12).
  var T = {
    house: [
      'So glad you’re home for this one 🎉 The first slice of cake is yours, no arguments. Have the best day!',
      'Today the house is spoiling you, {n}. Sleep in, eat well and don’t touch a single dish 😄',
      '{n}, you’re home and the cake is waiting 🎂 You’ve earned a day off from everything {d}.',
      'You’re right here with us today, {n}, so the first slice is yours 🍰 Enjoy every bite.',
      '{n}, here’s to you: good health, safe voyages and plenty of reasons to smile this year 🙌'
    ],
    onboard: [
      'We miss you here 🎂 Hope the crew on {v} sneaks you cake. Your slice waits for you when you’re home on {b}.',
      'Calm seas and an easy watch today, {n} 🌊 Everyone at 953 is raising a glass to you. Stay safe out there!',
      'Birthdays at sea hit different, {n}. Call home, treat yourself at the mess, and know we’re cheering for you 🚢',
      'Even {d} you deserve a great day, {n} 🎉 We’re thinking of you and saving your slice for later.',
      'Fair winds on {v}, {n} ⚓ We’re toasting you. Your slice is saved till you’re back on {b}.'
    ],
    vacation: [
      'Enjoy every second with your family, {n} 🥳 We’ll celebrate properly when you’re back on {b}.',
      'Rest up and celebrate big, {n}. You’ve earned it 🎉 The first toast is waiting for you at the house.',
      'A day at home with the people you love is the best kind, {n}. Soak it in, you deserve it 🥰'
    ],
    unknown: [
      'Wherever you are today, {n}, we hope it’s full of good food and good people 🎂 We’re thinking of you!',
      '{n}, we hope you get good news, good food and a great big slice of cake today 🍰 We miss you here at 953.',
      'Here’s to you, {n}: more adventures, safe travels and plenty of happy returns 🥂',
      'Thinking of you today, {n}. However you’re spending it, you’ve got a whole house cheering for you 🎉'
    ]
  };
  var DEPT_AT = { Deck: 'on deck', Engine: 'in the engine room', Culinary: 'in the galley' };

  // ---- scenes: photo backgrounds (assets/bday/<id>.webp, 720x960), shown top-aligned and cropped to the card (aspect 4/4.7).
  // v19 glass card: the sign and the photo sit in the same place on every scene (GEO, fractions of the card): sign [x0,y0,x1,y1], photo [cx,cy,r] with r a fraction of the WIDTH
  // (centre on the upper-right thirds crossing, 40cqw wide). fx: t burst|confetti|glint|ember|steam|spark, n particles, box [x0,y0,x1,y1] to spread over or at [x,y] to start from, both in PICTURE
  // coordinates (KY moves them onto the shorter card). At most 12 particles per card; the old candle glow went with the photo, which now covers that spot.
  var GEO = { sign: [.05, .125, .49, .255], photo: [.6667, .3333, .2], aspect: 4.7 / 4 }, KY = (4 / 3) / GEO.aspect;
  var SCENES = {
    deck: { sign: [.06, .13, .50, .275], fx: [{ t: 'glint', n: 4, box: [.62, .04, .96, .26] }, { t: 'confetti', n: 4, box: [.55, .02, .97, .3] }] },
    engine: { sign: [.04, .094, .50, .245], fx: [{ t: 'spark', n: 3, at: [.88, .30] }, { t: 'spark', n: 3, at: [.16, .56] }] },
    galley: { sign: [.05, .14, .49, .29], fx: [{ t: 'steam', n: 3, at: [.62, .30] }, { t: 'confetti', n: 4, box: [.2, .0, .97, .3] }] },
    rooftop: { sign: [.055, .12, .49, .24], fx: [{ t: 'burst', n: 3, box: [.68, .03, .96, .26] }, { t: 'glint', n: 4, box: [.1, .3, .95, .42] }] },
    dining: { sign: [.05, .105, .49, .255], fx: [{ t: 'confetti', n: 5, box: [.1, .0, .97, .3] }, { t: 'glint', n: 3, box: [.1, .15, .95, .4] }] },
    beach: { sign: [.11, .11, .55, .24], fx: [{ t: 'burst', n: 3, box: [.68, .03, .96, .26] }, { t: 'ember', n: 4, at: [.18, .70] }] }
  };
  var SCENE_IDS = ['deck', 'engine', 'galley', 'rooftop', 'dining', 'beach'], BY_DEPT = { Deck: 'deck', Engine: 'engine', Culinary: 'galley' };
  var frac = function (x) { return x - Math.floor(x); };
  // particles of a scene: [{t, x, y, ph (phase 0-1), k (cycles per 5 s: 1 or 2, so a 5 s clip loops cleanly)}] in card coordinates; the same list drives the CSS card and the saved picture or clip
  function particles(id) {
    var sc = SCENES[id]; if (!sc) return []; var L = [], j = 0;
    sc.fx.forEach(function (f) { for (var i = 0; i < f.n; i++, j++) {
      var u = frac(i * .618 + .13 + j * .07), v = frac(i * .382 + .37 + j * .11), b = f.box,
        y = b ? b[1] + (b[3] - b[1]) * v : f.at[1] + (f.t === 'spark' ? (v - .5) * .03 : 0);
      L.push({ t: f.t, x: b ? b[0] + (b[2] - b[0]) * u : f.at[0] + (f.t === 'spark' ? (u - .5) * .04 : (u - .5) * .05), y: Math.min(.98, y * KY), ph: frac(i / f.n + j * .13), k: f.t === 'confetti' || f.t === 'steam' || f.t === 'ember' ? 1 : 2 });
    } });
    return L;
  }
  // the name on the sign is one line: 46cqw divided by its length (with the "!"), kept between 5.4 and 7.4cqw (same rule as the CSS fallback --nl)
  // v19.1 (owner: "Happy Birthday is off"): the painted sign sits in a different place in each scene, so the words follow it. sign = the plank [x0,y0,x1,y1] in PICTURE
  // fractions (measured on the 720x960 webp); signBox turns it into card fractions (y * KY) and stops it short of the photo disc so the words never run under it.
  function signBox(id) {
    var sc = SCENES[id], b = sc && sc.sign; if (!b) return GEO.sign.slice();
    return [b[0], b[1] * KY, Math.min(b[2], GEO.photo[0] - GEO.photo[2] - .01), b[3] * KY];
  }
  function nameSize(first) { var len = String(first || '').trim().length + 1; return Math.max(5.4, Math.min(7.4, 46 / len)); }
  // values for the card's styles: name size (cqw) and the particles (one per CSS property)
  function layout(id, first) {
    var sc = SCENES[id]; if (!sc) return null;
    return {
      sign: (function (b) { return 'left:' + (b[0] * 100).toFixed(1) + '%;top:' + (b[1] * 100).toFixed(1) + '%;width:' + ((b[2] - b[0]) * 100).toFixed(1) + '%;min-height:' + ((b[3] - b[1]) * 100).toFixed(1) + '%'; })(signBox(id)),
      name: nameSize(first).toFixed(2) + 'cqw',
      fx: particles(id).map(function (p) { var dur = 5 / p.k; return { c: 'v182b-f v182b-f-' + p.t, x: (p.x * 100).toFixed(1) + '%', y: (p.y * 100).toFixed(1) + '%', d: dur + 's', dl: '-' + (p.ph * dur).toFixed(2) + 's' }; })
    };
  }
  // the scene for a member: vacation -> beach; onboard -> by department (Deck deck, Engine engine, Culinary galley, other deck); onhouse -> rooftop or dining; unknown -> any. A scene taken today is skipped while another fits the rule, else any free one.
  function pickScene(o, seed) {
    var st = o.status, rule = st === 'onvacation' ? ['beach'] : st === 'onboard' ? [BY_DEPT[str(o.dept)] || 'deck'] : st === 'onhouse' ? ['rooftop', 'dining'] : SCENE_IDS;
    var taken = Array.isArray(o.takenS) ? o.takenS : [], free = function (l) { return l.filter(function (x) { return taken.indexOf(x) < 0; }); };
    var l = free(rule); if (!l.length) l = free(SCENE_IDS); if (!l.length) l = rule;
    return l[(seed >>> 16) % l.length];
  }

  function hash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  function str(x) { return typeof x === 'string' ? x.trim() : ''; }
  function ordinal(n) { var m = n % 100, d = n % 10; return n + (m >= 11 && m <= 13 ? 'th' : d === 1 ? 'st' : d === 2 ? 'nd' : d === 3 ? 'rd' : 'th'); }
  function num(x) { return typeof x === 'number' && isFinite(x) ? x : null; } // unknown is null, never 0

  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function backDate(b) { var m = /^\d{4}-(\d\d)-(\d\d)$/.exec(b); return m && +m[1] >= 1 && +m[1] <= 12 ? MON[+m[1] - 1] + ' ' + +m[2] : b; } // a date from the record reads "Dec 5"; any other text is kept as written
  // o: {memberId, first, year, showAge, age, dept 'Deck'|'Engine'|'Culinary' (members.rank), status 'onhouse'|'onboard'|'onvacation'|other, vessel, back, taken[] palette ids, takenT[] template ids (tid) and takenS[] scene ids already used today}
  // showAge must be true for the age to appear: the caller decides who may see it (admins and the member themself).
  function greeting(o) {
    o = o || {};
    var first = str(o.first) || 'Housemate', year = num(o.year) || new Date().getFullYear();
    var age = o.showAge === true ? num(o.age) : null; if (age !== null && (age < 1 || age > 120 || age % 1)) age = null;
    var tok = { n: first, d: DEPT_AT[str(o.dept)] || null, v: str(o.vessel) || null, b: str(o.back) ? backDate(str(o.back)) : null };
    var st = o.status, key = st === 'onhouse' ? 'house' : st === 'onboard' ? 'onboard' : st === 'onvacation' ? 'vacation' : 'unknown';
    var usable = function (k) { var r = []; T[k].forEach(function (t, i) { if ((t.match(/\{(\w)\}/g) || []).every(function (m) { return tok[m[1]] !== null; })) r.push({ tid: k + ':' + i, t: t }); }); return r; };
    var ok = usable(key); if (!ok.length) ok = usable('unknown');
    var takenT = Array.isArray(o.takenT) ? o.takenT : [], fresh = ok.filter(function (x) { return takenT.indexOf(x.tid) < 0; }); if (fresh.length) ok = fresh; // a template another member got today is skipped while another one fits
    var seed = hash(String(o.memberId) + ':' + year), pick = ok[seed % ok.length];
    // the filled line is at most 120 characters (long vessel or first name): try the next templates in order, then the vessel without MV/M/V/MT, then the shortest line that fits, last a cut at a word
    var fill = function (t, tk) { return t.replace(/\{(\w)\}/g, function (_, k) { return tk[k]; }); }, MAXL = 120, at0 = seed % ok.length, text = fill(pick.t, tok), j, tk2;
    if (text.length > MAXL) {
      var order = ok.slice(at0).concat(ok.slice(0, at0)), done = false;
      for (j = 0; j < order.length && !done; j++) { var tx = fill(order[j].t, tok); if (tx.length <= MAXL) { pick = order[j]; text = tx; done = true; } }
      if (!done && tok.v) { tk2 = { n: tok.n, d: tok.d, v: tok.v.replace(/^(M\/V|MV|MT|M\/T)\s+/i, ''), b: tok.b }; for (j = 0; j < order.length && !done; j++) { var ty = fill(order[j].t, tk2); if (ty.length <= MAXL) { pick = order[j]; text = ty; done = true; } } }
      if (!done) { var best = order.map(function (x) { return { x: x, s: fill(x.t, tok) }; }).sort(function (a, b) { return a.s.length - b.s.length; })[0]; pick = best.x; text = best.s; if (text.length > MAXL) text = text.slice(0, MAXL - 1).replace(/\s+\S*$/, '') + '\u2026'; }
    }
    var pi = (seed >>> 8) % PALETTES.length, taken = Array.isArray(o.taken) ? o.taken : [];
    for (var i = 0; i < PALETTES.length && taken.indexOf(PALETTES[pi].id) >= 0; i++) pi = (pi + 1) % PALETTES.length;
    var plain = 'Happy birthday, ' + first + '!', sc = pickScene(o, seed);
    // plainTitle never holds the age: the saved clip and the house post use it, the on-screen title may show the age to an admin
    return { title: age !== null ? 'Happy ' + ordinal(age) + ', ' + first + '!' : plain, plainTitle: plain, text: text, tid: pick.tid, palette: PALETTES[pi], scene: sc, first: first, line1: age !== null ? 'Happy ' + ordinal(age) + ',' : 'Happy birthday,', line1Plain: 'Happy birthday,' };
  }

  function loadPhoto(url) {
    return new Promise(function (res) {
      if (!url) return res(null);
      var im = new g.Image(), t = setTimeout(function () { res(null); }, 4000);
      im.crossOrigin = 'anonymous'; // a tainted canvas cannot be recorded: a photo that refuses CORS falls back to initials
      im.onload = function () { clearTimeout(t); res(im); }; im.onerror = function () { clearTimeout(t); res(null); };
      im.src = url;
    });
  }
  function wrap(ctx, text, maxW) {
    var words = String(text).split(/\s+/), lines = [], cur = '';
    words.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur);
    return lines;
  }
  var BUB = [[.12, .9, 26, 0], [.3, .7, 14, .3], [.52, .95, 34, .55], [.7, .8, 18, .15], [.86, .98, 28, .75], [.2, .5, 10, .9], [.62, .6, 12, .45], [.92, .55, 16, .2]];
  function draw(ctx, W, H, t, c, ini, img) {
    var p = c.palette, a = t * 2 * Math.PI, gr = ctx.createLinearGradient(W * (.5 - .5 * Math.cos(a)), 0, W * (.5 + .5 * Math.cos(a)), H);
    gr.addColorStop(0, p.from); gr.addColorStop(1, p.to); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    BUB.forEach(function (b) { var k = (t + b[3]) % 1; ctx.beginPath(); ctx.arc(W * b[0], H * (b[1] - k * 1.05), b[2] * W / 360, 0, 7); ctx.fill(); });
    var cx = W / 2, cy = H * .3, r = W * .17;
    ctx.save(); ctx.shadowColor = p.glow; ctx.shadowBlur = 40 + 14 * Math.sin(a); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, 7); ctx.fill(); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
    if (img) { var s = Math.max(2 * r / img.width, 2 * r / img.height); ctx.drawImage(img, cx - img.width * s / 2, cy - img.height * s / 2, img.width * s, img.height * s); }
    else { ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r); ctx.fillStyle = '#15233a'; ctx.font = '700 ' + Math.round(r * .8) + 'px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(ini, cx, cy + 2); }
    ctx.restore();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    var ts = Math.round(W * .085); ctx.font = '700 ' + ts + 'px Georgia,serif';
    var y = cy + r + ts + 28; wrap(ctx, c.plainTitle || c.title, W * .84).forEach(function (l) { ctx.fillText(l, cx, y); y += ts * 1.2; });
    var fs = Math.round(W * .05); ctx.font = '400 ' + fs + 'px system-ui,sans-serif'; y += fs * .6;
    wrap(ctx, c.text, W * .82).forEach(function (l) { ctx.fillText(l, cx, y); y += fs * 1.45; });
    ctx.font = '600 ' + Math.round(W * .035) + 'px system-ui,sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fillText('From everyone at 953 C. Aragon', cx, H - 30);
  }

  // ---- the glass card on a canvas: the saved picture (snapshot) draws it with the same code as the screen ----
  var ease = function (x) { return x < .5 ? 2 * x : 2 - 2 * x; };
  function drawFx(ctx, W, H, t, id) {
    var u = W / 100;
    particles(id).forEach(function (p) {
      var q = frac(t * p.k + p.ph), x = p.x * W, y = p.y * H, a = Math.sin(Math.PI * q); ctx.save(); ctx.translate(x, y);
      if (p.t === 'burst') { ctx.globalAlpha = Math.min(1, (1 - q) * 1.6) * Math.min(1, q * 8); var R = 5 * u * (.2 + 2.2 * q); ctx.fillStyle = '#ffe6a0'; for (var i = 0; i < 8; i++) { var an = i * Math.PI / 4; ctx.beginPath(); ctx.arc(Math.cos(an) * R, Math.sin(an) * R, .6 * u, 0, 7); ctx.fill(); } }
      else if (p.t === 'confetti') { ctx.globalAlpha = Math.min(1, q * 8) * (1 - q * q); ctx.translate(Math.sin(q * 6) * 2 * u, q * 55 * u); ctx.rotate(q * 9); ctx.fillStyle = '#e2c47e'; ctx.fillRect(-.6 * u, -1.1 * u, 1.2 * u, 2.2 * u); }
      else if (p.t === 'glint') { ctx.globalAlpha = a; var g2 = 1.2 * u * (.5 + a), gr2 = ctx.createRadialGradient(0, 0, 0, 0, 0, g2); gr2.addColorStop(0, '#fff'); gr2.addColorStop(1, 'rgba(255,236,170,0)'); ctx.fillStyle = gr2; ctx.fillRect(-g2, -g2, 2 * g2, 2 * g2); }
      else if (p.t === 'ember') { ctx.globalAlpha = Math.min(1, q * 6) * (1 - q); ctx.translate(Math.sin(q * 5 + p.ph * 9) * 2 * u, -q * 30 * u); ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.arc(0, 0, .6 * u, 0, 7); ctx.fill(); }
      else if (p.t === 'steam') { ctx.globalAlpha = .32 * Math.sin(Math.PI * q); var sr = 3 * u * (1 + q), sg = ctx.createRadialGradient(0, -q * 14 * u, 0, 0, -q * 14 * u, sr); sg.addColorStop(0, 'rgba(255,255,255,.8)'); sg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = sg; ctx.fillRect(-sr, -q * 14 * u - sr, 2 * sr, 2 * sr); }
      else if (p.t === 'spark') { ctx.globalAlpha = 1 - q; ctx.strokeStyle = '#ffd77a'; ctx.lineWidth = .35 * u; var L = 3 * u * q; for (var j = 0; j < 6; j++) { var b = j * 1.05 + p.ph * 6; ctx.beginPath(); ctx.moveTo(Math.cos(b) * L * .4, Math.sin(b) * L * .4); ctx.lineTo(Math.cos(b) * L, Math.sin(b) * L); ctx.stroke(); } }
      ctx.restore();
    });
  }
  // time-of-day grades (the same three as the page's CSS): day is the cool one, golden the original, night darker and warm
  var GRADE = { day: 'saturate(.92) hue-rotate(-8deg) brightness(1.04)', golden: '', night: 'brightness(.72) saturate(.9) sepia(.14)' };
  var SERIF = "'Playfair Display',Georgia,serif", SANS = "'Plus Jakarta Sans',system-ui,sans-serif";
  function hasFilter(ctx) { return 'filter' in ctx; }
  // the scene top-aligned and cropped to the card (like background: center top / cover); grade: 'day' | 'golden' | 'night'; pad widens it a little so a blur has no clear edge
  function drawBg(ctx, bg, W, H, grade, pad, dy) {
    pad = pad || 0; dy = dy || 0; var s = Math.max((W + 2 * pad) / bg.width, (H + 2 * pad) / bg.height), dw = bg.width * s, dh = bg.height * s, f = GRADE[grade] || '';
    if (hasFilter(ctx) && f) ctx.filter = f; ctx.drawImage(bg, (W - dw) / 2, dy - pad, dw, dh); if (hasFilter(ctx)) ctx.filter = 'none';
  }
  function clampLines(ctx, text, maxW, n) {
    var l = wrap(ctx, text, maxW); if (l.length <= n) return l; l = l.slice(0, n); var last = l[n - 1];
    while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1).replace(/\s+$/, '');
    l[n - 1] = last + '…'; return l;
  }
  // c: {scene, first, line1Plain, text, date, palette?}; o: {bg (Image or null), img (photo Image or null), ini, grade, night (bool), t (0-1, the clip's clock; the still uses a mid-effect moment), still}
  function paintCard(ctx, W, H, t, c, o) {
    o = o || {}; var u = W / 100, k = W / 375, bg = o.bg, G = GEO, i, night = o.grade === 'night';
    ctx.save(); ctx.fillStyle = '#15233a'; ctx.fillRect(0, 0, W, H);
    if (bg) {
      var z = o.still ? 1 : 1 + .04 * ease(t); ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2); drawBg(ctx, bg, W, H, o.grade); drawFx(ctx, W, H, t, c.scene);
    } else if (c.palette) { var gr = ctx.createLinearGradient(0, 0, W, H); gr.addColorStop(0, c.palette.from); gr.addColorStop(1, c.palette.to); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); }
    ctx.restore();
    // sign: "Happy birthday," then the first name on one line, centred in the sign box
    var first = String(c.first || '').trim() + '!', ns = nameSize(c.first) * u, s1 = 4.4 * u, sg = bg ? signBox(c.scene) : G.sign, bx = sg[0] * W, bw = (sg[2] - sg[0]) * W, by = sg[1] * H, bh = Math.max((sg[3] - sg[1]) * H, s1 * 1.05 + ns * 1.05 + 2 * u), mx = bx + bw / 2;
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff3dc'; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowOffsetY = k; ctx.shadowBlur = 2 * k;
    var top0 = by + (bh - (s1 * 1.05 + ns * 1.05)) / 2;
    ctx.font = 'italic 600 ' + s1 + 'px ' + SERIF; ctx.fillText(c.line1Plain || 'Happy birthday,', mx, top0 + s1 * .95);
    ctx.font = '700 ' + ns + 'px ' + SERIF; var nw = ctx.measureText(first).width, room = bw - 4 * u; if (nw > room) { ns = ns * room / nw; ctx.font = '700 ' + ns + 'px ' + SERIF; }   // a long name shrinks to fit the plank
    ctx.fillText(first, mx, top0 + s1 * 1.05 + ns * .9); ctx.restore();
    // photo: white ring with a gold hairline outside it; the photo fills the disc (v19.1: saved photos are face-framed squares, so no extra zoom); no photo = initials on a gold disc
    var px = G.photo[0] * W, py = G.photo[1] * H, R = G.photo[2] * W, ring = 1.1 * u;
    ctx.save(); ctx.shadowColor = 'rgba(8,16,32,.35)'; ctx.shadowBlur = 5 * u; ctx.shadowOffsetY = 1.5 * u; ctx.fillStyle = 'rgba(217,184,106,.85)'; ctx.beginPath(); ctx.arc(px, py, R + .3 * u, 0, 7); ctx.fill(); ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(px, py, R, 0, 7); ctx.fill();
    var r2 = R - ring; ctx.save(); ctx.beginPath(); ctx.arc(px, py, r2, 0, 7); ctx.clip();
    if (o.img) { var D = 2 * r2, s = Math.max(D / o.img.width, D / o.img.height), w = o.img.width * s, h = o.img.height * s; if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high'; ctx.drawImage(o.img, px - r2 + (D - w) * .5, py - r2 + (D - h) * .3, w, h); }
    else { var gg = ctx.createRadialGradient(px - r2 * .3, py - r2 * .4, 0, px, py, r2 * 1.3); gg.addColorStop(0, '#ecd394'); gg.addColorStop(1, '#c19a4b'); ctx.fillStyle = gg; ctx.fillRect(px - r2, py - r2, 2 * r2, 2 * r2); ctx.fillStyle = '#15233a'; ctx.font = '600 ' + 15 * u + 'px ' + SERIF; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.ini || '', px, py + .5 * u); }
    ctx.restore();
    // glass: the scene again, blurred, under a fading navy (warm brown at night), faded in over its first 30%; message, sign-off and date on it
    var fs = 4.3 * u, lh = fs * 1.55, sig = 4.4 * u, ms = Math.max(10.5 * k, 2.9 * u), x0 = 7 * u;
    ctx.font = '500 ' + fs + 'px ' + SANS; var lines = clampLines(ctx, c.text || '', W - 14 * u, 4), gh = 15 * u + lines.length * lh + 4 * u + sig * 1.2 + 6.2 * u, gt = H - gh;
    var gc = ctx.canvas && ctx.canvas.ownerDocument ? ctx.canvas.ownerDocument.createElement('canvas') : null;
    if (gc) {
      gc.width = W; gc.height = Math.ceil(gh); var gx = gc.getContext('2d'), blur = hasFilter(gx);
      if (bg) { gx.save(); if (blur) gx.filter = (GRADE[o.grade] ? GRADE[o.grade] + ' ' : '') + 'blur(' + 8 * k + 'px) saturate(135%)'; var s3 = Math.max((W + 40 * k) / bg.width, (H + 40 * k) / bg.height); gx.drawImage(bg, (W - bg.width * s3) / 2, -gt - 20 * k, bg.width * s3, bg.height * s3); gx.restore(); }
      var lg = gx.createLinearGradient(0, 0, 0, gh), tint = night ? '28,16,8' : '9,16,31';
      lg.addColorStop(0, 'rgba(' + tint + ',0)'); lg.addColorStop(.34, 'rgba(' + tint + ',' + (night ? .22 : .24) + ')'); lg.addColorStop(1, 'rgba(' + tint + ',' + (night ? .5 : .52) + ')'); gx.fillStyle = lg; gx.fillRect(0, 0, W, gh);
      if (!blur || !bg) { var fb = gx.createLinearGradient(0, 0, 0, gh); fb.addColorStop(0, 'rgba(' + tint + ',0)'); fb.addColorStop(.3, 'rgba(' + tint + ',.5)'); fb.addColorStop(1, 'rgba(' + tint + ',.78)'); gx.fillStyle = fb; gx.fillRect(0, 0, W, gh); } // no blur on this phone: a firmer fade so the words stay readable
      gx.globalCompositeOperation = 'destination-in'; var mk = gx.createLinearGradient(0, 0, 0, gh); mk.addColorStop(0, 'rgba(0,0,0,0)'); mk.addColorStop(.3, '#000'); mk.addColorStop(1, '#000'); gx.fillStyle = mk; gx.fillRect(0, 0, W, gh);
      ctx.drawImage(gc, 0, gt);
    }
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowOffsetY = k; ctx.shadowBlur = 2 * k; ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = '500 ' + fs + 'px ' + SANS;
    for (i = 0; i < lines.length; i++) ctx.fillText(lines[i], x0, gt + 15 * u + i * lh + lh * .5 + fs * .34);
    var fy = gt + 15 * u + lines.length * lh + 4 * u + sig; ctx.fillStyle = '#f0d89c'; ctx.font = 'italic 500 ' + sig + 'px ' + SERIF; ctx.fillText('Cheers from the crew at 953', x0, fy);
    ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.textAlign = 'right'; ctx.font = '600 ' + ms + 'px ' + SANS; if ('letterSpacing' in ctx) ctx.letterSpacing = .08 * ms + 'px'; ctx.fillText(String(c.date || '').toUpperCase(), W - x0, fy); if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.restore();
  }
  function loadBg(id) {
    return new Promise(function (res) {
      if (!id || !SCENES[id]) return res(null);
      var im = new g.Image(), t = setTimeout(function () { res(null); }, 5000);
      im.onload = function () { clearTimeout(t); res(im); }; im.onerror = function () { clearTimeout(t); res(null); };
      im.src = 'assets/bday/' + id + '.webp'; // same origin: the canvas stays clean
    });
  }
  function fontsReady() { try { var d = g.document, f = d && d.fonts; if (!f || !f.load) return Promise.resolve(); return Promise.all([f.load("italic 600 20px 'Playfair Display'"), f.load("700 20px 'Playfair Display'"), f.load("500 20px 'Plus Jakarta Sans'")]).then(function () {}, function () {}); } catch (e) { return Promise.resolve(); } }
  // the card as a picture (PNG, 1080 wide, same shape as the screen): card {scene, first, line1Plain, text, date}, o {ini, photoUrl, grade} -> Promise<Blob>
  function snapshot(card, o) {
    o = o || {};
    return Promise.all([loadPhoto(o.photoUrl), loadBg(card.scene), fontsReady()]).then(function (a) {
      return new Promise(function (resolve, reject) {
        var W = 1080, H = Math.round(W * GEO.aspect), cv = g.document.createElement('canvas'); cv.width = W; cv.height = H;
        try { paintCard(cv.getContext('2d'), W, H, .3, card, { bg: a[1], img: a[0], ini: o.ini || '', grade: o.grade || 'golden', still: true }); cv.toBlob(function (b) { b ? resolve(b) : reject(new Error('The picture could not be made.')); }, 'image/png'); } catch (e) { reject(e); }
      });
    });
  }
  var V = { signBox: signBox, paintCard: paintCard, snapshot: snapshot, loadBg: loadBg, SCENES: SCENES, SCENE_IDS: SCENE_IDS, GEO: GEO, nameSize: nameSize, layout: layout, PALETTES: PALETTES, TEMPLATES: T, greeting: greeting, ordinal: ordinal };
  if (typeof module !== 'undefined' && module.exports) module.exports = V; else g.V182B = V;
})(typeof window !== 'undefined' ? window : globalThis);
