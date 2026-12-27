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

// The demo figure moonwalks on the spot. The move is worked out in 3D — X forward, Y down, Z toward the
// figure's left — and projected at an angle, so the camera sees a three-quarter front view.
export function demoFrame(t) {
  const pose = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  const hands = [];
  const VIEW = 0.84; // radians between the direction of travel and the image plane's horizontal
  const [cv, sv] = [Math.cos(VIEW), Math.sin(VIEW)];
  const ORIGIN = { x: 640, y: 470 }; // where the midpoint of the hips lands
  const project = (p) => ({ x: ORIGIN.x + p.x * cv + p.z * sv, y: ORIGIN.y + p.y, z: p.z * cv - p.x * sv });
  const set = (i, p3) => {
    const p = project(p3);
    pose[i] = { x: p.x / W, y: p.y / H, z: p.z / W, visibility: 1 };
    return p;
  };

  // Two beats per cycle. On each beat one foot lies flat and slides back while the other stands on its
  // toes with the knee bent; then they swap.
  const BEAT = 0.85;
  const beat = t / BEAT;
  const u = beat - Math.floor(beat);
  const leftSlides = Math.floor(beat) % 2 === 0;
  const ease = u * u * (3 - 2 * u);
  const REACH = 78;
  const GROUND = 384; // ankle height below the hip with the foot flat
  const THIGH = 200;
  const SHANK = 190;

  const leg = (side, slides) => {
    const [hip, knee, ankle, heel, toe] = side === 'left' ? [23, 25, 27, 29, 31] : [24, 26, 28, 30, 32];
    const z = side === 'left' ? 50 : -50;
    const lift = slides ? 0 : Math.sin(Math.PI * u) ** 0.7; // heel raised on the standing leg
    const x = slides ? REACH * (1 - 2 * ease) : -REACH * (1 - 2 * ease);
    const A = { x: x - 22 * lift, y: GROUND - 46 * lift };
    // Two-bone IK in the sagittal plane, knee pointing forward
    const d = Math.min(Math.hypot(A.x, A.y), THIGH + SHANK - 1);
    const a = (THIGH * THIGH - SHANK * SHANK + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(THIGH * THIGH - a * a, 0));
    const dir = { x: A.x / d, y: A.y / d };
    const K = { x: dir.x * a + dir.y * h, y: dir.y * a - dir.x * h };
    set(hip, { x: 0, y: 0, z });
    set(knee, { x: K.x, y: K.y, z });
    set(ankle, { x: A.x, y: A.y, z });
    set(heel, { x: A.x - 16, y: A.y + 24 - 6 * lift, z });
    set(toe, { x: x + 46, y: GROUND + 30, z: z + 8 * Math.sign(z) });
  };
  leg('left', leftSlides);
  leg('right', !leftSlides);

  // Upper body: a slight forward lean, shoulders rocking with the beat, arms swinging against the legs
  const swing = Math.cos(Math.PI * beat); // +1 when the left foot is forward
  const rock = Math.sin(Math.PI * beat);
  const LEAN = 26;
  const arm = (side, phase) => {
    const [s, e, w] = side === 'left' ? [11, 13, 15] : [12, 14, 16];
    const z = side === 'left' ? 95 : -95;
    const S3 = { x: LEAN, y: -272 - 6 * phase * rock, z };
    const up = -0.12 - 0.42 * phase * swing; // upper arm angle from straight down, + is forward
    const fore = up + 0.55 + 0.25 * phase * swing; // forearm keeps a bent elbow
    const E3 = { x: S3.x + 150 * Math.sin(up), y: S3.y + 150 * Math.cos(up), z: z * 1.12 };
    const W3 = { x: E3.x + 138 * Math.sin(fore), y: E3.y + 138 * Math.cos(fore), z: z * 1.05 };
    set(s, S3);
    const E = set(e, E3);
    const Wr = set(w, W3);
    const len = Math.hypot(Wr.x - E.x, Wr.y - E.y) || 1;
    const fd = { x: (Wr.x - E.x) / len, y: (Wr.y - E.y) / len };
    hands.push(synthHand(Wr, fd, 46, side === 'left' ? 0.8 : -0.8, 0.45).map((p) => ({ x: p.x / W, y: p.y / H })));
  };
  arm('left', 1);
  arm('right', -1);

  // Head landmarks the trunk uses
  const HEAD_X = LEAN + 14;
  set(0, { x: HEAD_X + 40, y: -362, z: 0 });
  set(7, { x: HEAD_X, y: -374, z: 58 });
  set(8, { x: HEAD_X, y: -374, z: -58 });
  return { pose, hands, ...synthFace(t, (HEAD_X + 12) * cv) };
}
