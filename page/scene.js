'use strict';
/* A small model railway, drawn on a canvas. Every project is a platform, every thread is a track on it, and time runs to the right.
   Scene knows nothing about files or words: it draws what it is given and reports what was picked. */
const Scene = (() => {
const XX = .965, XY = .15, YX = -.3, YY = .68, TAU = Math.PI * 2;
const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k)), css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

return class {
  constructor(canvas, hooks) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.h = hooks; this.cam = {x: 0, y: 0, z: 1}; this.slabs = []; this.T = 0; this.pointers = new Map(); this.time = 0; this.catAt = -9; this.seen = true;
    this.still = matchMedia('(prefers-reduced-motion: reduce)');
    const at = v => { const r = canvas.getBoundingClientRect(); return [v.clientX - r.left, v.clientY - r.top]; };
    canvas.addEventListener('pointerdown', v => { this.pointers.set(v.pointerId, at(v)); this.moved = 0; this.fly = null; try { canvas.setPointerCapture(v.pointerId); } catch {} });
    canvas.addEventListener('pointermove', v => {
      const p = at(v), old = this.pointers.get(v.pointerId); this.over = v.pointerType == 'mouse';
      if (!old) { this.hover = v.pointerType == 'mouse' ? this.find(...p) : null; canvas.style.cursor = this.hover ? 'pointer' : 'grab'; this.h.hover(this.hover, p); return this.wake(); }
      if (this.pointers.size == 2) { const [a, b] = [...this.pointers.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); this.pointers.set(v.pointerId, p); const [e, f] = [...this.pointers.values()]; this.zoomAt(Math.hypot(e[0] - f[0], e[1] - f[1]) / Math.max(20, d0), (e[0] + f[0]) / 2, (e[1] + f[1]) / 2); this.moved = 99; return; }
      this.moved += Math.hypot(p[0] - old[0], p[1] - old[1]); this.pointers.set(v.pointerId, p);
      if (this.moved > 5) { this.cam.x += p[0] - old[0]; this.cam.y += p[1] - old[1]; this.hold(); canvas.style.cursor = 'grabbing'; this.h.hover(null); this.wake(); }
    });
    const up = v => { const p = this.pointers.get(v.pointerId); this.pointers.delete(v.pointerId); canvas.style.cursor = 'grab'; if (!p || v.type != 'pointerup' || this.moved > 5) return; const hit = this.find(...p); if (hit && hit.cat) { this.catAt = this.time; this.h.cat(); this.wake(); } else if (hit) this.h.pick(hit); };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => { this.over = false; this.hover = null; this.h.hover(null); this.wake(); });
    canvas.addEventListener('wheel', v => { if (!v.ctrlKey && !v.metaKey) return; v.preventDefault(); this.zoomAt(Math.exp(-v.deltaY * .01), ...at(v)); }, {passive: false});
    canvas.addEventListener('dblclick', v => this.zoomAt(1.5, ...at(v), true));
    new ResizeObserver(() => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || w == this.w && h == this.ht) return; this.size(); this.fit(false); }).observe(canvas);
    new IntersectionObserver(a => { this.seen = a.at(-1).isIntersecting; this.wake(); }).observe(canvas);
    new MutationObserver(() => this.wake()).observe(document.documentElement, {attributes: true}); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.wake());
  }
  size() { const w = this.c.clientWidth, h = this.c.clientHeight, r = Math.min(2, devicePixelRatio || 1); this.w = w; this.ht = h; this.c.width = w * r; this.c.height = h * r; this.r = r; }
  colors() { const s = getComputedStyle(this.c), v = n => { this.c.style.color = `var(${n})`; const m = getComputedStyle(this.c).color.match(/[\d.]+/g).map(Number); return m.slice(0, 3); }, key = getComputedStyle(document.body).color + this.c.dataset.k;
    if (this.key == key) return; this.key = key; this.C = {bg: v('--bg'), ink: v('--ink'), mute: v('--mute'), rule: v('--rule'), soft: v('--soft'), stop: v('--stop'), l: [0, 1, 2, 3, 4, 5].map(i => v('--l' + i))}; this.c.style.color = ''; this.dark = this.C.bg[0] < 128; }

  /* slabs: [{id, name, note, a, b, lanes: [{id, name, c, segs: [{b, e, c, kind}], stops: [t]}], links: [{from, t0, to, t1, c}]}] */
  set(slabs, {a, b, one, focus = null, unfold = true}) {
    const keep = new Map(this.slabs.map(s => [s.id, s])); this.one = one; this.a = a; this.b = Math.max(b, a + 36e5); this.T = this.b; this.slabs = slabs; this.focus = focus; this.mark = null; this.hover = null; this.playing = false; this.key = null;
    for (const s of slabs) { const old = !one && keep.get(s.id); s.u = this.still.matches || !unfold ? this.want(s) : old ? old.u : 0; s.lanes.forEach((l, i) => l.i = i); }
    this.h.arrange && this.h.arrange(this.need()); this.size(); this.layout(); this.fit(false); this.wake();
  }
  want(s) { return this.one || s.id === this.focus ? 1 : .24; }
  gap(s) { return (s.lanes.length > 14 ? 34 : s.lanes.length > 8 ? 42 : 54) * Math.max(.04, s.u); }
  depth(s) { return this.gap(s) * s.lanes.length + 26; }
  need() { const s = this.slabs[0], w = this.c.clientWidth; if (!s) return 0;
    if (!this.one) { const us = this.slabs.map(q => q.u); this.slabs.forEach(q => q.u = .24); this.w = w; this.layout(); const [x0, y0, x1, y1] = this.box(this.slabs); this.slabs.forEach((q, i) => q.u = us[i]); return Math.round(clamp((y1 - y0) * Math.min(1.5, (w - 28) / (x1 - x0)) + 40, Math.min(420, w * .95), 640)); } const u = s.u; s.u = 1; const d = this.depth(s), h = 74 + (w - 40 - d * -YX) * XY + d * YY; s.u = u; return Math.round(clamp(h, 250, 640)); }
  layout() {
    const w = this.w || 800;
    if (this.one) { for (const s of this.slabs) { const u = s.u; s.u = 1; s.W = Math.max(250, (w - 36 - this.depth(s) * -YX) / XX); s.u = u; s.ox = s.oy = 0; } return; }
    const cols = w < 620 ? 1 : w < 1000 || this.slabs.length < 5 ? 2 : 3, W = 430, y = Array(cols).fill(0);
    this.slabs.forEach(s => { const k = y.indexOf(Math.min(...y)); s.W = W; s.ox = k * (W + 110); s.oy = y[k] + k * 34 * (y[k] ? 0 : 1); y[k] = s.oy + this.depth(s) * YY + W * XY + 92; });
  }
  box(list) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const s of list) { const d = this.depth(s); x0 = Math.min(x0, s.ox + d * YX); x1 = Math.max(x1, s.ox + s.W * XX); y0 = Math.min(y0, s.oy - 34); y1 = Math.max(y1, s.oy + s.W * XY + d * YY + 32); } return [x0, y0, x1, y1]; }
  goal() { const at = this.slabs.filter(s => s.id === this.focus), list = at.length ? at : this.slabs; if (!list.length) return {x: 0, y: 0, z: 1}; const us = list.map(s => s.u); list.forEach(s => s.u = this.want(s)); if (at.length) this.layout(); const [x0, y0, x1, y1] = this.box(list); list.forEach((s, i) => s.u = us[i]);
    const z = Math.min(this.one ? 1.15 : 1.5, (this.w - 28) / (x1 - x0), (this.ht - 20) / (y1 - y0)); this.zmin = Math.min(.5, z * .8); return {z, x: (this.w - (x0 + x1) * z) / 2, y: (this.ht - (y0 + y1) * z) / 2}; }
  fit(soft = true) { if (!this.w || !this.slabs.length) return; this.layout(); const to = this.goal(); if (!soft || this.still.matches) { this.cam = to; for (const s of this.slabs) if (this.still.matches) s.u = this.want(s); this.layout(); } else this.fly = {from: {...this.cam}, to, t: 0}; this.wake(); }
  aim(id) { this.focus = id; this.fit(); }
  zoomAt(k, x = this.w / 2, y = this.ht / 2, soft) { const z = clamp(this.cam.z * k, this.zmin || .3, 4), f = z / this.cam.z, to = {z, x: x - (x - this.cam.x) * f, y: y - (y - this.cam.y) * f}; if (soft && !this.still.matches) this.fly = {from: {...this.cam}, to, t: 0}; else { this.cam = to; this.hold(); } this.wake(); }
  hold() { const [x0, y0, x1, y1] = this.box(this.slabs), c = this.cam, m = 90; c.x = clamp(c.x, m - x1 * c.z, this.w - m - x0 * c.z); c.y = clamp(c.y, m - y1 * c.z, this.ht - m - y0 * c.z); }
  play(secs) { if (this.T >= this.b) this.T = this.a; this.secs = secs; this.playing = true; this.wake(); }
  stop() { this.playing = false; this.wake(); }
  seek(t) { this.T = clamp(t, this.a, this.b); this.wake(); }

  wake() { if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(t => this.frame(t)); } }
  frame(now) {
    this.raf = 0; if (!this.c.isConnected || !this.c.clientWidth) return; const dt = this.last ? Math.min(60, now - this.last) / 1000 : .016; this.time += dt; let busy = false;
    for (const s of this.slabs) { const to = this.want(s), d = to - s.u; if (Math.abs(d) > .002) { s.u += d * Math.min(1, dt * 6); busy = true; } else s.u = to; }
    if (busy && !this.one) this.layout();
    if (this.fly) { const f = this.fly; f.t = Math.min(1, f.t + dt / .8); const k = ease(f.t); if (this.focus != null && busy) f.to = this.goal(); for (const n of ['x', 'y', 'z']) this.cam[n] = f.from[n] + (f.to[n] - f.from[n]) * k; if (f.t >= 1 && !busy) this.fly = null; busy = true; }
    if (this.playing) { this.T += (this.b - this.a) / this.secs * dt; if (this.T >= this.b) { this.T = this.b; this.playing = false; } this.h.tick(this.T, this.playing); busy = true; }
    this.colors(); this.draw();
    if (this.seen && !document.hidden && (busy || this.time - this.catAt < 2 || this.over && !this.still.matches)) { this.last = now; this.raf = requestAnimationFrame(t => this.frame(t)); }
  }

  /* ---------- geometry ---------- */
  pt(s, x, y, z = 0) { const c = this.cam; return [(s.ox + x * XX + y * YX) * c.z + c.x, (s.oy + x * XY + y * YY - z) * c.z + c.y]; }
  X(s, t) { return 16 + clamp((t - this.a) / (this.b - this.a), 0, 1) * (s.W - 46); }
  Y(s, i) { return 13 + (i + .62) * this.gap(s); }
  find(px, py) {
    const c = this.cam, wx = (px - c.x) / c.z, wy = (py - c.y) / c.z;
    for (const s of [...this.slabs].reverse()) {
      const u = wx - s.ox, v = wy - s.oy, det = XX * YY - XY * YX, x = (u * YY - v * YX) / det, y = (XX * v - XY * u) / det, d = this.depth(s);
      const k = this.cat(s); if (k && Math.hypot(u - (k[0] * XX + k[1] * YX), v - (k[0] * XY + k[1] * YY) + 5) < 14) return {cat: true, slab: s};
      if (x < -6 || x > s.W + 6 || y < -16 || y > d + 8) continue;
      const i = clamp(Math.floor((y - 13) / this.gap(s)), 0, s.lanes.length - 1), lane = s.lanes[i], t = this.a + (x - 16) / (s.W - 46) * (this.b - this.a);
      const near = lane && lane.segs.filter(g => g.b <= this.T && t >= g.b - 9e5 && t <= g.e + 9e5).sort((p, q) => (p.kind != 'main') - (q.kind != 'main'))[0];
      return {slab: s, lane, seg: near, t};
    }
    return null;
  }
  cat(s) { return s === this.slabs[0] ? [s.W - 30, this.depth(s) - 8] : null; }

  /* ---------- drawing ---------- */
  poly(p, fill, line) { const g = this.g; g.beginPath(); p.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = 1; g.stroke(); } }
  block(s, x0, x1, y0, y1, z0, z1, c, a = 1) { const p = (x, y, z) => this.pt(s, x, y, z), dk = this.dark ? [0, 0, 0] : [0, 0, 0], light = c[0] + c[1] + c[2] < 150 ? mix(c, [255, 255, 255], .22) : c;
    this.poly([p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1)], css(mix(c, dk, .34), a)); this.poly([p(x0, y1, z0), p(x1, y1, z0), p(x1, y1, z1), p(x0, y1, z1)], css(mix(c, dk, .16), a)); this.poly([p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)], css(light, a)); }
  line(a, b, c, w, dash) { const g = this.g; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.strokeStyle = c; g.lineWidth = w; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); }
  dot(p, r, fill, line, w = 2) { const g = this.g; g.beginPath(); g.ellipse(p[0], p[1], r, r * .78, 0, 0, TAU); g.fillStyle = fill; g.fill(); if (line) { g.strokeStyle = line; g.lineWidth = w; g.stroke(); } }
  words(text, p, px, c, {bold, max = 1e9, flat, align = 'left'} = {}) { const g = this.g; g.save(); g.translate(...p); if (!flat) g.transform(1, XY / XX, 0, 1, 0, 0); g.font = `${bold ? 600 : 400} ${px}px "Libre Franklin",sans-serif`; g.textAlign = align; g.textBaseline = 'alphabetic'; let t = text; if (g.measureText(t).width > max) { while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1); t = t.trimEnd() + '…'; } g.fillStyle = c; g.fillText(t, 0, 0); g.restore(); }
  person(s, x, y, z, c, {sit, hop = 0, a = 1} = {}) { const k = this.cam.z, g = this.g, [px, py] = this.pt(s, x, y, z + hop), h = (sit ? 5 : 8) * k, w = 3 * k; if (k < .45) return;
    if (!hop && !z) { g.fillStyle = css([0, 0, 0], .16 * a); g.beginPath(); g.ellipse(px + 1.5 * k, py, 4 * k, 1.7 * k, 0, 0, TAU); g.fill(); }
    g.fillStyle = css(c, a); g.beginPath(); g.roundRect(px - w, py - h, w * 2, h, [w, w, k, k]); g.fill(); g.beginPath(); g.arc(px, py - h - 2.6 * k, 2.9 * k, 0, TAU); g.fillStyle = css(this.dark ? [226, 214, 200] : [214, 186, 160], a); g.fill(); g.strokeStyle = css(c, a); g.lineWidth = Math.max(.8, k); g.stroke(); }
  draw() {
    const g = this.g; g.setTransform(this.r, 0, 0, this.r, 0, 0); g.clearRect(0, 0, this.w, this.ht); g.lineCap = 'butt'; g.lineJoin = 'round';
    for (const s of this.slabs) this.slab(s);
  }
  slab(s) {
    const C = this.C, k = this.cam.z, d = this.depth(s), p = (x, y, z) => this.pt(s, x, y, z), g = this.g, hot = this.hover && this.hover.slab === s, dim = this.focus != null && this.focus !== s.id && !this.one ? .35 : 1;
    g.globalAlpha = dim;
    const sh = [p(8, d + 10, -10), p(s.W + 12, d + 10, -10), p(s.W + 12, 10, -10), p(8, 10, -10)]; this.poly(sh, css([0, 0, 0], this.dark ? .35 : .07));
    this.block(s, 0, s.W, 0, d, -9, 0, mix(C.soft, C.rule, hot && !this.one ? .55 : .18));
    this.line(p(0, d - 5), p(s.W, d - 5), css(C.rule), Math.max(1, 2 * k));
    /* hours */
    const H = 36e5, span = (this.b - this.a) / H, wide = s.W * k / span, step = [1, 2, 3, 4, 6, 12].find(n => n * wide > 50) || 24;
    for (let t = this.a; t <= this.b + 1; t += H) { const n = Math.round((t - this.a) / H), on = n % step == 0; if (!on && wide < 14) continue; const x = this.X(s, t); this.line(p(x, 0), p(x, d), css(C.rule, on ? 1 : .5), 1); if (on && (this.one || k > .8)) this.words(this.h.clock(t), (q => [q[0], q[1] + 22 * Math.max(.9, Math.min(1.1, k))])(p(x, d)), 13, css(C.mute), {flat: true, align: 'center'}); }
    if (!this.one) { const q = p(2, 0); this.words(s.name, [q[0], q[1] - 11], clamp(17 * k, 14, 20), css(C.ink), {bold: true, max: s.W * k * .72}); g.font = `600 ${clamp(17 * k, 14, 20)}px "Libre Franklin",sans-serif`; const nw = Math.min(s.W * k * .72, g.measureText(s.name).width) + 12; if (nw + 90 < (s.W - 40) * k) this.words(s.note, [q[0] + nw, q[1] - 11 + nw * XY / XX], 13, css(C.mute)); }
    const gap = this.gap(s), open = clamp((s.u - .55) / .4, 0, 1), names = gap * YY * k > 17 && open > .05;
    /* takeovers lie under the trains */
    for (const l of s.links) if (l.t1 <= this.T) { const a = p(this.X(s, l.t0), this.Y(s, l.from), 1), b = p(this.X(s, l.t1), this.Y(s, l.to), 1); this.line(a, b, css(C.l[l.c], .9), Math.max(1.5, 3 * k), [5 * k, 4 * k]); if (this.over || this.playing) { const f = (this.time * .7) % 1; this.dot([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], 3.4 * k, css(C.l[l.c])); } }
    s.lanes.forEach((l, i) => this.lane(s, l, i, gap, open, names));
    /* a lamp, a clock that follows the replay, and a cat */
    const cx = s.W - 16, cy = 9, night = this.h.hour(this.T), lit = night < 7 || night >= 19; this.line(p(cx, cy), p(cx, cy, 34), css(C.mute), Math.max(1, 1.8 * k)); const q = p(cx, cy, 40), r = 8.5 * k; g.beginPath(); g.arc(...q, r, 0, TAU); g.fillStyle = css(lit ? mix(C.bg, [255, 214, 120], this.dark ? .5 : .35) : C.bg); g.fill(); g.strokeStyle = css(C.ink); g.lineWidth = Math.max(1, 1.6 * k); g.stroke();
    const hand = (f, n) => this.line(q, [q[0] + Math.sin(f * TAU) * r * n, q[1] - Math.cos(f * TAU) * r * n], css(C.ink), Math.max(1, 1.3 * k)); hand(night / 12, .5); hand(night % 1, .78);
    const cat = this.cat(s); if (cat) { const up = this.time - this.catAt < 2 ? Math.abs(Math.sin((this.time - this.catAt) * 6)) * 5 * Math.max(0, 1 - (this.time - this.catAt) / 2) : 0, [x, y] = p(cat[0], cat[1], up), f = css(C.ink), awake = this.time - this.catAt < 2; g.fillStyle = f;
      g.beginPath(); g.ellipse(x, y - 3.2 * k, 6.4 * k, 3.6 * k, 0, 0, TAU); g.fill(); g.beginPath(); g.arc(x - 5.6 * k, y - (awake ? 8.5 : 5) * k, 3 * k, 0, TAU); g.fill();
      const hy = y - (awake ? 8.5 : 5) * k; for (const e of [-1, 1]) { g.beginPath(); g.moveTo(x - 5.6 * k + e * 2.8 * k, hy - .6 * k); g.lineTo(x - 5.6 * k + e * 2.4 * k, hy - 5 * k); g.lineTo(x - 5.6 * k, hy - 2.6 * k); g.fill(); }
      g.beginPath(); g.moveTo(x + 5.5 * k, y - 3 * k); g.quadraticCurveTo(x + 11 * k, y - 2 * k, x + 10 * k, y - (7 + Math.sin(this.time * 2.4) * 2) * k); g.strokeStyle = f; g.lineWidth = 2 * k; g.lineCap = 'round'; g.stroke(); g.lineCap = 'butt'; }
    g.globalAlpha = 1;
  }
  lane(s, l, i, gap, open, names) {
    const C = this.C, k = this.cam.z, p = (x, y, z) => this.pt(s, x, y, z), y = this.Y(s, i), g = this.g, T = this.T, base = g.globalAlpha, off = this.mark != null && this.mark !== l.id; if (off) g.globalAlpha = base * .28;
    const on = this.mark === l.id || this.hover && this.hover.lane === l, main = l.segs.filter(x => x.kind == 'main'), first = this.X(s, l.segs[0] ? Math.min(...l.segs.map(x => x.b)) : l.stops[0]), last = this.X(s, Math.max(...l.segs.map(x => x.e), ...l.stops));
    if (on && s.u > .6) this.poly([p(3, y - gap * .62), p(s.W - 3, y - gap * .62), p(s.W - 3, y + gap * .38), p(3, y + gap * .38)], css(C.bg, .85));
    if (names) { const px = clamp(13.5 * k, 13, 16), room = Math.min(260, (s.W - 22) * k * XX); g.font = `600 ${px}px "Libre Franklin",sans-serif`; const q = p(Math.max(4, Math.min(first, s.W - 26 - Math.min(room, g.measureText(l.name).width) / k / XX)), y); g.globalAlpha *= open; this.words(l.name, [q[0] + 5 * k, q[1] - 18.5 * k], px, css(on ? C.ink : mix(C.ink, C.mute, .55)), {bold: on, max: room}); g.globalAlpha = off ? base * .28 : base; }
    /* rails and sleepers */
    if (s.u > .5 && k > .5) for (let x = first; x <= last; x += 7) this.line(p(x, y - 3.4), p(x, y + 3.4), css(C.mute, .28 * open), Math.max(.7, 1.2 * k));
    this.line(p(first, y), p(last, y), css(C.mute, .55), 1);
    const bar = (a, b, yy, w, z, c) => b > a && this.block(s, a, b, yy - w, yy + w, 0, z, c);
    for (const x of l.segs) { if (x.kind == 'main' || x.b > T) continue; const a = this.X(s, x.b), b = Math.max(a + 3, this.X(s, Math.min(x.e, T))), yy = y + (x.kind == 'sub' ? .17 : .27) * gap; if (s.u > .6) this.line(p(a - 5, y), p(a, yy), css(C.l[x.c]), Math.max(1, 1.8 * k)); bar(a, b, yy, 1.3 * Math.max(.5, s.u), 2, C.l[x.c]); if (x.e > T && s.u > .6) bar(b - 5, b + 4, yy, 2.4, 6, C.l[x.c]); }
    for (const x of main) if (x.b <= T) { const a = this.X(s, x.b); bar(a, Math.max(a + 3, this.X(s, Math.min(x.e, T))), y, 2.6 * Math.max(.6, s.u), 3, C.l[x.c]); }
    if (k > .55 && s.u > .6) for (const x of main) if (x.b <= T) this.dot(p(this.X(s, x.b), y, 3), 4.2 * k, css(C.bg), css(C.l[x.c]), Math.max(1.4, 2 * k));
    const halt = l.stops.filter(t => t <= T); for (const t of halt) { const x = this.X(s, t) + 3, u = s.u > .6 ? 1 : .7; this.block(s, x - 1.2, x + 1.2, y - 8 * u, y + 8 * u, 0, 9 * u, C.stop); if (s.u > .6) { this.line(p(x, y - 8), p(x, y - 8, 24), css(C.mute), Math.max(1, 1.6 * k)); const q = p(x, y - 8, 26), fresh = this.playing && T - t < (this.b - this.a) * .06; if (fresh) this.dot(q, (7 + Math.sin(this.time * 12) * 2) * k, css(C.stop, .25)); this.dot(q, 3.8 * k, css(C.stop)); } }
    /* one train per thread: it drives while the thread works and waits where the work stopped */
    const run = main.filter(x => x.b <= T); let cur = run.length ? run.reduce((a, b) => b.e > a.e || b.b > a.b ? b : a) : null; if (!cur) { g.globalAlpha = base; return; }
    const live = run.find(x => T < x.e), next = main.filter(x => x.b > T).sort((a, b) => a.b - b.b)[0]; if (live) cur = live;
    let t = Math.min(T, cur.e); if (!live && next) { const ride = Math.min(next.b - cur.e, 18e5), f = clamp((T - next.b + ride) / ride, 0, 1); t = cur.e + (next.b - cur.e) * ease(f); }
    const blocked = !live && halt.length && halt.at(-1) >= cur.e - 6e4, head = this.X(s, t) - (blocked ? 1 : 0), col = C.l[cur.c], size = s.u > .6 ? 1 : .62, len = 24 * size, tail = Math.max(2, head - len), hw = 4.6 * size, top = 11 * size;
    this.block(s, tail, head, y - hw, y + hw, 2, top, col); const pane = live ? (this.dark ? [40, 36, 20] : [255, 226, 150]) : mix(col, this.dark && cur.c == 0 ? [0, 0, 0] : [255, 255, 255], .55);
    if (k > .5) for (let w = 0; w < 4; w++) { const a = tail + (2.4 + w * 5.4) * size, b = a + 3.2 * size; if (b > head - 1) break; this.poly([p(a, y + hw, top - 2.2 * size), p(b, y + hw, top - 2.2 * size), p(b, y + hw, top - 5.6 * size), p(a, y + hw, top - 5.6 * size)], css(pane)); }
    if (s.u > .6) { const n = l.segs.filter(x => x.kind == 'sub' && x.b <= T && T < x.e).length, bob = live && (this.playing || this.over) ? Math.abs(Math.sin(this.time * 5 + i)) * 1.6 : 0; const body = cur.c == 0 && this.dark ? C.ink : col;
      if (live) { this.person(s, (tail + head) / 2, y, top, body, {hop: bob}); for (let j = 0; j < Math.min(3, n); j++) this.person(s, tail + 4 + j * 7, y, top, mix(body, C.mute, .5), {hop: Math.abs(Math.sin(this.time * 5 + j * 2)) * 1.4}); }
      else this.person(s, head + 8, y + gap * .12 + 2, 0, body, {sit: blocked}); }
    g.globalAlpha = base;
  }
};
})();
