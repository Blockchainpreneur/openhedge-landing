/* ============================================================================
   econ — "TWO HALVES, ONE SPARK"

   ONE 3D object exists on this page: the disc from the brand mark, cut by its
   seam, with the spark carved out as negative space. Every card is a different
   STATE of that same object. The world is a single fixed WebGL canvas that
   renders ONLY inside each card's stage rect (scissor + viewport), so every
   dark moment on this page is a real aperture cut through the light paper.
   ========================================================================= */
import * as THREE from 'three';
import { createFrameLoop, bindGraphicsLifecycle, resizeDrawingBuffer, preserveReadAnchor, createResizeHandler } from './graphics-runtime.mjs?v=mobile-stability-31';

/* LOW_POWER is declared at the TOP of the module on purpose: module-level code
   below reads it, and a `const` referenced before its declaration throws on the
   temporal dead zone rather than reading undefined. */
const TOUCH_DEVICE = matchMedia('(pointer: coarse)').matches;
const LOW_POWER = TOUCH_DEVICE || (navigator.hardwareConcurrency || 4) <= 4
  || /Android|iPhone|iPad/i.test(navigator.userAgent)
  || (navigator.deviceMemory || 8) <= 4;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
let enhanced = false;
const NARROW = () => innerWidth <= 860;
/* Every visible aperture is a full scene pass with MSAA on, so pixel ratio is
   the single most expensive knob on this page — which is exactly why it must
   not be a DEVICE CLASS. The flat 1.1 this replaces was applied to anything the
   user-agent called a phone, and it was calibrated against a DESKTOP aperture
   (557x539) then spent on a mobile one that is 36% of that area. Measured
   before the change: the drawing buffer was 429x928 on a 1170x2532 screen —
   13.4% of the display's pixels — on a device reporting devicePixelRatio 3.
   The budget is the same total fragment count either way, solved for whichever
   viewport is actually there: 1.296M CSS px x 1.45^2 = 2.7M. On 1440x900 that
   returns 1.45 exactly, so the desktop build is byte-identical; on 390x844 it
   returns 2.75 and the same phone renders ~6x the pixels for the same cost. */
const PX_BUDGET = LOW_POWER ? 1.5e6 : 2.7e6;
const dprCap = () => Math.max(1, Math.min(devicePixelRatio || 1, 2.75,
  Math.sqrt(PX_BUDGET / Math.max(1, innerWidth * innerHeight))));

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sat = v => clamp(v, 0, 1);
const smooth = t => (t = sat(t), t * t * (3 - 2 * t));
const mulberry32 = s => () => (s |= 0, s = s + 0x6D2B79F5 | 0,
  (t => (t = Math.imul(t ^ t >>> 15, 1 | t), t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t,
    ((t ^ t >>> 14) >>> 0) / 4294967296))(s));

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* The supplied globe emblem, extruded in two halves for the original motion.
   Each half contains the circular rim, elliptical meridian and central axis.
   The curves are analytic; there is no raster texture or sampled screenshot. */
function globeHalf(upper) {
  const start = upper ? 0 : Math.PI;
  const end = upper ? Math.PI : Math.PI * 2;
  const arc = (rx, ry, innerRx, innerRy) => {
    const shape = new THREE.Shape();
    shape.absellipse(0, 0, rx, ry, start, end, false, 0);
    shape.lineTo(innerRx * Math.cos(end), innerRy * Math.sin(end));
    shape.absellipse(0, 0, innerRx, innerRy, end, start, true, 0);
    shape.closePath();
    return shape;
  };
  const axis = new THREE.Shape();
  const height = upper ? 1 : -1;
  axis.moveTo(-.074, 0);
  axis.lineTo(.074, 0);
  axis.lineTo(.074, height);
  axis.lineTo(-.074, height);
  axis.closePath();
  return [arc(1, 1, .852, .852), arc(.593, 1, .444, .852), axis];
}

/* ════════════════════════════════════════════════════════════════════════
   2. NATIVE SCROLL — ANIMATION POSITION
   ════════════════════════════════════════════════════════════════════════ */
class Scroller {
  constructor() {
    this.current = this.prev = window.scrollY;
    this.vel = 0; this.skew = 0; this.max = 0; this.stops = [];

    // Native wheel, touch, momentum and keyboard scrolling remain untouched.
    // Only explicit section links position the document; frames merely read it.
    document.addEventListener('click', e => {
      if (!enhanced || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest('a[href^="#"]');
      if (!a || !this.goToHash(a.getAttribute('href'), true)) return;
      e.preventDefault();
      if (location.hash !== a.getAttribute('href')) history.pushState(null, '', a.getAttribute('href'));
    });
    addEventListener('hashchange', () => this.goToHash(location.hash));
    addEventListener('popstate', () => this.goToHash(location.hash));
  }
  goToHash(hash, focus = false) {
    if (!enhanced) return false;
    let id;
    try { id = decodeURIComponent(hash.slice(1)) || this.cardEls?.[0]?.id; } catch { return false; }
    const el = document.getElementById(id);
    if (!el) return false;
    const card = el.closest?.('.card') || el;
    const index = this.cardEls?.indexOf(card) ?? -1;
    if (index < 0) return false;
    window.scrollTo({ top: this.stops[index], behavior: 'auto' });
    this.current = this.prev = clamp(window.scrollY, 0, this.max);
    if (focus) el.focus({ preventScroll: true });
    return true;
  }
  measure(cards) {
    this.cardEls = cards.map(c => c.el);
    for (const el of this.cardEls) el.tabIndex = -1;
    this.max = Math.max(0, document.scrollingElement.scrollHeight - innerHeight);
    // These positions are for section links and animation timing, never snaps.
    const HEAD = $('#hd').offsetHeight + 32;
    this.stops = cards.map(c => clamp(
      c.el.offsetHeight + HEAD > innerHeight
        ? c.el.offsetTop - HEAD
        : Math.min(c.el.offsetTop + c.el.offsetHeight / 2 - innerHeight / 2,
                   c.el.offsetTop - HEAD),
      0, this.max));
    if (!this.hashReady) {
      this.hashReady = true;
      this.goToHash(location.hash);
    }
  }
  update() {
    const now = performance.now();
    const dt = Math.min(64, Math.max(1, now - (this._t ?? now - 16.667))); this._t = now;
    const rate = e => 1 - Math.pow(1 - e, dt / 16.667);
    this.current = clamp(window.scrollY, 0, this.max);
    this.vel = (this.current - this.prev) * (16.667 / dt); this.prev = this.current;
    this.skew = lerp(this.skew, clamp(this.vel * .05, -3.2, 3.2), rate(.12));
  }
}

/* ════════════════════════════════════════════════════════════════════════
   3. CARDS — the six zones, the entry law, the rail
   ════════════════════════════════════════════════════════════════════════ */
const GEO = .32;   // ONE geometry window, page-wide

class Cards {
  constructor(scroller) {
    this.s = scroller;
    this.list = $$('.card').map((el, i) => ({
      el, i, id: el.id,
      state: el.dataset.state, tone: el.dataset.tone,
      stage: $('.c-stage', el),
      head: $('.c-head', el),
      rail: $$('.c-rail li', el),
      me: $$('.c-rail li', el).findIndex(l => l.hasAttribute('data-me')),
      top: 0, h: 0, p: 0, g: 0, lit: -1, split: false, on: false,
    }));
    this.hd = $('#hd');
    this.measure();
  }
  measure() {
    document.documentElement.style.setProperty('--header-clearance', `${this.hd.offsetHeight + 16}px`);
    for (const c of this.list) { c.top = c.el.offsetTop; c.h = c.el.offsetHeight; }
    this.s.measure(this.list);
    /* The p a card actually HAS when the feed is settled on it. It is .5 for
       every interior card and it is NOT .5 for the first and the last, because
       the scroll range is clamped at both ends — measured .459 on both. Every
       window that was written to complete at a literal .5 therefore under-ran
       on exactly those two cards: the rail on card 09 lit 7 of 9 steps and
       stopped one short of the chapter the reader was standing in, and the
       fine strip sat at 66% opacity. The windows are anchored to this instead. */
    for (const c of this.list) {
      const st = this.s.stops[this.list.indexOf(c)];
      c.ps = st === undefined ? .5 : sat((st + innerHeight - c.top) / (c.h + innerHeight));
    }
  }
  /* split into WORD boxes first, then letters inside them. Splitting straight
     to letters emits one inline-block per character with no legal break at the
     spaces, so the line breaker breaks inside words instead. */
  split(c) {
    if (c.split) return; c.split = true;
    // The rotating hero keeps two naturally wrapping, overlapping phrases.
    if (c.head.hasAttribute('data-rotating') || c.head.hasAttribute('data-stable')) return;
    // Keep the original sentence intact for assistive technology while glyphs animate.
    c.head.setAttribute('aria-label', c.head.textContent.trim());
    /* the display size answers the sentence's own length before anything is
       measured: a 76-character statement set at the same size as a 31-character
       one either overruns the card or breaks into a column of single words */
    const chars = c.head.textContent.trim().length;
    c.el.style.setProperty('--hs', (Math.min(1, Math.max(.68, 27 / chars + .42))).toFixed(3));
    const words = c.head.textContent.split(/(\s+)/);
    c.head.textContent = '';
    /* A FIXED per-letter delay makes the stagger a function of length, which
       is the wrong dependency: at 22ms the 76-character statement on 07 was
       still assembling 2.5s after its card settled — measured as letters
       caught mid-transform in the settled capture. The stagger now has a
       BUDGET, so every headline finishes in the same time no matter how long
       it is, and short ones keep the full cadence. */
    const step = Math.min(22, 620 / Math.max(1, chars));
    let n = 0;
    for (const w of words) {
      if (!w.trim()) { c.head.append(document.createTextNode(' ')); continue; }
      const box = document.createElement('span');
      box.className = 'w';
      box.setAttribute('aria-hidden', 'true');
      for (const ch of w) {
        const l = document.createElement('span');
        l.className = 'l'; l.textContent = ch;
        l.style.animationDelay = (n++ * step).toFixed(1) + 'ms';
        box.appendChild(l);
      }
      c.head.appendChild(box);
    }
    // Short section headings reflow naturally at every viewport width.
    if (c.el.id !== 'top') return;
    /* `text-wrap:balance` is set in the stylesheet and does NOTHING here:
       Chromium abandons balancing the moment a line is made of atomic inlines,
       which is exactly what a per-letter split produces. So balance it by hand.

       The first attempt shrank the box while the line count held. That is a
       NO-OP by construction and measured as one: identical line lengths
       231/373/248/195 before and after, delta 0 on every line. Narrowing a box
       can only ever preserve the break points the browser already chose, and
       the floor of the search is the longest single word ("disagreement",
       373px), so the search converges straight back to the original width.
       Moving a word between lines requires CHOOSING the breaks.

       So: read the word advances, take the natural line count, and run an
       exact minimum-sum-of-squared-slack break over it (N is under a dozen
       words, so the O(N^2 * lines) DP is free), then emit each computed line
       as its own block. The letters stay descendants of .c-head, so the
       cascade and the stagger are untouched. */
    c.head.style.width = '';
    const boxes = [...c.head.querySelectorAll('.w')];
    const rows = () => { const t = new Set(); for (const b of boxes) t.add(Math.round(b.getBoundingClientRect().top)); return t.size; };
    const full = c.head.getBoundingClientRect().width, want = rows();
    if (boxes.length < 2 || want < 2) return;

    const wd = boxes.map(b => b.getBoundingClientRect().width);
    /* the space advance, measured off the real layout rather than guessed:
       the first two boxes that share a line give it exactly */
    let sp = 0;
    for (let i = 1; i < boxes.length && !sp; i++) {
      const a = boxes[i - 1].getBoundingClientRect(), b = boxes[i].getBoundingClientRect();
      if (Math.round(a.top) === Math.round(b.top)) sp = b.left - a.right;
    }
    if (!(sp > 0)) sp = wd[0] / Math.max(1, boxes[0].textContent.length) * .42;

    const N = wd.length;
    const pre = [0];
    for (let i = 0; i < N; i++) pre.push(pre[i] + wd[i]);
    const lineW = (a, b) => pre[b] - pre[a] + (b - a - 1) * sp;   // words [a, b)
    const ideal = (pre[N] + (N - 1) * sp - (want - 1) * sp) / want;
    const INF = Infinity;
    // cost[k][i] = best cost breaking the first i words into k lines
    const cost = [], back = [];
    for (let k = 0; k <= want; k++) { cost.push(new Array(N + 1).fill(INF)); back.push(new Array(N + 1).fill(-1)); }
    cost[0][0] = 0;
    for (let k = 1; k <= want; k++) {
      for (let i = k; i <= N; i++) {
        for (let j = k - 1; j < i; j++) {
          if (cost[k - 1][j] === INF) continue;
          const w = lineW(j, i);
          // a line may not overflow the column unless it is a single long word
          if (w > full + .5 && i - j > 1) continue;
          const d = w - ideal, v = cost[k - 1][j] + d * d;
          if (v < cost[k][i]) { cost[k][i] = v; back[k][i] = j; }
        }
      }
    }
    if (cost[want][N] === INF) return;            // no legal break: leave it alone
    const cuts = [N];
    for (let k = want, i = N; k > 0; k--) { i = back[k][i]; cuts.push(i); }
    cuts.reverse();

    const frag = document.createDocumentFragment();
    let widest = 0;
    for (let k = 0; k < want; k++) {
      const ln = document.createElement('span');
      ln.className = 'ln';
      for (let i = cuts[k]; i < cuts[k + 1]; i++) {
        if (i > cuts[k]) ln.append(document.createTextNode(' '));
        ln.appendChild(boxes[i]);
      }
      widest = Math.max(widest, lineW(cuts[k], cuts[k + 1]));
      frag.appendChild(ln);
    }
    c.head.textContent = '';
    c.head.appendChild(frag);
    c.head.style.width = Math.ceil(widest + 1) + 'px';
  }
  update() {
    const y = this.s.current, vh = innerHeight;
    let active = this.list[0], bd = Infinity;
    for (const c of this.list) {
      const raw = (y + vh - c.top) / (c.h + vh);
      const p = sat(raw);
      c.p = REDUCED ? (raw > 0 && raw < 1 ? 1 : p) : p;
      const d = Math.abs(c.top + c.h / 2 - (y + vh / 2));
      if (d < bd) { bd = d; active = c; }

      /* ORDERING. The skill's windows (geometry 0-.32, copy .42+, fine .5+)
         were written for a page you scroll past, where a card is read around
         p = .6-.7. This is a feed: the scroll SETTLES with the card centred,
         at p = .5, and anything that only completes later would never be seen
         finished. So the geometry window is kept LITERAL — 0-.32 of travel,
         one window page-wide, mirrored on exit — and copy and fine are moved
         to sit between it and the settle. The law that matters is the ORDER,
         and it is intact: geometry, then copy, then fine, all read at rest.
         (An earlier version compressed geometry into read space too; that put
         the card fully materialised at p = .16, with 240px of it on screen.) */
      const win = (v, a, b) => sat((v - a) / (b - a));
      const ex = 1 - c.p;
      c.g = REDUCED ? 1 : Math.min(win(c.p, 0, GEO), win(ex, 0, GEO));
      if (c.g <= 0 && !c.on) { if (c.el.style.getPropertyValue('--g') !== '0') this.write(c, 0, 0, 0, 0, 0); continue; }
      const k = (c.ps === undefined ? .5 : c.ps) - .5;   // this card's own settle
      const cc = REDUCED ? 1 : Math.min(win(c.p, .33 + k, .45 + k), win(ex, .13, .25));
      const f = REDUCED ? 1 : Math.min(win(c.p, .40 + k, .49 + k), win(ex, .10, .20));
      /* The rail fills to the card's own chapter BY THE SETTLE, not by the
         exit. It used to run .26->.94: a settled card sits at p = .5, which
         gave rl = .35 and lit round(.35 * (me+1)) steps — 2 of 5 on markets,
         3 of 8 on networks. The one element carrying narrative position was
         stating a false position at exactly the moment it is read. */
      const rl = REDUCED ? 1 : win(c.p, .26 + k, .50 + k);
      this.write(c, c.p, c.g, cc, f, rl);

      if (cc > .02 && !c.on) { c.on = true; this.split(c); c.head.classList.add('on'); }
      if (cc <= .001 && c.on && c.p < .42) { c.on = false; c.head.classList.remove('on'); }

      /* the rail lights THROUGH the card's own position and never beyond —
         lighting chapters the reader has not reached is false information */
      const want = c.me < 0 ? 0 : Math.round(rl * (c.me + 1));
      if (want !== c.lit) {
        c.lit = want;
        c.rail.forEach((li, k) => li.classList.toggle('lit', k < want));
      }
    }
    this.active = active;
  }
  write(c, p, g, cc, f, rl) {
    const values = { '--p': p.toFixed(4), '--g': g.toFixed(4), '--c': cc.toFixed(4), '--f': f.toFixed(4), '--rl': rl.toFixed(4), '--sk': this.s.skew.toFixed(2) + 'deg' };
    const previous = c.css || (c.css = {});
    for (const [key, value] of Object.entries(values)) {
      if (previous[key] === value) continue;
      c.el.style.setProperty(key, value);
      previous[key] = value;
    }
  }

}

/* ════════════════════════════════════════════════════════════════════════
   4. THE WORLD
   ════════════════════════════════════════════════════════════════════════ */
const DOME = .62;
const AX = { blue: 0x008CFF, violet: 0x008CFF, amber: 0xFFB43C };

/* ════════════════════════════════════════════════════════════════════════
   THE HERO'S GLASS — one procedural field, evaluated twice
   ────────────────────────────────────────────────────────────────────────
   The backdrop and the inside of the glass call the SAME function. That is
   the whole trick: because the wall behind the mark is procedural rather than
   a rendered image, a refracted ray can be marched to it analytically and the
   field evaluated at the hit. Three rays at three IORs give real chromatic
   dispersion — colour that comes out of the geometry instead of being painted
   on top of it — for one pass, no render target, and no interaction with the
   per-card scissor rect that `MeshPhysicalMaterial.transmission` would have
   had to survive.
   ════════════════════════════════════════════════════════════════════════ */
const GLSL_FIELD = `
uniform sampler2D uN;
uniform float uPale;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
/* The field is a TILEABLE TEXTURE, not arithmetic. Two octaves of value noise
   cost 4 hash evaluations each and groundAt wants two of them, so a fragment of
   glass — which samples the field three times, once per wavelength — was paying
   48 hashes. Measured: the hero pinned to a flat 30.1fps at every sample on
   mobile, which is vsync halving, not load. Two texture fetches reproduce the
   same drifting field for six fetches a fragment instead. */
float fN(vec2 p){ return texture2D(uN, p).r; }
float shadeOf(vec2 q, float t){
  float d1 = fN(q * 0.055 + vec2(t * 0.0016, t * 0.0011));
  float d2 = fN(q * 0.129 - vec2(t * 0.0012, t * 0.0019));
  return smoothstep(0.24, 0.80, d1 * 0.70 + d2 * 0.32);
}
/* ROUND 11 — the reference is BLACK, and that inverts what the ground is FOR.
   On a pale wall the ground was the thing the glass refracted, so it had to
   carry structure and a bright pool under the copy. On black there is nothing
   to refract: the only light in the scene is the beam, so the ground's whole
   job is to be a void that the beam and the silhouette can read against. Same
   two-octave field, a hundredth of the amplitude. */
vec3 groundAt(vec2 q, float t){
  float sh = shadeOf(q, t);
  vec3 dark = mix(vec3(0.006, 0.007, 0.013), vec3(0.026, 0.028, 0.046), sh);
  /* The hero's light presentation uses this identical field as a pale
     photographic backdrop. The motion, ray paths and geometry do not branch;
     only the surface the rays sample changes luminance. */
  vec3 pale = mix(vec3(0.988), vec3(1.0), sh);
  /* one cold pool where the beam enters, so the left edge is not a dead flat */
  vec2 k = q - vec2(-3.10, -0.60);
  vec3 pool = vec3(0.030, 0.040, 0.075) * exp(-dot(k, k) * 0.030);
  return mix(dark + pool, pale + pool * 0.42, uPale);
}
`;
/* One analytical light path, evaluated by the visible beam and the glass.
   The ray enters from the upper right and bends down at the crystal. */
const GLSL_BEAM = `
vec3 spectrum(float x){
  x = clamp(x, 0.0, 1.0);
  return mix(vec3(0.06, 0.44, 0.85), vec3(0.72, 0.87, 1.0), x);
}
vec4 beamAt(vec2 q, float t, float ay){
  float x = q.x, y = q.y;
  float xin = -0.45;
  float kx = x - xin;
  float incoming = smoothstep(xin - 0.12, xin + 0.13, x);
  float aft = 1.0 - incoming;
  float axis = ay + kx * mix(5.2, 0.36, incoming);
  float dy = y - axis;
  float sprd = mix(0.028, 0.11, aft * aft);
  float band = exp(-(dy * dy) / (2.0 * sprd * sprd));
  vec3 sp = spectrum(dy / (sprd * 2.1) + 0.5);
  sp = mix(sp, vec3(1.0), exp(-(dy * dy) / (2.0 * sprd * sprd * 0.13)) * 0.62);
  vec3 c = mix(vec3(0.0, 0.549, 1.0), sp, aft * 0.74);
  c = mix(c, vec3(1.0), exp(-(dy * dy) / (2.0 * sprd * sprd * 0.11)) * 0.82);
  float ends = smoothstep(4.9, 3.6, abs(x - 0.1));
  return vec4(c, band * mix(0.48, 0.30, aft) * ends * (0.87 + 0.13 * sin(t * 0.37)));
}
`;
/* one tileable octave-pair, written once on the CPU */
function fieldTexture() {
  const S = 256, d = new Uint8Array(S * S), rnd = mulberry32(0x5EED1);
  const lat = G => { const a = new Float32Array(G * G); for (let i = 0; i < G * G; i++) a[i] = rnd(); return a; };
  const L1 = lat(8), L2 = lat(16);
  const sm = x => x * x * (3 - 2 * x);
  const samp = (a, G, u, v) => {
    const x = u * G, y = v * G;
    const i0 = Math.floor(x) % G, j0 = Math.floor(y) % G;
    const i1 = (i0 + 1) % G, j1 = (j0 + 1) % G;
    const fx = sm(x - Math.floor(x)), fy = sm(y - Math.floor(y));
    return (a[j0 * G + i0] * (1 - fx) + a[j0 * G + i1] * fx) * (1 - fy)
         + (a[j1 * G + i0] * (1 - fx) + a[j1 * G + i1] * fx) * fy;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const n = samp(L1, 8, x / S, y / S) * .62 + samp(L2, 16, x / S, y / S) * .38;
    d[y * S + x] = clamp(Math.round(n * 255), 0, 255);
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

class World {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas, alpha: true,
      // Retina rendering already smooths edges when composited at CSS size.
      // Avoid a second multisample buffer on high-density mobile GPUs.
      antialias: !LOW_POWER || dprCap() < 2,
      powerPreference: LOW_POWER ? 'low-power' : 'high-performance',
      stencil: false,
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = .98;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;

    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(34, 1, .1, 100);
    this.groups = {};
    this.t = 0; this.mx = 0; this.my = 0; this.mvx = 0; this.mvy = 0;
    this.ready = false;
    this.size();
  }

  size() {
    this.viewport();
    // Mobile browser chrome changes height throughout a swipe. Keep the GPU
    // allocation stable; render() already maps the live viewport into it.
    // A width/orientation or display-density change still commits a new size.
    const density = devicePixelRatio || 1;
    if (!LOW_POWER || this.bufferW !== this.W || this.displayDensity !== density) {
      resizeDrawingBuffer(this.renderer, this.W, this.H, dprCap());
      this.bufferW = this.W; this.bufferH = this.H;
      this.displayDensity = density;
    }
    this.emptyCleared = false;
  }

  viewport() { this.W = document.documentElement.clientWidth; this.H = innerHeight; }

  /* ── environment: a procedural sky, so reflections are real and there is no
     asset to download ── */
  /* Split in two: writing the 96x48 field is arithmetic, converting it is a
     GPU pass with a shader compile in front of it. Measured together they were
     one 153ms task on the real GPU — over the 50ms a long task is counted at.
     Apart, neither is. */
  buildEnv(phase) {
    /* three phases, because there are three distinct costs here: writing the
       field is arithmetic, compiling the equirectangular shader is a driver
       call that dominates a cold start, and the conversion is the GPU pass. */
    if (phase === 'compile') {
      this._pm = new THREE.PMREMGenerator(this.renderer);
      this._pm.compileEquirectangularShader();
      return;
    }
    if (phase === 'convert') {
      this.scene.environment = this._pm.fromEquirectangular(this._envTex).texture;
      this._envTex.dispose(); this._pm.dispose();
      this._envTex = null; this._pm = null;
      return;
    }
    const w = 96, h = 48, d = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = y / (h - 1), u = x / (w - 1);
      // vertical gradient: cool daylight above, deep navy below
      let r = lerp(238, 12, v), g = lerp(243, 14, v), b = lerp(255, 34, v);
      // a soft key window high and to the right
      const kd = Math.hypot((u - .74) * 2.4, (v - .18) * 3.2);
      const k = Math.exp(-kd * kd * 2.6) * 470;
      r += k; g += k * .99; b += k * .95;
      // an econ-blue bounce low and to the left
      const bd = Math.hypot((u - .2) * 2.2, (v - .72) * 2.8);
      const bl = Math.exp(-bd * bd * 3.8) * 150;
      r += bl * .0; g += bl * .55; b += bl * 1;
      const i = (y * w + x) * 4;
      d[i] = clamp(r, 0, 255); d[i + 1] = clamp(g, 0, 255); d[i + 2] = clamp(b, 0, 255); d[i + 3] = 255;
    }
    const tex = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this._envTex = tex;
  }

  buildLights() {
    const key = new THREE.DirectionalLight(0xffffff, 3.2); key.position.set(2.6, 3.4, 2.6);
    const rim = new THREE.DirectionalLight(AX.blue, 2.2); rim.position.set(-3.2, .8, -2.4);
    const fill = new THREE.DirectionalLight(0x9fb6ff, .6); fill.position.set(-1, -2, 1.6);
    /* the lower half of the instrument is near-black on a near-black stage; a
       cold grazing rim from below-left is what keeps its silhouette readable */
    const edge = new THREE.DirectionalLight(0xbcd4ff, 1.9); edge.position.set(-2.6, -1.8, .6);
    /* A crown only reads if some light GRAZES it. The key sits 60deg off the
       view axis, which lights the dome but sweeps it gently; this one lies
       almost in the disc's own plane, so N.L runs the full width of the cap
       and the face-on stagings (06, 07, 10) get the gradient the tilted ones
       (04, 09) were getting for free from perspective. */
    const sweep = new THREE.DirectionalLight(0xe8f2ff, .8); sweep.position.set(3.7, .22, .45);
    this.scene.add(key, rim, fill, edge, sweep, new THREE.AmbientLight(0x24304a, .8));
    this.lights = { key, rim, fill, edge, sweep };
  }

  /* ── the instrument: two extruded halves of the real mark ── */
  /* built in three phases so no single frame owns both triangulations */
  buildInstrument(phase) {
    /* Glass lives on its EDGE. depth .19 with a .017 chamfer and curveSegments
       1 is a plate with the corner knocked off — it has no body to refract
       through and no rim to blow out. A thicker slab with a fat rounded bevel
       is what makes the Fresnel term read as a solid rather than an outline. */
    const opts = {
      depth: .24, bevelEnabled: true, bevelThickness: .028,
      bevelSize: .018, bevelSegments: 4, curveSegments: 48,
    };
    if (phase === 'top') {
      const gT = new THREE.ExtrudeGeometry(globeHalf(true), opts);
      gT.translate(0, 0, -opts.depth / 2); gT.computeVertexNormals();
      this.geoT = gT; return;
    }
    const gB = new THREE.ExtrudeGeometry(globeHalf(false), opts);
    gB.translate(0, 0, -opts.depth / 2); gB.computeVertexNormals();
    this.geoB = gB;

    /* The still half used to be 0x161c33 on a 0x080914 stage: it survived as a
       rim highlight and nothing else, so "two halves, one spark" rendered as
       one lit half plus a shadow — the wrong reading for a bid and an ask.
       Brushed steel gives it comparable mass while staying unmistakably the
       inert side. */
    this.matBody = new THREE.MeshPhysicalMaterial({
      color: 0x69748d, metalness: .84, roughness: .34,
      clearcoat: .5, clearcoatRoughness: .3, envMapIntensity: 1.15,
    });
    this.matLive = new THREE.MeshPhysicalMaterial({
      color: 0x0c6ae0, metalness: .46, roughness: .27,
      clearcoat: .5, clearcoatRoughness: .28, envMapIntensity: 1.35,
      emissive: 0x00214a, emissiveIntensity: .42,
    });
    this.matPale = new THREE.MeshPhysicalMaterial({
      color: 0xc7cede, metalness: .12, roughness: .32,
      clearcoat: .7, clearcoatRoughness: .3, envMapIntensity: 1.1,
    });

    for (const m of [this.matLive, this.matBody, this.matPale]) domeShading(m, DOME);
    this.liveMats = [this.matLive];
    const g = new THREE.Group();

    /* ── the wall the glass refracts ───────────────────────────────────── */
    /* The wall's DISTANCE is what makes refraction visible. At -3.2 every ray
       leaving the flat face landed inside one soft blob, so the body came out a
       single grey and the object read as polished stone. Displacement grows
       with the distance the refracted ray travels; pushing the wall back is the
       physical lever, not a fudge factor on the offset. */
    const ZB = -6.6;
    /* the beam sits BEHIND the mark, not in front of it. In front, the
       quad drew over the object and the glass could never be marched to
       it — a refracted ray leaves the surface travelling away from the
       eye, so a plane between eye and object is unreachable. Behind, the
       mark occludes the quad and the body shows the same light refracted,
       which is the reference's whole read: it goes THROUGH. */
    const BEAM_Z = -1.6;
    const FIELD_TEX = this._field || (this._field = fieldTexture());
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uN: { value: FIELD_TEX }, uPale: { value: 0 } },
      vertexShader: `varying vec3 vW;
        void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz;
                     gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `precision highp float; uniform float uT; varying vec3 vW;
        ${GLSL_FIELD}
        void main(){
          vec3 c = groundAt(vW.xy, uT);
          /* the reference is photographed, not rendered: without grain a
             procedural wall reads as a gradient and gives the trick away */
          c += (h21(gl_FragCoord.xy * 0.61) - 0.5) * 0.008;
          /* and the void is not empty — it carries a sparse dust of specks.
             The first pass keyed brightness off floor(q*7) and lit the WHOLE
             CELL, so a "speck" was a 1/7-world-unit square: at this camera that
             is ~40px, and the void came out as a blocky mosaic. A speck needs a
             POSITION inside its cell and a radial falloff, not a cell id. */
          vec2 gq = vW.xy * 22.0;
          vec2 cell = floor(gq);
          vec2 pc = vec2(h21(cell + 7.1), h21(cell + 13.3));
          float d = length(fract(gq) - pc);
          float sp = smoothstep(0.16, 0.0, d) * step(0.94, h21(cell));
          c += vec3(0.62, 0.68, 0.85) * sp * (0.45 + 0.55 * sin(uT * 1.7 + h21(cell + 3.1) * 40.0)) * mix(0.5, 0.08, uPale);
          float r = length(vW.xy * vec2(0.13, 0.17));
          c *= 1.0 - smoothstep(0.35, 1.55, r) * mix(0.55, 0.0, uPale);
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthWrite: true, depthTest: true,
    }));
    wall.position.z = ZB; wall.userData.noFit = true;
    g.add(wall);

    /* ── the cast shadow, on the wall and offset from the object ───────── */
    const cast = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6),
      new THREE.MeshBasicMaterial({ map: radialTexture(true), transparent: true,
        opacity: .30, depthWrite: false, color: 0x2a2622 }));
    cast.position.set(-.30, -.34, ZB + .05); cast.userData.noFit = true;
    g.add(cast);

    /* ── the glass ─────────────────────────────────────────────────────── */
    this.matGlass = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uZB: { value: ZB }, uN: { value: FIELD_TEX }, uPale: { value: 0 },
                  uBZ: { value: BEAM_Z }, uAY: { value: -.15 }, uGain: { value: 1 },
                  uL: { value: new THREE.Vector3(.42, .74, .52) } },
      vertexShader: `varying vec3 vW; varying vec3 vN; varying vec3 vL;
        void main(){
          vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          vL = position;                       // for the lens bend, in object space
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `precision highp float;
        uniform float uT; uniform float uZB; uniform vec3 uL;
        uniform float uBZ; uniform float uAY; uniform float uGain;
        varying vec3 vW; varying vec3 vN; varying vec3 vL;
        ${GLSL_FIELD}
        ${GLSL_BEAM}
        vec3 planeHit(vec3 P, vec3 d, float z){
          float dz = min(d.z, -0.0015);          // always marching away from the eye
          return P + d * max((z - P.z) / dz, 0.0);
        }
        void main(){
          vec3 N = normalize(vN);
          /* An extruded 2D shape has a FLAT front face, so every fragment on it
             refracts in the same direction, lands on the same patch of wall and
             the whole face comes out one uniform grey — which is why the first
             pass read as milky acrylic rather than as glass. Two corrections,
             both things real glass has: a very weak LENS (the face is treated
             as slightly convex, so the wall behind is displaced across the
             face), and the low-frequency waviness of cast glass. */
          float faceness = abs(normalize(vN).z);
          vec3 bend = vec3(vL.xy * 0.21, 0.0)
                    + vec3(fN(vL.xy * 0.31) - 0.5, fN(vL.xy * 0.31 + 0.37) - 0.5, 0.0) * 0.13;
          N = normalize(N + bend * faceness);
          vec3 V = normalize(vW - cameraPosition);
          if (dot(N, V) > 0.0) N = -N;
          /* three rays, three IORs. The colour is not painted on: it is the
             distance between where red and blue land on the same wall. */
          /* THREE RAYS, THREE IORs — and on black they no longer sample a wall.
             The beam is the only light in the scene, so the body of the mark is
             a refracted view of the BEAM, read on its own plane behind the
             object. That is why the split is wider here than it was against a
             pale wall (0.955/1.048 vs 0.970/1.032): dispersion used to be a
             tint on a ground that already had structure, and it is now the
             entire subject. The colour is not painted on — it is the distance
             between where red and blue land on the same beam. */
          float e = 1.0 / 1.64;
          vec3 rr = refract(V, N, e);
          vec3 rg = refract(V, N, e);
          vec3 rb = refract(V, N, e);
          vec3 fb = reflect(V, N);
          if (dot(rr,rr) < 0.25) rr = fb;
          if (dot(rg,rg) < 0.25) rg = fb;
          if (dot(rb,rb) < 0.25) rb = fb;
          vec4 br = beamAt(planeHit(vW, rr, uBZ).xy, uT, uAY);
          vec4 bg = beamAt(planeHit(vW, rg, uBZ).xy, uT, uAY);
          vec4 bb = beamAt(planeHit(vW, rb, uBZ).xy, uT, uAY);
          vec3 col = vec3(br.x * br.w, bg.y * bg.w, bb.z * bb.w) * uGain * 0.72;
          /* the void behind it, at a fraction — glass is never a hole */
          col += vec3(groundAt(planeHit(vW, rr, uZB).xy, uT).r,
                      groundAt(planeHit(vW, rg, uZB).xy, uT).g,
                      groundAt(planeHit(vW, rb, uZB).xy, uT).b) * 0.94;
          /* Moving studio ribbons make the transparent body readable without
             extra render passes, bloom buffers or a painted opaque surface. */
          float ribbonAxis = vL.x * 0.72 + vL.y * 0.46 + sin(uT * 0.43) * 1.65;
          float ribbon = exp(-ribbonAxis * ribbonAxis * 38.0);
          float blueRibbon = exp(-pow(ribbonAxis + 0.20, 2.0) * 24.0);
          float reflectedWindow = exp(-pow(ribbonAxis - 0.22, 2.0) * 12.0);
          col = mix(col, vec3(0.58, 0.72, 0.84), reflectedWindow * 0.48);
          col = mix(col, vec3(0.0, 0.549, 1.0), blueRibbon * 0.12);
          col += vec3(0.16, 0.20, 0.25) * ribbon;
          /* THE EDGE IS THE OBJECT. At 3.6 / 1.45 the white ran halfway across
             the body and the mark read as a pale smear; real glass keeps it
             pinned to the silhouette, with a DARKER line just inside it where
             the bevel turns away. That dark line is what gives an edge its
             thickness — without it a bright rim is just an outline. */
          /* THE SILHOUETTE IS THE OBJECT — more so on black than it ever was
             on the wall. Against a pale ground the mark was drawn by the
             DEFICIT between its body and the wall; against a void there is no
             deficit to read, so the whole drawing load moves onto the Fresnel
             rim and the specular. */
          float ndv = max(dot(N, -V), 0.0);
          float f = pow(1.0 - ndv, 4.6);
          col = mix(col, vec3(0.039, 0.357, 0.816), f * 0.48);
          col += mix(vec3(0.66, 0.72, 0.92), vec3(0.0, 0.18, 0.42), uPale) * f * 0.26;
          /* the bevel's own turn, lit as a thin inner line. On a pale ground
             this was a DARK line giving the edge thickness; on black the same
             geometry has to be a bright one or the edge has no thickness. */
          float ez = abs(N.z);
          col += mix(vec3(0.80, 0.86, 1.0), vec3(0.055, 0.075, 0.145), uPale)
               * smoothstep(0.66, 0.46, ez) * smoothstep(0.06, 0.26, ez) * 0.085;
          vec3 R = reflect(V, N); vec3 L = normalize(uL);
          col += pow(max(dot(R, L), 0.0), 150.0) * 1.20;
          col += pow(max(dot(R, L), 0.0), 22.0) * 0.12;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });

    /* the mark tumbles; the WALL, the cast shadow and the beam must not. They
       live in the group, the object gets its own. */
    const obj = new THREE.Group();
    const t = new THREE.Mesh(this.geoT, this.matGlass);
    const b = new THREE.Mesh(this.geoB, this.matGlass);
    obj.add(t, b); g.add(obj);

    /* ── the beam: white going in, a spectrum coming out ───────────────── */
    this.matBeam = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uA: { value: 1 }, uAY: { value: -.15 } },
      transparent: true, depthWrite: false, depthTest: true,
      vertexShader: `varying vec3 vW;
        void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz;
                     gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `precision highp float;
        uniform float uT; uniform float uA; uniform float uAY; varying vec3 vW;
        ${GLSL_BEAM}
        void main(){
          vec4 b = beamAt(vW.xy, uT, uAY);
          /* On the light field the same beam is alpha-composited rather than
             added, preserving its spectral separation instead of clipping it
             to white. Its shape, timing and ray path are unchanged. */
          gl_FragColor = vec4(b.rgb, b.w * uA);
        }`,
    });
    this.matBeam.blending = THREE.NormalBlending;
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(11, 7), this.matBeam);
    beam.position.set(.2, 0, BEAM_Z); beam.userData.noFit = true;
    g.add(beam);
    /* the filament: one lit line crossing the seam — a contract */
    /* a MeshBasic grey ruler that stopped short of both halves, on the card
       about a promise HOLDING. It is now emissive, it spans the whole gap, and
       it carries a travelling node so the promise is visibly in force. */
    const fil = new THREE.Mesh(
      new THREE.CylinderGeometry(.016, .016, 1, 10, 1, true),
      this.accent(new THREE.MeshBasicMaterial({ color: 0xdcefff, transparent: true, opacity: .95 })));
    fil.rotation.z = Math.PI / 2; fil.visible = false;
    fil.userData.noFit = true;
    g.add(fil);
    /* the spark's glow: an additive sprite sitting exactly in the gap, so the
       bloom is band-limited to the gap and the disc body never blooms */
    const glow = new THREE.Sprite(this.accent(new THREE.SpriteMaterial({
      map: radialTexture(), color: 0x59b8ff, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0,
    })));
    glow.scale.set(1.5, 1.5, 1); glow.position.set(.16, 0, .14);
    glow.userData.noFit = true;
    g.add(glow);
    /* contact shadow: a ground-projected blur that tightens as the halves
       close, so the object gains weight the moment it locks */
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4),
      new THREE.MeshBasicMaterial({
        map: radialTexture(true), transparent: true, opacity: .5,
        depthWrite: false, color: 0x000000,
      }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = -1.28;
    sh.userData.noFit = true;
    g.add(sh);
    g.userData = { t, b, obj, fil, glow, sh, wall, cast, beam };
    this.groups.instrument = g;
    this.scene.add(g);
  }


  /* A white page surrounds the animated scenes at every scroll position. */
  buildGround() {
    this.bgScene = new THREE.Scene();
    this.bgCam = new THREE.Camera();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1,-1,0, 3,-1,0, -1,3,0]), 3));
    this.bgMat = new THREE.RawShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { uT:{value:0}, uS:{value:0}, uR:{value:new THREE.Vector2(1,1)}, uM:{value:new THREE.Vector2(0,0)} },
      vertexShader: `precision highp float; attribute vec3 position; varying vec2 vUv;
        void main(){ vUv = position.xy; gl_Position = vec4(position, 1.); }`,
      fragmentShader: `precision highp float;
        void main(){ gl_FragColor = vec4(1.0); }`,
    });
    this.bgScene.add(new THREE.Mesh(geo, this.bgMat));
  }

  buildDust() {
    const N = LOW_POWER ? 700 : 1700, pos = new Float32Array(N * 3), sz = new Float32Array(N);
    const seed = new Float32Array(N);
    const rnd = mulberry32(0xD05D);
    for (let i = 0; i < N; i++) {
      /* strictly BEHIND the subject's bounding sphere. The cloud used to span
         z -8.5..+4.5 around an object at the origin, so points in front of it
         composited over the hero and read as dirt on the render. */
      const a = rnd() * Math.PI * 2, r = 2.2 + rnd() * 7;
      pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = (rnd() - .5) * 8;
      pos[i * 3 + 2] = -2.6 - rnd() * 7;
      sz[i] = .5 + rnd() * 1.6;
      seed[i] = rnd();          // lets each card keep a different SUBSET
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 }, uO: { value: .5 },
        uCut: { value: 1 }, uTint: { value: new THREE.Color(.55, .72, 1) } },
      vertexShader: `attribute float aSize; attribute float aSeed;
        uniform float uT; uniform float uCut; varying float vA;
        void main(){ vec3 p = position;
          /* one identical starfield behind all twelve cards read as generic
             sci-fi space and flattened the whole set. Each card keeps its own
             SUBSET; culling in the vertex stage costs nothing. */
          if (aSeed > uCut) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
          p.y += sin(uT*.22 + p.x*.5)*.16; p.x += cos(uT*.17 + p.z*.4)*.13;
          vec4 mv = modelViewMatrix * vec4(p,1.);
          vA = smoothstep(26., 6., -mv.z) * smoothstep(2.2, 4.2, -mv.z);
          /* unclamped near-camera additive sprites explode fill-rate; the
             clamp is invisible at normal distance and worth ~50fps */
          gl_PointSize = min(aSize * 150. / -mv.z, 4.6);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; uniform float uO; uniform vec3 uTint;
        void main(){ vec2 d = gl_PointCoord - .5; float m = smoothstep(.5, .04, length(d));
          gl_FragColor = vec4(uTint, m * vA * uO); }`,
    });
    const pts = new THREE.Points(geo, mat);
    this.groups.dust = pts;
    this.scene.add(pts);
  }

  hideAll() { for (const k in this.groups) if (k !== 'dust') this.groups[k].visible = false; }

  /* the backdrop is a card-level decision, not a page-level one: a different
     slice of the cloud, at a different attitude, spread and density, carrying
     the card's own axis hue at low saturation */
  poseDust(i, t) {
    const d = this.groups.dust; if (!d) return;
    d.rotation.y = t * .012 + i * 1.31;
    d.rotation.z = i * .19;
    d.scale.setScalar(.84 + ((i * 7) % 5) * .085);
    const u = d.material.uniforms;
    u.uT.value = t;
    u.uCut.value = .52 + ((i * 5) % 4) * .13;
    u.uO.value = .34 + ((i * 3) % 3) * .1;
    if (this.axHSL) u.uTint.value.setHSL(this.axHSL.h, .30, .80);
  }

  /* ACCENT REGISTRY. setAxis used to retint the live half and the rim light and
     nothing else, so card 07 rendered an amber disc inside nine BLUE rays and
     card 09 a violet disc with a cyan glow in its own seam — half of each
     composition off-axis. Every emissive accent now registers here with its
     ORIGINAL saturation and lightness recorded; the axis contributes the HUE
     only. That is gate #4 of the type system applied to light: same perceived
     value across the ramp, hue rotated. Registration applies the axis
     immediately, because the idle-deferred groups are built long after the
     first setAxis() call and would otherwise start life blue. */
  accent(mat) {
    mat.userData.hsl = mat.color.getHSL({});
    (this.accents || (this.accents = [])).push(mat);
    if (this.axHSL) this.tint(mat);
    return mat;
  }

  tint(m) { const o = m.userData.hsl; m.color.setHSL(this.axHSL.h, o.s, o.l); }

  /* Material.clone() does NOT copy onBeforeCompile — it is not in three's
     copy() list, so a clone silently inherits the empty prototype stub and
     loses the crown entirely. Verified: `m.clone().onBeforeCompile` is
     `function onBeforeCompile(){}`. That is why the eroded-interior p10->p90
     luminance measured 28.7 and 50.3 on the two cards that use the ORIGINAL
     material (04, 09) and 1.3 / 3.0 / 3.7 on the three that use clones
     (06, 07, 10) — those three were flat discs wearing a bevel. Every clone
     now goes through here and gets its shading re-attached. */
  liveClone() { const m = this.matLive.clone(); domeShading(m, DOME); this.liveMats.push(m); return m; }
  bodyClone() { const m = this.matBody.clone(); domeShading(m, DOME); return m; }
  paleClone() { const m = this.matPale.clone(); domeShading(m, DOME); return m; }

  /* The live half carries the CARD'S axis. Without this the materials are
     hardcoded blue, the violet and amber cards keep a blue subject, and the
     three product axes live only in the chrome — decoration, not a system. */
  setAxis(name) {
    if (this.axNow === name || !this.matLive) return;
    this.axNow = name;
    const hex = AX[name] || AX.blue;
    const c = new THREE.Color(hex);
    for (const m of this.liveMats) {
      m.color.copy(c);
      m.emissive.copy(c).multiplyScalar(.14);
    }
    if (this.lights) this.lights.rim.color.copy(c);
    this.axHSL = c.getHSL({});
    if (this.accents) for (const m of this.accents) this.tint(m);
  }
}

/* A FLAT face under a directional light is uniformly lit. That is correct
   physics, and it is why the disc measured 148 consecutive columns of exactly
   rgb(41,105,211): a flat coin face can never read as a solid however good the
   material is. Displacing the cap vertices does not fix it either — the
   extruder triangulates the cap by ear-clipping the OUTLINE, so there are no
   interior vertices to move, and a dome displacement only pulls on the spark's
   own boundary and shows as facets radiating from it.
   So the crown lives in the NORMALS. For a dome z = h(1 - x^2 - y^2) the
   surface normal is exactly (2hx, 2hy, +-1); substituting it on cap fragments
   gives a smooth analytic curvature at no geometric cost, and the specular
   travels across the face the way it does on a struck coin. */
function domeShading(mat, h) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uDome = { value: h };
    /* the object->view basis is carried as varyings. `normalMatrix` is only
       declared in three's VERTEX prefix; using it in the fragment shader
       fails to compile, the material never builds, and the mesh silently
       stops rendering — which is exactly what happened the first time. */
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>',
        '#include <common>\nvarying vec3 vObjP;varying vec3 vObjN;varying vec3 vAX;varying vec3 vAY;varying vec3 vAZ;')
      .replace('#include <begin_vertex>',
        '#include <begin_vertex>\n vObjP = position; vObjN = normal;'
        + ' vAX = normalMatrix * vec3(1.,0.,0.);'
        + ' vAY = normalMatrix * vec3(0.,1.,0.);'
        + ' vAZ = normalMatrix * vec3(0.,0.,1.);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>',
        '#include <common>\nvarying vec3 vObjP;varying vec3 vObjN;varying vec3 vAX;varying vec3 vAY;varying vec3 vAZ;uniform float uDome;')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        {
          float cap = smoothstep(.84, .985, abs(vObjN.z));
          if (cap > .001) {
            float sgn = vObjN.z >= 0. ? 1. : -1.;
            vec3 dnv = normalize(vAX * (2. * uDome * vObjP.x)
                               + vAY * (2. * uDome * vObjP.y)
                               + vAZ * sgn);
            normal = normalize(mix(normal, dnv, cap));
          }
        }`);
  };
  mat.customProgramCacheKey = () => 'dome' + h;
}

/* a radial falloff texture: used for the spark glow and the contact shadow */
function radialTexture(shadow = false) {
  const s = 128, c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  if (shadow) { gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(.45, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); }
  else { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.22, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); }
  x.fillStyle = gr; x.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}


/* NO SHARP ANGLES, AT ANY ASPECT — and this is the second attempt, because the
   first one was wrong in a way worth recording. A stadium-shaped alpha texture
   rounds a bar correctly and a SQUARE not at all: stretched onto a 1:1 marker,
   a 4:1 mask leaves the top and bottom edges perfectly straight. Measured on
   card 05, the same page carries aspect 1.00 markers and aspect 475 rules, so
   no fixed-aspect texture can serve both — at 26% corner radius a rule gets a
   quarter-length taper, at 12% a marker stays square.
   The radius has to be constant in WORLD units, which means it has to be solved
   per fragment from the instance's own scale. This injects a rounded-rectangle
   SDF: every box gets the SAME physical corner radius whatever its proportions,
   so a hairline rule ends in a true semicircle, a square marker becomes a disc,
   and a wide bar gets a generous, even fillet. It also costs no texture, no
   texture fetch and no extra memory.
   POLYLINES OPT OUT (`hard`). Their joints are filled by extending each segment
   by its own width so the two square caps overlap THROUGH the vertex; round the
   caps and that overlap stops covering the wedge, re-opening the notch that
   fill was written to close. Curves get their softness from segment count
   instead, which is why K went to 112/96/24 above. */

/* An axis without a unit is a COMPARISON device, not a duration device: the
   reader counts 22 grey rungs against 3 blue blocks and resolves "many versus
   few", which is card 06's sentence, not card 08's. The word "days" existed
   only in the headline 500px away and in a different visual system. Numerals
   and a unit token are instrument FURNITURE — the same class as the 01/09
   counter and the crop marks — so the axis gets labelled without touching a
   line of copy. Drawn once into a strip and mapped to one plane beside the
   ruler, which costs a single texture and no per-frame work. */
let _rulerTex = null;

/* ── the gauge: a mandate ring with hard stops (06) and a converging
   feedback ring (09). Both are the seam being measured, not new graphics. ── */
/* ════════════════════════════════════════════════════════════════════════
   5. THE ELEVEN STATES — one object, eleven poses
   ════════════════════════════════════════════════════════════════════════ */
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S3 = new THREE.Vector3();
/* the keep-out unprojection's scratch vector — it lived with the device
   helpers until round 15 replaced them, and it belongs with the other scratch
   objects, not with a set of devices that no longer exists. */
const _ko = new THREE.Vector3();

const STATES = {
  converge: {
    cam: { pos: [0, .18, 6.1], look: [0, 0, 0], fov: 34, fit: 1.20, fitN: 1.22, off: [1.05, .04], offN: [0, -.55], steady: true },
    pose(W, c, p, g, t) {
      const G = W.groups.instrument; if (!G) return; const u = G.userData;
      G.visible = true;
      const gain = smooth(g);
      // Geometry and camera stay fixed; the animated light does the work.
      u.t.position.set(0, 0, 0); u.b.position.set(0, 0, 0);
      u.t.rotation.set(0, 0, 0); u.b.rotation.set(0, 0, 0);
      u.obj.rotation.set(-.10, -.26, 0);
      // The pointer gently steers the light, never the mark itself.
      u.cx = lerp(u.cx || 0, W.mx || 0, W.rate(.07));
      u.cy = lerp(u.cy || 0, W.my || 0, W.rate(.07));
      const ay = -.10 + (sat(p) - .5) * .12 - u.cy * .08;
      W.matGlass.uniforms.uAY.value = ay;
      W.matGlass.uniforms.uGain.value = gain;
      W.matGlass.uniforms.uL.value.set(.42 + Math.sin(t * .31) * .20 + u.cx * .12, .74, .52);
      u.fil.visible = false; u.glow.visible = false;
      u.sh.visible = false; u.cast.visible = false;
      u.wall.material.uniforms.uT.value = t;
      u.beam.material.uniforms.uT.value = t;
      u.beam.material.uniforms.uAY.value = ay;
      u.beam.material.uniforms.uA.value = gain;
      W.matGlass.uniforms.uT.value = t;
    },
  },
};

/* ════════════════════════════════════════════════════════════════════════
   7b. THE DEVICES — eight glass subjects, one per chapter
   ────────────────────────────────────────────────────────────────────────
   ROUND 15, user directive: "la animacion del hero me gusta, esa no la
   cambies, pero las animaciones de los otros cards no me gustan: recrealas
   de cero en el mismo estilo. No uses el logo en las animaciones de los
   otros cards, pero crea animaciones 3d glass de otras cosas que hagan
   referencia a los otros cards."

   So: the hero is untouched, and every other chapter is rebuilt from zero as
   a REAL 3D solid in the hero's material — refractive glass with per-channel
   dispersion — and none of them is the mark. What each one IS comes from the
   sentence the chapter makes:

     02 the problem   five wedges of one disc that never close
     03 core          a calm lens riding a churning understructure
     04 markets       a fork: one event, two outcomes, a position taken
     05 quant         a gyroscope steering a bead inside a bound
     06 connect       seven inlets merging into one outlet
     07 the category  rough chunks fusing into a single smooth solid
     08 developers    a module dropping into a rack already wired
     09 start         an iris opening onto a clear path

   The material is the hero's, factored. The hero refracts a BEAM because a
   beam is the only light in its scene; here each card gets its own analytic
   emitter behind the subject — bars or rings, in the chapter's own accent —
   and the glass refracts THAT. Dispersion is therefore real for the same
   reason it is real on the hero: the colour is the distance between where red
   and blue land on the same emitter, not a tint painted on the body.
   ════════════════════════════════════════════════════════════════════════ */

/* The emitter. ONE function for every card; a card differs by four numbers.
   uE = (mode, pitch, angle, rate) and uC = the light's own hue. mode 0 is a
   travelling set of parallel bars, mode 1 the same thing in rings around a
   core — enough structure for refraction to have something to displace, and
   cheap enough that eight of them cost less than the hero's one wall. */
/* ROUND 15b — the WALL, and why its absence made three cards read as metal.
   User: "las ultimas 3 cards no concuerdan con el lenguaje porque son metalicos
   en lugar de glass." Correct, and the cause is not the tint, it is that the
   BODY had nothing to transmit. Round 15 dropped the hero's wall on the
   argument that these cards have none — but a refracted ray then lands on
   black everywhere except the emitter's few bright bars, so the body goes dark
   and the only thing left drawing the object is its Fresnel rim and its
   specular. A dark body under a bright rim IS chrome; that is the definition.
   Glass is a body you can see THROUGH, so every card now has a wall: a broad,
   low, structured field the body samples everywhere, with the emitter's bars
   as the accents on top of it rather than as the whole image. */
const GLSL_WALL = `
  float gh21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec3 wallAt(vec2 q, float t, vec3 hue){
    float d = dot(q, q);
    vec3 c = mix(vec3(0.062, 0.070, 0.104), vec3(0.010, 0.012, 0.026), smoothstep(0.0, 11.0, d));
    /* a slow swell, so the body is never a flat sheet of grey */
    float w = sin(q.x * 0.85 + t * 0.19) * sin(q.y * 0.72 - t * 0.15);
    c += vec3(0.030, 0.038, 0.062) * (w * 0.5 + 0.5) * exp(-d * 0.045);
    /* the card's own light, pooled where the emitter lives */
    c += hue * 0.075 * exp(-d * 0.085);
    /* dust: a wall with no grain reads as a gradient and gives the trick away */
    vec2 g = q * 9.0; vec2 cell = floor(g);
    vec2 pc = vec2(gh21(cell + 3.7), gh21(cell + 8.1));
    float sp = smoothstep(0.19, 0.0, length(fract(g) - pc)) * step(0.93, gh21(cell));
    c += vec3(0.50, 0.56, 0.72) * sp * 0.18;
    return c;
  }`;

const GLSL_EMIT = `
  uniform vec4 uE; uniform vec3 uC;
  vec4 emitAt(vec2 q, float t){
    float a = uE.z;
    vec2 r = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
    float s = mix(r.y, length(r), step(0.5, uE.x));
    float ph = s * uE.y - t * uE.w;
    /* a high power on a sine is a BAR with soft shoulders and costs one pow:
       a smoothstep band of the same width reads as a printed stripe */
    float band = pow(max(0.0, sin(ph)), 22.0);
    float fall = exp(-dot(r, r) * 0.085);
    float core = exp(-dot(r, r) * 0.62) * 0.5;
    vec3 c = mix(vec3(1.0), uC, 0.52 + 0.48 * sin(ph * 0.5));
    return vec4(c, band * fall + core);
  }`;

/* The glass. This is the hero's fragment shader with the beam swapped for the
   emitter above and the wall dropped — these cards have no wall, so the body
   is a refracted view of the emitter and nothing else, which is what keeps the
   silhouette doing the drawing. */
World.prototype.glassMat = function (E, C, ez, gain = 1) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uE: { value: new THREE.Vector4(E[0], E[1], E[2], E[3]) },
                uC: { value: new THREE.Color(C) }, uEZ: { value: ez }, uGain: { value: gain },
                uL: { value: new THREE.Vector3(.40, .76, .52) } },
    vertexShader: `varying vec3 vW; varying vec3 vN;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `precision highp float;
      uniform float uT; uniform vec3 uL; uniform float uEZ; uniform float uGain;
      varying vec3 vW; varying vec3 vN;
      ${GLSL_WALL}
      ${GLSL_EMIT}
      vec3 planeHit(vec3 P, vec3 d, float z){
        float dz = min(d.z, -0.0015);            // always marching away from the eye
        return P + d * max((z - P.z) / dz, 0.0);
      }
      void main(){
        vec3 N = normalize(vN);
        vec3 V = normalize(vW - cameraPosition);
        if (dot(N, V) > 0.0) N = -N;
        /* a wider split than round 15's. Dispersion is the one cue metal cannot
           fake, and against a wall there is finally enough structure for the
           three rays to land somewhere different. */
        float e = 1.0 / 1.62;
        vec3 rr = refract(V, N, e);
        vec3 rg = refract(V, N, e);
        vec3 rb = refract(V, N, e);
        vec3 fb = reflect(V, N);
        if (dot(rr, rr) < 0.25) rr = fb;
        if (dot(rg, rg) < 0.25) rg = fb;
        if (dot(rb, rb) < 0.25) rb = fb;
        vec4 er = emitAt(planeHit(vW, rr, uEZ).xy, uT);
        vec4 eg = emitAt(planeHit(vW, rg, uEZ).xy, uT);
        vec4 eb = emitAt(planeHit(vW, rb, uEZ).xy, uT);
        vec3 col = vec3(er.x * er.w, eg.y * eg.w, eb.z * eb.w) * uGain;
        /* the wall, per channel and further back than the emitter so the
           displacement between the three rays is bigger there. This is the
           term that makes the body a body. */
        float wz = uEZ - 2.6;
        col += vec3(wallAt(planeHit(vW, rr, wz).xy, uT, uC).r,
                    wallAt(planeHit(vW, rg, wz).xy, uT, uC).g,
                    wallAt(planeHit(vW, rb, wz).xy, uT, uC).b) * 1.35;
        /* THE SILHOUETTE IS THE OBJECT — the same law as the hero. On a void
           there is no deficit between body and ground to read the shape by, so
           the Fresnel rim and the bevel's turn carry the whole drawing load. */
        /* the rim is thinner and dimmer than round 15's, and the specular is
           halved. Both were carrying the whole drawing load while the body was
           black; with a body to read, a rim that bright is what reads as
           polished steel. */
        float ndv = max(dot(N, -V), 0.0);
        col += vec3(0.62, 0.70, 0.92) * pow(1.0 - ndv, 5.2) * 0.80;
        float ez = abs(N.z);
        col += vec3(0.80, 0.86, 1.0)
             * smoothstep(0.70, 0.46, ez) * smoothstep(0.05, 0.24, ez) * 0.07;
        vec3 R = reflect(V, N); vec3 L = normalize(uL);
        col += pow(max(dot(R, L), 0.0), 150.0) * 0.80;
        col += pow(max(dot(R, L), 0.0), 12.0) * 0.028;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  m.userData.gain = gain;      // an animated gain multiplies this, never replaces it
  return m;
};

/* the emitter drawn as itself, behind the subject. Without it the light exists
   only inside the glass and the card reads as a solid on an empty plate — the
   hero has exactly this quad for exactly this reason. */
World.prototype.emitQuad = function (mat, ez) {
  const q = new THREE.Mesh(new THREE.PlaneGeometry(11, 11), new THREE.ShaderMaterial({
    uniforms: mat.uniforms,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz;
                   gl_Position = projectionMatrix * viewMatrix * w; }`,
    /* NOT emitAt(). Refracted, a pow-22 bar is displaced per channel and becomes
       the subject; drawn FLAT the same bar is a hard stripe across the whole
       frame — it read as three lens-flare diagonals over card 02. The field the
       eye sees directly is the same light an order softer and a third as
       strong, so the structure lives inside the glass, which is the point. */
    fragmentShader: `precision highp float; uniform float uT;
      uniform vec4 uE; uniform vec3 uC;
      varying vec3 vW;
      void main(){
        float a = uE.z;
        vec2 r = vec2(vW.x * cos(a) - vW.y * sin(a), vW.x * sin(a) + vW.y * cos(a));
        float s = mix(r.y, length(r), step(0.5, uE.x));
        float ph = s * uE.y - uT * uE.w;
        float band = pow(max(0.0, sin(ph)), 7.0);
        float amp = band * exp(-dot(r, r) * 0.16) * 0.30
                  + exp(-dot(r, r) * 0.42) * 0.30;
        vec3 c = mix(vec3(1.0), uC, 0.62);
        gl_FragColor = vec4(c * amp, amp);
      }`,
  }));
  q.position.z = ez; q.userData.noFit = true;      // framing must not fit the field
  return q;
};

/* ── shape helpers ─────────────────────────────────────────────────────── */
const EX = { depth: .11, bevelEnabled: true, bevelThickness: .022, bevelSize: .022, bevelSegments: 2, curveSegments: 14 };
function rrShape(w, h, r) {
  const s = new THREE.Shape(), x = w / 2, y = h / 2;
  r = Math.min(r, x, y);
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);  s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}
function wedgeShape(r0, r1, a0, a1) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r1, a0, a1, false);
  s.absarc(0, 0, r0, a1, a0, true);
  return s;
}
const glassMesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); geo.computeVertexNormals(); return m; };

/* ── THE MASS LAW ──────────────────────────────────────────────────────────
   Round 16's finding, and it is a property of THIS shader, not a taste call.
   The body of a piece of this glass is the emitter and the wall seen through
   it, sampled along three refracted rays. What makes that a body rather than a
   flat wash is the NORMAL SWEEPING: as the surface curves, the three rays walk
   across the field and the bands bend, split and separate. A 0.11-deep
   extrusion has one constant normal across its whole face, so all three rays
   land on the same place, the body is a single flat sample, and the Fresnel rim
   plus the specular are left carrying the entire drawing load — which is the
   definition of chrome.
   Chapter 03 is the proof: its subject is a LATHE-turned dome, doubly curved
   and .32 deep over a 1.06 radius, and it is the one chapter whose body you can
   watch the light move inside. Chapter 01 is the other proof — a real optical
   event, with dispersion.
   So every subject rebuilt below is a THICK, DOUBLY-CURVED MASS that fills its
   frame, with the small population kept as counterpoint at another scale. EX is
   untouched, because chapter 03's rods are built from it. */
const FAT = { depth: .44, bevelEnabled: true, bevelThickness: .105, bevelSize: .098,
              bevelSegments: 4, curveSegments: 16 };

/* the canonical glass solid. Here it earns its place twice over: the shader
   splits at 1/1.62 ±5.8%, and a prism is the one form where that split lands
   somewhere a reader already expects to see it. */
function triShape(w, h, r) {
  const P = [[0, h / 2], [-w / 2, -h / 2], [w / 2, -h / 2]];
  const toward = (p, q, d) => {
    const vx = q[0] - p[0], vy = q[1] - p[1], L = Math.hypot(vx, vy) || 1;
    return [p[0] + vx / L * d, p[1] + vy / L * d];
  };
  const s = new THREE.Shape();
  for (let i = 0; i < 3; i++) {
    const cur = P[i], prev = P[(i + 2) % 3], next = P[(i + 1) % 3];
    const a = toward(cur, prev, r), b = toward(cur, next, r);
    if (!i) s.moveTo(a[0], a[1]); else s.lineTo(a[0], a[1]);
    s.quadraticCurveTo(cur[0], cur[1], b[0], b[1]);
  }
  s.closePath();
  return s;
}

/* a plate with a bite out of one end. Chapter 08 needs the block and the piece
   to be ONE solid interrupted, not two solids side by side, so the outline and
   its exact complement are authored together. */
function notchShape(w, h, r, nw, nh, cy) {
  const s = new THREE.Shape(), x = w / 2, y = h / 2;
  const b0 = cy - nh / 2, b1 = cy + nh / 2, xi = x - nw;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, b0); s.lineTo(xi, b0); s.lineTo(xi, b1); s.lineTo(x, b1);
  s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

/* ── 02 · THE PROBLEM — "Finance was built in pieces." ─────────────────────
   One lens, cut into five, and the cut is what you get. The emitter behind it
   is now RADIAL — chapter 03's field — so what the five pieces refract is ONE
   continuous set of concentric rings. Closed, the rings run through the whole
   disc; parted, they never line up again, and each piece carries its own tilt
   so it reads the same field at its own angle. The sentence is told by the
   light, and the near-miss beat keeps offering the whole and never delivering.
   The wedges are FAT now: at .11 deep they were five wafers with one constant
   normal each, and a constant normal has no light to move. */
World.prototype.buildPieces = function () {
  const g = new THREE.Group(), N = 5;
  const mat = this.glassMat([1, 3.4, 0, 1.15], 0x2f8dff, -3.2, 1.44);
  const parts = [];
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2 + .040, a1 = ((i + 1) / N) * Math.PI * 2 - .040;
    /* the inner radius is set by the BEVEL, not by eye: at .30 the arc at the
       hub is narrower than twice the bevel and the corners self-intersect */
    const geo = new THREE.ExtrudeGeometry(wedgeShape(.38, 1.14, a0, a1), FAT);
    const m = glassMesh(geo, mat);
    const mid = (a0 + a1) / 2;
    m.userData = { dx: Math.cos(mid), dy: Math.sin(mid), ph: i * 1.27 };
    parts.push(m); g.add(m);
  }
  g.add(this.emitQuad(mat, -3.2));
  g.userData = { mat, parts };
  this.groups.pieces = g; this.scene.add(g);
};
STATES.pieces = {
  cam: { pos: [.35, .30, 4.6], look: [0, 0, 0], fov: 32, fit: 1.16 },
  pose(W, c, p, g, t) {
    const G = W.groups.pieces; if (!G) return; const u = G.userData;
    G.visible = true; u.mat.uniforms.uT.value = t;
    /* `pow` keeps it near the OPEN state most of the time — a fit that is
       almost always available is not a problem, it is a solution waiting */
    const beat = Math.pow(sat(Math.sin(t * .34) * .5 + .5), 3.2);
    for (let i = 0; i < u.parts.length; i++) {
      const m = u.parts[i], d = m.userData;
      const off = lerp(.30, .030, beat) + Math.sin(t * .9 + d.ph) * .016;
      m.position.set(d.dx * off * g, d.dy * off * g, Math.sin(t * .7 + d.ph) * .06);
      m.rotation.z = lerp(Math.sin(t * .43 + d.ph) * .105, 0, beat);
      m.rotation.x = lerp(Math.sin(t * .31 + i) * .15, 0, beat);
      m.rotation.y = lerp(Math.cos(t * .27 + i * .8) * .15, 0, beat);
    }
    /* the whole thing all but resolves, and the field answers: the gain lifts
       only in the instant the rings would have run through */
    u.mat.uniforms.uGain.value = u.mat.userData.gain * (1 + beat * .34);
    G.rotation.y = Math.sin(t * .21) * .30 + W.mx * .26;
    G.rotation.x = -.18 + Math.sin(t * .17) * .06 - W.my * .18;
    G.scale.setScalar(lerp(.80, 1, smooth(g)));
  },
};

/* ── 03 · ECON CORE — "The complexity stays underneath." ───────────────────
   Read top to bottom, because the sentence is: one calm lens, and under it the
   machinery that earns the calm. The lens never hurries; the understructure
   never stops. */
World.prototype.buildUnderneath = function () {
  const g = new THREE.Group();
  const mat = this.glassMat([1, 4.4, 0, 1.5], 0x2f8dff, -3.0, 1.30);
  const prof = [];
  for (let i = 0; i <= 22; i++) {
    const s = i / 22, r = s * 1.06;
    prof.push(new THREE.Vector2(r, Math.cos(s * Math.PI * .5) * .27 + .04));
  }
  for (let i = 22; i >= 0; i--) {
    const s = i / 22, r = s * 1.06;
    prof.push(new THREE.Vector2(r, Math.cos(s * Math.PI * .5) * .06 - .05));
  }
  const lens = glassMesh(new THREE.LatheGeometry(prof, 44), mat);
  lens.position.y = .62;
  const rods = [];
  const K = 14;
  for (let i = 0; i < K; i++) {
    const rg = new THREE.ExtrudeGeometry(rrShape(.10, .10, .028), { ...EX, depth: .42 + (i % 4) * .12 });
    const m = glassMesh(rg, mat);
    m.rotation.x = Math.PI / 2;
    m.userData = { i, ph: i * .83 };
    rods.push(m); g.add(m);
  }
  g.add(lens, this.emitQuad(mat, -3.0));
  g.userData = { mat, lens, rods, K };
  this.groups.underneath = g; this.scene.add(g);
};
STATES.underneath = {
  cam: { pos: [.20, .26, 4.9], look: [0, 0, 0], fov: 33, fit: 1.08 },
  pose(W, c, p, g, t) {
    const G = W.groups.underneath; if (!G) return; const u = G.userData;
    G.visible = true; u.mat.uniforms.uT.value = t;
    u.lens.rotation.y = t * .16;
    u.lens.position.y = (.60 + Math.sin(t * .5) * .02) * g;
    const COLS = 7;
    for (let i = 0; i < u.K; i++) {
      const m = u.rods[i], col = i % COLS, row = (i / COLS) | 0;
      const x = (col / (COLS - 1) - .5) * 1.72;
      const y = -.30 - row * .40;
      /* the churn: each rod runs its own cycle, so the field never pulses
         together — a synchronised understructure reads as one moving object
         rather than as many operations */
      const k = (Math.sin(t * (.9 + (i % 5) * .21) + m.userData.ph) * .5 + .5);
      m.position.set(x * g, y * g, -.1 + k * .34);
      m.scale.set(1, 1, .5 + k * 1.05);
      m.rotation.z = Math.sin(t * .4 + i) * .06;
    }
    G.rotation.y = Math.sin(t * .18) * .22 + W.mx * .22;
    G.position.y = .12 * g;
    G.scale.setScalar(lerp(.82, 1, smooth(g)));
  },
};

/* ── 04 · MARKETS — "Trade what comes next." ───────────────────────────────
   A prism, and a bead that cannot stay on its apex. The old fork was three
   rounded-rect wafers and read as a chrome Y — three constant normals, nothing
   for the light to do. A prism is the one solid whose whole job is to send what
   arrives one way or the other, and it is also the one where this shader's
   dispersion lands where a reader already expects it. The side alternates every
   cycle, because the point of the chapter is that the outcome is not known yet;
   the field's own angle follows the bead, so the light takes the position too. */
World.prototype.buildLadder = function () {
  const g = new THREE.Group();
  const mat = this.glassMat([0, 2.6, 1.15, .95], 0x2f8dff, -3.1, 1.22);
  const PW = 2.10, PH = 1.56, PY = -.08;
  const prism = glassMesh(new THREE.ExtrudeGeometry(triShape(PW, PH, .12),
    { ...FAT, depth: .62, bevelSize: .105, bevelThickness: .115 }), mat);
  prism.position.y = PY;
  const bead = glassMesh(new THREE.SphereGeometry(.165, 28, 20), mat);
  bead.userData = { noFit: true };            // a transient must not set the framing
  g.add(prism, bead, this.emitQuad(mat, -3.1));
  g.userData = { mat, prism, bead, PW, PH, PY };
  this.groups.ladder = g; this.scene.add(g);
};
STATES.ladder = {
  cam: { pos: [.10, .18, 4.7], look: [0, -.04, 0], fov: 33, fit: 1.20 },
  pose(W, c, p, g, t) {
    const G = W.groups.ladder; if (!G) return; const u = G.userData;
    G.visible = true; u.mat.uniforms.uT.value = t;
    const CY = 5.2, k = (t % CY) / CY;
    const side = ((t / CY) | 0) % 2 ? 1 : -1;
    u.prism.scale.setScalar(g);
    u.prism.position.y = u.PY * g;
    /* it turns on its own axis. Face-on, a triangular solid is a triangle, and
       a triangle is not glass — the slow yaw keeps a second face and the apex
       edge in the silhouette at all times, which is where the split shows. */
    u.prism.rotation.y = Math.sin(t * .23) * .56;
    const APX = u.PY + u.PH / 2 + .17;
    const COR = [side * (u.PW / 2 - .10), u.PY - u.PH / 2 + .21];
    let x, y;
    if (k < .26) {                              // fall — gravity, not a lerp
      const q = k / .26; x = 0; y = lerp(2.10, APX, q * q);
    } else if (k < .70) {                       // slide, accelerating
      const q = (k - .26) / .44, e = q * q;
      x = lerp(0, COR[0], e); y = lerp(APX, COR[1], e);
    } else {                                    // off the corner, out of frame
      const q = (k - .70) / .30;
      x = COR[0] + side * q * .62; y = COR[1] - q * q * 1.60;
    }
    u.bead.position.set(x * g, y * g, .52 * g);
    const f = smooth(sat(k / .05)) * (1 - smooth(sat((k - .78) / .22)));
    u.bead.scale.setScalar(g * f);
    u.bead.visible = f > .02;
    const commit = smooth(sat((k - .26) / .44));
    u.mat.uniforms.uE.value.z = 1.15 + side * .26 * commit;
    u.mat.uniforms.uGain.value = u.mat.userData.gain
      * (1 + Math.pow(sat(1 - Math.abs(k - .28) / .09), 3) * .55);
    G.rotation.y = -.16 + Math.sin(t * .23) * .18 + W.mx * .26;
    G.rotation.x = -.08 + Math.sin(t * .19) * .05 - W.my * .16;
    G.scale.setScalar(lerp(.80, 1, smooth(g)));
  },
};

/* ── 05 · QUANT — "Let intelligence move your capital." ────────────────────
   A gyroscope, kept, because the argument is right: the outer ring is the bound
   and it is visible before it is ever tested. What changed is the balance. The
   thing that MOVES is now the mass — a ball lens big enough to invert the field
   behind it — and the three rings are the cage around it rather than three
   pencil lines with a pea inside. tanh still saturates the walk, so the bead
   approaches the bound, touches, and is turned back; a hard clamp reads as a
   stuck renderer. */
World.prototype.buildMandate = function () {
  const g = new THREE.Group();
  const mat = this.glassMat([1, 3.6, 0, 1.35], 0x2f8dff, -3.0, 1.55);
  const ring = (r, tube, rx, ry) => {
    const m = glassMesh(new THREE.TorusGeometry(r, tube, 16, 76), mat);
    m.rotation.set(rx, ry, 0); return m;
  };
  const r1 = ring(1.40, .125, 0, 0);
  const r2 = ring(1.16, .105, Math.PI / 2 - .34, 0);
  const r3 = ring(.94, .090, .30, Math.PI / 2);
  /* a .34 ball inside a 1.34 cage is a pea in a gyroscope: the limits became
     the subject and the thing they limit became a detail. The capital is what
     moves, so the capital is the mass. */
  const ball = glassMesh(new THREE.SphereGeometry(.50, 44, 30), mat);
  g.add(r1, r2, r3, ball, this.emitQuad(mat, -3.0));
  g.userData = { mat, r1, r2, r3, ball, hit: 0 };
  this.groups.mandate = g; this.scene.add(g);
};
STATES.mandate = {
  cam: { pos: [.25, .22, 4.6], look: [0, 0, 0], fov: 33, fit: 1.10 },
  pose(W, c, p, g, t) {
    const G = W.groups.mandate; if (!G) return; const u = G.userData;
    G.visible = true; u.mat.uniforms.uT.value = t;
    u.r1.rotation.z = t * .27; u.r1.rotation.x = Math.sin(t * .21) * .22;
    u.r2.rotation.z = -t * .41; u.r2.rotation.y = Math.sin(t * .17) * .3;
    u.r3.rotation.z = t * .62;  u.r3.rotation.x = .30 + Math.sin(t * .29) * .4;
    for (const m of [u.r1, u.r2, u.r3]) m.scale.setScalar(g);
    /* the bound is the INNERMOST ring's clear radius less the ball's own — the
       limit has to be where the mass would actually touch it, not a number */
    const LIM = .94 - .090 - .50;
    const raw = Math.sin(t * .61) * .55 + Math.sin(t * 1.43 + 1.1) * .34 + Math.sin(t * 2.7 + .4) * .17;
    const rawY = Math.cos(t * .53 + .7) * .5 + Math.cos(t * 1.7 + .3) * .3;
    const bx = LIM * Math.tanh(raw / LIM), by = LIM * Math.tanh(rawY / LIM);
    const near = sat((Math.hypot(bx, by) / LIM - .84) / .16);
    u.hit = lerp(u.hit, near, W.rate ? W.rate(.22) : .22);
    u.ball.position.set(bx * g, by * g, Math.sin(t * .9) * .10 * g);
    u.ball.scale.setScalar(g * (1 + u.hit * .07));
    u.mat.uniforms.uGain.value = u.mat.userData.gain * (1 + u.hit * .55);
    G.rotation.y = Math.sin(t * .19) * .24 + W.mx * .3;
    /* looked at dead-on, two orthogonal rings are a vertical bar and a
       horizontal bar, and the gyroscope reads as a plus sign. The tilt turns
       them back into ellipses. */
    G.rotation.x = -.24 + Math.sin(t * .15) * .07 - W.my * .2;
    G.scale.setScalar(lerp(.80, 1, smooth(g)));
  },
};

/* ── 06 · CONNECT — "Build the product. Not the plumbing." ─────────────────
   The old device drew the plumbing: seven filaments of radius .05 into a
   collar, which is both the thinnest thing on the page and an argument against
   the headline. What the chapter actually claims is "protocols become
   primitives" — so: four DIFFERENT rough solids arrive, each one is gone at the
   port, and an identical sphere leaves on the far side. What changes is not the
   count, it is the kind. Nothing of the plumbing is drawn at all, which is the
   headline. The port itself is the mass, and the radial field behind it reads
   as light coming through the bore. */
World.prototype.buildPort = function () {
  const g = new THREE.Group(), N = 4;
  const mat = this.glassMat([1, 3.0, 0, 1.25], 0xC17B00, -3.2, 1.35);
  const face = new THREE.Shape();
  face.absarc(0, 0, 1.02, 0, Math.PI * 2, false);
  const bore = new THREE.Path();
  bore.absarc(0, 0, .60, 0, Math.PI * 2, true);
  face.holes.push(bore);
  /* curveSegments is per-CURVE and a closed circle is one curve: at FAT's 16
     the port's silhouette is a visible 16-gon. Arcs of 70 degrees elsewhere on
     this page are fine at 16; a full circle is not. */
  const port = glassMesh(new THREE.ExtrudeGeometry(face,
    { ...FAT, depth: .46, bevelSize: .092, bevelThickness: .102, curveSegments: 76 }), mat);
  port.rotation.y = Math.PI / 2;               // the bore runs along +x
  const kinds = [
    () => new THREE.TetrahedronGeometry(.40),
    () => new THREE.BoxGeometry(.50, .50, .50),
    () => new THREE.OctahedronGeometry(.42),
    () => new THREE.DodecahedronGeometry(.38),
  ];
  const rough = [], prim = [], rnd = mulberry32(0x06c7);
  for (let i = 0; i < N; i++) {
    const a = glassMesh(kinds[i](), mat);
    const b = glassMesh(new THREE.SphereGeometry(.32, 30, 22), mat);
    a.userData = { ph: i / N, y: (rnd() - .5) * .48, z: (rnd() - .5) * .48,
                   sp: .7 + rnd() * .7, noFit: true };
    b.userData = { noFit: true };
    rough.push(a); prim.push(b); g.add(a, b);
  }
  g.add(port, this.emitQuad(mat, -3.2));
  g.userData = { mat, port, rough, prim, N };
  this.groups.port = g; this.scene.add(g);
};
STATES.port = {
  cam: { pos: [0, .16, 4.8], look: [0, 0, 0], fov: 33, fit: 1.36 },
  pose(W, c, p, g, t) {
    const G = W.groups.port; if (!G) return; const u = G.userData;
    G.visible = true; u.mat.uniforms.uT.value = t;
    u.port.scale.setScalar(g);
    const CY = 6.0;
    for (let i = 0; i < u.N; i++) {
      const a = u.rough[i], b = u.prim[i], d = a.userData;
      const q = ((t / CY) + d.ph) % 1;
      /* one phase, two halves. The rough solid owns q < .5 and is gone by the
         port; the sphere owns q > .5 and starts there. They are never both
         present, so the change happens AT the interface and nowhere else. */
      const inq = sat(q / .5), outq = sat((q - .5) / .5);
      a.position.set(lerp(-2.70, 0, inq) * g, d.y * g, d.z * g);
      a.rotation.set(t * .8 * d.sp, t * .62 * d.sp, t * .3);
      const af = smooth(sat(inq / .12)) * (1 - smooth(sat((inq - .84) / .16)));
      a.scale.setScalar(g * af); a.visible = af > .02 && q < .5;
      /* out the far side they are identical, evenly spaced and no longer
         tumbling: a primitive has no orientation you need to know about */
      b.position.set(lerp(0, 2.70, outq) * g, d.y * .32 * g, d.z * .32 * g);
      const bf = smooth(sat(outq / .16)) * (1 - smooth(sat((outq - .84) / .16)));
      b.scale.setScalar(g * bf); b.visible = bf > .02 && q >= .5;
    }
    /* the port flares as each one passes through it */
    const ph = ((t / CY) % (1 / u.N)) * u.N;
    u.mat.uniforms.uGain.value = u.mat.userData.gain
      * (1 + Math.pow(sat(1 - Math.abs(ph - .5) / .16), 3) * .45);
    /* The bore runs along +x, so the yaw that OPENS it is measured from
       edge-on, not from face-on. Below about .8 rad the ring is still nearly
       side-on and reads as a wheel; past about 1.2 the extrude depth swallows
       the opening and it reads as a barrel. */
    G.rotation.y = -1.02 + Math.sin(t * .2) * .09 + W.mx * .22;
    G.rotation.x = -.10 + Math.sin(t * .16) * .05 - W.my * .16;
    G.scale.setScalar(lerp(.82, 1, smooth(g)));
  },
};

/* ── 07 · THE CATEGORY — "…won't look like today's infrastructure." ────────
   Rough chunks come in and round off into ONE smooth solid, and the rounding is
   real rather than implied: a faceted shell and a smooth ball share a centre
   and a radius and cross-fade by scale, so the facets visibly go away behind
   the surface that replaces them. The ball's radius is CONSTANT — a subject
   that grows under an auto-fit is a subject the camera cancels — and the chunks
   are out of the fit, so they enter from off-frame instead of shrinking. */
World.prototype.buildFuse = function () {
  const g = new THREE.Group(), K = 6;
  const mat = this.glassMat([1, 3.2, 0, 1.1], 0x2f8dff, -3.0, 1.00);
  /* NOT a sphere. A perfect sphere refracting a RADIAL field is radially
     symmetric by construction, so every ray lands on the same ring and the
     whole subject resolves to one flat blue blob — measured, and worse than the
     device it replaced. The fused state is a CUT solid: fine facets, each one a
     different normal, which is what gives the field somewhere to break. */
  const ball = glassMesh(new THREE.IcosahedronGeometry(.92, 2), mat);
  /* authored 1.5% inside, so once the cut solid overtakes it the coarse facets
     are strictly interior and vanish without a z-fight */
  const rough = glassMesh(new THREE.IcosahedronGeometry(.906, 0), mat);
  const chunks = [], rnd = mulberry32(0x51fe);
  for (let i = 0; i < K; i++) {
    const m = glassMesh(new THREE.IcosahedronGeometry(.30 + rnd() * .14, 0), mat);
    m.userData = { a: (i / K) * Math.PI * 2 + rnd() * .4, r: 1.62 + rnd() * .50,
                   y: (rnd() - .5) * 1.35, sp: .5 + rnd() * .8, ph: rnd() * 6.3,
                   noFit: true };
    chunks.push(m); g.add(m);
  }
  g.add(ball, rough, this.emitQuad(mat, -3.0));
  g.userData = { mat, ball, rough, chunks, K };
  this.groups.fuse = g; this.scene.add(g);
};
STATES.fuse = {
  cam: { pos: [.20, .20, 4.7], look: [0, 0, 0], fov: 33, fit: 1.44 },
  pose(W, c, p, g, t) {
    const G = W.groups.fuse; if (!G) return; const u = G.userData;
    G.visible = true; u.mat.uniforms.uT.value = t;
    const CY = 8.0, k = (t % CY) / CY;
    /* it fuses and then it HOLDS: a category that resolves for one frame and
       comes apart again is not a category */
    const draw = smooth(sat((k - .06) / .40)) * (1 - smooth(sat((k - .86) / .12)));
    for (let i = 0; i < u.K; i++) {
      const m = u.chunks[i], d = m.userData;
      const a = d.a + t * .16 * d.sp, r = lerp(d.r, .80, draw);
      m.position.set(Math.cos(a) * r * g, (d.y * (1 - draw * .86)) * g,
                     Math.sin(a) * r * .55 * g);
      m.rotation.set(t * .5 * d.sp + d.ph, t * .37 * d.sp, 0);
      const s = lerp(1, .05, draw);
      m.scale.setScalar(g * s); m.visible = s > .05;
    }
    const fa = smooth(sat((draw - .28) / .46));
    u.rough.scale.setScalar(g * (1 - fa)); u.rough.visible = 1 - fa > .02;
    u.ball.scale.setScalar(g * fa);        u.ball.visible = fa > .02;
    u.rough.rotation.set(t * .10, t * .16, 0);
    u.ball.rotation.set(t * .09, t * .14, 0);
    u.mat.uniforms.uGain.value = u.mat.userData.gain * (1 + draw * .26);
    G.rotation.y = Math.sin(t * .17) * .2 + W.mx * .26;
    G.rotation.x = Math.sin(t * .13) * .06 - W.my * .18;
    G.scale.setScalar(lerp(.82, 1, smooth(g)));
  },
};

/* ── 08 · DEVELOPERS — "Build in days, not integrations." ──────────────────
   One block with a bite out of it, and the exact piece that fills the bite. The
   old rack was five .17-deep wafers between two rails and read as a radiator.
   The payoff here is optical and it is the whole chapter: the field behind this
   card runs in HORIZONTAL bands, and the module's geometry is authored AT ITS
   SEAT, so it carries the block's own refraction with it. Out of the slot, the
   bands inside it run at a different offset to the bands inside the block;
   seated, the two are one solid and the bands run straight through the seam.
   One integration, and it lines up. It is chapter 02's argument, answered. */
World.prototype.buildDays = function () {
  const g = new THREE.Group();
  const mat = this.glassMat([0, 2.4, 1.5708, 1.0], 0x2f8dff, -3.1, 1.25);
  const BW = 1.98, BH = 1.48, NW = .70, NH = .58, NY = -.04;
  const block = glassMesh(new THREE.ExtrudeGeometry(
    notchShape(BW, BH, .15, NW, NH, NY), { ...FAT, depth: .58 }), mat);
  /* the seam has to survive a 1440px screenshot: at a .05 gap the two pieces
     merged into one blob at every size a reader will ever see it at */
  const mg = new THREE.ExtrudeGeometry(rrShape(NW - .085, NH - .085, .08),
    { ...FAT, depth: .58, bevelSize: .072, bevelThickness: .080 });
  mg.translate(BW / 2 - NW / 2, NY, 0);
  const mod = glassMesh(mg, mat);
  mod.userData = { noFit: true };     // it arrives from off-frame; it is not the frame
  g.add(block, mod, this.emitQuad(mat, -3.1));
  g.userData = { mat, block, mod };
  this.groups.days = g; this.scene.add(g);
};
STATES.days = {
  cam: { pos: [.05, .12, 4.9], look: [0, 0, 0], fov: 33, fit: 1.22 },
  pose(W, c, p, g, t) {
    const G = W.groups.days; if (!G) return; const u = G.userData;
    G.visible = true; u.mat.uniforms.uT.value = t;
    u.block.scale.setScalar(g);
    const CY = 6.4, k = (t % CY) / CY;
    /* it seats early and STAYS: the claim is not that integration is quick, it
       is that it is already done */
    const a = Math.max(1 - smooth(sat(k / .28)), smooth(sat((k - .92) / .08)));
    u.mod.position.set(lerp(0, 1.38, a) * g, lerp(0, .38, a) * g, lerp(0, 1.10, a) * g);
    /* the geometry is offset to the seat, so a rotation here pivots about the
       BLOCK's centre and the piece swings in on an arc rather than sliding */
    u.mod.rotation.set(a * .16, a * -.44, a * .10);
    u.mod.scale.setScalar(g);
    u.mat.uniforms.uGain.value = u.mat.userData.gain
      * (1 + Math.pow(sat(1 - Math.abs(k - .30) / .10), 3) * .7);
    G.rotation.y = -.34 + Math.sin(t * .18) * .15 + W.mx * .26;
    G.rotation.x = Math.sin(t * .14) * .05 - W.my * .16;
    G.scale.setScalar(lerp(.84, 1, smooth(g)));
  },
};

/* ── 09 · START — "Finance, without the friction." ─────────────────────────
   The iris is kept and so is its tuning: six 30-degree blades stopping short of
   the ring, because at 24 degrees each they covered 288 of the 360 available
   and the thing read as a propeller. What changed is depth. At .085 they were
   six foils with one normal apiece; at .40 with a real bevel they are blades of
   glass you can watch the field bend inside, and shut they read as one lens.
   Friction is the thing you can SEE not happening. */
World.prototype.buildDoor = function () {
  const g = new THREE.Group(), N = 6;
  /* gain 1.70 was tuned against .085-deep foils, where the refracted field
     covered a sliver of each blade. On bodies with a real bevel the same gain
     saturates the whole face to white and the iris reads as machined steel —
     which is the one thing this material must never look like. */
  /* THE ACTUAL CAUSE of the steel, and it is in the field rather than in the
     geometry: emitAt mixes toward WHITE across half of every phase, so at a
     radial frequency of 2.4 the white lobes are wide enough that a blade with a
     real face samples one whole lobe and comes back as brushed metal. Chapter
     03, the one that works, runs at 4.4. At 4.2 the lobes are narrower than a
     blade and the face averages back to blue. */
  const mat = this.glassMat([1, 4.2, 0, 1.2], 0x2f8dff, -3.2, 1.34);
  const blades = [];
  for (let i = 0; i < N; i++) {
    const geo = new THREE.ExtrudeGeometry(wedgeShape(.40, 1.02, -.26, .26),
      /* the bevel is a TURN, not a face: at .085 it owned enough of each blade
         that the Fresnel rim fired across most of the silhouette */
      { ...FAT, depth: .40, bevelSize: .052, bevelThickness: .058 });
    const pivot = new THREE.Group();
    const m = glassMesh(geo, mat);
    m.position.x = -.02;
    pivot.add(m);
    pivot.rotation.z = (i / N) * Math.PI * 2;
    pivot.userData = { base: (i / N) * Math.PI * 2 };
    blades.push(pivot); g.add(pivot);
  }
  const ring = glassMesh(new THREE.TorusGeometry(1.26, .082, 14, 72), mat);
  const bead = glassMesh(new THREE.SphereGeometry(.16, 28, 20), mat);
  bead.userData = { noFit: true };
  g.add(ring, bead, this.emitQuad(mat, -3.2));
  g.userData = { mat, blades, ring, bead, N };
  this.groups.door = g; this.scene.add(g);
};
STATES.door = {
  cam: { pos: [0, .10, 5.0], look: [0, 0, 0], fov: 33, fit: 1.18 },
  pose(W, c, p, g, t) {
    const G = W.groups.door; if (!G) return; const u = G.userData;
    G.visible = true; u.mat.uniforms.uT.value = t;
    const CY = 6.4, k = (t % CY) / CY;
    /* opens early, holds long, shuts only at the very end — the last image on
       the page should be a door that is open */
    const open = smooth(sat((k - .05) / .26)) * (1 - smooth(sat((k - .86) / .14)));
    for (let i = 0; i < u.N; i++) {
      const b = u.blades[i];
      b.rotation.z = b.userData.base + open * 1.06;
      /* a real iris blade PITCHES out of the plane as it opens. It also gives
         each blade a normal of its own, so the field lands somewhere different
         on every one of the six instead of the same band across all of them. */
      b.children[0].rotation.x = open * .42;
      b.children[0].position.x = lerp(-.02, .50, open);
      b.children[0].scale.setScalar(g);
    }
    u.ring.rotation.z = t * .09;
    u.ring.scale.setScalar(g);
    const through = sat((k - .30) / .40);
    u.bead.position.set(0, 0, lerp(-1.8, 2.2, smooth(through)) * g);
    const f = open * (1 - Math.pow(Math.abs(through * 2 - 1), 3));
    u.bead.scale.setScalar(g * f);
    u.bead.visible = f > .02;
    u.mat.uniforms.uGain.value = u.mat.userData.gain * (1 + open * .40);
    G.rotation.y = Math.sin(t * .16) * .16 + W.mx * .22;
    G.rotation.x = Math.sin(t * .12) * .05 - W.my * .14;
    G.scale.setScalar(lerp(.86, 1, smooth(g)));
  },
};

/* Shared chapter geometry and motion. All rendered chapters use the same
   glass field and paired assembly, with their own solids and framing. */
function pairSweep(color, z) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(6.6, .07), new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: .28, depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  m.position.z = z; m.rotation.z = -.11; m.userData.noFit = true;
  return m;
}

function buildHeroGrammar(W, key, opt) {
  const g = new THREE.Group();
  const mat = W.glassMat(opt.field || [1, 4.15, 0, 1.12], opt.color, -3.16, opt.gain || 1.22);
  const obj = new THREE.Group();
  const a = opt.shape(mat, 1), b = opt.shape(mat, -1, a.geometry);
  for (const [m, sign] of [[a, 1], [b, -1]]) {
    m.userData.pair = {
      sign,
      basePos: m.position.clone(),
      baseRot: m.rotation.clone(),
      baseScale: m.scale.clone(),
    };
    obj.add(m);
  }
  const sweep = pairSweep(opt.color, -2.92);
  g.add(obj, W.emitQuad(mat, -3.16), sweep);
  g.userData = { mat, obj, a, b, sweep, opt };
  W.groups[key] = g; W.scene.add(g);
}

function heroGrammarState(cam) {
  return {
    cam,
    pose(W, c, p, g, t) {
      const G = W.groups[c.state]; if (!G) return; const u = G.userData, o = u.opt;
      G.visible = true; u.mat.uniforms.uT.value = t;
      const close = smooth(g), gap = lerp(o.open, o.lock, close), axis = o.axis;
      for (const m of [u.a, u.b]) {
        const d = m.userData.pair, s = d.sign;
        m.position.copy(d.basePos).addScaledVector(axis, s * gap);
        m.rotation.set(
          d.baseRot.x + s * o.tilt[0] * (1 - close),
          d.baseRot.y + s * o.tilt[1] * (1 - close),
          d.baseRot.z + s * o.tilt[2] * (1 - close),
        );
        m.scale.copy(d.baseScale).multiplyScalar(g);
      }
      /* Match the hero: the scroll position is a light position, not merely a
         timeline. The beam crosses each solved form as the reader enters it. */
      const sc = sat(p);
      u.sweep.position.y = -.92 + sc * 1.84;
      u.sweep.rotation.z = -.11 + Math.sin(t * .18) * .045;
      u.sweep.material.opacity = (.11 + close * .22) * g;
      u.mat.uniforms.uGain.value = u.mat.userData.gain * (1 + close * .34);
      u.obj.rotation.y = o.yaw + Math.sin(t * .17 + o.phase) * .13 + W.mx * .24;
      u.obj.rotation.x = o.pitch + Math.sin(t * .13 + o.phase) * .05 - W.my * .17;
      u.obj.rotation.z = Math.sin(t * .11 + o.phase) * .025;
      G.scale.setScalar(lerp(.80, 1, smooth(g)));
    },
  };
}

/* 02 · SIGNAL: two hexagonal sampling cells become one resolved lens. */
World.prototype.buildSignals = function () {
  buildHeroGrammar(this, 'signals', {
    color: 0x2f8dff, axis: V(0, 1, 0), open: 1.00, lock: .35, tilt: [.38, .16, .48],
    yaw: -.18, pitch: -.13, phase: .2,
    shape: (mat, sign, geometry) => {
      const m = glassMesh(geometry || new THREE.CylinderGeometry(.62, .62, .58, 6, 1), mat);
      m.rotation.x = Math.PI / 2; m.rotation.z = sign * .08; return m;
    },
  });
};
STATES.signals = heroGrammarState({ pos: [.16, .16, 4.7], look: [0, 0, 0], fov: 33, fit: 1.16 });

/* 03 · COMPUTE: paired chip slabs lock into one GPU-sized instrument. */
World.prototype.buildCompute = function () {
  buildHeroGrammar(this, 'compute', {
    color: 0x2f8dff, axis: V(1, 0, 0), open: 1.42, lock: .76, tilt: [.16, .52, .18],
    yaw: -.15, pitch: -.11, phase: 1.1,
    shape: (mat, sign, geometry) => {
      const m = glassMesh(geometry || new THREE.ExtrudeGeometry(rrShape(1.10, .72, .12), { ...FAT, depth: .38, bevelSize: .075, bevelThickness: .08 }), mat);
      m.rotation.z = sign * .035; return m;
    },
  });
};
STATES.compute = heroGrammarState({ pos: [.14, .15, 4.85], look: [0, 0, 0], fov: 33, fit: 1.25 });

/* 04 · LIBRARY: two circular model states close into a selected orbit. */
World.prototype.buildLibrary = function () {
  buildHeroGrammar(this, 'library', {
    color: 0x2f8dff, axis: V(0, 1, 0), open: 1.18, lock: .66, tilt: [.50, .33, .42],
    yaw: .08, pitch: -.15, phase: 2.0,
    shape: (mat, sign, geometry) => {
      const m = glassMesh(geometry || new THREE.TorusGeometry(.60, .12, 18, 76), mat);
      m.rotation.x = sign * .18; return m;
    },
  });
};
STATES.library = heroGrammarState({ pos: [.14, .16, 4.78], look: [0, 0, 0], fov: 33, fit: 1.28 });

/* 05 · AGENTS: two faceted decision masses resolve around one mandate. */
World.prototype.buildAgents = function () {
  buildHeroGrammar(this, 'agents', {
    color: 0x2f8dff, axis: V(.72, .70, 0), open: 1.12, lock: .60, tilt: [.42, .52, .58],
    yaw: -.24, pitch: -.17, phase: 2.8,
    shape: (mat, sign, geometry) => {
      const m = glassMesh(geometry || new THREE.DodecahedronGeometry(.66, 1), mat);
      m.rotation.y = sign * .22; return m;
    },
  });
};
STATES.agents = heroGrammarState({ pos: [.16, .17, 4.72], look: [0, 0, 0], fov: 33, fit: 1.18 });

/* 06 · EXECUTION: two braided paths meet at a single clearing point. */
World.prototype.buildExecution = function () {
  buildHeroGrammar(this, 'execution', {
    color: 0x2f8dff, axis: V(1, 0, 0), open: 1.22, lock: .70, tilt: [.35, .44, .33],
    yaw: -.10, pitch: -.16, phase: 3.6,
    shape: (mat, sign, geometry) => {
      const m = glassMesh(geometry || new THREE.TorusKnotGeometry(.43, .105, 96, 14, 2, 3), mat);
      m.rotation.z = sign * .18; return m;
    },
  });
};
STATES.execution = heroGrammarState({ pos: [.12, .15, 4.82], look: [0, 0, 0], fov: 33, fit: 1.28 });

/* 07 · FEEDBACK: two faceted lenses lock into a learning loop. */
World.prototype.buildFeedback = function () {
  buildHeroGrammar(this, 'feedback', {
    color: 0x2f8dff, axis: V(0, 1, 0), open: 1.16, lock: .68, tilt: [.62, .22, .52],
    yaw: .02, pitch: -.14, phase: 4.4,
    shape: (mat, sign, geometry) => {
      const m = glassMesh(geometry || new THREE.IcosahedronGeometry(.70, 2), mat);
      m.scale.set(1.20, .62, .84); m.rotation.y = sign * .22; return m;
    },
  });
};
STATES.feedback = heroGrammarState({ pos: [.12, .16, 4.8], look: [0, 0, 0], fov: 33, fit: 1.30 });

/* 08 · APP: two interface plates align into a ready-to-use surface. */
World.prototype.buildTerminal = function () {
  buildHeroGrammar(this, 'terminal', {
    color: 0x2f8dff, axis: V(1, 0, 0), open: 1.46, lock: .78, tilt: [.13, .42, .16],
    yaw: -.18, pitch: -.13, phase: 5.2,
    shape: (mat, sign, geometry) => {
      const m = glassMesh(geometry || new THREE.ExtrudeGeometry(rrShape(1.02, .76, .14), { ...FAT, depth: .34, bevelSize: .072, bevelThickness: .08 }), mat);
      m.rotation.z = sign * .035; return m;
    },
  });
};
STATES.terminal = heroGrammarState({ pos: [.12, .15, 4.84], look: [0, 0, 0], fov: 33, fit: 1.25 });

/* ════════════════════════════════════════════════════════════════════════
   8. THE RENDER LOOP — one canvas, one aperture per card
   ════════════════════════════════════════════════════════════════════════ */
const STAGE_HEX = 0x080914;

/* The scissor rect comes from getBoundingClientRect ON PURPOSE, and this is
   the one place it is correct: the stage is scaled by a transform, and what
   the aperture needs is the box actually on screen, not the layout box.
   (Renderers and 2D canvases are still sized from offsetWidth — taxonomy #17.) */
function stageRect(el, W, H) {
  const r = el.getBoundingClientRect();
  const x = Math.max(0, r.left), y = Math.max(0, H - r.bottom);
  const x2 = Math.min(W, r.right), y2 = Math.min(H, H - r.top);
  const w = x2 - x, h = y2 - y;
  if (w < 6 || h < 6) return null;
  return { x, y, w, h };
}

/* Framing was hand-tuned per state, then the four aperture frames changed
   every light card's aspect ratio underneath it: the flock overflowed top and
   bottom, the fan ran off the left column, and the measured ink centroid on
   `who` sat +58% of the half-width off centre. A hand-tuned constant cannot
   track a rectangle that varies. States that declare `fit` now derive their
   distance from the union bounds of everything actually rendered, so the
   subject fills its window to a stated margin whatever shape the window is.
   The states that CROP on purpose — the seam macro on 09, the door on 11 —
   simply do not declare it. */
const _fitBox = new THREE.Box3(), _fitTmp = new THREE.Box3(), _fitDir = new THREE.Vector3();
const _fitC = new THREE.Vector3(), _fitR = new THREE.Vector3(), _fitU = new THREE.Vector3(), _fitV = new THREE.Vector3();
World.prototype.fitBounds = function () {
  this.scene.updateMatrixWorld(true);
  _fitBox.makeEmpty();
  /* Traversed by hand rather than with expandByObject, for two reasons: an
     InstancedMesh caches its bounding box and these matrices are rewritten
     every frame, and anything that TRAVELS (a gauge marker riding its ring, a
     pulse running down a tube) would drag the whole framing along with it —
     the composition must not drift because one small part moved. */
  const stack = [];
  for (const k in this.groups) {
    const g = this.groups[k];
    if (k !== 'dust' && g.visible) stack.push(g);
  }
  while (stack.length) {
    const o = stack.pop();
    if (o.userData && o.userData.noFit) continue;
    if (o.isInstancedMesh) o.boundingBox = null;
    const bb = o.isInstancedMesh
      ? (o.computeBoundingBox(), o.boundingBox)
      : (o.geometry ? (o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox)) : null);
    if (bb) { _fitTmp.copy(bb).applyMatrix4(o.matrixWorld); _fitBox.union(_fitTmp); }
    for (const ch of o.children) stack.push(ch);
  }
  return _fitBox.isEmpty() ? null : _fitBox;
};

/* The chapter panel is a screen-space object; a device is a world-space one.
   On the five framed cards they never meet, because the aperture ends left of
   the panel. On 03 and 07 the device's window IS the whole card, and pushing
   each device out to its window's edges — which is what closed the round-3
   coverage finding — drove the geometry straight under the panel, where it was
   cut mid-tile and faded into the panel's own shadow. Taxonomy #13: project the
   screen-space feature into the world once per frame and let the device avoid
   it. Returns world-space x/y bounds on the z=0 plane, or null. */
World.prototype.keepOut = function (c) {
  const el = c.railEl || (c.railEl = c.el.querySelector('.c-rail'));
  if (!el || !c.stage) return null;
  const rect = c.stage.getBoundingClientRect();     // CSS pixels, top-left origin
  if (!rect.width) return null;
  const R = el.getBoundingClientRect();
  if (!R.width) return null;
  /* The panel only shadows the device where the two SCREEN rects actually
     overlap. On the stacked (narrow) layout the rail sits entirely BELOW the
     stage, so there is nothing to avoid — and projecting a rect from down
     there put it at y ~ -7 in world space, where card 07's half-open test
     matched every segment and the whole chapter rendered blank on mobile.
     Measured at 390x844: rail/stage vertical overlap 0px, ko.y0 -7.56. */
  const ix0 = Math.max(rect.left, R.left), ix1 = Math.min(rect.right, R.right);
  const iy0 = Math.max(rect.top, R.top),  iy1 = Math.min(rect.bottom, R.bottom);
  if (ix1 <= ix0 || iy1 <= iy0) return null;
  const cam = this.cam, cp = cam.position;
  const hit = (px, py) => {
    _ko.set(((px - rect.left) / rect.width) * 2 - 1, -(((py - rect.top) / rect.height) * 2 - 1), .5).unproject(cam);
    _ko.sub(cp);
    const tz = Math.abs(_ko.z) < 1e-6 ? 0 : -cp.z / _ko.z;
    return [cp.x + _ko.x * tz, cp.y + _ko.y * tz];
  };
  /* project the INTERSECTION, not the panel: a panel hanging past the stage
     must not reserve world space the stage never shows */
  const a = hit(ix0, iy0), b = hit(ix1, iy1);
  return { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]),
           y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) };
};

World.prototype.aimCamera = function (cam, rect, t) {
  const c = this.cam;
  /* `off` shifts the SUBJECT in world units — positive is to the right, away
     from the copy column. The camera moves the opposite way, which is why the
     sign reads backwards here and nowhere else. Narrow apertures ignore it:
     there the subject has its own window and belongs in the middle of it. */
  const off = cam.off || [0, 0];
  c.fov = cam.fov; c.aspect = rect.w / rect.h;
  const drift = REDUCED || cam.steady ? 0 : 1;
  const wide = rect.w / rect.h > 1.45 ? 1 : 0;
  this.wide = wide;   // narrow layouts stack copy BELOW the stage: nothing overlays
  /* a state may dolly the camera in over its own read progress — the only
     motion on this page that changes the distance to the subject */
  const dz = cam.dolly ? cam.dolly * (this.dollyP || 0) : 0;
  const jx = (Math.sin(t * .21) * .08 + this.mx * .34) * drift;
  const jy = (Math.cos(t * .17) * .06 + this.my * .26) * drift;

  /* `fitN` is the fit for the STACKED layout. A composition tuned to hold a
     subject clear of a display line on a wide card is the wrong composition on
     a phone, where the copy sits below-centre over a scrim and the subject
     wants the frame — card 09 at the wide fit came out small, dim and behind
     the buttons. */
  const fitv = cam.fit ? ((!wide && cam.fitN) ? cam.fitN : cam.fit) : 0;
  const box = fitv ? this.fitBounds() : null;
  if (box) {
    /* Keep the state's viewing DIRECTION; derive only how far back the camera
       must stand. A bounding SPHERE is the wrong instrument here: the chaos
       cloud is 4.1 units deep and 2 units tall, so its sphere radius is set by
       DEPTH and fitting it pushed the camera back until the members were
       specks. Solve it exactly instead — carry the eight corners into the
       camera's own basis and take the distance at which every one of them
       clears both frustum planes. Depth then costs distance, not framing. */
    _fitDir.set(cam.pos[0] - cam.look[0], cam.pos[1] - cam.look[1], cam.pos[2] - cam.look[2]).normalize();
    box.getCenter(_fitC);
    /* a right/up basis for that direction; the world up is +Y except when the
       view is itself near-vertical (the plan view on 08), where +Z stands in */
    _fitU.set(0, 1, 0);
    if (Math.abs(_fitDir.y) > .96) _fitU.set(0, 0, 1);
    _fitR.crossVectors(_fitU, _fitDir).normalize();
    _fitU.crossVectors(_fitDir, _fitR).normalize();
    const vf = c.fov * Math.PI / 180;
    const tv = Math.tan(vf / 2), th = tv * c.aspect;
    let d = 0;
    for (let k = 0; k < 8; k++) {
      _fitV.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).sub(_fitC);
      const lx = _fitV.dot(_fitR), ly = _fitV.dot(_fitU), lz = _fitV.dot(_fitDir);
      d = Math.max(d, Math.abs(lx) / th - lz, Math.abs(ly) / tv - lz);
    }
    d = Math.max(.6, d * fitv);
    /* `off` used to work only on the unfitted states. A fitted subject is
       centred on its own bounds, which is right when it owns a window and
       wrong on a takeover, where the copy is ON the art and the composition
       needs the subject out from under the display line. Both axes are gated
       `wide` here: the stacked layout gets its own `offN` or nothing at all,
       because a shift tuned for a wide card is a crop on a phone. */
    /* `offN` is the stacked layout's own shift; without one, a stacked card
       keeps its subject centred in the frame it owns. */
    const ov = wide ? off : (cam.offN || [0, 0]);
    const ax = -ov[0], ay = -ov[1];
    c.position.set(_fitC.x + ax + _fitDir.x * d + jx, _fitC.y + ay + _fitDir.y * d + jy, _fitC.z + _fitDir.z * d);
    _fitC.x += ax; _fitC.y += ay;
    c.lookAt(_fitC);
  } else {
    /* three.js fov is VERTICAL, so a constant camera keeps its vertical framing
       and lets the aspect decide the horizontal world window. Card 09's window
       is 5.03 world units wide on desktop (aspect 1.587) and 3.05 on mobile
       (0.963) — a 39% loss — so its fixed 1.92-wide plate went from 38% of the
       frame to 63% and squeezed the machinery around it to 68px and 45px
       gutters. The card's whole sentence is "you see one product, ECON does the
       rest", and on a phone the rest was two unreadable slivers. `minW` states
       the narrowest world window the composition may have and dollies back to
       hold it; on a wide aspect the solved z is already past it, so desktop is
       untouched. */
    let cz = cam.pos[2] - dz;
    if (cam.minW) {
      const tvv = Math.tan(c.fov * Math.PI / 360);
      cz = Math.max(cz, cam.look[2] + cam.minW / Math.max(1e-4, tvv * c.aspect));
    }
    c.position.set(
      cam.pos[0] - off[0] * wide + jx,
      cam.pos[1] - off[1] + jy,
      cz + Math.sin(t * .11) * .07 * drift);
    c.lookAt(cam.look[0] - off[0] * wide, cam.look[1] - off[1], cam.look[2]);
  }
  c.updateProjectionMatrix();
  return c;
};

World.prototype.render = function (visible, t) {
  // The hero owns the existing canvas while visible. Native scrolling clips
  // its complete scene together with the card, without a moving viewport mask.
  const hero = visible.find(it => it.c.state === 'converge');
  if (hero) {
    if (this.canvas.parentElement !== hero.c.stage) {
      hero.c.stage.prepend(this.canvas);
      this.canvas.classList.add('world-local');
    }
  } else if (this.canvas.classList.contains('world-local')) {
    document.body.prepend(this.canvas);
    this.canvas.classList.remove('world-local');
    this.emptyCleared = false;
  }
  // CSS/SVG chapters need one clean background, not a full-buffer GPU clear
  // every animation frame. A visible 3D aperture still renders at full quality.
  if (!visible.length && this.emptyCleared) return;
  this.emptyCleared = visible.length === 0;
  /* A real delta, for the same reason the scroll needed one: a pose that runs
     `x = lerp(x, target, .25)` moves 25% of the remaining distance per FRAME,
     so every stateful ease in a device was twice as fast at 60fps as at 30. */
  this.dt = Math.min(.064, Math.max(.001, t - (this._pt === undefined ? t - .0167 : this._pt)));
  this._pt = t;
  this.rate = e => 1 - Math.pow(1 - e, this.dt / .016667);
  const r = this.renderer, W = this.W, H = this.H;
  const sx = this.bufferW / W, sy = this.bufferH / H;
  r.setRenderTarget(null);
  r.setScissorTest(false);
  r.setViewport(0, 0, this.bufferW, this.bufferH);
  r.setClearColor(hero ? STAGE_HEX : 0xffffff, 1); r.clear(true, true, false);
  /* the living ground, full viewport, before any card claims a rectangle */
  if (this.bgMat) {
    const u = this.bgMat.uniforms;
    u.uT.value = t; u.uS.value = this.scrollY || 0;
    u.uR.value.set(W, H); u.uM.value.set(this.mx, this.my);
    r.render(this.bgScene, this.bgCam);
  }
  for (const it of hero ? [hero] : visible) {
    this.hideAll();
    this.setAxis(it.c.el.dataset.ax);
    this.poseDust(it.c.i, t);
    /* one frame stale by construction — the camera is aimed after the pose that
       needs this, and at the settle it is not moving. A frame of lag on a
       keep-out is invisible; the alternative is aiming twice per card. */
    this.ko = this.keepOut(it.c);
    STATES[it.c.state].pose(this, it.c, it.c.p, it.c.g, t);
    this.dollyP = smooth(sat((it.c.p - .2) / .55));
    const R = hero ? { x: 0, y: 0, w: W, h: H } : it.rect;
    const cameraRect = hero ? { w: hero.c.stage.clientWidth, h: hero.c.stage.clientHeight } : R;
    r.setScissorTest(true);
    r.setScissor(R.x * sx, R.y * sy, R.w * sx, R.h * sy);
    r.setViewport(R.x * sx, R.y * sy, R.w * sx, R.h * sy);
    /* a pale card clears pale: the hero's wall covers the frustum, but a stage
       that clears near-black behind it shows at every edge the wall does not
       reach and reads as a dark seam around a light scene */
    const pale = it.c.el.dataset.lum === 'light';
    r.setClearColor(pale ? 0xffffff : STAGE_HEX, hero || pale ? 1 : it.c.g * it.c.g);
    r.clear(true, true, false);
    r.render(this.scene, this.aimCamera(STATES[it.c.state].cam, cameraRect, t));
  }
  r.setScissorTest(false);
};

/* ════════════════════════════════════════════════════════════════════════
   9. CURSOR
   ════════════════════════════════════════════════════════════════════════ */
function cursor() {
  const el = $('#cur'); if (!el || REDUCED || TOUCH_DEVICE) return () => {};
  let x = 0, y = 0, tx = 0, ty = 0, on = false;
  addEventListener('pointermove', e => {
    tx = e.clientX; ty = e.clientY;
    // opacity 0 until the FIRST real pointer event, or the puck paints at the
    // default centre of the screen before the user has moved anything
    if (!on) { on = true; x = tx; y = ty; el.classList.add('on'); }
    const hot = !!e.target.closest?.('a, button, .pill');
    el.classList.toggle('hot', hot);
  }, { passive: true });
  addEventListener('pointerleave', () => el.classList.remove('on'));
  const tick = () => {
    x = lerp(x, tx, .2); y = lerp(y, ty, .2);
    el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    return Math.abs(x - tx) + Math.abs(y - ty) > .1;
  };
  return tick;
}

/* magnetic pills: an inline transform plus a CSS transition on transform is
   what gives the spring — animating it in JS makes it feel driven, not alive */
function magnets() {
  if (REDUCED || TOUCH_DEVICE) return;
  for (const p of $$('.pill')) {
    p.addEventListener('pointermove', e => {
      const r = p.getBoundingClientRect();
      p.style.transform = `translate(${((e.clientX - r.left - r.width / 2) * .3).toFixed(1)}px,${((e.clientY - r.top - r.height / 2) * .3).toFixed(1)}px)`;
    });
    p.addEventListener('pointerleave', () => { p.style.transform = ''; });
  }
}

/* ════════════════════════════════════════════════════════════════════════
   10. PRELOADER — odometer strips, so the LCP text is never re-emitted
   ════════════════════════════════════════════════════════════════════════ */
function preloader() {
  return { done() {
    dispatchEvent(new Event('landing-ready'));
    // The page can also open if the small intro script failed to download.
    if (!document.documentElement.classList.contains('booting')) {
      $('#pre').classList.add('done');
      document.body.dataset.ready = '1';
    }
  } };
}

/* ════════════════════════════════════════════════════════════════════════
   11. BOOT
   ════════════════════════════════════════════════════════════════════════ */
enhanced = true;
document.documentElement.classList.add('enhanced');
const pre = preloader();
const scroller = new Scroller();
const cards = new Cards(scroller);
const updateCursor = cursor();
magnets();


let world = null, built = 0, graphicsLost = false, resizePending = false, lossTimer, continueBuild = null, contextLosses = 0;
/* Build the hero first. Other solids are created at first use; product UI
   examples stay in CSS/SVG instead of allocating hidden 3D scenes. */
const BUILD = [
  w => w.buildInstrument('top'),
  w => w.buildInstrument('bottom'),
  w => w.buildDust(),
];
/* Chapter geometry is created only when its visible stage is first needed. */
const BUILD_CHAPTERS = [
  ['signals', w => w.buildSignals()],
  ['compute', w => w.buildCompute()],
  ['library', w => w.buildLibrary()],
  ['agents', w => w.buildAgents()],
  ['execution', w => w.buildExecution()],
  ['feedback', w => w.buildFeedback()],
  ['terminal', w => w.buildTerminal()],
];
function buildChapter(state, build) {
  const card = cards.list.find(c => c.state === state);
  if (!world || world.groups[state] || !card?.stage || getComputedStyle(card.stage).display === 'none') return;
  build(world);
  world.hideAll();
}


function startWorld() {
  try { world = new World($('#world')); }
  catch (error) { useStaticFeed(error); return; }
  /* the constructor is chunked into rAF phases under ~50ms each: deferring a
     single heavy constructor only moves the long task, it does not remove it */
  const step = () => {
    if (!enhanced || !world || world.ready) return;
    if (graphicsLost || document.hidden) { continueBuild = step; return; }
    const t0 = performance.now();
    try {
      while (built < BUILD.length && performance.now() - t0 < 34) {
        BUILD[built++](world);
      }
    } catch (error) { useStaticFeed(error); return; }
    if (built < BUILD.length) { requestAnimationFrame(step); return; }
    world.hideAll();
    world.ready = true;
    continueBuild = null;
    pre.done();
    wakeAnimation();
  };
  requestAnimationFrame(step);
}

function useStaticFeed(error) {
  // Keep native scrolling and the reading position; disable only the 3D layer.
  const failed = world;
  world = null;
  continueBuild = null;
  $('#world').style.visibility = 'hidden';
  if (failed) {
    const resources = new Set();
    failed.scene.traverse(object => {
      if (object.geometry) resources.add(object.geometry);
      for (const material of [].concat(object.material || [])) {
        resources.add(material);
        for (const uniform of Object.values(material.uniforms || {})) if (uniform.value?.isTexture) resources.add(uniform.value);
        if (material.map) resources.add(material.map);
      }
    });
    for (const resource of resources) resource.dispose();
    failed.renderer.dispose();
    failed.renderer.forceContextLoss();
  }
  $('#world').width = $('#world').height = 1;
  clearTimeout(lossTimer);
  document.body.dataset.graphics = 'unavailable';
  pre.done();
  console.warn('3D unavailable; content remains at the current position.', error);
}

function useNativeFeed(error) {
  const card = cards.active?.el || cards.list[0]?.el;
  const head = $('#hd').offsetHeight + 16;
  const anchors = [...(card?.querySelectorAll('.c-head,.c-body,.c-punch,.strategy-card,.data-card,.agent-workbench,.c-acts') || [])];
  const anchor = anchors.find(el => {
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.top >= head && r.top < innerHeight - 60;
  }) || card;
  preserveReadAnchor(anchor, () => {
    useStaticFeed(error);
    enhanced = false;
    document.documentElement.classList.remove('enhanced');
    document.body.dataset.runtime = 'native';
  });
}

let t0 = performance.now(), tSec = 0;
function frame(now) {
  if (!enhanced) return false;
  tSec = (now - t0) / 1000;
  const cursorMoving = updateCursor();
  if (resizePending) { resizePending = false; world?.size(); }
  scroller.update();
  cards.update();
  const uiMoving = cursorMoving || Math.abs(scroller.skew) > .001;
  if (!world || !world.ready || graphicsLost) return Boolean(uiMoving);

  world.mx = lerp(world.mx, mouseX, .06);
  world.my = lerp(world.my, mouseY, .06);
  world.scrollY = scroller.current;

  const vis = [];
  for (const c of cards.list) {
    if (c.g <= .004 || !STATES[c.state]) continue;
    const R = stageRect(c.stage, world.W, world.H);
    if (!R) continue;
    if (R.w * R.h < world.W * world.H * .02) continue;   // a sliver is not a stage
    if (!world.groups[c.state] && c.state !== 'converge') {
      const builder = BUILD_CHAPTERS.find(([state]) => state === c.state);
      if (builder) { try { buildChapter(...builder); } catch (error) { useStaticFeed(error); return; } }
    }
    vis.push({ c, rect: R });
    if (vis.length >= 2) break;      // a settling feed shows two, never three
  }
  try { world.render(vis, REDUCED ? 4.2 : tSec); }
  catch (error) { useStaticFeed(error); }
  const rendering = world && vis.length && !graphicsLost ? 'active' : 'idle';
  if ($('#world').dataset.rendering !== rendering) $('#world').dataset.rendering = rendering;
  return Boolean((vis.length && !REDUCED && world) || uiMoving);
}

let mouseX = 0, mouseY = 0;
function wakeAnimation() { if (!document.hidden && enhanced) animation.start(); }
addEventListener('pointermove', e => {
  mouseX = (e.clientX / innerWidth - .5) * 2;
  mouseY = -(e.clientY / innerHeight - .5) * 2;
  if (e.pointerType !== 'touch') wakeAnimation();
}, { passive: true });
addEventListener('scroll', wakeAnimation, { passive: true });

addEventListener('resize', createResizeHandler(
  () => world?.viewport(),
  () => { resizePending = true; cards.measure(); wakeAnimation(); },
));

/* ════════════════════════════════════════════════════════════════════════
   12. AIPUMP — LIVE SOURCE-RANKED MODEL BOARD
   ════════════════════════════════════════════════════════════════════════
   The landing page never manufactures a ranking or a performance curve. It
   reads AIPump's official order (`contest.best_all_time`) and draws the raw
   published OOS points for each model. A snapshot, stale timestamp or failed
   request becomes an explicit state in the panel rather than a fake “live”. */
const AIPUMP_ENDPOINT = '/api/aipump';
const AIPUMP_REFRESH_MS = 60_000;
const el = (name, className, text) => {
  const node = document.createElement(name);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const finite = value => typeof value === 'number' && Number.isFinite(value);
const svgEl = name => document.createElementNS('http://www.w3.org/2000/svg', name);

function utcTime(seconds) {
  if (!finite(seconds)) return 'SOURCE TIME UNKNOWN';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(seconds * 1000)) + ' UTC';
}

function walkChart(series) {
  const svg = svgEl('svg');
  svg.setAttribute('viewBox', '0 0 100 32');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const vals = Array.isArray(series)
    ? series.map(point => Array.isArray(point) ? point[1] : null).filter(finite)
    : [];
  const base = svgEl('line'); base.setAttribute('class', 'model-walk-base');
  if (vals.length < 2) {
    base.setAttribute('x1', '0'); base.setAttribute('x2', '100'); base.setAttribute('y1', '16'); base.setAttribute('y2', '16');
    svg.append(base); return svg;
  }
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), span = Math.max(.0001, hi - lo);
  const y = value => 3 + ((hi - value) / span) * 26;
  const zero = y(0);
  base.setAttribute('x1', '0'); base.setAttribute('x2', '100'); base.setAttribute('y1', zero.toFixed(2)); base.setAttribute('y2', zero.toFixed(2));
  const d = vals.map((value, i) => `${i ? 'L' : 'M'}${(i / (vals.length - 1) * 100).toFixed(2)},${y(value).toFixed(2)}`).join(' ');
  const path = svgEl('path'); path.setAttribute('class', 'model-walk-path'); path.setAttribute('d', d);
  const dot = svgEl('circle'); dot.setAttribute('class', 'model-walk-dot'); dot.setAttribute('cx', '100'); dot.setAttribute('cy', y(vals[vals.length - 1]).toFixed(2)); dot.setAttribute('r', '1.8');
  svg.append(base, path, dot);
  return svg;
}

function tag(text, tone = '') {
  const node = el('span', `model-tag${tone ? ` ${tone}` : ''}`, text);
  return node;
}

function modelRow(model, rank, walk) {
  const item = el('li', 'model-card');
  item.append(el('span', 'model-rank', String(rank).padStart(2, '0')));
  const identity = el('div', 'model-identity');
  identity.append(el('p', 'model-id', model.id ? `MODEL ${String(model.id).slice(0, 8)}` : 'MODEL —'));
  identity.append(el('p', 'model-thesis', walk?.label || model.thesis || 'Source model'));
  const trace = el('div', 'model-walk');
  trace.append(walkChart(walk?.series));
  trace.append(el('span', 'model-walk-label', walk?.oos_days ? `${walk.oos_days}D OOS` : 'OOS PATH'));
  const tags = el('div', 'model-tags');
  tags.append(tag(model.walk_forward_ok ? 'OOS' : 'NO OOS', model.walk_forward_ok ? 'good' : 'warn'));
  if (finite(model.gates_passed)) tags.append(tag(`${model.gates_passed} GATES`));
  tags.append(tag(model.investable ? 'INVESTABLE' : 'RESEARCH', model.investable ? 'good' : 'warn'));
  item.append(identity, trace, tags);
  return item;
}

function mountAipumpBoard() {
  const board = $('#aipump-models'), list = $('#aipump-list'), sync = $('#aipump-sync'), note = $('#aipump-note');
  if (!board || !list || !sync || !note) return;
  let refreshTimer = 0;
  const load = async () => {
    clearTimeout(refreshTimer);
    board.dataset.state = list.children.length ? 'loading' : 'loading';
    sync.textContent = 'SYNCING';
    const ctrl = new AbortController();
    const abort = setTimeout(() => ctrl.abort(), 9000);
    try {
      const response = await fetch(AIPUMP_ENDPOINT, { cache: 'no-store', signal: ctrl.signal });
      if (!response.ok) throw new Error(`source ${response.status}`);
      const source = await response.json();
      const ranked = Array.isArray(source?.contest?.best_all_time) ? source.contest.best_all_time.slice(0, 5) : [];
      if (!ranked.length) throw new Error('ranking unavailable');
      const delayed = Boolean(source._snapshot) || !finite(source.ts) || Math.abs(Date.now() - source.ts * 1000) > AIPUMP_REFRESH_MS * 3;
      const forwards = source?.contest?.d15 || {};
      list.replaceChildren(...ranked.map((model, i) => modelRow(model, i + 1, forwards[model.id])));
      board.dataset.state = delayed ? 'delayed' : 'live';
      sync.textContent = delayed ? 'SOURCE DELAYED' : `LIVE · ${utcTime(source.ts)}`;
      note.textContent = delayed
        ? 'Last verified AIPump snapshot · OOS paths may not be current.'
        : 'AIPump source ranking · OOS paths are research data, not a recommendation.';
    } catch (error) {
      board.dataset.state = 'error';
      sync.textContent = 'UNAVAILABLE';
      list.replaceChildren(el('li', 'model-error', 'AIPump ranking is temporarily unavailable.'));
      note.textContent = 'No ranking is shown until a source-verified response returns.';
    } finally {
      clearTimeout(abort);
      refreshTimer = setTimeout(load, AIPUMP_REFRESH_MS);
    }
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); }, { passive: true });
  load();
}
mountAipumpBoard();

const animation = createFrameLoop(frame, { onFatal: useNativeFeed });
bindGraphicsLifecycle($('#world'), {
  pause() { animation.stop(); },
  resume() {
    if (!enhanced) return;
    t0 = performance.now() - tSec * 1000; resizePending = true;
    if (continueBuild) { const step = continueBuild; continueBuild = null; requestAnimationFrame(step); }
    wakeAnimation();
  },
  lost() {
    if (!world) return;
    if (++contextLosses >= 2) { useStaticFeed(new Error('Repeated GPU context loss.')); return; }
    graphicsLost = true;
    document.body.dataset.graphics = 'recovering';
    clearTimeout(lossTimer);
    lossTimer = setTimeout(() => useStaticFeed(new Error('GPU context restoration timed out.')), 8000);
  },
  restored() {
    if (!world) return;
    clearTimeout(lossTimer);
    graphicsLost = false;
    if (world) document.body.dataset.graphics = 'active';
  },
});
/* Fonts can remeasure the layout without blocking the glass or restarting navigation. */
document.fonts.ready.then(() => {
  cards.measure();
  wakeAnimation();
}).catch(error => console.warn('Font loading delayed; system fonts remain available.', error));
requestAnimationFrame(() => requestAnimationFrame(startWorld));
