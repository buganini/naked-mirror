// Facial skeleton and muscles of expression from MediaPipe Face Landmarker output:
// 478 landmarks (already in canvas pixels) plus blendshape scores, which drive each muscle's state.
// "Right"/"left" are the subject's own right and left.

import { P, add, sub, mul, dot, dist, unit, perp, lerp, clamp, centroid, polyPath, drawMuscle, drawSheet, bonePart, musclePart, BONE_FILL, BONE_EDGE } from './draw.js';

// Landmark loops (closed, in drawing order)
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const RIGHT_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const LEFT_EYE = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];
const LIPS_OUTER = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
const LIPS_INNER = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];
const MANDIBLE = [361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132];

// Per-side landmark indices. brow and top run from the outer end toward the midline.
// Left comes first: it measures the neck stretch that both sides' platysma use.
const SIDES = [
  { tag: 'Left', label: 'left', eye: LEFT_EYE, brow: [300, 293, 334, 296, 336], top: [284, 332, 297, 338], temple: [356, 389, 251, 284],
    edge: 454, eyeOuter: 263, eyeInner: 362, eyeLow: 374, corner: 291, lip: 269, nostril: 327, jawAngle: 288, jawFront: 397 },
  { tag: 'Right', label: 'right', eye: RIGHT_EYE, brow: [70, 63, 105, 66, 107], top: [54, 103, 67, 109], temple: [127, 162, 21, 54],
    edge: 234, eyeOuter: 33, eyeInner: 133, eyeLow: 145, corner: 61, lip: 39, nostril: 98, jawAngle: 58, jawFront: 172 }
];

const DARK = '#2b241c';

function fillPoly(ctx, pts, fill, stroke, lineWidth = 1.5) {
  const path = polyPath(pts);
  ctx.fillStyle = fill;
  ctx.fill(path);
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke(path);
  }
  return path;
}

const scaled = (pts, k, c = centroid(pts)) => pts.map((p) => add(c, mul(sub(p, c), k)));

// Resting jaw-to-collarbone distance (in face widths), learned slowly so neck movement shows as stretch
let neckRest = null;

// clavicle (optional): { left: [medial, lateral], right: [...] } points on the collarbones, from the trunk
export function faceParts(lm, blend, clavicle) {
  const b = (name) => blend[name] ?? 0;
  const loop = (ids) => ids.map((i) => lm[i]);
  const F = Math.max(dist(lm[234], lm[454]), 1); // face width
  const down = unit(sub(lm[152], lm[10]));
  const lw = Math.max(1, F * 0.006);
  const parts = [];

  // ----- Bones -----
  // The skull is built from a few anchors (nasion, eyes, nose base, tooth line, jaw) rather than from the
  // outline of the face, which follows the flesh: the vault rises above the hairline, the cheeks are hollow
  // under the zygomatic arches, and the jaw is narrower than the face.
  let across = perp(down);
  if (dot(across, sub(lm[454], lm[234])) < 0) across = mul(across, -1); // toward the subject's left
  const up = mul(down, -1);
  const at = (o, x, y) => add(add(o, mul(across, x * F)), mul(down, y * F));
  const nasion = lm[168];
  const dome = lerp(lm[10], nasion, 0.5); // centre of the vault's ellipse
  const domeR = dist(dome, lm[10]) + 0.2 * F;
  const arc = (k, a0, a1, n = 14) => Array.from({ length: n + 1 }, (_, m) => {
    const a = ((a0 + ((a1 - a0) * m) / n) * Math.PI) / 180;
    return add(add(dome, mul(across, Math.cos(a) * 0.55 * F * k)), mul(up, Math.sin(a) * domeR * k));
  });
  const eyeC = { left: centroid(loop(LEFT_EYE)), right: centroid(loop(RIGHT_EYE)) };
  const sgn = { left: 1, right: -1 };
  const toothLine = lerp(lm[13], lm[14], 0.5);
  const upperJaw = (s) => at(lm[13], s * 0.25, 0.0);
  const archOf = (side) => at(eyeC[side], sgn[side] * 0.3, 0.13); // zygomatic arch, where it meets the temporal bone

  parts.push(bonePart('Cranium', 0, (ctx) => fillPoly(ctx, [
    ...arc(1, -8, 188),
    archOf('right'), at(eyeC.right, -0.2, 0.26), upperJaw(-1), at(lm[13], 0, 0.02), upperJaw(1), at(eyeC.left, 0.2, 0.26), archOf('left'),
  ], '#e6dcc4', BONE_EDGE, lw * 1.5)));
  parts.push(bonePart('Parietal bones', 0.03, (ctx) => fillPoly(ctx, [...arc(1, 35, 145, 10), ...arc(0.9, 145, 35, 10)], '#e9dfc8', BONE_EDGE, lw)));
  parts.push(bonePart('Frontal bone', 0.05, (ctx) => fillPoly(ctx, [
    ...arc(0.9, 8, 172),
    // Supraorbital margins, dipping to the nasion between them
    at(eyeC.right, -0.2, -0.02), at(eyeC.right, -0.12, -0.13), at(eyeC.right, 0.04, -0.13), at(eyeC.right, 0.13, -0.06),
    at(nasion, 0, 0.01),
    at(eyeC.left, -0.13, -0.06), at(eyeC.left, -0.04, -0.13), at(eyeC.left, 0.12, -0.13), at(eyeC.left, 0.2, -0.02),
  ], BONE_FILL, BONE_EDGE, lw)));
  parts.push(bonePart('Maxilla', 0.06, (ctx) => fillPoly(ctx, [
    at(nasion, -0.04, 0.03), at(eyeC.right, 0.12, 0.08), at(eyeC.right, -0.08, 0.14), at(eyeC.right, -0.14, 0.24), upperJaw(-1),
    at(lm[13], -0.12, 0.03), at(lm[13], 0, 0.04), at(lm[13], 0.12, 0.03),
    upperJaw(1), at(eyeC.left, 0.14, 0.24), at(eyeC.left, 0.08, 0.14), at(eyeC.left, -0.12, 0.08), at(nasion, 0.04, 0.03),
  ], '#ece2cb', BONE_EDGE, lw)));
  parts.push(bonePart('Nasal bones', 0.15, (ctx) => {
    const low = lerp(nasion, lm[2], 0.42);
    return fillPoly(ctx, [at(nasion, 0.025, 0), at(nasion, -0.025, 0), at(low, -0.045, 0), at(low, 0.045, 0)], BONE_FILL, BONE_EDGE, lw);
  }));
  for (const sd of SIDES) {
    const s = sgn[sd.label];
    const e = eyeC[sd.label];
    parts.push(bonePart(`Temporal bone (${sd.label})`, 0.05, (ctx) => fillPoly(ctx, [
      at(e, s * 0.3, -0.12), at(e, s * 0.36, -0.2), at(e, s * 0.41, -0.08), at(e, s * 0.4, 0.08), at(e, s * 0.36, 0.2), archOf(sd.label), at(e, s * 0.27, 0.05),
    ], '#e0d5ba', BONE_EDGE, lw)));
    // Cheekbone: from the outer rim of the orbit down to the maxilla, with the arch running back to the temporal bone
    parts.push(bonePart(`Zygomatic bone (${sd.label})`, 0.12, (ctx) => fillPoly(ctx, [
      at(e, s * 0.17, -0.03), at(e, s * 0.22, 0.03), at(e, s * 0.31, 0.09), at(e, s * 0.31, 0.15), at(e, s * 0.22, 0.17), at(e, s * 0.15, 0.25), at(e, s * 0.09, 0.15), at(e, s * 0.13, 0.1),
    ], BONE_FILL, BONE_EDGE, lw)));
  }
  // Mandible: ramus up to the joint in front of the ear, angle, body and chin; narrower than the fleshy jawline
  const jawC = lerp(lm[13], lm[152], 0.4);
  const inward = (p, k) => lerp(jawC, p, k);
  parts.push(bonePart('Mandible', 0.1, (ctx) => {
    const half = (sd) => {
      const s = sgn[sd.label];
      const angle = inward(lm[sd.jawAngle], 0.9);
      const condyle = at(eyeC[sd.label], s * 0.33, 0.2);
      return {
        outer: [condyle, lerp(condyle, angle, 0.5), angle, inward(lm[sd.jawFront], 0.92), lerp(inward(lm[sd.jawFront], 0.92), lm[152], 0.6)],
        // Inner edge: the lower tooth line, then up the front of the ramus to the coronoid process
        inner: [at(lm[14], s * 0.1, 0.02), at(lm[14], s * 0.22, -0.01), at(eyeC[sd.label], s * 0.22, 0.24), at(eyeC[sd.label], s * 0.27, 0.2)],
      };
    };
    const [l, r] = SIDES.map(half);
    return fillPoly(ctx, [...l.outer, lm[152], ...r.outer.reverse(), ...r.inner.reverse(), at(lm[14], 0, 0.025), ...l.inner], '#e0d5ba', BONE_EDGE, lw * 1.5);
  }));
  for (const sd of SIDES) {
    const s = sgn[sd.label];
    // Rounded-square socket, larger than the eye and drooping toward the outside
    parts.push(bonePart(`Orbit (${sd.label})`, 0.2, (ctx) => fillPoly(ctx, Array.from({ length: 20 }, (_, m) => {
      const a = (m / 20) * Math.PI * 2;
      const sq = (v) => Math.sign(v) * Math.abs(v) ** 0.7;
      const x = sq(Math.cos(a)) * 0.135;
      const y = sq(Math.sin(a)) * 0.115;
      return at(eyeC[sd.label], s * (x * 0.98 - y * 0.17) + s * 0.01, y * 0.98 + x * 0.17 - 0.005);
    }), DARK, BONE_EDGE, lw)));
  }
  // Pear-shaped opening with the nasal spine notching its floor
  parts.push(bonePart('Nasal aperture', 0.2, (ctx) => {
    const top = lerp(nasion, lm[2], 0.42);
    const h = dist(top, lm[2]) / F;
    return fillPoly(ctx, [[0, 0], [0.04, 0.3], [0.085, 0.72], [0.065, 0.97], [0.02, 0.9], [0, 0.8], [-0.02, 0.9], [-0.065, 0.97], [-0.085, 0.72], [-0.04, 0.3]]
      .map(([x, y]) => at(top, x, y * h)), DARK, BONE_EDGE, lw);
  }));
  parts.push(bonePart('Teeth', 0.3, (ctx) => {
    const A = lm[78];
    const B = lm[308];
    const th = dist(A, B) * 0.78 / 8; // tooth width
    const paths = [];
    for (const [via, dir] of [[lm[13], -1], [lm[14], 1]]) {
      const c = sub(mul(via, 2), lerp(A, B, 0.5)); // control point so the curve passes through `via`
      for (let i = 0; i < 8; i++) {
        const t = 0.11 + 0.78 * (i + 0.5) / 8;
        const u = 1 - t;
        const p = P(u * u * A.x + 2 * u * t * c.x + t * t * B.x, u * u * A.y + 2 * u * t * c.y + t * t * B.y);
        const tan = unit(P(2 * u * (c.x - A.x) + 2 * t * (B.x - c.x), 2 * u * (c.y - A.y) + 2 * t * (B.y - c.y)));
        const hx = mul(tan, th * 0.46);
        const hy = mul(down, dir * F * 0.045);
        paths.push(fillPoly(ctx, [sub(p, hx), add(p, hx), add(add(p, hx), hy), add(sub(p, hx), hy)], '#fbf7ea', BONE_EDGE, lw * 0.7));
      }
    }
    return paths;
  }));

  // ----- Muscles -----
  const jawOpen = b('jawOpen');
  const smileAvg = (b('mouthSmileLeft') + b('mouthSmileRight')) / 2;
  let neckStretch = 0;

  for (const sd of SIDES) {
    const T = sd.tag;
    const name = (n) => `${n} (${sd.label})`;
    // Zygomatic bone: where the cheek muscles originate
    const zyg = add(lerp(lm[sd.edge], lm[sd.eyeOuter], 0.4), mul(down, 0.07 * F));
    const archBack = add(lerp(lm[sd.edge], lm[sd.eyeOuter], 0.1), mul(down, 0.06 * F));
    const infraorbital = add(lm[sd.eyeLow], mul(down, 0.09 * F));
    const corner = lm[sd.corner];

    // Jaw closers: stretched when the mouth opens
    const temple = loop(sd.temple);
    parts.push(musclePart(name('Temporalis'), 1, (ctx) => drawSheet(ctx, [...temple, lm[sd.brow[0]], zyg, archBack], {
      s: -jawOpen * 0.9, shade: 0.92, lineWidth: lw,
      fibers: [...temple, lm[sd.brow[0]]].map((p) => [lerp(archBack, zyg, 0.5), p]),
    })));
    const jawA = lm[sd.jawAngle];
    const jawB = lerp(lm[sd.jawFront], lm[152], 0.2);
    parts.push(musclePart(name('Masseter'), 1, (ctx) => drawSheet(ctx, [archBack, zyg, jawB, jawA], {
      s: -jawOpen, lineWidth: lw,
      fibers: [0.2, 0.5, 0.8].map((t) => [lerp(archBack, zyg, t), lerp(jawA, jawB, t)]),
    })));

    // Neck sheet from the jaw down over the collarbone. Tenses when the mouth corners or lower lip are pulled
    // down or the jaw drops, and is stretched when the chin lifts away from the chest.
    const chinSide = lerp(lm[sd.jawFront], lm[152], 0.75);
    const neck = (p, k) => add(add(p, mul(down, 0.38 * F)), mul(sub(p, lm[152]), k));
    const [lowMedial, lowLateral] = clavicle ? clavicle[sd.label] : [neck(chinSide, 0.1), neck(jawA, 0.12)];
    let sNeck = b(`mouthStretch${T}`) * 1.2 + b(`mouthFrown${T}`) * 0.9 + b(`mouthLowerDown${T}`) * 0.8 + jawOpen * 0.6;
    if (clavicle && sd.label === 'left') {
      const len = dist(lm[152], lerp(clavicle.left[0], clavicle.right[0], 0.5)) / F;
      neckRest = neckRest === null ? len : neckRest + (len - neckRest) * 0.01;
      neckStretch = clamp((len / neckRest - 1) * 5, -1, 1);
    }
    if (clavicle) sNeck -= neckStretch;
    parts.push(musclePart(name('Platysma'), 0.5, (ctx) => drawSheet(ctx, [jawA, lm[sd.jawFront], chinSide, lowMedial, lowLateral], {
      s: clamp(sNeck, -1, 1), shade: 0.85, lineWidth: lw,
      fibers: [0, 0.33, 0.66, 1].map((t) => [lerp(jawA, chinSide, t), lerp(lowLateral, lowMedial, t)]),
    })));
    // Deep cheek muscle: presses the cheek against the teeth, stretched when the cheeks puff out
    parts.push(musclePart(name('Buccinator'), 1.5, (ctx) => drawMuscle(ctx, lerp(jawA, zyg, 0.55), corner, 0.03 * F, {
      ta: 0.02, tb: 0.06, s: clamp(b(`mouthPress${T}`) + b(`mouthDimple${T}`) - b('cheekPuff') * 1.2, -1, 1), shade: 0.82,
    })));
    parts.push(musclePart(name('Levator anguli oris'), 1.8, (ctx) => drawMuscle(ctx, add(lerp(infraorbital, lm[sd.nostril], 0.5), mul(down, 0.03 * F)), corner, 0.016 * F, {
      ta: 0.03, tb: 0.1, s: clamp(b(`mouthSmile${T}`) * 0.9 - b(`mouthFrown${T}`) * 0.8, -1, 1), shade: 0.85,
    })));
    parts.push(musclePart(name('Levator labii superioris alaeque nasi'), 3, (ctx) => drawMuscle(ctx, lerp(lm[168], lm[sd.eyeInner], 0.6), lerp(lm[sd.nostril], lm[sd.lip], 0.45), 0.012 * F, {
      ta: 0.04, tb: 0.1, s: clamp(b(`noseSneer${T}`) * 1.6 + b(`mouthUpperUp${T}`) * 0.4, -1, 1), shade: 1.1,
    })));
    parts.push(musclePart(name('Depressor supercilii'), 3, (ctx) => drawMuscle(ctx, lm[sd.brow[4]], lerp(lm[168], lm[sd.eyeInner], 0.45), 0.011 * F, {
      ta: 0.05, tb: 0.05, s: clamp(b(`browDown${T}`) * 1.4 - b('browInnerUp'), -1, 1), shade: 1.1,
    })));

    // Forehead: raises the eyebrow
    const brow = loop(sd.brow);
    const top = [...loop(sd.top), lm[10]];
    const sBrow = Math.max(b('browInnerUp'), b(`browOuterUp${T}`)) - b(`browDown${T}`);
    parts.push(musclePart(name('Frontalis'), 1, (ctx) => drawSheet(ctx, [...brow, ...[...top].reverse()], {
      s: clamp(sBrow * 1.3, -1, 1), lineWidth: lw,
      fibers: brow.map((p, i) => [p, top[i]]),
    })));
    parts.push(musclePart(name('Corrugator supercilii'), 3, (ctx) => drawMuscle(ctx, lerp(lm[168], lm[9], 0.8), lm[sd.brow[2]], 0.02 * F, {
      ta: 0.05, tb: 0.08, s: clamp(b(`browDown${T}`) * 1.4 - b('browInnerUp'), -1, 1), shade: 0.9,
    })));

    // Mouth: elevators, then the muscles pulling the corner sideways and down
    parts.push(musclePart(name('Levator labii superioris'), 2, (ctx) => drawMuscle(ctx, infraorbital, lm[sd.lip], 0.022 * F, {
      ta: 0.03, tb: 0.1, s: clamp(b(`mouthUpperUp${T}`) * 1.3 + b(`noseSneer${T}`) * 0.7, -1, 1), shade: 0.92,
    })));
    parts.push(musclePart(name('Nasalis'), 3, (ctx) => drawMuscle(ctx, lm[sd.nostril], lerp(lm[6], lm[4], 0.35), 0.018 * F, {
      ta: 0.03, tb: 0.1, s: clamp(b(`noseSneer${T}`) * 1.5, -1, 1), shade: 1.05,
    })));
    parts.push(musclePart(name('Risorius'), 2, (ctx) => drawMuscle(ctx, lerp(jawA, lm[sd.edge], 0.45), corner, 0.016 * F, {
      ta: 0.05, tb: 0.1, s: clamp(b(`mouthStretch${T}`) * 1.4 + b(`mouthDimple${T}`) - b('mouthPucker') * 0.8, -1, 1), shade: 1.05,
    })));
    parts.push(musclePart(name('Zygomaticus minor'), 3, (ctx) => drawMuscle(ctx, lerp(zyg, infraorbital, 0.5), lerp(corner, lm[sd.lip], 0.6), 0.017 * F, {
      ta: 0.04, tb: 0.1, s: clamp(b(`mouthSmile${T}`) * 0.8 + b(`mouthUpperUp${T}`) * 0.8, -1, 1),
    })));
    parts.push(musclePart(name('Zygomaticus major'), 3, (ctx) => drawMuscle(ctx, zyg, corner, 0.027 * F, {
      ta: 0.04, tb: 0.1, s: clamp(b(`mouthSmile${T}`) * 1.3 - b(`mouthFrown${T}`) * 0.8 - b('mouthPucker') * 0.6, -1, 1), shade: 1.08,
    })));
    parts.push(musclePart(name('Depressor anguli oris'), 2, (ctx) => drawMuscle(ctx, corner, lerp(lm[sd.jawFront], lm[152], 0.55), 0.028 * F, {
      peak: 0.65, ta: 0.05, tb: 0.05, s: clamp(b(`mouthFrown${T}`) * 1.5 - b(`mouthSmile${T}`) * 0.8, -1, 1), shade: 0.95,
    })));
    parts.push(musclePart(name('Depressor labii inferioris'), 2, (ctx) => drawMuscle(ctx, lerp(lm[17], corner, 0.45), lerp(lm[152], lm[sd.jawFront], 0.3), 0.022 * F, {
      ta: 0.05, tb: 0.05, s: clamp(b(`mouthLowerDown${T}`) * 1.5, -1, 1), shade: 0.88,
    })));

    // Eye sphincter: closes the eyelids
    const eye = loop(sd.eye);
    const sEye = Math.max(b(`eyeBlink${T}`), b(`eyeSquint${T}`), b(`cheekSquint${T}`)) - b(`eyeWide${T}`);
    parts.push(musclePart(name('Orbicularis oculi'), 4, (ctx) => drawSheet(ctx, scaled(eye, 2.25), {
      hole: scaled(eye, 1.08), s: clamp(sEye * 1.2, -1, 1), shade: 1.05, lineWidth: lw,
      fibers: [1.45, 1.85].map((k) => scaled(eye, k)), closedFibers: true,
    })));
  }

  // Midline muscles
  const side = perp(down);
  parts.push(musclePart('Procerus', 3, (ctx) => drawMuscle(ctx, lerp(lm[168], lm[6], 0.5), lerp(lm[9], lm[10], 0.25), 0.022 * F, {
    ta: 0.03, tb: 0.05, s: clamp((b('browDownLeft') + b('browDownRight')) * 0.7 - b('browInnerUp'), -1, 1),
  })));
  parts.push(musclePart('Depressor septi nasi', 3, (ctx) => drawMuscle(ctx, lerp(lm[4], lm[0], 0.3), lerp(lm[4], lm[0], 0.9), 0.012 * F, {
    ta: 0.03, tb: 0.05, s: clamp((b('noseSneerLeft') + b('noseSneerRight')) * 0.6 + b('mouthFunnel') * 0.5, -1, 1), shade: 1.1,
  })));
  parts.push(musclePart('Mentalis', 2, (ctx) => [-1, 1].map((k) =>
    drawMuscle(ctx, add(lerp(lm[17], lm[152], 0.15), mul(side, k * 0.035 * F)), add(lerp(lm[17], lm[152], 0.85), mul(side, k * 0.02 * F)), 0.02 * F, {
      ta: 0.03, tb: 0.05, s: clamp(b('mouthShrugLower') * 1.5 - jawOpen * 0.6, -1, 1), shade: 0.95,
    }))));
  // Mouth sphincter: puckers the lips, stretched by opening the jaw or smiling
  const lips = loop(LIPS_OUTER);
  const sLips = Math.max(b('mouthPucker'), b('mouthFunnel'), (b('mouthPressLeft') + b('mouthPressRight')) / 2) - jawOpen * 0.7 - smileAvg * 0.5;
  parts.push(musclePart('Orbicularis oris', 4, (ctx) => drawSheet(ctx, scaled(lips, 1.4), {
    hole: loop(LIPS_INNER), s: clamp(sLips * 1.2, -1, 1), lineWidth: lw,
    fibers: [1.0, 1.2].map((k) => scaled(lips, k)), closedFibers: true,
  })));

  return parts;
}

export function drawFacePoints(ctx, lm, scale) {
  ctx.fillStyle = '#3df2c0';
  const r = Math.max(1, scale * 0.0012);
  for (const p of lm) {
    if (!p.x && !p.y) continue; // the demo only fills in the landmarks it needs
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}
