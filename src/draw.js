// Shared 2D helpers and drawing primitives. Every draw function returns a Path2D outline
// of what it painted, used for hover hit-testing and for the selection outline.

export const P = (x, y) => ({ x, y });
export const add = (a, b) => P(a.x + b.x, a.y + b.y);
export const sub = (a, b) => P(a.x - b.x, a.y - b.y);
export const mul = (a, s) => P(a.x * s, a.y * s);
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const unit = (a) => {
  const l = Math.hypot(a.x, a.y) || 1;
  return P(a.x / l, a.y / l);
};
export const perp = (a) => P(-a.y, a.x);
export const lerp = (a, b, t) => P(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const centroid = (pts) => mul(pts.reduce((s, p) => add(s, p), P(0, 0)), 1 / pts.length);

export const BONE_FILL = '#efe6d2';
export const BONE_EDGE = '#7d7259';
const TENDON = '#e9e1d0';

// A drawable part. Within a body segment, parts are painted in ascending layer order (bone = 0).
export const bonePart = (name, layer, draw) => ({ name, layer, muscle: false, draw });
export const musclePart = (name, layer, draw) => ({ name, layer, muscle: true, draw });
export const ligamentPart = (name, layer, draw) => ({ name, layer, ligament: true, draw });

// ---------- Muscle colour ----------
// state s in [-1, 1]: +1 = contracted (shortened) → red, -1 = stretched (lengthened) → blue, 0 = resting.

const NEUTRAL = { dark: [86, 46, 42], mid: [150, 88, 80], light: [200, 134, 122] };
const CONTRACTED = { dark: [112, 6, 6], mid: [208, 20, 12], light: [255, 86, 60] };
const STRETCHED = { dark: [14, 34, 100], mid: [30, 78, 176], light: [88, 146, 232] };

export function muscleColor(s = 0, shade = 1) {
  const t = clamp(Math.abs(s), 0, 1);
  const to = s >= 0 ? CONTRACTED : STRETCHED;
  const tone = (k) => 'rgb(' + NEUTRAL[k].map((v, i) => Math.round(clamp((v + (to[k][i] - v) * t) * shade, 0, 255))).join(',') + ')';
  return { dark: tone('dark'), mid: tone('mid'), light: tone('light') };
}

// ---------- Bones ----------

export function drawBone(ctx, a, b, w, headA = 1.5, headB = 1.5) {
  ctx.lineCap = 'round';
  const edge = Math.max(1.5, w * 0.3);
  for (const [extra, color] of [[edge, BONE_EDGE], [0, BONE_FILL]]) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = w + extra;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    for (const [p, k] of [[a, headA], [b, headB]]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, (w * k + extra) / 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = Math.max(1, w * 0.22);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  // Outline: the hull of the two heads
  const th = Math.atan2(b.y - a.y, b.x - a.x);
  const hull = new Path2D();
  hull.arc(a.x, a.y, (w * headA + edge) / 2, th + Math.PI / 2, th + Math.PI * 1.5);
  hull.arc(b.x, b.y, (w * headB + edge) / 2, th - Math.PI / 2, th + Math.PI / 2);
  hull.closePath();
  return hull;
}

export function drawBlob(ctx, p, r) {
  const path = new Path2D();
  path.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fillStyle = BONE_FILL;
  ctx.strokeStyle = BONE_EDGE;
  ctx.lineWidth = Math.max(1, r * 0.25);
  ctx.fill(path);
  ctx.stroke(path);
  return path;
}

// Curved bone (rib, clavicle…): a polyline stroked as a band of width w
// hitHalf: half-width of the returned outline, for parts too thin to point at comfortably
export function drawBand(ctx, pts, w, fill = BONE_FILL, edge = BONE_EDGE, hitHalf = w * 0.65) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [extra, color] of [[Math.max(1.5, w * 0.3), edge], [0, fill]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w + extra;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  }
  return bandPath(pts, hitHalf);
}

// Outline of a polyline thickened by `half` to each side
export function bandPath(pts, half) {
  const side = (sign) => pts.map((p, i) => {
    const n = perp(unit(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)])));
    return add(p, mul(n, sign * half));
  });
  return polyPath([...side(1), ...side(-1).reverse()]);
}

// Ligament: a pale band along a polyline
// The outline is kept at least 5px to each side so thin ligaments can still be hovered and clicked
export const drawLigament = (ctx, pts, w) => drawBand(ctx, pts, Math.max(1.5, w), '#cfe6ee', '#4f7482', Math.max(5, w * 0.8));

// Flat bone drawn as a filled polygon
export function drawPlate(ctx, pts, fill = BONE_FILL, lineWidth = 1.5) {
  const path = polyPath(pts);
  ctx.fillStyle = fill;
  ctx.fill(path);
  ctx.strokeStyle = BONE_EDGE;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.stroke(path);
  return path;
}

export function polyPath(pts) {
  const path = new Path2D();
  pts.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
  path.closePath();
  return path;
}

// ---------- Muscles ----------

// Fusiform muscle: the centerline is the quadratic Bezier a→c→b, hw is the belly's maximum half-width.
// peak: where the belly is widest (0..1); ta/tb: fraction of the length taken by the tendon at each end.
// s: contraction state (see muscleColor); shade: per-muscle brightness so neighbours stay distinguishable.
export function drawMuscle(ctx, a, b, hw, o = {}) {
  const c = o.c ?? lerp(a, b, 0.5);
  const peak = o.peak ?? 0.5;
  const ta = o.ta ?? 0.1;
  const tb = o.tb ?? 0.1;
  const col = muscleColor(o.s ?? 0, o.shade ?? 1);
  const q = (t) => {
    const u = 1 - t;
    return P(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y);
  };
  const qd = (t) => P(2 * (1 - t) * (c.x - a.x) + 2 * t * (b.x - c.x), 2 * (1 - t) * (c.y - a.y) + 2 * t * (b.y - c.y));

  // Tendon
  ctx.lineCap = 'round';
  ctx.strokeStyle = TENDON;
  ctx.lineWidth = Math.max(1.5, hw * 0.3);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.quadraticCurveTo(c.x, c.y, b.x, b.y);
  ctx.stroke();

  // Belly
  const N = 18;
  const k = Math.log(0.5) / Math.log(peak);
  const samples = [];
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const t = ta + (1 - tb - ta) * s;
    const f = Math.pow(Math.sin(Math.PI * Math.pow(s, k)), 0.75) * hw;
    samples.push({ p: q(t), n: perp(unit(qd(t))), f });
  }
  const edge = (sign) => samples.map(({ p, n, f }) => add(p, mul(n, f * sign)));
  const belly = polyPath([...edge(1), ...edge(-1).reverse()]);
  // Tendons long enough to point at get their own outline, so they can be hovered and named separately
  const tendonPath = (t0, t1) => bandPath(Array.from({ length: 7 }, (_, i) => q(t0 + ((t1 - t0) * i) / 6)), Math.max(4, hw * 0.25));
  belly.tendons = [ta >= 0.12 && tendonPath(0, ta), tb >= 0.12 && tendonPath(1 - tb, 1)].filter(Boolean);

  const m = samples[Math.round(peak * N)];
  const g0 = add(m.p, mul(m.n, hw));
  const g1 = sub(m.p, mul(m.n, hw));
  const grad = ctx.createLinearGradient(g0.x, g0.y, g1.x, g1.y);
  grad.addColorStop(0, col.dark);
  grad.addColorStop(0.38, col.light);
  grad.addColorStop(0.65, col.mid);
  grad.addColorStop(1, col.dark);
  ctx.fillStyle = grad;
  ctx.fill(belly);
  ctx.strokeStyle = 'rgba(25,8,12,0.7)';
  ctx.lineWidth = Math.max(1, hw * 0.06);
  ctx.stroke(belly);

  // Fiber striations
  ctx.strokeStyle = 'rgba(255,230,220,0.2)';
  ctx.lineWidth = Math.max(0.75, hw * 0.05);
  for (const s of [-0.66, -0.33, 0, 0.33, 0.66]) {
    ctx.beginPath();
    samples.forEach(({ p, n, f }, i) => {
      const v = add(p, mul(n, f * s));
      if (i === 0) ctx.moveTo(v.x, v.y);
      else ctx.lineTo(v.x, v.y);
    });
    ctx.stroke();
  }
  return belly;
}

// Flat sheet muscle: a filled polygon (optionally with a hole) with fiber lines drawn over it.
// fibers: array of polylines (arrays of points).
export function drawSheet(ctx, outline, o = {}) {
  const col = muscleColor(o.s ?? 0, o.shade ?? 1);
  const path = polyPath(outline);
  if (o.hole) path.addPath(polyPath(o.hole));
  ctx.fillStyle = col.mid;
  ctx.fill(path, 'evenodd');
  ctx.strokeStyle = 'rgba(25,8,12,0.7)';
  ctx.lineWidth = o.lineWidth ?? 1;
  ctx.stroke(path);
  ctx.strokeStyle = col.light;
  ctx.globalAlpha *= 0.55;
  for (const line of o.fibers ?? []) {
    ctx.beginPath();
    line.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    if (o.closedFibers) ctx.closePath();
    ctx.stroke();
  }
  ctx.globalAlpha /= 0.55;
  return path;
}
