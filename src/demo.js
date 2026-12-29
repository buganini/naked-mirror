// Demo for when there is no camera: generates animated synthetic landmarks in MediaPipe's output format.

import { POINTS, FPS, CLIPS } from './demo-motion.js';

const W = 1280;
const H = 960;
export const DEMO_SIZE = { width: W, height: H };

const rot = (v, a) => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });
const at = (p, v, s) => ({ x: p.x + v.x * s, y: p.y + v.y * s });

// Synthesizes a 21-point hand in 3D. wrist: {x, y, z}; d: unit vector the fingers point along; n: unit
// vector across the palm toward the little finger; curl: 0 (open) to 1 (fist). z is toward the camera.
// `mirror` makes it the other hand: the palm faces the other way.
function synthHand(wrist, d, n, size, curl, mirror = false) {
  const sign = mirror ? -1 : 1;
  const m = { x: sign * (d.y * n.z - d.z * n.y), y: sign * (d.z * n.x - d.x * n.z), z: sign * (d.x * n.y - d.y * n.x) }; // out of the palm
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

// `yaw` turns the face about the head's upright axis: the points are given a depth, as on a rounded
// head (the middle of the face in front, the sides behind), and turned with it.
function synthFace(t, shift, drop = 0, yaw = 0) {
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
  const set = (i, x, y) => {
    const dx = x - C.x;
    const deep = 75 * Math.sqrt(Math.max(0, 1 - (dx / 82) ** 2)) - 20; // toward the camera
    const [tx, tz] = [dx * Math.cos(yaw) + deep * Math.sin(yaw), -dx * Math.sin(yaw) + deep * Math.cos(yaw)];
    lm[i] = { x: (HEAD.x + tx * HEAD.k) / W, y: (HEAD.y + (y - C.y) * HEAD.k) / H, z: (-tz * HEAD.k) / W };
  };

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

// The demo figure moves as the dancer in the "Never Gonna Give You Up" video does. Its head, shoulders
// and arms come from the pose model's landmarks on two of the video's shots (see demo-motion.js), played one
// after the other with each fading into the next. Those shots end at the knee, so the legs are made
// here: both feet stay where they are on the ground, and the hips ride over them as far to each side and
// as far down as the dancer's do. The fists and the face are made here too. Everything is in pixels of
// the demo frame: x right, y down, z toward the camera.
const LEN = { thigh: 232, shank: 196, hips: 96 };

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
  const FADE = 0.2; // seconds either side of a join over which one shot becomes the next

  const lengths = CLIPS.map((clip) => clip.length / FPS);
  const total = lengths.reduce((a, b) => a + b, 0);
  // a shot's numbers at a time within it, between its frames
  const read = (clip, when) => {
    const f = Math.min(clip.length - 1, Math.max(0, when * FPS));
    const [a, b] = [clip[Math.floor(f)], clip[Math.min(clip.length - 1, Math.floor(f) + 1)]];
    return a.map((v, k) => v + (b[k] - v) * (f - Math.floor(f)));
  };
  // the loop's numbers at any time: near a join, part-way to the other shot's nearest frame, half and
  // half at the join itself
  const sample = (when) => {
    let time = ((when % total) + total) % total;
    let n = 0;
    while (time >= lengths[n]) time -= lengths[n++];
    const now = read(CLIPS[n], time);
    const toward = (other, share) => now.map((v, k) => v + (other[k] - v) * share);
    const next = CLIPS[(n + 1) % CLIPS.length];
    const before = CLIPS[(n + CLIPS.length - 1) % CLIPS.length];
    if (lengths[n] - time < FADE) return toward(read(next, 0), 0.5 * (1 - (lengths[n] - time) / FADE));
    if (time < FADE) return toward(read(before, before.length / FPS), 0.5 * (1 - time / FADE));
    return now;
  };
  const row = sample(t);

  // The hips over the feet, and the upper body on the hips
  const hips = { x: 640 + row[0], y: 454 + row[1], z: 0 };
  const place = {};
  POINTS.forEach((id, k) => {
    place[id] = { x: hips.x + row[2 + k * 3], y: hips.y + row[3 + k * 3], z: row[4 + k * 3] };
    set(id, place[id]);
  });
  // A hand in front of the trunk is in front of it: the capture has almost no depth for a forearm seen
  // at its full length, which left the wrists in the plane of the hips, inside the belly, and the rig
  // pushing the fingers out of it any way it could. A wrist over the trunk is brought forward to clear
  // the belly, and its elbow back by a third as much; the nearer the trunk's edge, the less.
  const step = (lo, hi, v) => { const u = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return u * u * (3 - 2 * u); };
  for (const [e, w] of [[13, 15], [14, 16]]) {
    const over = (1 - step(95, 150, Math.abs(place[w].x - hips.x))) * step(-330, -260, place[w].y - hips.y) * (1 - step(20, 70, place[w].y - hips.y));
    const short = Math.max(0, 95 - place[w].z) * over;
    place[w] = { ...place[w], z: place[w].z + short };
    place[e] = { ...place[e], z: place[e].z - short / 3 };
    set(w, place[w]);
    set(e, place[e]);
  }

  // The head: the neck keeps its length and stands on the middle of the shoulders, and the head turns
  // as far as the captured nose sits to one side of the ears; the made-up face is turned by the same
  // angle. The reading is averaged over 0.6 s: the rig follows a face's depth more slowly than its place
  // in the picture, so a head that turns quickly is taken for a narrower one and drawn smaller.
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const reading = (when) => {
    const r = sample(when);
    const x = (id) => r[2 + POINTS.indexOf(id) * 3];
    return [x(0) - (x(7) + x(8)) / 2, (x(7) + x(8)) / 2 - (x(11) + x(12)) / 2];
  };
  const TURN_OVER = 0.3; // seconds either side
  const spread = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((d) => reading(t + d * TURN_OVER));
  const [noseOff, headOff] = [0, 1].map((k) => spread.reduce((sum, v) => sum + v[k], 0) / spread.length);
  const chest = { x: (place[11].x + place[12].x) / 2, y: (place[11].y + place[12].y) / 2, z: (place[11].z + place[12].z) / 2 };
  const head = { x: chest.x + clamp(headOff * 0.5, -12, 12), y: chest.y - 126, z: chest.z };
  const facing = clamp(Math.asin(clamp(noseOff / 70, -1, 1)) * 1.5, -0.5, 0.5);
  const onHead = (v) => ({ x: head.x + v.x * Math.cos(facing) + v.z * Math.sin(facing), y: head.y + v.y, z: head.z - v.x * Math.sin(facing) + v.z * Math.cos(facing) });
  place[0] = onHead({ x: 0, y: 20, z: 70 });
  place[7] = onHead({ x: 42, y: 0, z: 0 });
  place[8] = onHead({ x: -42, y: 0, z: 0 });
  for (const id of [0, 7, 8]) set(id, place[id]);

  const sway = Math.max(-1, Math.min(1, row[0] / 35)); // +1: weight on the figure's left foot (image right)
  // the hips turn half as far as the shoulders are seen to
  const turn = Math.asin(Math.max(-1, Math.min(1, (place[12].z - place[11].z) / 190))) / 2;

  // Legs: both feet keep their place. The weighted leg is nearly straight; the free one bends, its knee
  // coming forward and its heel lifting.
  for (const side of ['left', 'right']) {
    const [hip, knee, ankle, heel, toe] = side === 'left' ? [23, 25, 27, 29, 31] : [24, 26, 28, 30, 32];
    const dir = side === 'left' ? 1 : -1;
    const free = Math.max(0, -dir * sway); // 1 when the weight is on the other foot
    const Hp = { x: hips.x + (dir * LEN.hips / 2) * Math.cos(turn), y: hips.y - dir * 6 * sway, z: (-dir * LEN.hips / 2) * Math.sin(turn) };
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

  // Hands, loosely open (a tight fist seen from its back, over the trunk, the rig draws with straight
  // or tangled fingers; a loose hand it draws the same everywhere): knuckles along the forearm, turned
  // as a forearm at rest has them: the thumb on the side the
  // elbow folds toward (toward the shoulder), so the palm faces across the elbow's hinge. That comes
  // from the arm itself, so it is always a hand the wrist can hold. With the arm nearly straight there
  // is no fold to go by, and the thumb goes up and toward the camera instead; the two are mixed by how
  // bent the elbow is.  The right hand is the mirrored one.
  const REF = { x: 0, y: 0.5, z: -0.866 }; // little-finger side for a straight arm: down and away
  for (const [sh, e, w] of [[11, 13, 15], [12, 14, 16]]) {
    const Wr = place[w];
    const [Sh, El] = [place[sh], place[e]];
    const way = { x: Wr.x - El.x, y: Wr.y - El.y, z: Wr.z - El.z };
    const back = { x: El.x - Sh.x, y: El.y - Sh.y, z: El.z - Sh.z }; // from the shoulder to the elbow
    const fd = norm(way);
    const upper = norm(back);
    const off = (v) => {
      const along = fd.x * v.x + fd.y * v.y + fd.z * v.z;
      return { x: v.x - fd.x * along, y: v.y - fd.y * along, z: v.z - fd.z * along };
    };
    const fold = off(upper); // its length is the sine of the elbow's bend
    const rest = norm(off(REF));
    const bent = Math.min(1, Math.hypot(fold.x, fold.y, fold.z) / 0.5);
    const across = norm({ x: fold.x * bent + rest.x * (1 - bent) * 0.5, y: fold.y * bent + rest.y * (1 - bent) * 0.5, z: fold.z * bent + rest.z * (1 - bent) * 0.5 });
    const hand = synthHand(Wr, fd, across, 46, 0.3, w === 16);
    hands.push(hand.map((p) => ({ x: p.x / W, y: p.y / H, z: -(p.z - Wr.z) / W })));
  }

  // Zoom out: shrink the whole figure about a point a little below the middle of the frame
  const ZOOM = 0.78;
  const shrink = (p) => ({ ...p, x: 0.5 + (p.x - 0.5) * ZOOM, y: 0.54 + (p.y - 0.54) * ZOOM, ...(p.z === undefined ? {} : { z: p.z * ZOOM }) });
  const { face, blend } = synthFace(t, head.x - 640, head.y - 95, facing);
  return { pose: pose.map(shrink), hands: hands.map((h) => h.map(shrink)), handedness: ['Left', 'Right'], face: face.map(shrink), blend };
}
