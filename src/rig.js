// Turns pose landmarks into one 4×4 matrix per rig segment. Each matrix takes atlas coordinates
// (millimetres; +X subject's left, −Y forward, +Z up) to scene coordinates (canvas pixels; +X right,
// +Y up, +Z toward the camera), so the anatomy lands on the person in the picture.
//
// Depth: the pose model's z is only a rough hint. A limb's lean toward or away from the camera is taken
// from how much shorter than its true length it looks; z only decides which of the two ways it leans.

const v = (x, y, z) => [x, y, z];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const l = len(a);
  return l > 1e-9 ? mul(a, 1 / l) : [0, 1, 0];
};
const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const mid = (a, b) => lerp(a, b, 0.5);

// Right-handed frame whose second axis is `axis` and whose first leans toward `ref`
function frame(axis, ref) {
  const y = unit(axis);
  let x = sub(ref, mul(y, dot(ref, y)));
  if (len(x) < 1e-6) x = Math.abs(y[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
  x = unit(sub(x, mul(y, dot(x, y))));
  return [x, y, cross(x, y)];
}

// Matrix (column-major, as three.js stores it) taking the atlas frame at `a` to the scene frame at `p`,
// stretched by `along` on the segment's axis and `across` on the other two
function segmentMatrix(atlas, a, scene, p, along, across) {
  const s = [across, along, across];
  const m = new Array(16).fill(0);
  // linear part L = Σ sᵢ · sceneᵢ ⊗ atlasᵢ
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let i = 0; i < 3; i++) sum += s[i] * scene[i][r] * atlas[i][c];
      m[c * 4 + r] = sum;
    }
  }
  for (let r = 0; r < 3; r++) m[12 + r] = p[r] - (m[r] * a[0] + m[4 + r] * a[1] + m[8 + r] * a[2]);
  m[15] = 1;
  return m;
}

// One Euro filter: steady at rest, quick to follow fast movement
class Smoother {
  constructor(minCutoff = 1.2, beta = 0.02) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.x = null;
    this.dx = 0;
    this.t = 0;
  }
  next(value, t) {
    if (this.x === null || t - this.t > 0.4 || t < this.t) {
      this.x = value;
      this.dx = 0;
      this.t = t;
      return value;
    }
    const dt = Math.max(t - this.t, 1e-3);
    const alpha = (cutoff) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    const dx = (value - this.x) / dt;
    this.dx += alpha(1) * (dx - this.dx);
    this.x += alpha(this.minCutoff + this.beta * Math.abs(this.dx)) * (value - this.x);
    this.t = t;
    return this.x;
  }
}

const POSE = {
  nose: 0, earL: 7, earR: 8, shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16,
  pinkyL: 17, pinkyR: 18, indexL: 19, indexR: 20, hipL: 23, hipR: 24, kneeL: 25, kneeR: 26,
  ankleL: 27, ankleR: 28, heelL: 29, heelR: 30, toeL: 31, toeR: 32,
};

// [finger, its first hand landmark]: thumb 1–4, index 5–8, middle 9–12, ring 13–16, little 17–20
const FINGERS = [['thumb', 1], ['index', 5], ['middle', 9], ['ring', 13], ['little', 17]];
const apply = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);

export function createRig(meta) {
  const J = meta.joints;
  const segIndex = Object.fromEntries(meta.segments.map((s, i) => [s.name, i]));
  const filters = new Map();
  const state = { scale: null, lengths: {} };
  const atlasForward = [0, -1, 0];
  const atlasLeft = [1, 0, 0];

  // solve(pose, hands, handSides, blend, w, h, seconds) → { matrices: number[16][] by segment index, visible: Set of segment names, angles }
  function solve(pose, hands, handSides, blend, w, h, t) {
    const diag = Math.hypot(w, h);
    const seen = (i) => (pose[i].visibility ?? 1) > 0.5;
    const smooth = (id, raw) => raw.map((value, k) => {
      const key = `${id}/${k}`;
      if (!filters.has(key)) filters.set(key, new Smoother(k === 2 ? 0.5 : 1.2, k === 2 ? 0.004 : 0.02));
      // filtered in thousandths of the diagonal so the tuning does not depend on resolution
      return (filters.get(key).next((value / diag) * 1000, t) * diag) / 1000;
    });
    const P = (i) => smooth(i, [pose[i].x * w, (1 - pose[i].y) * h, -(pose[i].z ?? 0) * w]);
    const out = { matrices: meta.segments.map(() => null), visible: new Set(), angles: {} };
    const put = (name, m) => {
      out.matrices[segIndex[name]] = m;
      out.visible.add(name);
    };
    if (!seen(POSE.shoulderL) || !seen(POSE.shoulderR)) return out;

    const SL = P(POSE.shoulderL);
    const SR = P(POSE.shoulderR);
    const shoulders = mid(SL, SR);
    const hipsSeen = seen(POSE.hipL) && seen(POSE.hipR);

    // Pixels per millimetre, from the shoulder width; it only shrinks slowly, so turning side-on (which
    // narrows the shoulders in the picture) does not shrink the whole body
    const atlasShoulderWidth = len(sub(J.left.shoulder, J.right.shoulder));
    const measured = len(sub(SL, SR)) / atlasShoulderWidth;
    state.scale = state.scale === null ? measured : Math.max(measured, state.scale * 0.998);
    const k = state.scale;

    // Trunk
    let HL;
    let HR;
    const atlasTorso = len(sub(J.spine.shoulders, J.spine.hips));
    if (hipsSeen) {
      HL = P(POSE.hipL);
      HR = P(POSE.hipR);
    } else {
      // Hips out of frame: a level pelvis straight below the shoulders
      const hipsMid = add(shoulders, v(0, -atlasTorso * k, 0));
      const half = (len(sub(J.left.hip, J.right.hip)) * k) / 2;
      const side = Math.sign(SL[0] - SR[0]) || 1;
      HL = add(hipsMid, v(side * half, 0, 0));
      HR = add(hipsMid, v(-side * half, 0, 0));
    }
    const hips = mid(HL, HR);
    const spineUp = unit(sub(shoulders, hips));
    const torsoStretch = clamp(len(sub(shoulders, hips)) / (atlasTorso * k), 0.6, 1.6);
    const chestFrame = frame(spineUp, sub(SL, SR));
    const pelvisFrame = frame(spineUp, sub(HL, HR));
    const atlasTrunk = frame([0, 0, 1], atlasLeft);
    const chestForward = cross(chestFrame[0], chestFrame[1]);
    const pelvisForward = cross(pelvisFrame[0], pelvisFrame[1]);
    put('chest', segmentMatrix(atlasTrunk, J.spine.shoulders, chestFrame, shoulders, k * torsoStretch, k));
    put('pelvis', segmentMatrix(atlasTrunk, J.spine.hips, pelvisFrame, hips, k * torsoStretch, k));

    // A limb segment from scene point `from` toward landmark `to`: it keeps its true length when the
    // picture shows it shorter (it must be leaning in depth) and stretches when the picture shows it longer
    // People are not built like the atlas, so each segment's true length is learnt. It starts at the
    // atlas's proportion, grows at once when the picture shows it longer, and otherwise drifts down toward
    // the longest it has looked recently, never below 80%.
    // `fix(end)` may move the end in depth (to keep an arm out of the trunk, say).
    const reach = (name, from, to, atlasLength, scale, fix) => {
      const flat = [to[0] - from[0], to[1] - from[1], 0];
      const seenLength = len(flat);
      const ratio = clamp(seenLength / (atlasLength * scale), 0.8, 1.6);
      state.lengths[name] = Math.max(ratio, (state.lengths[name] ?? 1) * 0.9995);
      const trueLength = atlasLength * scale * state.lengths[name];
      const depth = seenLength >= trueLength ? 0 : Math.sqrt(trueLength * trueLength - seenLength * seenLength) * (to[2] >= from[2] ? 1 : -1);
      let end = add(from, [flat[0], flat[1], depth]);
      if (fix) end = fix(end);
      return { end, along: len(sub(end, from)) / atlasLength };
    };
    // scale: pixels per millimetre across the segment (the hand and fingers have their own, since a hand
    // held toward the camera looks bigger than the body's scale makes it)
    const limb = (name, atlasA, atlasB, atlasRef, from, to, ref, scale = k, fix = null) => {
      const { end, along } = reach(name, from, to, len(sub(atlasB, atlasA)), scale, fix);
      put(name, segmentMatrix(frame(sub(atlasB, atlasA), atlasRef), atlasA, frame(sub(end, from), ref), from, along, scale));
      return end;
    };
    // Arms do not pass through the body. The trunk is taken as a rounded slab — widest at the breastbone,
    // falling away toward the sides — and a point of the arm found inside it is moved straight toward the
    // camera until it is outside, which leaves it where the picture shows it. Only when the chest faces the
    // camera: seen from behind, an arm in front of the body is hidden anyway.
    const trunkLength = len(sub(shoulders, hips));
    const trunkHalfWidth = 165 * k;
    const outOfTrunk = (p, room = 45) => {
      if (chestForward[2] < 0.35) return p;
      const rel = sub(p, shoulders);
      const down = -dot(rel, spineUp);
      const side = dot(rel, chestFrame[0]) / trunkHalfWidth;
      if (down < -0.08 * trunkLength || down > 1.1 * trunkLength || Math.abs(side) >= 1) return p;
      const surface = (135 * Math.sqrt(1 - side * side) + room) * k; // ahead of the shoulder joints
      const short = surface - dot(rel, chestForward);
      return short > 0 ? add(p, [0, 0, short / chestForward[2]]) : p;
    };
    // The part of `a` at right angles to `axis`, or `fallback` when there is too little of it to trust
    const across = (a, axis, fallback) => {
      const u = unit(axis);
      const p = sub(a, mul(u, dot(a, u)));
      const trust = clamp(len(p) / (len(a) * 0.35 + 1e-9), 0, 1);
      const f = sub(fallback, mul(u, dot(fallback, u)));
      return add(mul(unit(p), trust), mul(unit(f), 1 - trust));
    };

    for (const side of ['left', 'right']) {
      const L = side === 'left';
      const j = J[side];
      const idx = (name) => POSE[name + (L ? 'L' : 'R')];

      // Arm
      if (seen(idx('elbow'))) {
        const S = L ? SL : SR;
        const E0 = P(idx('elbow'));
        const hasWrist = seen(idx('wrist'));
        const W0 = hasWrist ? P(idx('wrist')) : null;
        // The elbow bends forward, so the forearm shows which way the front of the upper arm faces
        const upperRef = hasWrist ? across(sub(W0, E0), sub(E0, S), chestForward) : chestForward;
        const E = limb(`${side} upper arm`, j.shoulder, j.elbow, atlasForward, S, E0, upperRef, k, outOfTrunk);
        if (hasWrist) {
          const hand = (hands ?? []).find((_, i) => handSides?.[i] === side && Math.hypot(hands[i][0].x * w - W0[0], (1 - hands[i][0].y) * h - W0[1]) < 0.12 * diag);
          // Knuckle points: from the hand model when it has this hand, else the pose model's rougher ones
          const H = (i) => smooth(`${side}h${i}`, [hand[i].x * w, (1 - hand[i].y) * h, W0[2] - (hand[i].z ?? 0) * w]);
          const rough = !hand && seen(idx('index')) && seen(idx('pinky'));
          const atlasKnuckles = sub(j.indexKnuckle, j.pinkyKnuckle);
          const wristTarget = [W0[0], W0[1], E[2] + (W0[2] - E0[2])];
          if (hand || rough) {
            const index = hand ? H(5) : P(idx('index'));
            const pinky = hand ? H(17) : P(idx('pinky'));
            const middle = hand ? H(9) : mid(index, pinky);
            const Wr = limb(`${side} forearm`, j.elbow, j.wrist, atlasKnuckles, E, wristTarget, sub(index, pinky), k, outOfTrunk);
            const shift = sub(Wr, W0);
            // The hand: from the wrist to the middle knuckle, sized by how big the palm looks
            const palm = sub(outOfTrunk(add(middle, shift), 30), Wr);
            const palmScale = clamp(Math.max(len(palm) / len(sub(j.middleKnuckle, j.wrist)), len(sub(index, pinky)) / len(atlasKnuckles)), 0.7 * k, 2.2 * k);
            const handMatrix = segmentMatrix(frame(sub(j.middleKnuckle, j.wrist), atlasKnuckles), j.wrist, frame(palm, sub(index, pinky)), Wr, palmScale, palmScale);
            put(`${side} hand`, handMatrix);
            if (hand) {
              // Fingers: each bone starts where the one before it ended and points along its landmarks
              for (const [finger, first] of FINGERS) {
                let from = null;
                for (let n = 0; n < 4; n++) {
                  const name = `${side} ${finger} ${n}`;
                  const seg = meta.segments[segIndex[name]];
                  if (!seg) continue;
                  const lm = first + (finger === 'thumb' ? [0, 1, null, 2][n] : n - 1);
                  from ??= apply(handMatrix, seg.a);
                  from = limb(name, seg.a, seg.b, atlasKnuckles, from, add(from, sub(H(lm + 1), H(lm))), sub(index, pinky), palmScale);
                }
              }
            }
          } else {
            // No knuckles to go by: thumb forward of the upper arm, and the hand carries on from the forearm
            limb(`${side} forearm`, j.elbow, j.wrist, atlasForward, E, wristTarget, upperRef, k, outOfTrunk);
          }
          const upper = unit(sub(E, S));
          const fore = out.matrices[segIndex[`${side} forearm`]];
          const foreAxis = sub(j.wrist, j.elbow);
          const foreScene = [0, 1, 2].map((r) => fore[r] * foreAxis[0] + fore[4 + r] * foreAxis[1] + fore[8 + r] * foreAxis[2]);
          out.angles[`${side} elbow`] = Math.acos(clamp(dot(upper, unit(foreScene)), -1, 1));
          out.angles[`${side} shoulder`] = Math.acos(clamp(dot(upper, mul(spineUp, -1)), -1, 1));
        }
      }

      // Leg
      if (hipsSeen && seen(idx('knee'))) {
        const Hp = L ? HL : HR;
        const K0 = P(idx('knee'));
        const hasAnkle = seen(idx('ankle'));
        const A0 = hasAnkle ? P(idx('ankle')) : null;
        // The knee bends backward, so the shank points away from the front of the thigh
        const thighRef = hasAnkle ? across(mul(sub(A0, K0), -1), sub(K0, Hp), pelvisForward) : pelvisForward;
        const K = limb(`${side} thigh`, j.hip, j.knee, atlasForward, Hp, K0, thighRef);
        if (hasAnkle) {
          const hasFoot = seen(idx('heel')) && seen(idx('toe'));
          const heel0 = hasFoot ? P(idx('heel')) : null;
          const toe0 = hasFoot ? P(idx('toe')) : null;
          const shankRef = hasFoot ? across(sub(toe0, heel0), sub(A0, K0), thighRef) : thighRef;
          const A = limb(`${side} shank`, j.knee, j.ankle, atlasForward, K, [A0[0], A0[1], K[2] + (A0[2] - K0[2])], shankRef);
          if (hasFoot) {
            const shift = sub(A, A0);
            const heel = add(heel0, shift);
            limb(`${side} foot`, j.heel, j.toe, sub(j.ankle, j.heel), heel, add(toe0, shift), sub(A, heel));
          }
          const thigh = unit(sub(K, Hp));
          out.angles[`${side} knee`] = Math.acos(clamp(dot(thigh, unit(sub(A, K))), -1, 1));
          out.angles[`${side} hip`] = Math.acos(clamp(dot(thigh, mul(spineUp, -1)), -1, 1));
        }
      }
    }

    // Head: turned by the line between the ears and the direction of the nose; sized by the ear distance,
    // because the head is often much nearer the camera than the shoulders
    if (seen(POSE.earL) && seen(POSE.earR) && seen(POSE.nose)) {
      const earL = P(POSE.earL);
      const earR = P(POSE.earR);
      const ears = mid(earL, earR);
      const atlasEars = mid(J.head.earLeft, J.head.earRight);
      const headScale = clamp(len(sub(earL, earR)) / len(sub(J.head.earLeft, J.head.earRight)), 0.75 * k, 1.6 * k);
      // The tip of the nose sits ahead of and a little below the ear canals
      const atlasNose = [0, -0.96, -0.28];
      const sceneNose = sub(P(POSE.nose), ears);
      const head = segmentMatrix(frame(atlasNose, atlasLeft), atlasEars, frame(sceneNose, sub(earL, earR)), ears, headScale, headScale);
      put('head', head);
      // The jaw swings about the hinge in front of the ears as the mouth opens
      const open = clamp(blend?.jawOpen ?? 0, 0, 1) * 0.42;
      const hinge = J.head.jawHinge;
      const c = Math.cos(open);
      const s = Math.sin(open);
      // rotation about the atlas X axis through the hinge (chin moves down and back)
      const swing = [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, hinge[1] - (c * hinge[1] + s * hinge[2]), hinge[2] - (-s * hinge[1] + c * hinge[2]), 1];
      put('jaw', multiply(head, swing));
      out.angles.jaw = open;
    }
    out.scale = k;
    out.centre = mid(shoulders, hips);
    out.bend = dot(unit(sub(SL, SR)), unit(sub(HL, HR)));
    out.lean = hipsSeen ? (len(sub(SR, HR)) - len(sub(SL, HL))) / (len(sub(shoulders, hips)) + 1e-9) : 0;
    out.torsoStretch = torsoStretch;
    return out;
  }

  return { solve, segments: meta.segments.map((s) => s.name) };
}

function multiply(a, b) {
  const m = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) m[c * 4 + r] += a[i * 4 + r] * b[c * 4 + i];
  return m;
}
