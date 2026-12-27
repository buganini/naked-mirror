// Draws bones and muscles from MediaPipe's normalized landmarks (33 pose points, 21 hand points,
// 478 face points). All math is done in canvas pixels.

import { P, add, sub, mul, dot, dist, unit, perp, lerp, clamp, drawBone, drawBlob, drawMuscle, drawSheet, drawLigament, bandPath, bonePart, musclePart, ligamentPart } from './draw.js';
import { faceParts, drawFacePoints } from './face.js';
import { trunk, pelvisFrame, leg } from './body.js';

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
  // Wrist/finger flexion drives the forearm muscle state: > 0 when the flexors are shortened
  let grip = 0;
  if (hand) {
    const H = Math.max(dist(hand[0], hand[9]), 1);
    pr = clamp(dot(sub(hand[5], hand[17]), n2) / (0.7 * H), -1, 1);
    const hd = unit(sub(hand[9], hand[0]));
    const wristFlex = (fd.x * hd.y - fd.y * hd.x) * sg; // wrist bent toward the flexor side
    grip = clamp(wristFlex * 1.5 + fingerCurl(hand) * 1.6 - 0.3, -1, 1);
  }

  // Depth cues from the landmarks' z (smaller z = closer to the camera).
  // flexZ / foreZ: z component of the flexor-side normal of the upper arm / forearm; negative means it faces the camera.
  const n3 = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const u3 = n3([E.x - S.x, E.y - S.y, E.z - S.z]);
  const f3 = n3([W.x - E.x, W.y - E.y, W.z - E.z]);
  const d3 = u3[0] * f3[0] + u3[1] * f3[1] + u3[2] * f3[2];
  const bend = Math.sqrt(Math.max(0, 1 - d3 * d3));
  if (bend > 0.3) {
    const mix = (old, v) => (old === undefined ? v : old + (v - old) * 0.3);
    st.flexZ = mix(st.flexZ, (f3[2] - d3 * u3[2]) / bend);
    st.foreZ = mix(st.foreZ, -(u3[2] - d3 * f3[2]) / bend);
  }
  const flexZ = st.flexZ ?? 0;
  // The forearm flexors sit on the palm side, so prefer the hand's orientation when we have it
  const foreZ = hand ? (palmFacesCamera(hand, arm.side) ? -0.7 : 0.7) : (st.foreZ ?? 0);
  const zUpper = (S.z + E.z) / 2;
  const zFore = (E.z + W.z) / 2 - 0.03 * U; // on a tie, the forearm goes in front
  return { S, E, W, U, ud, fd, nf, n2, nf2, flex, re, pr, grip, flexZ, foreZ, zUpper, zFore };
}

// Layer for a muscle lying on one side of the bone; z > 0 means that side faces away from the camera.
const sideLayer = (z, front, back) => (z > 0.25 ? back : front);

function armParts(g) {
  const { S, E, W, U, ud, fd, nf, n2, nf2, flex, re, pr, grip, flexZ, foreZ } = g;
  // Lengths along each bone as actually seen, so joint ligaments shrink with a foreshortened limb
  const au = Math.min(U, dist(S, E));
  const af = Math.min(U, dist(E, W));
  const nb = mul(nf, -1);
  const nb2 = mul(nf2, -1);
  // Muscle states from joint angles: shortened → +, lengthened → −
  const sFlexor = clamp(1.6 * flex - 0.6, -1, 1); // elbow flexors
  const sDeltoid = clamp(0.8 - ud.y, -1, 1); // arm hanging down → resting, raised → contracted

  const upper = [
    bonePart('Humerus', 0, (ctx) => drawBone(ctx, S, E, 0.07 * U, 1.9, 1.7)),
    // Fuller when the arm is straight
    musclePart('Triceps brachii', sideLayer(-flexZ, 1, -2), (ctx) => drawMuscle(ctx, add(S, mul(nb, 0.05 * U)), add(E, mul(nb, 0.03 * U)), 0.085 * U * (1 + 0.25 * (1 - flex)), {
      c: add(lerp(S, E, 0.45), mul(nb, 0.14 * U)),
      peak: 0.42, ta: 0.08, tb: 0.2, s: -sFlexor, shade: 0.9,
    })),
    // Deep to the biceps, the main elbow flexor
    musclePart('Brachialis', sideLayer(flexZ, 1.5, -0.5), (ctx) => drawMuscle(ctx, add(lerp(S, E, 0.48), mul(nf, 0.03 * U)), add(E, mul(fd, 0.07 * dist(E, W))), 0.05 * U, {
      c: add(lerp(S, E, 0.8), mul(nf, 0.07 * U)), ta: 0.03, tb: 0.1, s: sFlexor, shade: 0.85,
    })),
    // Deep to the biceps, on the inner side of the arm
    musclePart('Coracobrachialis', sideLayer(flexZ, 1.2, -0.3), (ctx) => drawMuscle(ctx, add(S, mul(nf, 0.04 * U)), add(lerp(S, E, 0.5), mul(nf, 0.02 * U)), 0.03 * U, {
      ta: 0.05, tb: 0.08, s: clamp(-ud.y, -1, 1), shade: 0.8,
    })),
    // Bulges as the elbow flexes
    musclePart('Biceps brachii', sideLayer(flexZ, 2, -1), (ctx) => drawMuscle(ctx, add(S, mul(nf, 0.03 * U)), add(E, mul(fd, 0.14 * dist(E, W))), 0.075 * U * (1 + 0.45 * flex), {
      c: add(lerp(S, E, 0.55), mul(nf, (0.11 + 0.05 * flex) * U)),
      peak: 0.55, ta: 0.14, tb: 0.2, s: sFlexor,
    })),
    musclePart('Deltoid', 3, (ctx) => drawMuscle(ctx, sub(S, mul(ud, 0.07 * U)), lerp(S, E, 0.48), 0.13 * U, {
      peak: 0.3, ta: 0, tb: 0.06, s: sDeltoid, shade: 1.08,
    })),
  ];

  const fore = [
    bonePart('Ulna', 0, (ctx) => drawBone(ctx, sub(E, mul(n2, re * 0.035 * U)), sub(W, mul(n2, pr * 0.045 * U)), 0.04 * U, 1.7, 1.2)),
    bonePart('Radius', 0, (ctx) => drawBone(ctx, add(E, mul(n2, re * 0.035 * U)), add(W, mul(n2, pr * 0.045 * U)), 0.04 * U, 1.3, 1.7)),
    // Each group fans out from its epicondyle to the wrist; entries are [name, offset at elbow, at belly, at wrist, half-width]
    ...[['Extensor carpi ulnaris', 0.04, 0.155, 0.045, 0.026], ['Extensor digitorum', 0.04, 0.105, 0.01, 0.03], ['Extensor carpi radialis', 0.03, 0.058, -0.02, 0.028]]
      .map(([name, e, m, w, hw], i) => musclePart(name, sideLayer(-foreZ, 1, -2) + i * 0.01, (ctx) => drawMuscle(ctx, add(E, mul(nb2, e * U)), add(W, mul(nb2, w * U)), hw * U, {
        c: add(lerp(E, W, 0.38), mul(nb2, m * U)), peak: 0.32, ta: 0.03, tb: 0.32, s: -grip, shade: 0.86 + i * 0.05,
      }))),
    musclePart('Anconeus', sideLayer(-foreZ, 1, -2), (ctx) => drawMuscle(ctx, add(E, mul(nb2, 0.03 * U)), add(lerp(E, W, 0.2), mul(nb2, 0.045 * U)), 0.02 * U, {
      ta: 0.02, tb: 0.05, s: -sFlexor, shade: 0.95,
    })),
    // Deep layer of the forearm, lying on the bones and the interosseous membrane
    musclePart('Supinator', sideLayer(-foreZ, 0.5, -0.5), (ctx) => drawMuscle(ctx, add(E, mul(n2, -re * 0.02 * U)), add(lerp(E, W, 0.3), mul(n2, re * 0.04 * U)), 0.03 * U, {
      ta: 0.03, tb: 0.05, shade: 0.8,
    })),
    musclePart('Abductor pollicis longus', sideLayer(-foreZ, 0.6, -0.6), (ctx) => drawMuscle(ctx, add(lerp(E, W, 0.45), mul(n2, -pr * 0.02 * U)), add(W, mul(n2, pr * 0.055 * U)), 0.018 * U, {
      ta: 0.03, tb: 0.35, shade: 0.82,
    })),
    musclePart('Flexor digitorum profundus', sideLayer(foreZ, 0.6, -0.6), (ctx) => drawMuscle(ctx, add(lerp(E, W, 0.12), mul(n2, -re * 0.03 * U)), add(W, mul(n2, -pr * 0.015 * U)), 0.04 * U, {
      peak: 0.4, ta: 0.02, tb: 0.3, s: grip, shade: 0.76,
    })),
    musclePart('Flexor pollicis longus', sideLayer(foreZ, 0.6, -0.6), (ctx) => drawMuscle(ctx, add(lerp(E, W, 0.35), mul(n2, re * 0.035 * U)), add(W, mul(n2, pr * 0.035 * U)), 0.022 * U, {
      ta: 0.02, tb: 0.3, s: grip, shade: 0.8,
    })),
    musclePart('Pronator quadratus', sideLayer(foreZ, 0.5, -0.5), (ctx) => drawMuscle(ctx, sub(lerp(E, W, 0.88), mul(n2, pr * 0.05 * U)), add(lerp(E, W, 0.88), mul(n2, pr * 0.05 * U)), 0.045 * U, {
      peak: 0.5, ta: 0.04, tb: 0.04, shade: 0.78,
    })),
    musclePart('Flexor digitorum superficialis', sideLayer(foreZ, 1.9, -0.9), (ctx) => drawMuscle(ctx, add(E, mul(nf2, 0.04 * U)), add(W, mul(nf2, 0.02 * U)), 0.05 * U, {
      c: add(lerp(E, W, 0.4), mul(nf2, 0.1 * U)), peak: 0.4, ta: 0.03, tb: 0.25, s: grip, shade: 0.82,
    })),
    ...[['Flexor carpi ulnaris', 0.06, 0.165, 0.05, 0.028], ['Palmaris longus', 0.05, 0.12, 0.02, 0.02], ['Flexor carpi radialis', 0.045, 0.08, 0, 0.026]]
      .map(([name, e, m, w, hw], i) => musclePart(name, sideLayer(foreZ, 2, -1) + i * 0.01, (ctx) => drawMuscle(ctx, add(E, mul(nf2, e * U)), add(W, mul(nf2, w * U)), hw * U, {
        c: add(lerp(E, W, 0.38), mul(nf2, m * U)), peak: 0.32, ta: 0.03, tb: 0.34, s: grip, shade: 0.94 + i * 0.05,
      }))),
    // Turns the palm down; runs obliquely from the inner elbow to the radius
    musclePart('Pronator teres', sideLayer(foreZ, 2.1, -0.8), (ctx) => drawMuscle(ctx, add(E, mul(nf2, 0.05 * U)), add(lerp(E, W, 0.45), mul(n2, pr * 0.03 * U)), 0.026 * U, {
      ta: 0.03, tb: 0.08, s: clamp((1 - pr * re) * 1.2 - 0.6, -1, 1), shade: 1.1,
    })),
    ligamentPart('Ulnar collateral ligament', 0.5, (ctx) => drawLigament(ctx, [add(add(E, mul(ud, -0.04 * au)), mul(n2, -re * 0.045 * U)), add(add(E, mul(fd, 0.05 * af)), mul(n2, -re * 0.04 * U))], 0.014 * U)),
    ligamentPart('Radial collateral ligament', 0.5, (ctx) => drawLigament(ctx, [add(add(E, mul(ud, -0.04 * au)), mul(n2, re * 0.045 * U)), add(add(E, mul(fd, 0.04 * af)), mul(n2, re * 0.045 * U))], 0.014 * U)),
    // Holds the head of the radius against the ulna
    ligamentPart('Annular ligament', 0.6, (ctx) => drawLigament(ctx, [add(add(E, mul(fd, 0.05 * af)), mul(n2, re * 0.008 * U)), add(add(E, mul(fd, 0.05 * af)), mul(n2, re * 0.062 * U))], 0.018 * U)),
    ligamentPart('Interosseous membrane', -0.2, (ctx) => drawLigament(ctx, [lerp(E, W, 0.25), lerp(E, W, 0.85)], 0.02 * U)),
    // Crosses the elbow
    musclePart('Brachioradialis', 3, (ctx) => drawMuscle(ctx, add(lerp(S, E, 0.72), mul(nf, 0.02 * U)), add(lerp(E, W, 0.9), mul(n2, pr * 0.04 * U)), 0.04 * U, {
      c: add(E, mul(unit(add(nf, nf2)), 0.07 * U)),
      peak: 0.45, ta: 0.05, tb: 0.35, s: sFlexor, shade: 1.08,
    })),
  ];

  return [{ z: g.zUpper, parts: upper }, { z: g.zFore, parts: fore }];
}

// ---------- Hand ----------

const FINGERS = [5, 9, 13, 17];
const FINGER_NAMES = { 5: 'index finger', 9: 'middle finger', 13: 'ring finger', 17: 'little finger' };
const ROMAN = { 5: 'II', 9: 'III', 13: 'IV', 17: 'V' };

// Whether the palm (rather than the back of the hand) faces the camera. Needs to know which hand it is:
// in the unmirrored camera image, a right palm has the index knuckle clockwise of the pinky knuckle.
function palmFacesCamera(h, side) {
  const a = sub(h[5], h[0]);
  const b = sub(h[17], h[0]);
  const cross = a.x * b.y - a.y * b.x;
  return side === 'right' ? cross < 0 : cross > 0;
}

// 0 = finger straight, → 1 as the fingertip folds back toward the knuckle
const curlOf = (h, i) => 1 - dist(h[i], h[i + 3]) / (dist(h[i], h[i + 1]) + dist(h[i + 1], h[i + 2]) + dist(h[i + 2], h[i + 3]) || 1);
const fingerCurl = (h) => FINGERS.reduce((sum, i) => sum + curlOf(h, i), 0) / FINGERS.length;

function handGeom(h, side) {
  const H = Math.max(dist(h[0], h[9]), dist(h[5], h[17]) * 1.3, 1);
  // Metacarpal bases: the wrist is a single landmark, so fan the bases out sideways
  const bases = {};
  for (const i of FINGERS) bases[i] = add(lerp(h[0], h[i], 0.32), mul(sub(h[i], h[9]), 0.12));
  return { h, H, bases, palm: palmFacesCamera(h, side) };
}

function handParts(g) {
  const { h, H, bases, palm } = g;
  const mid = (a, b) => lerp(a, b, 0.5);
  const center = P((h[0].x + h[5].x + h[17].x) / 3, (h[0].y + h[5].y + h[17].y) / 3);
  const out = unit(sub(h[17], h[9]));
  const thenarStart = lerp(h[0], h[1], 0.35);

  // Muscle states from the hand pose
  const dir = (i) => unit(sub(h[i + 3], h[i]));
  const spread = (Math.acos(clamp(dot(dir(5), dir(9)), -1, 1)) + Math.acos(clamp(dot(dir(9), dir(13)), -1, 1)) + Math.acos(clamp(dot(dir(13), dir(17)), -1, 1))) / 3;
  const sInterossei = clamp((spread - 0.12) * 5, -1, 1); // fingers fanned out → contracted
  const sThenar = clamp((0.7 - dist(h[4], h[9]) / H) * 2.5, -1, 1); // thumb brought across the palm
  const sHypothenar = clamp(curlOf(h, 17) * 3 - 0.4, -1, 1);
  const thumbGap = Math.acos(clamp(dot(unit(sub(h[4], h[2])), unit(sub(h[8], h[5]))), -1, 1));
  const sAdductor = clamp((0.55 - thumbGap) * 2.2, -1, 1); // thumb pulled in against the index finger

  const carpal = (i, t) => add(add(h[0], mul(sub(bases[i], h[0]), t)), mul(sub(bases[i], bases[9]), (1 - t) * 0.7));
  const bones = [
    // Eight carpals in two rows, thumb side first. The trapezium sits at the base of the thumb,
    // and the hamate spans the ring and little finger rays.
    ...[['Scaphoid', 5, 0.3], ['Lunate', 9, 0.3], ['Triquetrum', 13, 0.3], ['Pisiform', 17, 0.3], ['Trapezoid', 5, 0.8], ['Capitate', 9, 0.8]]
      .map(([name, i, t]) => bonePart(name, 0, (ctx) => drawBlob(ctx, carpal(i, t), 0.055 * H))),
    bonePart('Hamate', 0, (ctx) => [13, 17].map((i) => drawBlob(ctx, carpal(i, 0.8), 0.055 * H))),
    bonePart('Trapezium', 0, (ctx) => drawBlob(ctx, lerp(h[0], h[1], 0.8), 0.055 * H)),
    bonePart('Metacarpal I (thumb)', 0, (ctx) => drawBone(ctx, h[1], h[2], 0.08 * H, 1.4, 1.35)),
    bonePart('Proximal phalanx (thumb)', 0, (ctx) => drawBone(ctx, h[2], h[3], 0.075 * H, 1.3, 1.25)),
    bonePart('Distal phalanx (thumb)', 0, (ctx) => drawBone(ctx, h[3], h[4], 0.06 * H, 1.2, 1.0)),
  ];
  for (const i of FINGERS) {
    const f = FINGER_NAMES[i];
    bones.push(
      bonePart(`Metacarpal ${ROMAN[i]} (${f})`, 0, (ctx) => drawBone(ctx, bases[i], h[i], 0.075 * H, 1.3, 1.4)),
      bonePart(`Proximal phalanx (${f})`, 0, (ctx) => drawBone(ctx, h[i], h[i + 1], 0.07 * H, 1.3, 1.25)),
      bonePart(`Middle phalanx (${f})`, 0, (ctx) => drawBone(ctx, h[i + 1], h[i + 2], 0.06 * H, 1.25, 1.2)),
      bonePart(`Distal phalanx (${f})`, 0, (ctx) => drawBone(ctx, h[i + 2], h[i + 3], 0.05 * H, 1.2, 1.0)),
    );
  }

  // Extra states
  const sAbductThumb = clamp((thumbGap - 0.6) * 2, -1, 1);
  const pinkyGap = Math.acos(clamp(dot(dir(13), dir(17)), -1, 1));
  const sAbductPinky = clamp((pinkyGap - 0.15) * 5, -1, 1);

  const thumbDir = unit(sub(h[2], h[1]));
  let tn = perp(thumbDir); // away from the palm
  if (dot(tn, sub(center, h[1])) > 0) tn = mul(tn, -1);
  const toThumb = unit(sub(h[5], h[17]));
  const mid2 = (a, b) => lerp(a, b, 0.5);
  const carpus = lerp(h[0], bases[5], 0.4);

  // Palm-side muscles are listed with their layer as seen from the palm. Seen from the back of the hand
  // the same stack is mirrored behind the bones, and only the dorsal interossei sit in front.
  const palmSide = (name, layer, draw) => musclePart(name, palm ? layer : -layer, draw);
  const sp = (a, b, hw, o) => (ctx) => drawMuscle(ctx, a, b, hw, o);

  return [
    ...bones,
    ligamentPart('Collateral ligaments of the fingers', 0.4, (ctx) => [2, 3, ...FINGERS.flatMap((i) => [i, i + 1, i + 2])].flatMap((j) => {
      // From the head of one bone to the base of the next, so each follows the bones as they foreshorten
      const prev = j % 4 === 1 ? 0 : j - 1;
      const from = lerp(h[j], h[prev], prev === 0 ? 0.05 : 0.14);
      const to = lerp(h[j], h[j + 1], 0.14);
      const n = perp(unit(sub(h[j + 1], h[prev])));
      return [-1, 1].map((k) => drawLigament(ctx, [add(from, mul(n, k * 0.036 * H)), add(to, mul(n, k * 0.036 * H))], 0.012 * H));
    })),
    // Bands holding the long tendons down at the wrist
    ligamentPart(palm ? 'Flexor retinaculum' : 'Extensor retinaculum', 4.5, (ctx) => {
      // Drawn point to point between the carpals on the thumb side and the little-finger side, so it
      // narrows with the wrist when the hand is seen edge-on instead of keeping a fixed length
      const a = lerp(h[0], h[1], 0.75);
      const b = lerp(h[0], h[17], 0.3);
      return drawLigament(ctx, [a, lerp(mid2(a, b), h[9], 0.06), b], 0.1 * dist(h[0], h[9]));
    }),

    musclePart('Dorsal interossei', palm ? -1 : 1, (ctx) => [
      drawMuscle(ctx, h[2], h[5], 0.055 * H, { c: lerp(mid(h[2], h[5]), bases[5], 0.6), ta: 0.05, tb: 0.12, s: clamp(sInterossei - sAdductor * 0.5, -1, 1), shade: 0.9 }),
      ...[[5, 9], [9, 13], [13, 17]].map(([i, j]) => drawMuscle(ctx, mid(bases[i], bases[j]), lerp(mid(bases[i], bases[j]), mid(h[i], h[j]), 0.92), 0.035 * H, {
        ta: 0.02, tb: 0.1, s: sInterossei, shade: 0.9,
      })),
    ]),
    palmSide('Palmar interossei', 0.5, (ctx) => [[5, 9], [9, 13], [13, 17]].map(([i, j]) =>
      drawMuscle(ctx, lerp(bases[i], bases[j], 0.5), lerp(mid(bases[i], bases[j]), mid(h[i], h[j]), 0.85), 0.024 * H, {
        ta: 0.02, tb: 0.1, s: -sInterossei, shade: 0.8,
      }))),
    // Fan from the third metacarpal to the thumb: pulls the thumb in against the palm
    palmSide('Adductor pollicis', 1, (ctx) => drawSheet(ctx, [bases[9], h[9], h[2]], {
      s: sAdductor, shade: 0.85, lineWidth: Math.max(1, H * 0.01),
      fibers: [0.2, 0.5, 0.8].map((t) => [lerp(bases[9], h[9], t), h[2]]),
    })),
    palmSide('Opponens pollicis', 1.5, sp(carpus, lerp(h[1], h[2], 0.75), 0.05 * H, { ta: 0.02, tb: 0.08, s: sThenar, shade: 0.88 })),
    palmSide('Opponens digiti minimi', 1.5, sp(lerp(h[0], bases[17], 0.6), add(lerp(bases[17], h[17], 0.8), mul(out, 0.02 * H)), 0.034 * H, { ta: 0.02, tb: 0.08, s: sHypothenar, shade: 0.88 })),
    palmSide('Lumbricals', 2, (ctx) => FINGERS.map((i) =>
      drawMuscle(ctx, lerp(bases[i], h[i], 0.25), add(h[i], mul(toThumb, 0.035 * H)), 0.018 * H, {
        ta: 0.02, tb: 0.12, s: clamp(curlOf(h, i) * 1.5 - 0.3, -1, 1), shade: 1.1,
      }))),
    palmSide('Flexor pollicis brevis', 3, sp(carpus, sub(h[2], mul(tn, 0.03 * H)), 0.045 * H, {
      c: lerp(mid(carpus, h[2]), center, 0.15), ta: 0.02, tb: 0.1, s: sThenar,
    })),
    palmSide('Flexor digiti minimi brevis', 3, sp(lerp(h[0], bases[17], 0.7), sub(h[17], mul(out, 0.02 * H)), 0.034 * H, { ta: 0.02, tb: 0.1, s: sHypothenar })),
    palmSide('Abductor pollicis brevis', 3.2, sp(add(thenarStart, mul(tn, 0.02 * H)), add(h[2], mul(tn, 0.04 * H)), 0.05 * H, {
      c: add(mid(thenarStart, h[2]), mul(tn, 0.07 * H)), peak: 0.45, ta: 0.02, tb: 0.12, s: sAbductThumb, shade: 1.08,
    })),
    palmSide('Abductor digiti minimi', 3.2, sp(add(lerp(h[0], h[17], 0.08), mul(out, 0.03 * H)), add(h[17], mul(out, 0.04 * H)), 0.04 * H, {
      c: add(lerp(h[0], h[17], 0.45), mul(out, 0.1 * H)), peak: 0.4, ta: 0.02, tb: 0.15, s: sAbductPinky, shade: 1.08,
    })),
    musclePart(palm ? 'Flexor tendons of the fingers' : 'Extensor tendons of the fingers', 4, (ctx) => {
      const paths = [];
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
        paths.push(bandPath([h[0], ...(bases[chain[0]] ? [bases[chain[0]]] : []), ...chain.map((i) => h[i])], Math.max(4, 0.02 * H)));
      }
      return paths;
    }),
  ];
}

// ---------- Landmarks (debug) ----------

const HAND_LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

function drawPoints(ctx, arms, hands, scale, extra = []) {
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
  extra.forEach(dotAt);
}

// ---------- Entry point ----------

// input: { pose, hands, handSides, face, blend } — any of them may be missing.
//   handSides: 'left' | 'right' per hand, used only for hands not attached to a tracked arm
//   blend: face blendshape scores by name
// opts: { bones, muscles, ligaments, points, muscleAlpha, regions: { arms, torso, legs, face }, selected, hovered } — selected/hovered are part ids from pick()
export function createRenderer() {
  const smooth = new Map(); // key → filter state for one group of points
  const armState = { left: {}, right: {} };
  const legState = { left: {}, right: {} };
  const trunkState = {};
  let painted = []; // parts painted last frame, in paint order: { id, label, name, kind, paths }
  let lastCtx = null;

  // One Euro filter per coordinate: a low-pass whose cutoff rises with speed, so it damps jitter
  // at rest without lagging on fast motion. Values are filtered in thousandths of the canvas diagonal
  // so the tuning does not depend on resolution.
  const alphaFor = (cutoff, dt) => {
    const r = 2 * Math.PI * cutoff * dt;
    return r / (r + 1);
  };
  function euro(st, v, dt, minCutoff, beta) {
    if (st.v === undefined) {
      st.v = v;
      st.d = 0;
      return v;
    }
    st.d += alphaFor(1, dt) * ((v - st.v) / dt - st.d);
    st.v += alphaFor(minCutoff + beta * Math.abs(st.d), dt) * (v - st.v);
    return st.v;
  }
  function smoothed(key, pts, scale, now) {
    let entry = smooth.get(key);
    // Start over after a gap, so a part that reappears elsewhere does not glide in from its old position
    if (!entry || entry.states.length !== pts.length || now - entry.t > 400) {
      entry = { states: pts.map(() => ({ x: {}, y: {}, z: {} })) };
      smooth.set(key, entry);
    }
    const dt = clamp((now - (entry.t ?? now)) / 1000, 1 / 120, 0.2);
    entry.t = now;
    const k = 1000 / scale;
    return pts.map((p, i) => {
      const st = entry.states[i];
      return {
        x: euro(st.x, p.x * k, dt, 1.0, 0.012) / k,
        y: euro(st.y, p.y * k, dt, 1.0, 0.012) / k,
        z: euro(st.z, p.z * k, dt, 0.4, 0.003) / k, // depth is noisier, smooth it harder
      };
    });
  }

  function render(ctx, w, h, input, opts) {
    const { pose, hands: handList, handSides, face, blend } = input;
    ctx.clearRect(0, 0, w, h);
    lastCtx = ctx;
    const scale = Math.hypot(w, h);
    const now = performance.now();
    // MediaPipe's z uses roughly the same scale as x; smaller means closer to the camera
    const px = (l) => ({ x: l.x * w, y: l.y * h, z: (l.z ?? 0) * w });
    const seen = new Set();

    const want = { arms: true, torso: true, legs: true, face: true, ...opts.regions };

    // Arms
    const arms = [];
    if (pose && want.arms) {
      const vis = (i, th) => (pose[i].visibility ?? 1) > th;
      const sw = vis(11, 0.5) && vis(12, 0.5) ? dist(px(pose[11]), px(pose[12])) : 0;
      for (const [side, s, e, wi] of [['left', 11, 13, 15], ['right', 12, 14, 16]]) {
        // Hysteresis: an arm has to be clearly visible to appear, and clearly lost to disappear,
        // so it does not flicker when the model's confidence hovers around the threshold
        const st = armState[side];
        const k = st.shown ? 0.6 : 1.2;
        st.shown = vis(s, 0.5 * k) && vis(e, 0.5 * k) && vis(wi, 0.3 * k);
        if (!st.shown) continue;
        const key = 'arm-' + side;
        seen.add(key);
        const [S, E, W] = smoothed(key, [px(pose[s]), px(pose[e]), px(pose[wi])], scale, now);
        arms.push({ side, S, E, W, shoulderWidth: sw });
      }
    }

    // Match each hand to the nearest wrist
    const raw = (want.arms ? handList ?? [] : []).map((lm) => lm.map(px));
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
      return smoothed(key, hd, scale, now);
    });
    for (const arm of arms) {
      if (arm.handIndex === undefined) continue;
      arm.hand = hands[arm.handIndex];
      // Make the forearm and hand meet at one point (hand z is relative to the wrist, so keep the pose's depth)
      arm.W = { ...arm.hand[0], z: arm.W.z };
    }

    let facePts = null;
    if (face) {
      seen.add('face');
      facePts = smoothed('face', face.map(px), scale, now);
    }

    // Collect body segments, then paint far to near so nearer segments cover farther ones
    const segments = [];
    const posePts = [];

    // Trunk and legs
    let faceZ = Infinity; // with no trunk to compare against, the face goes behind everything
    let clavicle = null;
    if (pose && (want.torso || want.legs)) {
      const vis = (i) => (pose[i].visibility ?? 1) > 0.5;
      const shouldersOk = vis(11) && vis(12);
      const hipsOk = vis(23) && vis(24);
      if (shouldersOk || hipsOk) {
        seen.add('trunk');
        let [SL, SR, HL, HR, earL, earR, nose] = smoothed('trunk', [11, 12, 23, 24, 7, 8, 0].map((i) => px(pose[i])), scale, now);
        if (!hipsOk) {
          // Hips out of frame (typical at a desk): assume a level pelvis sitting below the shoulders. It only
          // drifts slowly after them, so tilting the shoulders or leaning to one side bends the spine
          // instead of swinging the whole trunk like a board.
          const sw = dist(SL, SR);
          const mid = lerp(SL, SR, 0.5);
          const seatX = trunkState.seatX === undefined || Math.abs(trunkState.seatX - mid.x) > 1.2 * sw ? mid.x : trunkState.seatX + (mid.x - trunkState.seatX) * 0.01;
          trunkState.seatX = seatX;
          const outL = { x: Math.sign(SL.x - SR.x) || 1, y: 0 };
          const Pc = { x: seatX, y: mid.y + 1.45 * sw };
          const z = (SL.z + SR.z) / 2;
          HL = { ...add(Pc, mul(outL, 0.26 * sw)), z };
          HR = { ...sub(Pc, mul(outL, 0.26 * sw)), z };
        } else {
          trunkState.seatX = undefined;
        }
        if (want.torso && shouldersOk) {
          const elbow = { left: 13, right: 14 };
          const armOf = (side, S) => {
            const drawn = arms.find((a) => a.side === side);
            if (drawn) return { S: drawn.S, E: drawn.E };
            return vis(elbow[side]) ? { S, E: px(pose[elbow[side]]) } : undefined;
          };
          const tr = trunk({
            SL, SR, HL, HR, nose, hipsReal: hipsOk, st: trunkState,
            earL: vis(7) && vis(8) ? earL : null, earR: vis(7) && vis(8) ? earR : null,
            arms: { left: armOf('left', SL), right: armOf('right', SR) },
          });
          segments.push(tr.segment);
          faceZ = tr.segment.z - 1; // the face sits just in front of the trunk
          if (tr.front) clavicle = tr.clavicle;
          posePts.push(SL, SR, HL, HR);
        }
        if (want.legs && hipsOk) {
          const outL = unit(sub(HL, HR));
          // The pelvis's own "up": square to the hip line, on the side the shoulders are (or screen-up without them)
          let up = perp(outL);
          const toward = shouldersOk ? sub(lerp(SL, SR, 0.5), lerp(HL, HR, 0.5)) : { x: 0, y: -1 };
          if (dot(up, toward) < 0) up = mul(up, -1);
          const pelvis = pelvisFrame(HL, HR, up);
          const front = outL.x * -up.y - outL.y * -up.x > 0;
          for (const [side, H, k, a, heel, toe] of [['left', HL, 25, 27, 29, 31], ['right', HR, 26, 28, 30, 32]]) {
            const st = legState[side];
            const th = st.shown ? 0.3 : 0.6;
            st.shown = (pose[k].visibility ?? 1) > th && (pose[a].visibility ?? 1) > th;
            if (!st.shown) continue;
            seen.add('leg-' + side);
            const [K, A, HEEL, TOE] = smoothed('leg-' + side, [k, a, heel, toe].map((i) => px(pose[i])), scale, now);
            segments.push(...leg({ side, H, K, A, heel: HEEL, toe: TOE, pelvis, front, st }));
            posePts.push(K, A, HEEL, TOE);
          }
        }
      }
    }

    if (facePts) segments.push({ z: faceZ, side: '', parts: faceParts(facePts, blend ?? {}, clavicle) });
    for (const arm of arms) {
      arm.g = armGeom(arm, armState[arm.side]);
      for (const seg of armParts(arm.g)) segments.push({ ...seg, side: arm.side });
    }
    hands.forEach((hd, hi) => {
      const arm = arms.find((a) => a.handIndex === hi);
      const side = arm?.side ?? handSides?.[hi] ?? 'right';
      const rel = hd.reduce((sum, p) => sum + p.z, 0) / hd.length;
      // A hand with no tracked arm has no absolute depth: draw it on top
      segments.push({ z: arm ? arm.W.z + rel - 0.06 * arm.g.U : -Infinity, side, parts: handParts(handGeom(hd, side)) });
    });
    for (const k of smooth.keys()) if (!seen.has(k)) smooth.delete(k);
    segments.sort((a, b) => b.z - a.z);

    const alpha = opts.muscleAlpha ?? 0.85;
    painted = [];
    for (const seg of segments) {
      const parts = seg.parts.filter((p) => (p.ligament ? opts.ligaments : p.muscle ? opts.muscles : opts.bones)).sort((a, b) => a.layer - b.layer);
      for (const part of parts) {
        ctx.globalAlpha = part.muscle ? alpha : 1;
        const out = part.draw(ctx);
        const paths = (Array.isArray(out) ? out : [out]).filter(Boolean);
        if (!paths.length) continue;
        const entry = (name, ps, kind = / tendons?\b/.test(name) ? 'tendon' : part.muscle ? 'muscle' : part.ligament ? 'ligament' : 'bone') => painted.push({
          id: seg.side ? `${seg.side}/${name}` : name,
          label: seg.side ? `${name} · ${seg.side}` : name,
          name,
          kind,
          paths: ps,
        });
        // A muscle's tendons are listed before its belly, so the belly wins where the two overlap
        const tendons = paths.flatMap((path) => path.tendons ?? []);
        if (tendons.length) entry(part.name.replace(/( \(|$)/, ' tendon$1'), tendons);
        entry(part.name, paths);
      }
    }
    ctx.globalAlpha = 1;

    // Hover and selection outlines go on top of everything so they stay visible
    ctx.lineJoin = 'round';
    const outline = (id, color, width) => {
      for (const item of painted) {
        if (item.id !== id) continue;
        for (const path of item.paths) {
          ctx.strokeStyle = 'rgba(0,0,0,0.75)';
          ctx.lineWidth = width + 2.5;
          ctx.stroke(path);
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.stroke(path);
        }
      }
    };
    const lw = Math.max(1.5, scale * 0.0016);
    if (opts.hovered && opts.hovered !== opts.selected) outline(opts.hovered, '#ffffff', lw);
    if (opts.selected) outline(opts.selected, '#ffe94d', lw * 1.7);

    if (opts.points) {
      drawPoints(ctx, arms, hands, scale, posePts);
      if (facePts) drawFacePoints(ctx, facePts, scale);
    }
  }

  // Topmost painted part under the canvas-pixel point (x, y), or null
  function pick(x, y) {
    if (!lastCtx) return null;
    for (let i = painted.length - 1; i >= 0; i--) {
      if (painted[i].paths.some((path) => lastCtx.isPointInPath(path, x, y, 'evenodd'))) {
        return { id: painted[i].id, label: painted[i].label, name: painted[i].name, kind: painted[i].kind };
      }
    }
    return null;
  }

  return { render, pick };
}
