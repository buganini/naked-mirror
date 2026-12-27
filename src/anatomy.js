// Draws arm and hand bones and muscles from 2D landmarks.
// Input is MediaPipe's normalized landmarks (33 pose points, 21 hand points); all math is done in canvas pixels.

const P = (x, y) => ({ x, y });
const add = (a, b) => P(a.x + b.x, a.y + b.y);
const sub = (a, b) => P(a.x - b.x, a.y - b.y);
const mul = (a, s) => P(a.x * s, a.y * s);
const dot = (a, b) => a.x * b.x + a.y * b.y;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const unit = (a) => {
  const l = Math.hypot(a.x, a.y) || 1;
  return P(a.x / l, a.y / l);
};
const perp = (a) => P(-a.y, a.x);
const lerp = (a, b, t) => P(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const BONE_FILL = '#efe6d2';
const BONE_EDGE = '#7d7259';
const TENDON = '#e9e1d0';

const RED = { dark: '#5e1010', mid: '#a3271e', light: '#dc4f40' };
const RED_DEEP = { dark: '#4f0d12', mid: '#8c1f22', light: '#c4403c' };
const RED_WARM = { dark: '#64160c', mid: '#b0331c', light: '#e2603f' };

// ---------- Primitives ----------

function drawBone(ctx, a, b, w, headA = 1.5, headB = 1.5) {
  ctx.lineCap = 'round';
  for (const [extra, color] of [[Math.max(1.5, w * 0.3), BONE_EDGE], [0, BONE_FILL]]) {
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
}

function drawBlob(ctx, p, r) {
  ctx.fillStyle = BONE_FILL;
  ctx.strokeStyle = BONE_EDGE;
  ctx.lineWidth = Math.max(1, r * 0.25);
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

// Fusiform muscle: the centerline is the quadratic Bezier a→c→b, hw is the belly's maximum half-width.
// peak: where the belly is widest (0..1); ta/tb: fraction of the length taken by the tendon at each end.
function drawMuscle(ctx, a, b, hw, o = {}) {
  const c = o.c ?? lerp(a, b, 0.5);
  const peak = o.peak ?? 0.5;
  const ta = o.ta ?? 0.1;
  const tb = o.tb ?? 0.1;
  const col = o.color ?? RED;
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
  const L = edge(1);
  const R = edge(-1);
  ctx.beginPath();
  ctx.moveTo(L[0].x, L[0].y);
  for (const p of L) ctx.lineTo(p.x, p.y);
  for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i].x, R[i].y);
  ctx.closePath();

  const m = samples[Math.round(peak * N)];
  const g0 = add(m.p, mul(m.n, hw));
  const g1 = sub(m.p, mul(m.n, hw));
  const grad = ctx.createLinearGradient(g0.x, g0.y, g1.x, g1.y);
  grad.addColorStop(0, col.dark);
  grad.addColorStop(0.38, col.light);
  grad.addColorStop(0.65, col.mid);
  grad.addColorStop(1, col.dark);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,5,5,0.7)';
  ctx.lineWidth = Math.max(1, hw * 0.06);
  ctx.stroke();

  // Fiber striations
  ctx.strokeStyle = 'rgba(255,215,200,0.2)';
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
}

// ---------- Arm ----------

function armGeom(arm, st) {
  const { S, E, W, hand } = arm;
  const L1 = dist(S, E);
  const L2 = dist(E, W);
  const target = Math.max(L1, L2 * 1.1, (arm.shoulderWidth ?? 0) * 0.72);
  st.U = st.U ? st.U + (target - st.U) * 0.15 : target;
  const U = st.U;

  const ud = unit(sub(E, S));
  const fd = unit(sub(W, E));
  const cross = ud.x * fd.y - ud.y * fd.x;
  // Flexor (biceps) side: the side the forearm bends toward; keep the last answer while the arm is straight
  if (Math.abs(cross) > 0.2) st.sign = Math.sign(cross);
  const sg = st.sign ?? (arm.side === 'left' ? 1 : -1);
  const flex = clamp(Math.acos(clamp(dot(ud, fd), -1, 1)) / (Math.PI * 0.75), 0, 1);

  const nf = mul(perp(ud), sg);
  const n2 = perp(fd);
  const nf2 = mul(n2, sg);

  // Radius: fixed on the lateral side at the elbow, follows the thumb side at the wrist, so the two bones cross in pronation
  const re = arm.side === 'left' ? -1 : 1;
  let pr = re;
  if (hand) {
    const H = Math.max(dist(hand[0], hand[9]), 1);
    pr = clamp(dot(sub(hand[5], hand[17]), n2) / (0.7 * H), -1, 1);
  }
  return { S, E, W, U, ud, fd, nf, n2, nf2, flex, re, pr };
}

function drawArmBones(ctx, g) {
  const { S, E, W, U, n2, re, pr } = g;
  // Ulna, radius
  drawBone(ctx, sub(E, mul(n2, re * 0.035 * U)), sub(W, mul(n2, pr * 0.045 * U)), 0.04 * U, 1.7, 1.2);
  drawBone(ctx, add(E, mul(n2, re * 0.035 * U)), add(W, mul(n2, pr * 0.045 * U)), 0.04 * U, 1.3, 1.7);
  // Humerus
  drawBone(ctx, S, E, 0.07 * U, 1.9, 1.7);
}

function drawArmMuscles(ctx, g) {
  const { S, E, W, U, ud, fd, nf, n2, nf2, flex, pr } = g;
  const nb = mul(nf, -1);
  const nb2 = mul(nf2, -1);

  // Triceps brachii (extensor side, fuller when the arm is straight)
  drawMuscle(ctx, add(S, mul(nb, 0.05 * U)), add(E, mul(nb, 0.03 * U)), 0.085 * U * (1 + 0.25 * (1 - flex)), {
    c: add(lerp(S, E, 0.45), mul(nb, 0.14 * U)),
    peak: 0.42, ta: 0.08, tb: 0.2, color: RED_DEEP,
  });
  // Forearm extensor group
  drawMuscle(ctx, add(E, mul(nb2, 0.04 * U)), add(W, mul(nb2, 0.02 * U)), 0.07 * U, {
    c: add(lerp(E, W, 0.4), mul(nb2, 0.12 * U)),
    peak: 0.32, ta: 0.03, tb: 0.28, color: RED_DEEP,
  });
  // Forearm flexor group
  drawMuscle(ctx, add(E, mul(nf2, 0.05 * U)), add(W, mul(nf2, 0.02 * U)), 0.08 * U, {
    c: add(lerp(E, W, 0.4), mul(nf2, 0.13 * U)),
    peak: 0.32, ta: 0.03, tb: 0.28, color: RED,
  });
  // Brachioradialis (crosses the elbow)
  drawMuscle(ctx, add(lerp(S, E, 0.72), mul(nf, 0.02 * U)), add(lerp(E, W, 0.9), mul(n2, pr * 0.04 * U)), 0.04 * U, {
    c: add(E, mul(unit(add(nf, nf2)), 0.07 * U)),
    peak: 0.45, ta: 0.05, tb: 0.35, color: RED_WARM,
  });
  // Biceps brachii (bulges as the elbow flexes)
  drawMuscle(ctx, add(S, mul(nf, 0.03 * U)), add(E, mul(fd, 0.14 * dist(E, W))), 0.075 * U * (1 + 0.45 * flex), {
    c: add(lerp(S, E, 0.55), mul(nf, (0.11 + 0.05 * flex) * U)),
    peak: 0.55, ta: 0.14, tb: 0.2, color: RED,
  });
  // Deltoid
  drawMuscle(ctx, sub(S, mul(ud, 0.07 * U)), lerp(S, E, 0.48), 0.13 * U, {
    peak: 0.3, ta: 0, tb: 0.06, color: RED_WARM,
  });
}

// ---------- Hand ----------

const FINGERS = [5, 9, 13, 17];

function handGeom(h) {
  const H = Math.max(dist(h[0], h[9]), dist(h[5], h[17]) * 1.3, 1);
  // Metacarpal bases: the wrist is a single landmark, so fan the bases out sideways
  const bases = {};
  for (const i of FINGERS) bases[i] = add(lerp(h[0], h[i], 0.32), mul(sub(h[i], h[9]), 0.12));
  return { h, H, bases };
}

function drawHandBones(ctx, g) {
  const { h, H, bases } = g;
  // Carpals (two rows)
  for (const i of FINGERS) {
    for (const t of [0.3, 0.8]) {
      const p = add(add(h[0], mul(sub(bases[i], h[0]), t)), mul(sub(bases[i], bases[9]), (1 - t) * 0.7));
      drawBlob(ctx, p, 0.055 * H);
    }
  }
  // Metacarpals and phalanges
  for (const i of FINGERS) {
    drawBone(ctx, bases[i], h[i], 0.075 * H, 1.3, 1.4);
    drawBone(ctx, h[i], h[i + 1], 0.07 * H, 1.3, 1.25);
    drawBone(ctx, h[i + 1], h[i + 2], 0.06 * H, 1.25, 1.2);
    drawBone(ctx, h[i + 2], h[i + 3], 0.05 * H, 1.2, 1.0);
  }
  // Thumb
  drawBone(ctx, h[1], h[2], 0.08 * H, 1.4, 1.35);
  drawBone(ctx, h[2], h[3], 0.075 * H, 1.3, 1.25);
  drawBone(ctx, h[3], h[4], 0.06 * H, 1.2, 1.0);
}

function drawHandMuscles(ctx, g) {
  const { h, H, bases } = g;
  const mid = (a, b) => lerp(a, b, 0.5);
  const palm = P((h[0].x + h[5].x + h[17].x) / 3, (h[0].y + h[5].y + h[17].y) / 3);

  // Interossei
  for (const [i, j] of [[5, 9], [9, 13], [13, 17]]) {
    drawMuscle(ctx, mid(bases[i], bases[j]), lerp(mid(bases[i], bases[j]), mid(h[i], h[j]), 0.92), 0.035 * H, {
      ta: 0.02, tb: 0.1, color: RED_DEEP,
    });
  }
  // First dorsal interosseous / adductor pollicis (thumb web)
  drawMuscle(ctx, h[2], h[5], 0.065 * H, {
    c: lerp(mid(h[2], h[5]), bases[5], 0.6), ta: 0.05, tb: 0.12, color: RED_DEEP,
  });
  // Hypothenar eminence
  const out = unit(sub(h[17], h[9]));
  drawMuscle(ctx, lerp(h[0], h[17], 0.08), h[17], 0.085 * H, {
    c: add(lerp(h[0], h[17], 0.45), mul(out, 0.1 * H)), peak: 0.4, ta: 0.02, tb: 0.15, color: RED,
  });
  // Thenar eminence
  const ta = lerp(h[0], h[1], 0.35);
  drawMuscle(ctx, ta, h[2], 0.12 * H, {
    c: lerp(mid(ta, h[2]), palm, 0.3), peak: 0.45, ta: 0.02, tb: 0.12, color: RED_WARM,
  });

  // Long finger tendons
  ctx.strokeStyle = 'rgba(233,225,208,0.8)';
  ctx.lineWidth = Math.max(1, 0.022 * H);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const chain of [[1, 2, 3, 4], ...FINGERS.map((i) => [i, i + 1, i + 2, i + 3])]) {
    ctx.beginPath();
    ctx.moveTo(h[0].x, h[0].y);
    if (bases[chain[0]]) ctx.lineTo(bases[chain[0]].x, bases[chain[0]].y);
    for (const i of chain) ctx.lineTo(h[i].x, h[i].y);
    ctx.stroke();
  }
}

// ---------- Landmarks (debug) ----------

const HAND_LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

function drawPoints(ctx, arms, hands, scale) {
  ctx.strokeStyle = '#3df2c0';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.5, scale * 0.003);
  const r = Math.max(2.5, scale * 0.005);
  const line = (a, b) => {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  const dotAt = (p) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const a of arms) {
    line(a.S, a.E);
    line(a.E, a.W);
    [a.S, a.E, a.W].forEach(dotAt);
  }
  for (const h of hands) {
    for (const [i, j] of HAND_LINKS) line(h[i], h[j]);
    h.forEach(dotAt);
  }
}

// ---------- Entry point ----------

export function createRenderer() {
  const smooth = new Map(); // key → smoothed points
  const armState = { left: {}, right: {} };

  // Speed-adaptive exponential smoothing: damps jitter at rest without lagging on fast motion
  function smoothed(key, pts, scale) {
    const prev = smooth.get(key);
    let out = pts;
    if (prev && prev.length === pts.length) {
      out = pts.map((p, i) => {
        const a = clamp(0.3 + dist(p, prev[i]) / (0.03 * scale), 0.3, 1);
        return lerp(prev[i], p, a);
      });
    }
    smooth.set(key, out);
    return out;
  }

  return function render(ctx, w, h, pose, handList, opts) {
    ctx.clearRect(0, 0, w, h);
    const scale = Math.hypot(w, h);
    const px = (l) => P(l.x * w, l.y * h);
    const seen = new Set();

    // Arms
    const arms = [];
    if (pose) {
      const vis = (i, th) => (pose[i].visibility ?? 1) > th;
      const sw = vis(11, 0.5) && vis(12, 0.5) ? dist(px(pose[11]), px(pose[12])) : 0;
      for (const [side, s, e, wi] of [['left', 11, 13, 15], ['right', 12, 14, 16]]) {
        if (!(vis(s, 0.5) && vis(e, 0.5) && vis(wi, 0.3))) continue;
        const key = 'arm-' + side;
        seen.add(key);
        const [S, E, W] = smoothed(key, [px(pose[s]), px(pose[e]), px(pose[wi])], scale);
        arms.push({ side, S, E, W, shoulderWidth: sw });
      }
    }

    // Match each hand to the nearest wrist
    const raw = (handList ?? []).map((lm) => lm.map(px));
    const pairs = [];
    raw.forEach((hd, hi) => arms.forEach((arm, ai) => {
      const d = dist(hd[0], arm.W);
      if (d < 0.6 * dist(arm.E, arm.W) + 0.03 * scale) pairs.push({ d, hi, ai });
    }));
    pairs.sort((a, b) => a.d - b.d);
    const handKey = new Array(raw.length).fill(null);
    const armTaken = new Set();
    for (const { hi, ai } of pairs) {
      if (handKey[hi] || armTaken.has(ai)) continue;
      handKey[hi] = 'hand-' + arms[ai].side;
      armTaken.add(ai);
      arms[ai].handIndex = hi;
    }
    const hands = raw.map((hd, hi) => {
      const key = handKey[hi] ?? 'hand-free-' + hi;
      seen.add(key);
      return smoothed(key, hd, scale);
    });
    for (const arm of arms) {
      if (arm.handIndex === undefined) continue;
      arm.hand = hands[arm.handIndex];
      arm.W = arm.hand[0]; // make the forearm and hand meet at one point
    }
    for (const k of smooth.keys()) if (!seen.has(k)) smooth.delete(k);

    const ag = arms.map((arm) => armGeom(arm, armState[arm.side]));
    const hg = hands.map(handGeom);

    if (opts.bones) {
      ag.forEach((g) => drawArmBones(ctx, g));
      hg.forEach((g) => drawHandBones(ctx, g));
    }
    if (opts.muscles) {
      ctx.save();
      ctx.globalAlpha = opts.muscleAlpha ?? 0.85;
      ag.forEach((g) => drawArmMuscles(ctx, g));
      hg.forEach((g) => drawHandMuscles(ctx, g));
      ctx.restore();
    }
    if (opts.points) drawPoints(ctx, arms, hands, scale);
  };
}
