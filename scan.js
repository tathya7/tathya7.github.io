/* The hero scan: a site with a road and a building going up, as airborne lidar rows.
   Cars and a pedestrian on the road are detected, in the scan accent.
   Terrain, structures and renderer adapted from Hallmark's Vantage sample (MIT, Hallmark contributors). */
(() => {
  const root = document.documentElement;
  const canvas = document.querySelector('[data-cloud="hero"]');
  if (!canvas) return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  /* ---------- colour: theme OKLCH tokens to sRGB ---------- */
  const css = getComputedStyle(root);
  function oklch(str) {
    const m = str.match(/oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)/);
    if (!m) return [1, 1, 1];
    const L = +m[1] / 100, C = +m[2], h = (+m[3] * Math.PI) / 180;
    const a = C * Math.cos(h), b = C * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s]
      .map((v) => { v = Math.max(0, Math.min(1, v)); return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055; });
  }
  const tok = (n) => oklch(css.getPropertyValue(n));
  const COL = { lo: tok("--point-lo"), mid: tok("--point-mid"), hi: tok("--point-hi"), acc: tok("--scan-accent") };

  /* ---------- the site ---------- */
  let seed = 20261020;
  const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const P = new Uint8Array(512); { const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
  const fade = (t) => t * t * (3 - 2 * t);
  const hash = (x, y) => P[(P[x & 255] + y) & 255] / 255;
  function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi; const u = fade(xf), v = fade(yf); const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1; }
  const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.1, y * 2.1) * 0.28 + vnoise(x * 4.3, y * 4.3) * 0.12;
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  const W = 120, D = 90, PAD = 41.25, FLOOR = 3.6;
  // the road runs the width of the site, past the pad
  const roadZ = (x) => 38 + Math.max(0, x - 34) * 0.12;
  const roadY = (x) => PAD + Math.max(-30, x - 34) * 0.045;
  function terrain(x, z) {
    let h = 39.4 + 0.04 * x + 0.025 * z + fbm(x * 0.016 + 3, z * 0.016 - 2) * 8.5 + fbm(x * 0.07, z * 0.07) * 0.7;
    const dx = Math.max(-46 - x, 0, x - 40), dz = Math.max(-34 - z, 0, z - 30);
    return PAD + (h - PAD) * smooth(0, 11, Math.hypot(dx, dz));
  }
  function ground(x, z) { const h = terrain(x, z), lvl = roadY(x); return lvl + (h - lvl) * smooth(3.5, 9, Math.abs(z - roadZ(x))); }
  const paint = (x, z) => { const d = Math.abs(z - roadZ(x)); return (d < 0.12 && ((x % 6) + 6) % 6 < 3) || Math.abs(d - 3.2) < 0.1 ? 1.5 : 0; };

  const pos = [], cls = [], rr = [], sh = [], oid = [];
  const add = (x, y, z, c, h = 0.9, o = -1) => { pos.push(x, y, z); cls.push(c); rr.push(rnd()); sh.push(h); oid.push(o); };
  const small = innerWidth < 700;
  // airborne lidar lands in rows: one row every 0.8 m across the flight line, a point every 0.3 m along it
  const ROW = small ? 1.25 : 0.8, STEP = small ? 0.42 : 0.3;
  const hs = (x, z) => { const e = 0.6, gx = (ground(x + e, z) - ground(x - e, z)) / (2 * e), gz = (ground(x, z + e) - ground(x, z - e)) / (2 * e); const n = [-gx * 2.2, 1, -gz * 2.2], l = Math.hypot(...n); return Math.max(0, (n[0] * -0.55 + n[1] * 0.62 + n[2] * -0.56) / l); };
  for (let z = -D; z <= D; z += ROW) {
    const bend = Math.sin(z * 0.013) * 1.8;
    for (let x = -W; x <= W; x += STEP * (0.7 + rnd() * 0.6)) {
      const zz = z + bend * (x / W) + (rnd() - 0.5) * 0.18;
      add(x, ground(x, zz) + (rnd() - 0.5) * 0.06, zz, 0, paint(x, zz) || hs(x, zz));
    }
  }
  // building frame on the pad: slabs, columns, a core
  const B = { x0: -36, x1: 6, z0: -24, z1: 12 };
  const slab = (y, x0, n) => { for (let i = 0; i < n; i++) { const x = x0 + rnd() * (B.x1 - x0), z = B.z0 + rnd() * (B.z1 - B.z0); add(x, y + rnd() * 0.25, z, 1); } for (let i = 0; i < n * 0.35; i++) { const t = rnd(), side = Math.floor(rnd() * 4); const x = side < 2 ? x0 + t * (B.x1 - x0) : side === 2 ? x0 : B.x1; const z = side < 2 ? (side ? B.z1 : B.z0) : B.z0 + t * (B.z1 - B.z0); add(x, y + rnd() * 0.3, z, 1); } };
  slab(PAD + 0.2, B.x0, 2600); slab(PAD + FLOOR, B.x0, 2600); slab(PAD + FLOOR * 2, B.x0, 2400); slab(PAD + FLOOR * 3, -22, 1500);
  for (let cx = B.x0; cx <= B.x1 + 0.1; cx += 7) for (let cz = B.z0; cz <= B.z1 + 0.1; cz += 6) {
    const top = cx < -22 ? PAD + FLOOR * 2 : PAD + FLOOR * 3;
    for (let y = PAD; y < top; y += 0.22) add(cx + (rnd() - 0.5) * 0.4, y, cz + (rnd() - 0.5) * 0.4, 1);
  }
  const core = { x0: -22, x1: -15, z0: -8, z1: -1, top: PAD + FLOOR * 3 + 2.4 };
  for (let i = 0; i < 4200; i++) { const y = PAD + rnd() * (core.top - PAD), t = rnd(), s = Math.floor(rnd() * 4); const x = s < 2 ? core.x0 + t * (core.x1 - core.x0) : s === 2 ? core.x0 : core.x1; const z = s < 2 ? (s ? core.z1 : core.z0) : core.z0 + t * (core.z1 - core.z0); add(x, y, z, 1); }
  // canopy: a hedge line of trees on the north and west boundaries
  const trees = [];
  for (let x = -112; x < 116; x += 7 + rnd() * 6) trees.push([x, -80 - rnd() * 7]);
  for (let z = -82; z < 30; z += 8 + rnd() * 7) trees.push([-112 + rnd() * 6, z]);
  trees.forEach(([tx, tz]) => { const g = ground(tx, tz), r = 3 + rnd() * 3.2, th = 2.5 + rnd() * 3, cy = g + th + r * 0.85, n = small ? 150 : 240;
    for (let i = 0; i < n; i++) { const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u), k = r * (0.72 + 0.34 * rnd()); const y = cy + u * k * 0.82; if (y < g + th * 0.7) continue; add(tx + s * Math.cos(a) * k, y, tz + s * Math.sin(a) * k, 2); }
    for (let y = g; y < g + th + 0.5; y += 0.3) add(tx + (rnd() - 0.5) * 0.3, y, tz + (rnd() - 0.5) * 0.3, 2); });

  // what the perception stack tracks: cars on the road, a person at its edge
  const FOUND = [];
  const box = (x0, y0, z0, w, h, d, n, o) => { for (let i = 0; i < n; i++) { const f = Math.floor(rnd() * 5), u = rnd(), v = rnd(); let x, y, z; if (f === 0) { x = x0 + u * w; y = y0 + h; z = z0 + v * d; } else if (f < 3) { x = x0 + u * w; y = y0 + v * h; z = f === 1 ? z0 : z0 + d; } else { x = f === 3 ? x0 : x0 + w; y = y0 + v * h; z = z0 + u * d; } add(x, y, z, 3, 0.9, o); } };
  const car = (x, lane, v) => {
    const id = FOUND.length; const z = roadZ(x) + lane, y = roadY(x);
    FOUND.push({ x, lane, v, y, z, kind: "car" });
    const n = small ? 0.6 : 1;
    box(x - 2.25, y + 0.3, z - 0.95, 4.5, 0.75, 1.9, 1100 * n, id);
    box(x - 1.3, y + 1.05, z - 0.8, 2.5, 0.48, 1.6, 520 * n, id);
  };
  car(-70, -1.7, 9); car(40, 1.7, -7.5);
  { const id = FOUND.length, x = -4, lane = 4.6, z = roadZ(x) + lane, y = roadY(x) + 0.05;
    FOUND.push({ x, lane, v: 1.3, y, z, kind: "pedestrian" });
    box(x - 0.2, y, z - 0.12, 0.14, 0.86, 0.22, 110, id); box(x + 0.06, y, z - 0.12, 0.14, 0.86, 0.22, 110, id);
    box(x - 0.23, y + 0.86, z - 0.15, 0.46, 0.6, 0.3, 260, id);
    for (let i = 0; i < 70; i++) { const u = rnd() * 2 - 1, a = rnd() * 6.283, s = Math.sqrt(1 - u * u); add(x + s * Math.cos(a) * 0.11, y + 1.64 + u * 0.12, z + s * Math.sin(a) * 0.11, 3, 1, id); } }

  const N = cls.length, NF = FOUND.length;
  const POS = new Float32Array(pos), CLS = new Float32Array(cls), RND = new Float32Array(rr), SHD = new Float32Array(sh), OID = new Float32Array(oid);
  const offs = new Float32Array(NF * 3);
  const wrap = (v, lo, hi) => lo + ((((v - lo) % (hi - lo)) + (hi - lo)) % (hi - lo));
  const place = (t) => FOUND.forEach((f, i) => {
    const x = wrap(f.x + f.v * t, -W + 8, W - 8);
    f.cx = x; f.cy = roadY(x) + (f.y - roadY(f.x)); f.cz = roadZ(x) + f.lane;
    offs[i * 3] = x - f.x; offs[i * 3 + 1] = f.cy - f.y; offs[i * 3 + 2] = f.cz - f.z;
  });

  /* ---------- matrices ---------- */
  const persp = (fov, asp, n, f) => { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]; };
  function lookAt(e, c) { let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l; let xx = zz, xy = 0, xz = -zx; l = Math.hypot(xx, xy, xz); xx /= l; xz /= l; const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx; return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]; }
  const mul = (a, b) => { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; };

  const VS = `attribute vec3 p; attribute float c; attribute float r; attribute float sh; attribute float o;
uniform mat4 m; uniform vec2 off; uniform float dpr, size, sweep, alpha, lime, near, far;
uniform vec3 lo, mid, hi, acc; uniform vec2 hr, ext; uniform vec3 oo[${NF}];
varying vec4 col;
void main(){
  vec3 q3 = p;
  if (o > -.5) { for (int i = 0; i < ${NF}; i++) { if (abs(float(i) - o) < .5) q3 += oo[i]; } }
  vec4 q = m * vec4(q3, 1.); q.xy += off * q.w; gl_Position = q;
  float h = clamp((q3.y - hr.x) / (hr.y - hr.x), 0., 1.);
  vec3 k = h < .5 ? mix(lo, mid, h * 2.) : mix(mid, hi, (h - .5) * 2.);
  k *= .56 + .62 * sh;
  float d = sweep - q3.x; float w = d >= 0. ? .6 * exp(-d / 2.2) + .4 * exp(-d / 20.) : exp(d / .7);
  k = mix(k, hi * 1.15, min(1., w * 1.1));
  if (c > 2.5) k = mix(k, acc, lime);
  float pop = c > 2.5 ? lime : 0.;
  float fd = clamp(1. - (q.w - near) / (far - near), .3, 1.);
  float edge = smoothstep(1., .74, length(q3.xz / ext));
  gl_PointSize = clamp(size * dpr * 260. / q.w * (.8 + .4 * r) * (1. + .35 * w + .4 * pop), 1. * dpr, 3.6 * dpr);
  col = vec4(k, mix(fd * edge * min(1., .74 + .5 * w), max(edge, .7), pop) * alpha);
}`;
  const FS = `precision mediump float; varying vec4 col;
void main(){ vec2 d = gl_PointCoord - .5; float e = dot(d, d); if (e > .25) discard; float a = col.a * smoothstep(.25, .12, e); gl_FragColor = vec4(col.rgb * a, a); }`;

  const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: true, alpha: true, powerPreference: "high-performance" });
  if (!gl) return;
  const mk = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(x)); return x; };
  const pr = gl.createProgram(); gl.attachShader(pr, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(pr)); return; }
  gl.useProgram(pr);
  const buf = (data, name, n) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); const l = gl.getAttribLocation(pr, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0); };
  buf(POS, "p", 3); buf(CLS, "c", 1); buf(RND, "r", 1); buf(SHD, "sh", 1); buf(OID, "o", 1);
  const U = {}; ["m", "off", "dpr", "size", "sweep", "alpha", "lime", "near", "far", "lo", "mid", "hi", "acc", "hr", "ext"].forEach((n) => (U[n] = gl.getUniformLocation(pr, n)));
  U.oo = gl.getUniformLocation(pr, "oo[0]");
  gl.uniform3fv(U.lo, COL.lo); gl.uniform3fv(U.mid, COL.mid); gl.uniform3fv(U.hi, COL.hi); gl.uniform3fv(U.acc, COL.acc);
  gl.uniform2f(U.hr, 35, 56); gl.uniform2f(U.ext, W + 4, D + 4); gl.uniform1f(U.dpr, DPR); gl.uniform1f(U.lime, 1);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);

  const st = { alpha: 0, yaw: 0.62, px: 0, py: 0, tpx: 0, tpy: 0, w: 0, h: 0, mvp: null, off: [0, 0] };
  function resize() { const r = canvas.getBoundingClientRect(); st.w = r.width; st.h = r.height; canvas.width = Math.round(r.width * DPR); canvas.height = Math.round(r.height * DPR); gl.viewport(0, 0, canvas.width, canvas.height); }
  const layout = (w) => w < 960 ? { pitch: 0.5, dist: w < 700 ? 300 : 280, fov: 0.62, off: [0.04, -0.6], size: 1.25 } : { pitch: 0.44, dist: w > 1700 ? 238 : 250, fov: 0.6, off: [0.3, -0.08], size: 1.35, tx: 12 };
  // the sweep crosses the site in 6.4 s and rests 1.6 s
  const sweepAt = (t) => { const k = (t % 8) / 6.4; if (k > 1) return 999; const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; return -W - 12 + e * (2 * W + 24); };

  function draw(t, dt) {
    const L = (a, b, k) => a + (b - a) * Math.min(1, k * dt);
    st.alpha = L(st.alpha, 1, 2.2); st.px = L(st.px, st.tpx, 3); st.py = L(st.py, st.tpy, 3);
    const lay = layout(st.w);
    const yaw = st.yaw + st.px * 0.07, pitch = lay.pitch + st.py * 0.05, R = lay.dist;
    const tg = [lay.tx || 0, 47, 0];
    const eye = [tg[0] + R * Math.cos(pitch) * Math.sin(yaw), tg[1] + R * Math.sin(pitch), tg[2] + R * Math.cos(pitch) * Math.cos(yaw)];
    st.mvp = mul(persp(lay.fov, st.w / st.h, 20, 900), lookAt(eye, tg)); st.off = lay.off;
    place(t);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniformMatrix4fv(U.m, false, st.mvp); gl.uniform2fv(U.off, lay.off);
    gl.uniform1f(U.size, lay.size); gl.uniform1f(U.alpha, st.alpha);
    gl.uniform1f(U.near, R - 170); gl.uniform1f(U.far, R + 170);
    gl.uniform1f(U.sweep, sweepAt(t)); gl.uniform3fv(U.oo, offs);
    gl.drawArrays(gl.POINTS, 0, N);
  }
  function project(p) { const m = st.mvp; if (!m) return null; const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; if (w <= 0) return null; return [((x / w + st.off[0]) * 0.5 + 0.5) * st.w, (1 - ((y / w + st.off[1]) * 0.5 + 0.5)) * st.h]; }

  const area = canvas.closest(".hero");
  if (area) area.addEventListener("pointermove", (e) => { const r = area.getBoundingClientRect(); st.tpx = ((e.clientX - r.left) / r.width - 0.5) * 2; st.tpy = ((e.clientY - r.top) / r.height - 0.5) * 2; });
  let on = true, hidden = false, last = performance.now(); const t0 = last;
  new IntersectionObserver(([e]) => { const was = on; on = e.isIntersecting; if (on && !was && !reduce) { last = performance.now(); requestAnimationFrame(frame); } }, { rootMargin: "80px" }).observe(canvas);
  document.addEventListener("visibilitychange", () => { hidden = document.hidden; if (!hidden && on && !reduce) { last = performance.now(); requestAnimationFrame(frame); } });
  addEventListener("resize", () => { resize(); if (reduce) draw(3.4, 1); });
  function frame(now) {
    if (!on || hidden) return;
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = Math.max(last, now);
    st.yaw += dt * ((Math.PI * 2) / 120);
    draw((now - t0) / 1000, dt);
    requestAnimationFrame(frame);
  }
  resize();
  root.classList.add("cloud-on");
  if (reduce) { st.alpha = 1; draw(3.4, 1); setTimeout(() => draw(3.4, 1), 400); }
  else requestAnimationFrame(frame);
})();
