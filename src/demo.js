// Demo for when there is no camera: generates animated synthetic landmarks in MediaPipe's output format.

const W = 1280;
const H = 960;
export const DEMO_SIZE = { width: W, height: H };

const rot = (v, a) => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });
const at = (p, v, s) => ({ x: p.x + v.x * s, y: p.y + v.y * s });

// Synthesizes a 21-point hand in 3D. wrist: {x, y, z}; d: unit vector the fingers point along; n: unit
// vector across the palm toward the little finger; curl: 0 (open) to 1 (fist). z is toward the camera.
function synthHand(wrist, d, n, size, curl) {
  const m = { x: d.y * n.z - d.z * n.y, y: d.z * n.x - d.x * n.z, z: d.x * n.y - d.y * n.x }; // out of the palm
  const pt = (along, side, out = 0) => ({
    x: wrist.x + (d.x * along + n.x * side + m.x * out) * size,
    y: wrist.y + (d.y * along + n.y * side + m.y * out) * size,
    z: wrist.z + (d.z * along + n.z * side + m.z * out) * size,
  });
  const mixc = (a, b) => a + (b - a) * curl;
  // Thumb: out to the side when open, wrapped across the front of the fingers in a fist
  const lm = [pt(0, 0), pt(0.25, -0.3), pt(mixc(0.5, 0.52), mixc(-0.62, -0.55), 0.1 * curl), pt(mixc(0.74, 0.82), mixc(-0.84, -0.38), 0.3 * curl), pt(mixc(0.94, 0.9), mixc(-0.98, -0.05), 0.4 * curl)];
  const side = [-0.38, -0.12, 0.12, 0.36];
  const mcp = [0.95, 1.0, 0.95, 0.86];
  const fl = [0.95, 1.05, 0.98, 0.8];
  for (let f = 0; f < 4; f++) {
    let along = mcp[f];
    let out = 0;
    let bend = 0;
    lm.push(pt(along, side[f]));
    // each joint bends a further 85 degrees in a fist, so the fingers roll into the palm
    [0.42, 0.26, 0.2].forEach((seg) => {
      bend += curl * 1.5;
      along += seg * fl[f] * Math.cos(bend);
      out += seg * fl[f] * Math.sin(bend);
      lm.push(pt(along, side[f], out));
    });
  }
  return lm;
}

// Synthesizes face landmarks (a sparse 478-entry array, shown as dots) plus matching blendshape scores.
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

// The demo figure dances after the singer in the "Never Gonna Give You Up" video: weight rocking from foot
// to foot with a knee bounce and the free heel lifting, and for the first half of a sixteen-beat phrase
// the move the video is known for: both arms bent, the fists swinging side to side together across the
// body with the weight, pumping up and down in turn. The second half is his other gestures, each got to
// quickly and held, landing on the beat: a hand flicked out to one side and then the other, both hands
// thrown up open, arms spread low and wide.
// The pose is built in 3D (x right, y down, z toward the camera, in pixels of the demo frame) and then
// flattened the way a camera would see it, so the depths agree with the picture.
const LEN = { upperArm: 160, forearm: 132, thigh: 232, shank: 196, torso: 290, shoulders: 190, hips: 96 };

export function demoFrame(t) {
  const pose = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  const hands = [];
  // landmark z is in image widths, negative toward the camera
  const set = (i, p) => (pose[i] = { x: p.x / W, y: p.y / H, z: -(p.z ?? 0) / W, visibility: 1 });
  const add = (p, v, s = 1) => ({ x: p.x + v.x * s, y: p.y + v.y * s, z: (p.z ?? 0) + (v.z ?? 0) * s });
  const norm = (v) => {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  };

  const BEAT = 0.53; // about 113 beats per minute
  const b = t / BEAT;
  // The weight lingers over each foot and crosses quickly, rather than swinging like a pendulum
  const snap = (v) => Math.sign(v) * Math.abs(v) ** 0.6;
  const sway = snap(Math.sin(Math.PI * b)); // +1: weight on the figure's left foot (image right)
  const bounce = (1 - Math.cos(2 * Math.PI * b)) / 2; // dips once per beat
  // The hips lead, the chest follows a little later and the head later still, so the body ripples
  const late = (d) => snap(Math.sin(Math.PI * (b - d)));

  // Arm poses: which way the upper arm and the forearm point (out from the body, down, toward the
  // camera), how far the hand is closed, and how far the body opens out with it
  const POSES = {
    // the swing: `swing` is how far the forearms go with the sway, on top of the pose
    swing: { upper: [0.3, 1, 0.12], fore: [-0.1, -0.05, 0.9], curl: 1, open: 0, swing: 1 },
    bent: { upper: [0.25, 1, 0.12], fore: [-0.1, -0.05, 0.9], curl: 0.6, open: 0 }, // elbow at the ribs, forearm forward
    flick: { upper: [0.45, 1, 0.05], fore: [0.85, -0.1, 0.45], curl: 0.15, open: 0.3 }, // the hand tossed out to the side
    up: { upper: [0.5, 0.85, 0.2], fore: [0.25, -1, 0.3], curl: 0, open: 0.2 }, // open hand at the shoulder, palm out
    low: { upper: [0.2, 1, 0.1], fore: [0.15, 0.8, 0.5], curl: 0.4, open: 0 }, // dropped by the hip
    wide: { upper: [0.75, 0.65, 0.1], fore: [0.8, 0.5, 0.3], curl: 0, open: 1 }, // spread low and wide
    chest: { upper: [0.3, 1, 0.2], fore: [-0.55, -0.45, 0.7], curl: 0.5, open: 0 }, // hands gathered in front
    raise: { upper: [0.8, 0.2, 0.3], fore: [-0.1, -1, 0.2], curl: 0.3, open: 0.3 }, // hand beside the head
  };
  // Sixteen beats, the pose each arm lands in on each
  const PHRASE = {
    right: ['swing', 'swing', 'swing', 'swing', 'swing', 'swing', 'swing', 'swing', 'flick', 'bent', 'bent', 'bent', 'up', 'up', 'wide', 'wide'],
    left: ['swing', 'swing', 'swing', 'swing', 'swing', 'swing', 'swing', 'swing', 'bent', 'bent', 'flick', 'bent', 'up', 'up', 'wide', 'wide'],
  };
  // Held for the first part of a beat, then over to the next pose to land on the next beat
  const beat = Math.floor(b);
  const moved = Math.min(1, Math.max(0, (b - beat - 0.45) / 0.55));
  const eased = moved * moved * (3 - 2 * moved);
  const armPose = (side) => {
    const from = POSES[PHRASE[side][((beat % 16) + 16) % 16]];
    const to = POSES[PHRASE[side][(((beat + 1) % 16) + 16) % 16]];
    const mix = (key) => (Array.isArray(from[key]) ? from[key].map((v, n) => v + (to[key][n] - v) * eased) : from[key] + (to[key] - from[key]) * eased);
    return { upper: mix('upper'), fore: mix('fore'), curl: mix('curl'), open: mix('open'), swing: (from.swing ?? 0) + ((to.swing ?? 0) - (from.swing ?? 0)) * eased };
  };
  const arms = { left: armPose('left'), right: armPose('right') };
  const open = (arms.left.open + arms.right.open) / 2;

  const hips = { x: 640 + 30 * sway, y: 454 + 16 * bounce, z: 0 };
  // with the arms spread the chest leans out over the weighted foot
  const chest = { x: 640 + (10 + 24 * open) * late(0.18), y: hips.y - LEN.torso + 6 * open, z: 0 };
  const tilt = (12 + 12 * open) * late(0.1);

  // Legs: both feet keep their place. The weighted leg is nearly straight; the free one bends, its knee
  // coming forward and its heel lifting.
  for (const side of ['left', 'right']) {
    const [hip, knee, ankle, heel, toe] = side === 'left' ? [23, 25, 27, 29, 31] : [24, 26, 28, 30, 32];
    const dir = side === 'left' ? 1 : -1;
    const free = Math.max(0, -dir * sway); // 1 when the weight is on the other foot
    const Hp = { x: hips.x + dir * LEN.hips / 2, y: hips.y - dir * 6 * sway, z: 0 };
    const lift = 26 * free;
    const A = { x: 640 + dir * 62, y: 884 - lift, z: -20 - 10 * free };
    // The knee: where the thigh and shank meet, pushed forward out of the straight line from hip to ankle
    const span = Math.hypot(A.x - Hp.x, A.y - Hp.y, A.z - Hp.z);
    const reach = Math.min(span, LEN.thigh + LEN.shank - 1);
    const along = (LEN.thigh ** 2 - LEN.shank ** 2 + reach ** 2) / (2 * reach);
    const out = Math.sqrt(Math.max(0, LEN.thigh ** 2 - along ** 2));
    const axis = norm({ x: A.x - Hp.x, y: A.y - Hp.y, z: A.z - Hp.z });
    const K = add(add(Hp, axis, along), { x: -dir * 0.25 * free, y: 0, z: 1 }, out);
    set(hip, Hp);
    set(knee, K);
    set(ankle, A);
    const footDir = norm({ x: dir * 0.2, y: 0.25 * free, z: 1 });
    set(heel, { x: A.x - dir * 2, y: A.y + 34 - 6 * free, z: A.z - 28 });
    set(toe, add({ x: A.x, y: A.y + 36 + 4 * free, z: A.z }, footDir, 96));
  }

  // Arms: each in the pose its phrase has it in, with a little of the beat left in the forearm so that a
  // held pose is not still
  for (const side of ['left', 'right']) {
    const [s, e, w] = side === 'left' ? [11, 13, 15] : [12, 14, 16];
    const dir = side === 'left' ? 1 : -1;
    const { upper, fore, curl, swing } = arms[side];
    const swung = late(0.08); // the arms a little behind the hips
    const S = { x: chest.x + dir * LEN.shoulders / 2, y: chest.y - dir * tilt, z: 0 };
    const E = add(S, norm({ x: dir * upper[0] - 0.06 * sway, y: upper[1], z: upper[2] }), LEN.upperArm);
    const fd = norm({ x: dir * fore[0] - (0.12 + 0.38 * swing) * swung, y: fore[1] - 0.1 * bounce - 0.3 * swing * dir * swung, z: fore[2] });
    const Wr = add(E, fd, LEN.forearm);
    set(s, S);
    set(e, E);
    set(w, Wr);
    // The hand: with the forearm level the thumb side is up and the palm faces the midline; with it
    // upright the palm faces the camera, little finger outermost. In between, between.
    const upright = Math.abs(fd.y);
    const ref = { x: dir * upright, y: 1 - upright, z: 0 };
    const along = ref.x * fd.x + ref.y * fd.y;
    const across = norm({ x: ref.x - fd.x * along, y: ref.y - fd.y * along, z: -fd.z * along });
    const hand = synthHand(Wr, fd, across, 46, curl);
    hands.push(hand.map((p) => ({ x: p.x / W, y: p.y / H, z: -(p.z - Wr.z) / W })));
  }

  // Head: follows the chest and nods with the bounce
  const head = { x: chest.x - 10 * late(0.18) + 12 * late(0.3), y: chest.y - 126 + 6 * bounce };
  set(0, { x: head.x, y: head.y + 20, z: 70 });
  set(7, { x: head.x + 42, y: head.y - 4 * sway, z: 0 });
  set(8, { x: head.x - 42, y: head.y + 4 * sway, z: 0 });

  // Zoom out: shrink the whole figure about a point a little below the middle of the frame
  const ZOOM = 0.78;
  const shrink = (p) => ({ ...p, x: 0.5 + (p.x - 0.5) * ZOOM, y: 0.54 + (p.y - 0.54) * ZOOM, ...(p.z === undefined ? {} : { z: p.z * ZOOM }) });
  const { face, blend } = synthFace(t, head.x - 640, head.y - 95);
  return { pose: pose.map(shrink), hands: hands.map((h) => h.map(shrink)), face: face.map(shrink), blend };
}
