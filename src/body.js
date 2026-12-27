// Trunk, pelvis, legs and feet from the pose landmarks. Only front and back views are modelled:
// which one is drawn depends on whether the subject faces the camera.
// "left"/"right" are the subject's own left and right.

import { P, add, sub, mul, dot, dist, unit, perp, lerp, clamp, drawBone, drawBlob, drawBand, drawPlate, drawLigament, drawMuscle, drawSheet, bonePart, musclePart, ligamentPart } from './draw.js';

const mid = (a, b) => lerp(a, b, 0.5);
const SIDES = ['left', 'right'];

// ---------- Trunk ----------

// t: { SL, SR, HL, HR, earL, earR, hipsReal, arms: { left: {S,E}|undefined, right }, st }
// Returns the trunk segment plus the body frame the legs reuse.
export function trunk(t) {
  const { SL, SR, HL, HR, st } = t;
  const sw = Math.max(dist(SL, SR), 1); // shoulder joint spacing
  const N = mid(SL, SR); // base of the neck
  const Pc = mid(HL, HR); // between the hip joints
  const T = Math.max(dist(N, Pc), 1);
  const down = unit(sub(Pc, N));
  const up = mul(down, -1);
  const outOf = { left: unit(sub(SL, SR)), right: unit(sub(SR, SL)) };
  const pw = Math.max(dist(HL, HR), 0.4 * sw); // hip joint spacing
  const hipOut = { left: unit(sub(HL, HR)), right: unit(sub(HR, HL)) };
  const S = { left: SL, right: SR };
  const H = { left: HL, right: HR };
  // Facing the camera when the subject's left shoulder is on the image's right of the spine
  const front = outOf.left.x * down.y - outOf.left.y * down.x > 0;
  // Point in trunk coordinates: `along` the spine as a fraction of its length, `across` as a fraction of shoulder width
  const tp = (side, along, across) => add(add(N, mul(down, along * T)), mul(outOf[side], across * sw));
  const pelvis = pelvisFrame(HL, HR, up);

  // States
  st.maxT = Math.max((st.maxT ?? 0) * 0.9995, T / sw);
  const flexion = t.hipsReal ? clamp((1 - T / sw / st.maxT) * 4, 0, 1) : 0; // trunk curled forward (seen as shortening)
  const lenL = dist(SL, HL);
  const lenR = dist(SR, HR);
  const bend = t.hipsReal ? clamp(((lenR - lenL) / ((lenL + lenR) / 2)) * 4, -1, 1) : 0; // > 0: bent toward the left
  const bendOf = { left: bend, right: -bend };
  const armDir = (side) => (t.arms[side] ? unit(sub(t.arms[side].E, t.arms[side].S)) : down);
  const insertion = (side) => (t.arms[side] ? lerp(t.arms[side].S, t.arms[side].E, 0.28) : add(S[side], mul(down, 0.2 * T)));
  const skullBase = t.earL && t.earR ? lerp(mid(t.earL, t.earR), N, 0.25) : add(N, mul(up, 0.42 * sw));
  const ear = { left: t.earL, right: t.earR };

  const lw = Math.max(1, sw * 0.008);
  const parts = [];
  const bone = (...a) => parts.push(bonePart(...a));
  const muscle = (...a) => parts.push(musclePart(...a));
  const ligament = (...a) => parts.push(ligamentPart(...a));
  const named = (n, side) => `${n} (${side})`;

  // ----- Bones -----
  const spineEnd = pelvis.sacrumTop;
  const column = (from, to, n, r) => (ctx) => Array.from({ length: n }, (_, i) => drawBlob(ctx, lerp(from, to, (i + 0.5) / n), r));
  const thoracicEnd = lerp(N, spineEnd, 0.68);
  bone('Cervical vertebrae', -3, column(skullBase, N, 7, 0.03 * sw));
  bone('Thoracic vertebrae', -3, column(N, thoracicEnd, 12, 0.036 * sw));
  bone('Lumbar vertebrae', -3, column(thoracicEnd, spineEnd, 5, 0.048 * sw));

  const sternumTop = tp('left', 0.03, 0);
  const sternumBot = tp('left', 0.36, 0);
  const RIB_W = [0.56, 0.7, 0.82, 0.9, 0.96, 1, 1, 0.98, 0.94, 0.88];
  for (const side of SIDES) {
    const o = outOf[side];
    bone(named('Scapula', side), front ? -2 : -1, (ctx) => drawPlate(ctx, [add(S[side], mul(up, 0.04 * T)), tp(side, 0.08, 0.2), tp(side, 0.38, 0.28), tp(side, 0.2, 0.47)], '#e6dcc4', lw * 1.5));
    bone(named('Ribs', side), -1, (ctx) => RIB_W.map((k, i) => {
      // True ribs meet the sternum; the lower ones join the costal arch below it
      const a = i < 7
        ? add(lerp(sternumTop, sternumBot, i / 6.5), mul(o, 0.03 * sw))
        : add(add(sternumBot, mul(o, (i - 6) * 0.07 * sw)), mul(down, (i - 6) * 0.05 * T));
      const b = add(add(lerp(sternumTop, sternumBot, i / 6.5), mul(o, 0.43 * sw * k)), mul(down, (0.07 + i * 0.022) * T));
      const c = add(add(a, mul(o, 0.47 * sw * k)), mul(down, -0.01 * T));
      const pts = Array.from({ length: 9 }, (_, j) => {
        const u = j / 8;
        return P((1 - u) ** 2 * a.x + 2 * (1 - u) * u * c.x + u * u * b.x, (1 - u) ** 2 * a.y + 2 * (1 - u) * u * c.y + u * u * b.y);
      });
      return drawBand(ctx, pts, 0.022 * sw);
    }));
    bone(named('Clavicle', side), 0.5, (ctx) => drawBand(ctx, [tp(side, 0.03, 0.04), tp(side, 0.0, 0.25), add(S[side], mul(up, 0.05 * T))], 0.03 * sw));
    bone(named('Hip bone', side), 0, (ctx) => drawPlate(ctx, pelvis.hipBone(side), undefined, lw * 1.5));
  }
  bone('Sternum', 0, (ctx) => drawBand(ctx, [sternumTop, sternumBot], 0.06 * sw));
  bone('Sacrum', -0.5, (ctx) => drawPlate(ctx, [add(spineEnd, mul(hipOut.left, 0.2 * pw)), add(spineEnd, mul(hipOut.right, 0.2 * pw)), add(Pc, mul(up, 0.05 * pw))], '#e6dcc4', lw * 1.5));

  // ----- Ligaments -----
  ligament(front ? 'Anterior longitudinal ligament' : 'Supraspinous ligament', -2.5, (ctx) => drawLigament(ctx, [skullBase, N, thoracicEnd, spineEnd], 0.014 * sw));
  for (const side of SIDES) {
    ligament(named('Acromioclavicular ligament', side), 0.6, (ctx) => drawLigament(ctx, [add(S[side], mul(up, 0.05 * T)), add(add(S[side], mul(up, 0.03 * T)), mul(outOf[side], 0.05 * sw))], 0.014 * sw));
    ligament(named('Glenohumeral ligaments', side), 0.6, (ctx) => drawLigament(ctx, [add(S[side], mul(outOf[side], -0.05 * sw)), add(S[side], mul(armDir(side), 0.05 * sw))], 0.02 * sw));
    ligament(named('Sacroiliac ligaments', side), 0.2, (ctx) => drawLigament(ctx, [add(spineEnd, mul(hipOut[side], 0.12 * pw)), add(add(spineEnd, mul(hipOut[side], 0.3 * pw)), mul(down, 0.08 * pw))], 0.03 * pw));
    if (front) ligament(named('Inguinal ligament', side), 3.5, (ctx) => drawLigament(ctx, [pelvis.asis(side), pelvis.pubis(side)], 0.022 * pw));
  }

  // ----- Muscles -----
  for (const side of SIDES) {
    const ud = armDir(side);
    const raised = clamp(-ud.y, -1, 1); // arm above horizontal → 1
    const across = -dot(ud, outOf[side]); // arm brought across the chest → +, spread wide → −
    const ins = insertion(side);
    if (front) {
      muscle(named('Pectoralis major', side), 2, (ctx) => drawSheet(ctx, [tp(side, 0.04, 0.05), tp(side, 0.03, 0.3), ins, tp(side, 0.3, 0.38), tp(side, 0.34, 0.05)], {
        s: clamp(across * 1.3, -1, 1), lineWidth: lw,
        fibers: [0.06, 0.15, 0.24, 0.32].map((a) => [tp(side, a, 0.05), ins]),
      }));
      muscle(named('Serratus anterior', side), 1, (ctx) => [0, 1, 2].map((k) => drawMuscle(ctx, tp(side, 0.3 + 0.07 * k, 0.33), tp(side, 0.26 + 0.07 * k, 0.45), 0.02 * sw, {
        ta: 0.02, tb: 0.02, s: clamp(raised * 1.2, -1, 1), shade: 0.9,
      })));
      muscle(named('External oblique', side), 1, (ctx) => drawSheet(ctx, [tp(side, 0.42, 0.4), tp(side, 0.4, 0.15), tp(side, 0.95, 0.14), pelvis.asis(side), tp(side, 0.62, 0.42)], {
        s: bendOf[side], shade: 0.92, lineWidth: lw,
        fibers: [0.45, 0.58, 0.7].map((a) => [tp(side, a, 0.41), tp(side, a + 0.2, 0.15)]),
      }));
      if (ear[side]) {
        // Turning the head toward one side shortens the opposite sternocleidomastoid
        const yaw = t.nose ? clamp(dot(sub(t.nose, mid(t.earL, t.earR)), outOf.left) / (dist(t.earL, t.earR) || 1) * 3, -1, 1) : 0;
        muscle(named('Sternocleidomastoid', side), 2, (ctx) => drawMuscle(ctx, tp(side, 0.03, 0.05), lerp(ear[side], N, 0.12), 0.032 * sw, {
          ta: 0.06, tb: 0.06, s: side === 'left' ? -yaw : yaw,
        }));
      }
      muscle(named('Trapezius (upper fibres)', side), 1, (ctx) => drawMuscle(ctx, skullBase, add(S[side], mul(up, 0.06 * T)), 0.05 * sw, {
        c: add(mid(skullBase, S[side]), mul(up, 0.02 * T)), peak: 0.6, ta: 0.02, tb: 0.05, s: clamp(raised, -1, 1), shade: 0.9,
      }));
    } else {
      muscle(named('Erector spinae', side), 0.5, (ctx) => drawMuscle(ctx, add(spineEnd, mul(outOf[side], 0.06 * sw)), tp(side, 0.04, 0.05), 0.045 * sw, {
        ta: 0.03, tb: 0.05, s: -flexion, shade: 0.88,
      }));
      muscle(named('Infraspinatus', side), 1.5, (ctx) => drawMuscle(ctx, tp(side, 0.24, 0.22), add(S[side], mul(down, 0.03 * T)), 0.05 * sw, {
        ta: 0.02, tb: 0.1, s: clamp(-across, -1, 1), shade: 0.92,
      }));
      muscle(named('Latissimus dorsi', side), 2, (ctx) => drawSheet(ctx, [ins, tp(side, 0.32, 0.02), add(spineEnd, mul(outOf[side], 0.02 * sw)), pelvis.crestMed(side), tp(side, 0.72, 0.4), tp(side, 0.36, 0.43)], {
        s: clamp(Math.min(0, ud.y) * 1.2 + across * 0.5, -1, 1), lineWidth: lw,
        fibers: [0.4, 0.6, 0.8].map((a) => [lerp(tp(side, 0.32, 0.02), spineEnd, a), ins]),
      }));
    }
  }
  if (front) {
    // Segmented by tendinous intersections; the lowest segment runs down to the pubis
    muscle('Rectus abdominis', 2, (ctx) => SIDES.flatMap((side) => [[0.38, 0.5], [0.51, 0.63], [0.64, 0.76], [0.77, 1.06]].map(([a, b]) =>
      drawSheet(ctx, [tp(side, a, 0.012), tp(side, a, 0.14), tp(side, b, 0.13), tp(side, b, 0.012)], {
        s: flexion, lineWidth: lw, fibers: [[tp(side, a, 0.075), tp(side, b, 0.07)]],
      }))));
  } else {
    const acL = add(SL, mul(up, 0.05 * T));
    const acR = add(SR, mul(up, 0.05 * T));
    const t12 = tp('left', 0.62, 0);
    const raised = (clamp(-armDir('left').y, -1, 1) + clamp(-armDir('right').y, -1, 1)) / 2;
    muscle('Trapezius', 3, (ctx) => drawSheet(ctx, [skullBase, acL, t12, acR], {
      s: raised, shade: 1.05, lineWidth: lw,
      fibers: [0.1, 0.3, 0.5, 0.75].flatMap((a) => [[lerp(skullBase, t12, a), acL], [lerp(skullBase, t12, a), acR]]),
    }));
  }

  // Slightly behind the arms on a depth tie, so an arm hanging at the side stays visible
  const z = (SL.z + SR.z + HL.z + HR.z) / 4 + 0.08 * sw;
  // Where the platysma (drawn with the face) attaches along each collarbone: [medial, lateral]
  const clavicle = Object.fromEntries(SIDES.map((side) => [side, [tp(side, 0.04, 0.07), tp(side, 0.03, 0.3)]]));
  return { segment: { z, side: '', parts }, front, sw, clavicle };
}

// Landmarks of the pelvis derived from the two hip joints. `up` points toward the head.
export function pelvisFrame(HL, HR, up) {
  const pw = Math.max(dist(HL, HR), 1);
  const Pc = mid(HL, HR);
  const H = { left: HL, right: HR };
  const out = { left: unit(sub(HL, HR)), right: unit(sub(HR, HL)) };
  const at = (side, across, along) => add(add(Pc, mul(out[side], across * pw)), mul(up, along * pw));
  return {
    pw, Pc, up, out,
    sacrumTop: add(Pc, mul(up, 0.8 * pw)),
    asis: (side) => at(side, 0.72, 0.62), // front tip of the iliac crest
    crestLat: (side) => at(side, 0.8, 0.8),
    crestMed: (side) => at(side, 0.22, 0.85),
    pubis: (side) => at(side, 0.04, -0.25),
    ischium: (side) => at(side, 0.4, -0.38),
    trochanter: (side) => add(H[side], mul(out[side], 0.22 * pw)),
    hipBone: (side) => [at(side, 0.8, 0.8), at(side, 0.22, 0.85), at(side, 0.2, 0.35), at(side, 0.04, -0.25), at(side, 0.4, -0.38), add(H[side], mul(out[side], 0.14 * pw))],
  };
}

// ---------- Leg ----------

// l: { side, H, K, A, heel, toe, pelvis, front, st }
export function leg(l) {
  const { side, H, K, A, heel, toe, pelvis, front, st } = l;
  const { pw, up } = pelvis;
  const out = pelvis.out[side];
  const target = Math.max(dist(H, K), dist(K, A) * 1.05, pw * 1.8);
  st.U = st.U ? st.U + (target - st.U) * 0.15 : target;
  const U = st.U;
  const td = unit(sub(K, H));
  const sd = unit(sub(A, K));
  // Lateral side of the thigh / shank: the perpendicular pointing away from the midline
  const latOf = (d) => {
    const n = perp(d);
    return dot(n, out) >= 0 ? n : mul(n, -1);
  };
  const tl = latOf(td);
  const sl = latOf(sd);
  const tm = mul(tl, -1);
  const sm = mul(sl, -1);
  const named = (n) => n;

  // States
  const kflex = clamp(Math.acos(clamp(dot(td, sd), -1, 1)) / (Math.PI * 0.75), 0, 1);
  const hflex = clamp(1 - dot(td, mul(up, -1)), 0, 1); // thigh lifted away from the trunk's downward axis
  const abd = dot(td, out); // thigh swung out to the side
  const sQuad = clamp(0.6 - 1.6 * kflex, -1, 1);
  const sHam = clamp(1.6 * kflex - 0.6 - hflex * 0.8, -1, 1);
  const fd = unit(sub(toe, heel));
  const footLen = dist(heel, toe);
  // Pointing the toes shortens the calf; needs the foot seen roughly side-on to be measurable
  const plantar = footLen > 0.12 * U ? clamp(dot(sd, fd) * 1.5, -1, 1) : 0;

  const thigh = [];
  const shank = [];
  const foot = [];
  const B = (arr, ...a) => arr.push(bonePart(...a));
  const M = (arr, ...a) => arr.push(musclePart(...a));
  const L = (arr, ...a) => arr.push(ligamentPart(...a));
  const sp = (a, b, hw, o) => (ctx) => drawMuscle(ctx, a, b, hw, o);

  // ----- Thigh -----
  B(thigh, 'Femur', 0, (ctx) => drawBone(ctx, H, K, 0.07 * U, 1.9, 2.0));
  L(thigh, 'Iliofemoral ligament', 0.3, (ctx) => drawLigament(ctx, [add(H, mul(up, 0.22 * pw)), add(H, mul(tl, 0.05 * U)), add(H, mul(td, 0.07 * U))], 0.022 * U));
  M(thigh, 'Adductors', -1, sp(pelvis.pubis(side), add(lerp(H, K, 0.75), mul(tm, 0.03 * U)), 0.06 * U, {
    c: add(lerp(pelvis.pubis(side), K, 0.45), mul(tm, 0.05 * U)), ta: 0.03, tb: 0.1, s: clamp(-abd * 2.5, -1, 1), shade: 0.88,
  }));
  M(thigh, 'Gluteus medius', front ? -0.5 : 1, sp(pelvis.crestLat(side), pelvis.trochanter(side), 0.07 * pw * 2, {
    peak: 0.4, ta: 0.02, tb: 0.1, s: clamp(abd * 2.5, -1, 1), shade: 0.95,
  }));
  if (front) {
    M(thigh, 'Vastus lateralis', 1, sp(add(lerp(H, K, 0.15), mul(tl, 0.05 * U)), add(K, mul(tl, 0.03 * U)), 0.05 * U, {
      c: add(lerp(H, K, 0.5), mul(tl, 0.13 * U)), ta: 0.03, tb: 0.1, s: sQuad, shade: 0.92,
    }));
    M(thigh, 'Vastus medialis', 1, sp(add(lerp(H, K, 0.35), mul(tm, 0.03 * U)), add(K, mul(tm, 0.03 * U)), 0.045 * U, {
      c: add(lerp(H, K, 0.72), mul(tm, 0.11 * U)), peak: 0.68, ta: 0.03, tb: 0.06, s: sQuad, shade: 0.92,
    }));
    M(thigh, 'Rectus femoris', 2, sp(add(H, mul(up, 0.2 * pw)), K, 0.05 * U, {
      peak: 0.45, ta: 0.05, tb: 0.16, s: clamp(sQuad * 0.7 + hflex * 0.8, -1, 1),
    }));
    M(thigh, 'Tensor fasciae latae', 2, sp(pelvis.asis(side), add(lerp(H, K, 0.3), mul(tl, 0.09 * U)), 0.03 * U, {
      ta: 0.02, tb: 0.3, s: clamp(abd * 2 + hflex * 0.6, -1, 1), shade: 1.08,
    }));
    M(thigh, 'Sartorius', 3, sp(pelvis.asis(side), add(add(K, mul(tm, 0.05 * U)), mul(td, 0.06 * U)), 0.018 * U, {
      c: add(lerp(H, K, 0.55), mul(tm, 0.04 * U)), ta: 0.02, tb: 0.05, s: clamp(hflex * 1.2 + kflex * 0.5 - 0.3, -1, 1), shade: 1.1,
    }));
  } else {
    const sGlute = clamp(0.2 - 1.5 * hflex, -1, 1); // stretched as the hip flexes
    M(thigh, 'Gluteus maximus', 2, (ctx) => drawSheet(ctx, [pelvis.crestMed(side), pelvis.crestLat(side), add(lerp(H, K, 0.3), mul(tl, 0.1 * U)), add(pelvis.pubis(side), mul(up, 0.05 * pw)), add(pelvis.Pc, mul(up, 0.3 * pw))], {
      s: sGlute, lineWidth: Math.max(1, U * 0.006),
      fibers: [0.2, 0.5, 0.8].map((a) => [lerp(pelvis.crestMed(side), add(pelvis.Pc, mul(up, 0.3 * pw)), a), add(lerp(H, K, 0.1 + a * 0.2), mul(tl, 0.1 * U))]),
    }));
    M(thigh, 'Biceps femoris', 1, sp(pelvis.ischium(side), add(K, mul(tl, 0.05 * U)), 0.045 * U, {
      c: add(lerp(H, K, 0.5), mul(tl, 0.08 * U)), ta: 0.05, tb: 0.15, s: sHam,
    }));
    M(thigh, 'Semitendinosus & semimembranosus', 1, sp(pelvis.ischium(side), add(K, mul(tm, 0.05 * U)), 0.045 * U, {
      c: add(lerp(H, K, 0.5), mul(tm, 0.07 * U)), ta: 0.05, tb: 0.18, s: sHam, shade: 0.92,
    }));
  }

  // ----- Knee and shank -----
  const tibK = add(K, mul(sm, 0.015 * U));
  const tibA = add(A, mul(sm, 0.012 * U));
  B(shank, 'Fibula', 0, (ctx) => drawBone(ctx, add(add(K, mul(sl, 0.05 * U)), mul(sd, 0.04 * U)), add(A, mul(sl, 0.04 * U)), 0.024 * U, 1.5, 1.6));
  B(shank, 'Tibia', 0, (ctx) => drawBone(ctx, tibK, tibA, 0.052 * U, 2.0, 1.5));
  B(shank, 'Patella', front ? 0.6 : -0.6, (ctx) => drawBlob(ctx, add(K, mul(td, -0.015 * U)), 0.036 * U));
  // The cruciates cross inside the joint; the collaterals run down either side
  L(shank, 'Anterior cruciate ligament', 0.2, (ctx) => drawLigament(ctx, [add(add(K, mul(td, -0.03 * U)), mul(tl, 0.018 * U)), add(add(K, mul(sd, 0.03 * U)), mul(tm, 0.012 * U))], 0.012 * U));
  L(shank, 'Posterior cruciate ligament', 0.2, (ctx) => drawLigament(ctx, [add(add(K, mul(td, -0.03 * U)), mul(tm, 0.018 * U)), add(add(K, mul(sd, 0.03 * U)), mul(tl, 0.012 * U))], 0.012 * U));
  L(shank, 'Medial collateral ligament', 0.7, (ctx) => drawLigament(ctx, [add(add(K, mul(td, -0.045 * U)), mul(tm, 0.055 * U)), add(add(K, mul(sd, 0.07 * U)), mul(sm, 0.045 * U))], 0.014 * U));
  L(shank, 'Lateral collateral ligament', 0.7, (ctx) => drawLigament(ctx, [add(add(K, mul(td, -0.045 * U)), mul(tl, 0.055 * U)), add(add(K, mul(sd, 0.05 * U)), mul(sl, 0.055 * U))], 0.011 * U));
  if (front) L(shank, 'Patellar ligament', 0.8, (ctx) => drawLigament(ctx, [add(K, mul(td, 0.015 * U)), add(K, mul(sd, 0.075 * U))], 0.02 * U));

  const calf = (head, n, hw, shade) => sp(add(add(K, mul(n, 0.03 * U)), mul(td, -0.03 * U)), A, hw, {
    c: add(lerp(K, A, 0.25), mul(n, 0.1 * U)), peak: 0.33, ta: 0.02, tb: 0.42, s: clamp(plantar + kflex * 0.3, -1, 1), shade,
  });
  M(shank, 'Soleus', front ? -2 : 1, sp(lerp(K, A, 0.18), A, 0.06 * U, { peak: 0.5, ta: 0.02, tb: 0.22, s: plantar, shade: 0.88 }));
  M(shank, 'Gastrocnemius (medial head)', front ? -1 : 2, calf('medial', sm, 0.048 * U, 1));
  M(shank, 'Gastrocnemius (lateral head)', front ? -1 : 2, calf('lateral', sl, 0.042 * U, 0.94));
  M(shank, 'Fibularis longus', 1, sp(add(add(K, mul(sl, 0.06 * U)), mul(sd, 0.05 * U)), add(A, mul(sl, 0.045 * U)), 0.022 * U, {
    c: add(lerp(K, A, 0.4), mul(sl, 0.085 * U)), peak: 0.35, ta: 0.02, tb: 0.38, s: clamp(plantar * 0.7, -1, 1), shade: 1.08,
  }));
  if (front) {
    M(shank, 'Tibialis anterior', 2, sp(add(add(K, mul(sl, 0.035 * U)), mul(sd, 0.07 * U)), add(A, mul(sm, 0.01 * U)), 0.034 * U, {
      c: add(lerp(K, A, 0.35), mul(sl, 0.05 * U)), peak: 0.3, ta: 0.02, tb: 0.42, s: -plantar,
    }));
    M(shank, 'Extensor digitorum longus', 1.5, sp(add(add(K, mul(sl, 0.05 * U)), mul(sd, 0.1 * U)), add(A, mul(sl, 0.01 * U)), 0.022 * U, {
      c: add(lerp(K, A, 0.4), mul(sl, 0.065 * U)), peak: 0.35, ta: 0.02, tb: 0.4, s: -plantar, shade: 0.92,
    }));
  }

  // ----- Foot -----
  const fl = Math.max(footLen, 0.1 * U);
  const fw = Math.max(fl, 0.25 * U) * 0.2; // half-width of the forefoot
  let fn = perp(fd);
  if (dot(fn, out) < 0) fn = mul(fn, -1); // toward the little toe
  const along = (u, k = 0) => add(lerp(heel, toe, u), mul(fn, k * fw));
  B(foot, 'Calcaneus', 0, (ctx) => drawBone(ctx, heel, along(0.3), 0.5 * fw, 1.5, 1.2));
  B(foot, 'Talus', 0, (ctx) => drawBlob(ctx, lerp(A, along(0.32), 0.55), 0.3 * fw));
  B(foot, 'Tarsal bones', 0, (ctx) => [-0.9, -0.3, 0.3, 0.9].map((k) => drawBlob(ctx, along(0.44, k * 0.55), 0.2 * fw)));
  B(foot, 'Metatarsals', 0, (ctx) => [-2, -1, 0, 1, 2].map((k) => drawBone(ctx, along(0.5, k * 0.28), along(0.8 - Math.abs(k + 2) * 0.012, k * 0.42), (k === -2 ? 0.26 : 0.18) * fw, 1.3, 1.4)));
  B(foot, 'Phalanges of the toes', 0, (ctx) => [-2, -1, 0, 1, 2].map((k) => drawBone(ctx, along(0.82 - Math.abs(k + 2) * 0.012, k * 0.43), along(1 - (k + 2) * 0.03, k * 0.47), (k === -2 ? 0.22 : 0.14) * fw, 1.3, 1.1)));
  L(foot, 'Deltoid ligament', 0.5, (ctx) => drawLigament(ctx, [add(A, mul(sm, 0.03 * U)), along(0.36, -0.7)], 0.3 * fw));
  L(foot, 'Lateral ankle ligaments', 0.5, (ctx) => drawLigament(ctx, [add(A, mul(sl, 0.04 * U)), along(0.3, 0.7)], 0.22 * fw));
  // Top of the foot (k < 0 is the big-toe side)
  M(foot, 'Dorsal interossei of the foot', 0.5, (ctx) => [-2, -1, 0, 1].map((k) => drawMuscle(ctx, along(0.52, (k + 0.5) * 0.28), along(0.78, (k + 0.5) * 0.42), 0.09 * fw, { ta: 0.02, tb: 0.1, shade: 0.88 })));
  M(foot, 'Extensor digitorum brevis', 1, sp(along(0.36, 0.5), along(0.72, 0.3), 0.3 * fw, { ta: 0.02, tb: 0.3, s: -plantar * 0.6, shade: 0.95 }));
  M(foot, 'Extensor hallucis brevis', 1, sp(along(0.36, 0.2), along(0.75, -0.75), 0.18 * fw, { ta: 0.02, tb: 0.3, s: -plantar * 0.6, shade: 1.06 }));
  // Sole of the foot: under the bones, deepest layer listed first, with the plantar aponeurosis covering them all
  M(foot, 'Plantar interossei', -0.5, (ctx) => [-1, 0, 1].map((k) => drawMuscle(ctx, along(0.54, (k + 0.5) * 0.28), along(0.76, (k + 0.5) * 0.42), 0.07 * fw, { ta: 0.02, tb: 0.1, shade: 0.8 })));
  M(foot, 'Adductor hallucis', -1, sp(along(0.5, 0.25), along(0.8, -0.8), 0.2 * fw, { ta: 0.02, tb: 0.1, shade: 0.85 }));
  M(foot, 'Flexor hallucis brevis', -1, sp(along(0.46, -0.45), along(0.8, -0.86), 0.2 * fw, { ta: 0.02, tb: 0.1, s: plantar * 0.5, shade: 0.9 }));
  M(foot, 'Flexor digiti minimi brevis of the foot', -1, sp(along(0.5, 0.75), along(0.78, 0.9), 0.14 * fw, { ta: 0.02, tb: 0.1, s: plantar * 0.5, shade: 0.9 }));
  M(foot, 'Quadratus plantae', -1.5, sp(along(0.14, 0.15), along(0.5, 0), 0.3 * fw, { ta: 0.02, tb: 0.1, s: plantar * 0.5, shade: 0.85 }));
  M(foot, 'Lumbricals of the foot', -2, (ctx) => [-1, 0, 1, 2].map((k) => drawMuscle(ctx, along(0.5, k * 0.2), along(0.8, k * 0.42 - 0.12), 0.07 * fw, { ta: 0.02, tb: 0.12, shade: 1.1 })));
  M(foot, 'Flexor digitorum brevis', -3, sp(along(0.1), along(0.74), 0.42 * fw, { peak: 0.45, ta: 0.02, tb: 0.2, s: plantar * 0.5 }));
  M(foot, 'Abductor hallucis', -3, sp(along(0.08, -0.6), along(0.8, -1.0), 0.26 * fw, { c: along(0.4, -1.25), peak: 0.4, ta: 0.02, tb: 0.2, shade: 1.06 }));
  M(foot, 'Abductor digiti minimi of the foot', -3, sp(along(0.08, 0.6), along(0.78, 1.0), 0.22 * fw, { c: along(0.4, 1.2), peak: 0.4, ta: 0.02, tb: 0.2, shade: 1.06 }));
  L(foot, 'Plantar aponeurosis', -4, (ctx) => drawLigament(ctx, [heel, along(0.5), along(0.8)], 0.5 * fw));

  const zOf = (a, b) => (a.z + b.z) / 2;
  return [
    { z: zOf(H, K), side, parts: thigh.map((p) => ({ ...p, name: named(p.name) })) },
    { z: zOf(K, A) - 0.02 * U, side, parts: shank },
    { z: zOf(heel, toe) - 0.04 * U, side, parts: foot },
  ];
}
