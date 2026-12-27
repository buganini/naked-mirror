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
  // The skull is anchored to individual landmarks on each side rather than mirrored about a midline, so it
  // turns with the head: the far side foreshortens exactly as the face mesh does. It is not the outline of
  // the face — the vault rises above the hairline, the cheeks hollow under the cheekbones, and the jaw is
  // narrower than the flesh over it.
  const up = mul(down, -1);
  const Fh = Math.max(dist(lm[10], lm[152]), 1); // face height; unlike the width it does not shrink as the head turns
  const CHEEK = { left: 280, right: 50 };
  const UPPER_LID = { left: 386, right: 159 };
  const dome = lerp(lm[10], lm[168], 0.5); // centre of the vault
  const domeUp = mul(sub(lm[10], dome), 1.5);
  const domeOut = { left: mul(sub(lm[389], dome), 1.08), right: mul(sub(lm[162], dome), 1.08) };
  // Vault outline from the left temple (0°) over the top to the right temple (180°)
  const arc = (k, a0, a1, n = 16) => Array.from({ length: n + 1 }, (_, m) => {
    const a = ((a0 + ((a1 - a0) * m) / n) * Math.PI) / 180;
    const c = Math.cos(a);
    return add(add(dome, mul(c > 0 ? domeOut.left : domeOut.right, Math.abs(c) * k)), mul(domeUp, Math.sin(a) * k));
  });
  // Eye socket: centred on the eye, as wide as the eye opening allows and nearly as tall
  const orbit = {};
  for (const sd of SIDES) {
    const c = add(lerp(lm[sd.eyeOuter], lm[sd.eyeInner], 0.5), mul(up, 0.01 * Fh));
    orbit[sd.label] = { c, ex: mul(sub(lm[sd.eyeOuter], lm[sd.eyeInner]), 0.5), ey: mul(up, 0.075 * Fh) };
  }
  const orb = (side, x, y) => add(add(orbit[side].c, mul(orbit[side].ex, x)), mul(orbit[side].ey, y)); // x > 0 is outward, y > 0 is up
  const archEnd = (sd) => add(lerp(lm[sd.edge], orb(sd.label, 1.3, 0), 0.12), mul(down, 0.03 * Fh)); // zygomatic arch meeting the temporal bone
  const upperJaw = (sd) => lerp(lm[sd.corner], lm[CHEEK[sd.label]], 0.3);
  const [LEFT, RIGHT] = SIDES;

  parts.push(bonePart('Cranium', 0, (ctx) => fillPoly(ctx, [
    ...arc(1, -6, 186),
    lm[234], archEnd(RIGHT), lerp(archEnd(RIGHT), upperJaw(RIGHT), 0.55), upperJaw(RIGHT),
    add(lm[13], mul(down, 0.01 * Fh)),
    upperJaw(LEFT), lerp(archEnd(LEFT), upperJaw(LEFT), 0.55), archEnd(LEFT), lm[454],
  ], '#e6dcc4', BONE_EDGE, lw * 1.5)));
  parts.push(bonePart('Parietal bones', 0.03, (ctx) => fillPoly(ctx, [...arc(1, 35, 145, 10), ...arc(0.9, 145, 35, 10)], '#e9dfc8', BONE_EDGE, lw)));
  parts.push(bonePart('Frontal bone', 0.05, (ctx) => fillPoly(ctx, [
    ...arc(0.9, 6, 174),
    // Supraorbital margins, dipping to the nasion between them
    orb('right', 1.5, 0.1), orb('right', 0.8, 1.2), orb('right', -0.7, 1.2), orb('right', -1.25, 0.6),
    lm[168],
    orb('left', -1.25, 0.6), orb('left', -0.7, 1.2), orb('left', 0.8, 1.2), orb('left', 1.5, 0.1),
  ], BONE_FILL, BONE_EDGE, lw)));
  parts.push(bonePart('Maxilla', 0.06, (ctx) => fillPoly(ctx, [
    lerp(lm[168], lm[133], 0.3), orb('right', -1.2, -0.5), orb('right', 0.3, -1.15), lerp(orb('right', 0.9, -1.2), lm[50], 0.7), upperJaw(RIGHT),
    add(lerp(lm[13], lm[61], 0.5), mul(down, 0.012 * Fh)), add(lm[13], mul(down, 0.02 * Fh)), add(lerp(lm[13], lm[291], 0.5), mul(down, 0.012 * Fh)),
    upperJaw(LEFT), lerp(orb('left', 0.9, -1.2), lm[280], 0.7), orb('left', 0.3, -1.15), orb('left', -1.2, -0.5), lerp(lm[168], lm[362], 0.3),
  ], '#ece2cb', BONE_EDGE, lw)));
  parts.push(bonePart('Nasal bones', 0.15, (ctx) => {
    const half = mul(sub(lm[362], lm[133]), 0.14);
    return fillPoly(ctx, [add(lm[168], mul(half, 0.6)), sub(lm[168], mul(half, 0.6)), sub(lm[197], half), add(lm[197], half)], BONE_FILL, BONE_EDGE, lw);
  }));
  for (const sd of SIDES) {
    const side = sd.label;
    parts.push(bonePart(`Temporal bone (${side})`, 0.05, (ctx) => fillPoly(ctx, [
      lm[sd.temple[1]], lm[sd.temple[0]], lm[sd.edge], lerp(lm[sd.edge], lm[sd.jawAngle], 0.25), archEnd(sd), lerp(lm[sd.edge], orb(side, 1.5, 0.1), 0.5), lerp(lm[sd.temple[1]], orb(side, 1.5, 0.1), 0.45),
    ], '#e0d5ba', BONE_EDGE, lw)));
    // Cheekbone: from the outer rim of the orbit down to the maxilla, with the arch running back to the temporal bone
    parts.push(bonePart(`Zygomatic bone (${side})`, 0.12, (ctx) => fillPoly(ctx, [
      orb(side, 1.5, 0.1), lerp(orb(side, 1.5, -0.3), archEnd(sd), 0.5), add(archEnd(sd), mul(up, 0.015 * Fh)), add(archEnd(sd), mul(down, 0.02 * Fh)),
      lerp(archEnd(sd), lm[CHEEK[side]], 0.55), lerp(orb(side, 0.9, -1.2), lm[CHEEK[side]], 0.75), orb(side, 0.3, -1.15), orb(side, 1.0, -0.85),
    ], BONE_FILL, BONE_EDGE, lw)));
  }
  // Mandible: ramus up to the joint in front of the ear, angle, body and chin, with the lower tooth line as its upper edge
  const jawC = lerp(lm[14], lm[152], 0.5);
  parts.push(bonePart('Mandible', 0.1, (ctx) => {
    const inward = (p) => lerp(jawC, p, 0.9);
    const condyle = (sd) => lerp(lm[sd.edge], lm[sd.jawAngle], 0.3);
    // Front edge of the ramus, from the coronoid process down to the back teeth
    const ramus = (sd) => [lerp(condyle(sd), lm[CHEEK[sd.label]], 0.3), lerp(inward(lm[sd.jawAngle]), lm[sd.corner], 0.5), add(lerp(lm[sd.corner], lm[14], 0.4), mul(down, 0.012 * Fh))];
    return fillPoly(ctx, [
      condyle(LEFT), ...loop(MANDIBLE).map(inward), condyle(RIGHT),
      ...ramus(RIGHT), add(lm[14], mul(down, 0.02 * Fh)), ...ramus(LEFT).reverse(),
    ], '#e0d5ba', BONE_EDGE, lw * 1.5);
  }));
  for (const sd of SIDES) {
    // Rounded-square socket, a little wider than the eye
    parts.push(bonePart(`Orbit (${sd.label})`, 0.2, (ctx) => fillPoly(ctx, Array.from({ length: 20 }, (_, m) => {
      const a = (m / 20) * Math.PI * 2;
      const sq = (v) => Math.sign(v) * Math.abs(v) ** 0.7;
      return orb(sd.label, sq(Math.cos(a)) * 1.25, sq(Math.sin(a)) - 0.12 * sq(Math.cos(a)));
    }), DARK, BONE_EDGE, lw)));
  }
  // Pear-shaped opening: narrow under the nasal bones, widest at the nostrils, with the nasal spine notching its floor
  parts.push(bonePart('Nasal aperture', 0.2, (ctx) => {
    const top = lm[197];
    const floor = lm[2];
    const wing = (i) => lerp(lerp(top, floor, 0.75), lm[i], 0.8);
    return fillPoly(ctx, [
      top, lerp(top, wing(327), 0.55), wing(327), lerp(wing(327), floor, 0.6), lerp(floor, top, 0.14), lerp(wing(98), floor, 0.6), wing(98), lerp(top, wing(98), 0.55),
    ], DARK, BONE_EDGE, lw);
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
