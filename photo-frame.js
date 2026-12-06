/* v19.1: face-framed member photos. Every face in the photo, with head and shoulders, in one square.
   PF.frame(faces, W, H) -> {x, y, s} in px, or null when no face counts (faces = [{x, y, w, h, score}] in px of a W x H photo).
   v23.3 (owner: a group photo shows every face): when the round disc would clip a face of a group, the square grows past the photo (x, y go negative) and square() fills the margin.
   PF.square(img, box) -> a canvas of that square (browser), at most 640 px and never upscaled; the caller encodes it.
   Used on upload (app.dc.html v175cPhoto) and by scripts/frame-member-photos.mjs for the photos already saved. */
(function (root) {
  var MIN = 0.7, WEAK = 0.5, SMALL = 0.45, OUT = 640;   // a face counts at score 0.7 (0.59-0.65 hits on the live photos were a ship hull and the backs of heads); one under 45% of the biggest one's height is a passer-by
  function frame(faces, W, H) {
    if (!(W > 0 && H > 0)) return null;
    var ok = function (a) { return a && a.w > 0 && a.h > 0; };
    var f = (faces || []).filter(function (a) { return ok(a) && a.score >= MIN; });
    if (!f.length) return null;
    var big = Math.max.apply(null, f.map(function (a) { return a.h; }));
    f = f.filter(function (a) { return a.h >= SMALL * big; });
    // two sure faces make a group: a face the photo's edge cuts off (detector score 0.5-0.7) counts too if it is about as big as they are
    if (f.length > 1) { var edge = function (a) { return a.x <= 1 || a.y <= 1 || a.x + a.w >= W - 1 || a.y + a.h >= H - 1; };
      f = f.concat((faces || []).filter(function (a) { return ok(a) && a.score >= WEAK && a.score < MIN && edge(a) && a.h >= 0.7 * big; })); }
    var x0 = Math.min.apply(null, f.map(function (a) { return a.x; })), y0 = Math.min.apply(null, f.map(function (a) { return a.y; })),
      x1 = Math.max.apply(null, f.map(function (a) { return a.x + a.w; })), y1 = Math.max.apply(null, f.map(function (a) { return a.y + a.h; }));
    var uw = x1 - x0, uh = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 + 0.12 * big, m = Math.min(W, H);
    // a lone face is about a third of the square; a group keeps a face-height of room round it; round avatars cut the corners, so the faces' diagonal fits too
    var s = Math.max(uw + 1.6 * big, uh + 2 * big, 3 * big, 1.05 * Math.sqrt(uw * uw + uh * uh) + 0.4 * big);
    s = Math.min(Math.max(s, Math.min(m, Math.max(0.6 * m, 80))), m);   // never zoomed past 125% of a small photo (80 of 100 px), nor past 60% of a big one: past that it only blurs
    var x = Math.min(Math.max(cx - s / 2, 0), W - s), y = Math.min(Math.max(cy - s / 2, 0), H - s);
    // the disc is the circle inside the square: how far the farthest face corner lies from a centre
    var reach = function (px, py) { return Math.max.apply(null, f.map(function (a) { return Math.hypot(Math.max(Math.abs(a.x - px), Math.abs(a.x + a.w - px)), Math.max(Math.abs(a.y - py), Math.abs(a.y + a.h - py))); })); };
    if (f.length > 1 && reach(x + s / 2, y + s / 2) > 0.515 * s) {   // grow round the faces' own centre, never past 1.5 x the photo's long side
      var gx = (x0 + x1) / 2, gy = (y0 + y1) / 2, all = Math.min(Math.ceil(2.04 * reach(gx, gy)), Math.ceil(1.5 * Math.max(W, H)));
      if (all > s) return { x: Math.round(gx - all / 2), y: Math.round(gy - all / 2), s: all }; }
    return { x: Math.round(x), y: Math.round(y), s: Math.floor(s) };
  }
  function square(img, box) {
    var o = Math.min(OUT, box.s), c = document.createElement('canvas'); c.width = c.height = o;
    var g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    var k = o / box.s, W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
    if (box.x < 0 || box.y < 0 || box.x + box.s > W || box.y + box.s > H) {   // margin round the photo: the same picture, enlarged, blurred and dimmed
      var z = Math.max(o / W, o / H) * 1.15; g.fillStyle = '#1d2636'; g.fillRect(0, 0, o, o); g.save();
      if ('filter' in g) { g.filter = 'blur(' + Math.round(o / 24) + 'px) brightness(.75)'; g.drawImage(img, (o - W * z) / 2, (o - H * z) / 2, W * z, H * z); }
      else { var t = document.createElement('canvas'); t.width = t.height = 24; t.getContext('2d').drawImage(img, 0, 0, 24, 24); g.drawImage(t, 0, 0, o, o); g.fillStyle = 'rgba(29,38,54,.25)'; g.fillRect(0, 0, o, o); }   // no ctx.filter (older Safari): a 24 px copy blown up is soft enough
      g.restore(); }
    g.drawImage(img, -box.x * k, -box.y * k, W * k, H * k); return c;
  }
  var PF = { frame: frame, square: square, OUT: OUT };
  if (typeof module === 'object' && module.exports) module.exports = PF; else root.PF = PF;
})(typeof window !== 'undefined' ? window : this);
