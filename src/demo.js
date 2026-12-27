// Demo for when there is no camera: generates animated synthetic landmarks in MediaPipe's output format.

const W = 1280;
const H = 960;
export const DEMO_SIZE = { width: W, height: H };

const rot = (v, a) => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });
const at = (p, v, s) => ({ x: p.x + v.x * s, y: p.y + v.y * s });

// Synthesizes a 21-point hand. d: finger direction, p: -1..1 (palm flip), curl: 0..1 (fist)
function synthHand(wrist, d, size, p, curl) {
  const n = { x: -d.y, y: d.x };
  const pt = (along, side) => ({ x: wrist.x + (d.x * along + n.x * side * p) * size, y: wrist.y + (d.y * along + n.y * side * p) * size });
  // curl 0 is an open hand, 1 a tight fist: the fingers fold back on themselves so the tips end up in the
  // palm, and the thumb wraps across the front of them
  const mixc = (a, b) => a + (b - a) * curl;
  const lm = [wrist, pt(0.25, -0.3), pt(mixc(0.5, 0.52), mixc(-0.62, -0.55)), pt(mixc(0.74, 0.82), mixc(-0.84, -0.38)), pt(mixc(0.94, 0.9), mixc(-0.98, -0.05))];
  const side = [-0.38, -0.12, 0.12, 0.36];
  const mcp = [0.95, 1.0, 0.95, 0.86];
  const fl = [0.95, 1.05, 0.98, 0.8];
  for (let f = 0; f < 4; f++) {
    let along = mcp[f];
    lm.push(pt(along, side[f]));
    [0.42, 0.26, 0.2].forEach((seg, j) => {
      along += seg * fl[f] * mixc(1, [0.3, -0.75, -0.6][j]);
      lm.push(pt(along, side[f] * (1 + 0.08 * (j + 1))));
    });
  }
  return lm;
}

// Synthesizes the face landmarks face.js reads (a sparse 478-entry array) plus matching blendshape scores.
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const RIGHT_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const LEFT_EYE = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];
const LIPS_OUTER = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
const LIPS_INNER = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];

function synthFace(t, shift, drop = 0) {
  const wave = (speed, phase) => Math.max(0, Math.sin(t * speed + phase));
  const smile = wave(1.1, 0);
  const jaw = wave(0.8, 2) * 0.8;
  const browUp = wave(0.9, 4);
  const blink = Math.sin(t * 2.3) > 0.93 ? 1 : 0;

  const C = { x: 640, y: 270 };
  const HEAD = { x: 640 + shift, y: 95 + drop, k: 0.58 }; // where the head goes on the figure, and its scale
  const a = 78;
  const b = 100;
  const lm = Array.from({ length: 478 }, () => ({ x: 0, y: 0 }));
  const set = (i, x, y) => (lm[i] = { x: (HEAD.x + (x - C.x) * HEAD.k) / W, y: (HEAD.y + (y - C.y) * HEAD.k) / H });

  OVAL.forEach((id, k) => {
    const th = (2 * Math.PI * k) / OVAL.length;
    const cy = -Math.cos(th);
    const narrow = cy > 0 ? 1 - 0.22 * cy * cy : 1; // taper toward the chin
    set(id, C.x + a * Math.sin(th) * narrow, C.y + b * cy + (cy > 0 ? jaw * 16 * cy * cy : 0));
  });
  for (const [ids, cx] of [[RIGHT_EYE, C.x - 34], [LEFT_EYE, C.x + 34]]) {
    ids.forEach((id, j) => {
      const th = (2 * Math.PI * j) / ids.length;
      set(id, cx - 17 * Math.cos(th), C.y - 22 + 7 * (1 - 0.85 * blink) * Math.sin(th));
    });
  }
  // Brows, outer end first
  [[70, 63, 105, 66, 107], [300, 293, 334, 296, 336]].forEach((ids, k) => {
    const dir = k ? -1 : 1;
    const outer = C.x + (k ? 60 : -60);
    ids.forEach((id, j) => set(id, outer + dir * j * 11, C.y - 42 - 5 * Math.sin((j / 4) * Math.PI) - browUp * 8));
  });
  const M = { x: C.x, y: C.y + 52 };
  for (const [ids, rx, up, lo] of [[LIPS_OUTER, 30 + smile * 7, 8, 10 + jaw * 18], [LIPS_INNER, 24 + smile * 6, 2, 3 + jaw * 16]]) {
    ids.forEach((id, j) => {
      const th = (2 * Math.PI * j) / ids.length;
      const sn = Math.sin(th);
      set(id, M.x - rx * Math.cos(th), M.y + (sn > 0 ? lo : up) * sn - smile * 7 * Math.abs(Math.cos(th)));
    });
  }
  set(1, C.x, C.y + 20);
  set(4, C.x, C.y + 20);
  set(2, C.x, C.y + 30); // base of the nose
  set(6, C.x, C.y - 14);
  set(197, C.x, C.y - 4);
  set(50, C.x - 48, C.y + 14); // cheeks
  set(280, C.x + 48, C.y + 14);
  set(168, C.x, C.y - 26);
  set(9, C.x, C.y - 44 - browUp * 4);
  set(98, C.x - 12, C.y + 27);
  set(327, C.x + 12, C.y + 27);

  const blend = {
    mouthSmileLeft: smile, mouthSmileRight: smile, jawOpen: jaw,
    browInnerUp: browUp, browOuterUpLeft: browUp, browOuterUpRight: browUp,
    eyeBlinkLeft: blink, eyeBlinkRight: blink,
  };
  return { face: lm, blend };
}

// The demo figure does the side-to-side sway from the "Never Gonna Give You Up" video: weight shifting from
// foot to foot with a knee bounce, the free heel lifting, and both bent arms swinging together across the
// body against the hips. Every fourth bar it throws a point out to the side.
export function demoFrame(t) {
  const pose = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  const hands = [];
  // z is in image widths, negative toward the camera
  const set = (i, p, z = 0) => (pose[i] = { x: p.x / W, y: p.y / H, z, visibility: 1 });

  const BEAT = 0.53; // about 113 beats per minute
  const b = t / BEAT;
  const sway = Math.sin(Math.PI * b); // +1: weight on the figure's left foot (image right)
  const bounce = (1 - Math.cos(2 * Math.PI * b)) / 2; // dips once per beat
  const bar = Math.floor(b / 4) % 4;
  const inBar = (b % 4) / 4;
  const pointing = bar === 3 ? Math.sin(Math.PI * inBar) ** 0.5 : 0; // 0 → 1 → 0 over the fourth bar

  // A step-touch: the whole body travels to one side over a beat, then the free foot closes in to tap.
  // The hips lead, the chest follows a little later and the head later still, so the body ripples
  // instead of sliding as one block.
  const late = (d) => Math.sin(Math.PI * (b - d));
  const travel = 46;
  const hipX = 640 + travel * sway + 16 * sway;
  const hipY = 470 + 14 * bounce;
  const chestX = 640 + travel * late(0.18) - 8 * sway; // shoulders trail and counter the hips
  const shoulderY = 195 + 12 * bounce;
  const tilt = 14 * late(0.1);

  // Legs: the weighted leg is nearly straight, the free one bends its knee inward and lifts the heel
  const leg = (side) => {
    const [hip, knee, ankle, heel, toe] = side === 'left' ? [23, 25, 27, 29, 31] : [24, 26, 28, 30, 32];
    const dir = side === 'left' ? 1 : -1;
    const free = Math.max(0, -dir * sway); // 1 when the weight is on the other foot
    // The standing foot stays under the body; the free one is drawn in beside it and comes off the floor
    const footX = 640 + travel * sway + dir * (58 - 30 * free);
    const H = { x: hipX + dir * 50, y: hipY - dir * 7 * sway };
    const A = { x: footX - dir * 4 * free, y: 860 - 34 * free };
    const K = { x: (H.x + A.x) / 2 + dir * 6 - dir * 30 * free, y: (H.y + A.y) / 2 + 6 - 8 * free };
    set(hip, H);
    set(knee, K, -0.05 * free - 0.02 * bounce);
    set(ankle, A, 0.02 * free);
    // Seen from the front the foot points at the camera: the heel sits just under the ankle and the toes
    // land lower and a little outward
    set(heel, { x: A.x - dir * 3, y: A.y + 22 }, 0.03 * free);
    set(toe, { x: footX + dir * 20, y: 940 - 14 * free }, -0.06);
  };
  leg('left');
  leg('right');

  // Arms: elbows bent, both forearms swinging the same way across the body
  const arm = (side) => {
    const [s, e, w] = side === 'left' ? [11, 13, 15] : [12, 14, 16];
    const dir = side === 'left' ? 1 : -1;
    const S = { x: chestX + dir * 95, y: shoulderY - dir * tilt };
    const point = side === 'right' ? pointing : 0; // the figure's right arm does the point
    // Dancing: elbows stay by the ribs and the forearms point at the camera, so they look short. The two
    // fists stay a body's width apart, travel side to side together against the hips, and pump up and
    // down in turn.
    const upper = dir * 0.2 - 0.14 * sway; // from straight down, positive toward the figure's left (image right)
    const E0 = at(S, rot({ x: 0, y: 1 }, -upper), 150);
    const W0 = { x: E0.x - dir * 30 - 46 * sway, y: E0.y - 42 - dir * 20 * sway - 8 * bounce };
    // Pointing: the whole arm straightens out to the side, a little above horizontal
    const out = rot({ x: 0, y: 1 }, 1.68);
    const E1 = at(S, out, 150);
    const W1 = at(E1, out, 138);
    const mix = (a, c) => ({ x: a.x + (c.x - a.x) * point, y: a.y + (c.y - a.y) * point });
    const E = mix(E0, E1);
    const Wr = mix(W0, W1);
    const len = Math.hypot(Wr.x - E.x, Wr.y - E.y) || 1;
    const fd = { x: (Wr.x - E.x) / len, y: (Wr.y - E.y) / len };
    set(s, S);
    set(e, E, -0.03 * (1 - point));
    set(w, Wr, -0.2 * (1 - point));
    // Fists while dancing; the hand opens for the point
    hands.push(synthHand(Wr, fd, 40 + 6 * point, dir * 0.85, 1 - point).map((p) => ({ x: p.x / W, y: p.y / H })));
  };
  arm('left');
  arm('right');

  // Head: follows the chest and nods with the bounce
  const headX = 640 + travel * late(0.3) - 6 * sway;
  const headY = 10 * bounce;
  set(0, { x: headX, y: 107 + headY }, -0.05);
  set(7, { x: headX + 45, y: 95 + headY - 5 * sway });
  set(8, { x: headX - 45, y: 95 + headY + 5 * sway });
  // Zoom out: shrink the whole figure about a point a little below the middle of the frame, leaving room
  // around it for the sideways travel and the pointing arm
  const ZOOM = 0.78;
  const shrink = (p) => ({ ...p, x: 0.5 + (p.x - 0.5) * ZOOM, y: 0.54 + (p.y - 0.54) * ZOOM, ...(p.z === undefined ? {} : { z: p.z * ZOOM }) });
  const { face, blend } = synthFace(t, headX - 640, headY);
  return { pose: pose.map(shrink), hands: hands.map((h) => h.map(shrink)), face: face.map(shrink), blend };
}
