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
  const lm = [wrist, pt(0.25, -0.3), pt(0.5, -0.62), pt(0.74, -0.84), pt(0.94, -0.98)];
  const side = [-0.38, -0.12, 0.12, 0.36];
  const mcp = [0.95, 1.0, 0.95, 0.86];
  const fl = [0.95, 1.05, 0.98, 0.8];
  for (let f = 0; f < 4; f++) {
    let along = mcp[f];
    lm.push(pt(along, side[f]));
    [0.42, 0.26, 0.2].forEach((seg, j) => {
      along += seg * fl[f] * (1 - 0.75 * curl * ((j + 1) / 3));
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

function synthFace(t, shift) {
  const wave = (speed, phase) => Math.max(0, Math.sin(t * speed + phase));
  const smile = wave(1.1, 0);
  const jaw = wave(0.8, 2) * 0.8;
  const browUp = wave(0.9, 4);
  const blink = Math.sin(t * 2.3) > 0.93 ? 1 : 0;

  const C = { x: 640, y: 270 };
  const HEAD = { x: 640 + shift, y: 95, k: 0.58 }; // where the head goes on the figure, and its scale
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

export function demoFrame(t) {
  const pose = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  const set = (i, p) => (pose[i] = { x: p.x / W, y: p.y / H, visibility: 1 });
  const hands = [];
  const U = 150;

  const arm = (side, S, upperAngle, elbowAngle, pron, curl) => {
    const [s, e, w] = side === 'left' ? [11, 13, 15] : [12, 14, 16];
    const ud = rot({ x: 0, y: 1 }, upperAngle);
    const E = at(S, ud, U);
    const fd = rot(ud, elbowAngle);
    const Wr = at(E, fd, U * 0.92);
    set(s, S);
    set(e, E);
    set(w, Wr);
    hands.push(synthHand(Wr, fd, 48, pron, curl).map((p) => ({ x: p.x / W, y: p.y / H })));
  };

  // The upper body sways over the hips, so the spine has to bend
  const sway = Math.sin(t * 0.7);
  const k = (Math.sin(t * 1.6) + 1) / 2;
  // The person's left arm is on the right of the unmirrored frame: repeated elbow flexion
  arm('left', { x: 735 + 40 * sway, y: 195 - 22 * sway }, -0.35, -(0.2 + 2.2 * k), 1, k * 0.9);
  // Right arm: raised, flipping the palm
  arm('right', { x: 545 + 40 * sway, y: 195 + 22 * sway }, 0.9 + 0.15 * Math.sin(t * 0.9), 1.5 + 0.3 * Math.sin(t * 1.3), Math.cos(t * 1.1), 0);

  // Head landmarks the trunk uses, hips, and legs: the left leg stands, the right one lifts its knee
  set(0, { x: 640 + 60 * sway, y: 107 });
  set(7, { x: 685 + 60 * sway, y: 95 - 8 * sway });
  set(8, { x: 595 + 60 * sway, y: 95 + 8 * sway });
  set(23, { x: 690, y: 470 });
  set(24, { x: 590, y: 470 });
  const standing = (hip, knee, ankle, heel, toe, x, dir) => {
    set(knee, { x: x + dir * 4, y: 670 });
    set(ankle, { x: x + dir * 6, y: 860 });
    set(heel, { x: x + dir * 4, y: 884 });
    set(toe, { x: x + dir * 34, y: 918 });
  };
  standing(23, 25, 27, 29, 31, 690, 1);
  const lift = (Math.sin(t * 1.2) + 1) / 2;
  const hipR = { x: 590, y: 470 };
  const thighDir = rot({ x: 0, y: 1 }, 0.1 + lift * 0.9);
  const kneeR = at(hipR, thighDir, 200);
  const shankDir = rot(thighDir, -lift * 1.5);
  const ankleR = at(kneeR, shankDir, 190);
  const footDir = rot(shankDir, 1.2);
  set(26, kneeR);
  set(28, ankleR);
  set(30, at(ankleR, shankDir, 22));
  set(32, at(at(ankleR, shankDir, 22), footDir, 55));
  return { pose, hands, ...synthFace(t, 60 * sway) };
}
