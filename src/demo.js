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
  // Thumb: out to the side when open; in a fist its first bone comes forward of the palm and the other
  // two lie across the front of the curled fingers. Its bones are in the atlas hand's proportions, as
  // the fingers' are: given shorter, the rig made up the length in depth and then, to keep the joints
  // in range, bent the thumb the other way, so in a fist seen edge on it stuck straight out.
  const lm = [pt(0, 0), pt(0.25, -0.3)];
  {
    const open = [[0.62, -0.78, 0], [0.7, -0.71, 0], [0.75, -0.66, 0]];
    const shut = [[0.72, -0.45, 0.53], [0.5, 0.4, 0.77], [0.1, 0.92, 0.38]];
    const at = [0.25, -0.3, 0];
    [0.54, 0.4, 0.29].forEach((seg, k) => {
      const way = open[k].map((v, a) => mixc(v, shut[k][a]));
      const l = Math.hypot(...way);
      way.forEach((v, a) => { at[a] += (v / l) * seg; });
      lm.push(pt(at[0], at[1], at[2]));
    });
  }
  const side = [-0.38, -0.12, 0.12, 0.36];
  // Knuckle heights and finger bones in the atlas hand's proportions (of wrist to middle knuckle). The
  // rig draws each finger bone at the atlas's length on the line of sight through its landmark, so
  // bones given shorter than that (they were, by a quarter) were leant toward the camera or away to
  // make up the difference, each finger its own way.
  const mcp = [1.04, 1.0, 0.92, 0.82];
  const bones = [[0.53, 0.31, 0.23], [0.59, 0.37, 0.23], [0.55, 0.37, 0.2], [0.44, 0.27, 0.2]];
  for (let f = 0; f < 4; f++) {
    let along = mcp[f];
    let out = 0;
    let bend = 0;
    lm.push(pt(along, side[f]));
    // each joint bends a further 85 degrees in a fist, so the fingers roll into the palm
    bones[f].forEach((seg) => {
      bend += curl * 1.5;
      along += seg * Math.cos(bend);
      out += seg * Math.sin(bend);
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
// From the middle of the shoulders up to the middle of the face. (At 126 the rig's neck was stretched
// to the quarter over its length that it allows, in every motion.)
const NECK = 109;

function synthFace(t, shift, drop = 0, yaw = 0, nod = 0) {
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
    // nodding forward: the forehead comes toward the camera and the nose goes down
    const dy = y - C.y;
    const [ny, nz] = [dy * Math.cos(nod) + tz * Math.sin(nod), tz * Math.cos(nod) - dy * Math.sin(nod)];
    lm[i] = { x: (HEAD.x + tx * HEAD.k) / W, y: (HEAD.y + ny * HEAD.k) / H, z: (-nz * HEAD.k) / W };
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

// The motions the demo can play, in the order of their buttons
export const DEMO_MOTIONS = [['rickroll', 'Rick Roll'], ['pistol', 'Pistol Squat'], ['bulgarian', 'Bulgarian Split Squat']];

export function demoFrame(t, motion = 'rickroll') {
  const frame = motion === 'pistol' ? pistolSquat(t) : motion === 'bulgarian' ? bulgarianSplitSquat(t) : rickRoll(t);
  // The demo knows where every joint is in depth, so it also hands the rig the body in 3D, the way the
  // pose model does (`world`: about the middle of the hips, x right, y down, z away from the camera).
  // Without it the rig has to work out from each bone's length which way it leans, and a bone swinging
  // through the picture's plane would flick over. The unit is whatever puts the figure DEMO_DISTANCE
  // "metres" from the demo's lens; the rig only uses it together with the lens.
  const unit = DEMO_DISTANCE / (W / 2 / Math.tan((DEMO_FOV * Math.PI) / 360));
  // About the hips, as the pose model has it: the rig keeps the hips at one depth and hangs the rest
  // from them. (Counted from the ground instead, the trunk came out as much shorter as the hips were
  // behind the feet, and the pelvis was pushed up into the ribs.) A foot on the ground is kept where
  // it is by `stand`: which ankle, and how far in front of the picture's plane it belongs.
  frame.stand ??= { side: 'left', depth: -frame.pose[27].z * W };
  const mid = (frame.pose[23].z + frame.pose[24].z) / 2;
  frame.world = frame.pose.map((p) => ({ x: (p.x - 0.5) * W * unit, y: (p.y - 0.5) * H * unit, z: ((p.z ?? 0) - mid) * W * unit, visibility: p.visibility }));
  return frame;
}
export const DEMO_FOV = 3; // degrees across: the demo's figure is drawn all but without perspective
const DEMO_DISTANCE = 6;

function rickRoll(t) {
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
  // The hands, as the video has them, frame by frame: fists through the first shot. The second begins
  // with them flung open, and they stay open for half a second; then they close slowly as the arms
  // come in, over another half second, and only to a loose fist, which tightens toward the loop's end.
  // (Read off the video by eye; the capture has no fingers.)
  const ramp = (u) => { const c = Math.max(0, Math.min(1, u)); return c * c * (3 - 2 * c); };
  const within = ((t % total) + total) % total;
  const second = within - lengths[0]; // seconds into the second shot
  const grip = 0.8 - 0.7 * ramp((second + 0.15) / 0.25) + 0.45 * ramp((second - 0.45) / 0.5) + 0.25 * ramp((within - total + 0.25) / 0.25);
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
  // ...and no higher than the legs reach with both feet on the ground
  for (const dir of [1, -1]) {
    const [dx, dz] = [640 + dir * 62 - (hips.x + dir * LEN.hips / 2), 30];
    hips.y = Math.max(hips.y, 884 + 8 - Math.sqrt((LEN.thigh + LEN.shank - 2) ** 2 - dx * dx - dz * dz));
  }
  const place = {};
  POINTS.forEach((id, k) => {
    place[id] = { x: hips.x + row[2 + k * 3], y: hips.y + row[3 + k * 3], z: row[4 + k * 3] };
    set(id, place[id]);
  });
  // Down the tree from the shoulders: each arm bone is given exactly its length, along the direction the
  // capture has it (smoothing the capture in time had left the bones a little short here and there)
  for (const [from, to, length] of [[11, 13, 165], [13, 15, 142], [12, 14, 165], [14, 16, 142]]) {
    const d = norm({ x: place[to].x - place[from].x, y: place[to].y - place[from].y, z: place[to].z - place[from].z });
    place[to] = { x: place[from].x + d.x * length, y: place[from].y + d.y * length, z: place[from].z + d.z * length };
    set(to, place[to]);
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
  const head = { x: chest.x + clamp(headOff * 0.5, -12, 12), y: chest.y - NECK, z: chest.z };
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
    const reach = Math.min(span, LEN.thigh + LEN.shank - 0.02);
    // a hip too far from its foot for the leg to reach: the foot comes off the ground rather than the leg stretching
    if (span > reach) { A.x = Hp.x + ((A.x - Hp.x) * reach) / span; A.y = Hp.y + ((A.y - Hp.y) * reach) / span; A.z = Hp.z + ((A.z - Hp.z) * reach) / span; }
    const along = (LEN.thigh ** 2 - LEN.shank ** 2 + reach ** 2) / (2 * reach);
    const out = Math.sqrt(Math.max(0, LEN.thigh ** 2 - along ** 2));
    const axis = norm({ x: A.x - Hp.x, y: A.y - Hp.y, z: A.z - Hp.z });
    // (square to the line from hip to ankle, so thigh and shank come out at exactly their lengths)
    const ahead = norm({ x: -dir * 0.25 * free - axis.x * axis.z, y: -axis.y * axis.z, z: 1 - axis.z * axis.z });
    const square = ahead.x * axis.x + ahead.y * axis.y + ahead.z * axis.z;
    const forward = norm({ x: ahead.x - axis.x * square, y: ahead.y - axis.y * square, z: ahead.z - axis.z * square });
    const K = add(add(Hp, axis, along), forward, out);
    set(hip, Hp);
    set(knee, K);
    set(ankle, A);
    const footDir = norm({ x: dir * 0.2, y: 0.25 * free, z: 1 });
    set(heel, { x: A.x, y: A.y + 26 - 6 * free, z: A.z - 36 });
    set(toe, add({ x: A.x, y: A.y + 39 + 4 * free, z: A.z }, footDir, 96));
  }

  // Hands, loosely open (a tight fist seen from its back, over the trunk, the rig draws with straight
  // or tangled fingers; a loose hand it draws the same everywhere): knuckles along the forearm, turned
  // as a forearm at rest has them: the thumb on the side the
  // elbow folds toward (toward the shoulder), so the palm faces across the elbow's hinge. That comes
  // from the arm itself, so it is always a hand the wrist can hold. With the arm nearly straight there
  // is no fold to go by, and the thumb goes up and toward the camera instead; the two are mixed by how
  // bent the elbow is.  The right hand is the mirrored one.
  const REF = { x: 0, y: 0.5, z: -0.866 }; // little-finger side for a straight arm: down and away
  // A hand in front of the trunk is in front of it, fingers and all: the capture's depth for a wrist is
  // loose, and a fist curls back toward the body. So the hand is made, and if any finger joint over
  // the trunk comes nearer the trunk's middle than its front is (CLEAR), the wrist is brought forward
  // by what is missing and the elbow by a third of that, the two arm bones are given their lengths
  // again, and the hand is made once more.
  const CLEAR = 100;
  for (const [sh, e, w] of [[11, 13, 15], [12, 14, 16]]) for (let pass = 0; pass < 2; pass++) {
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
    const hand = synthHand(Wr, fd, across, 46, grip, w === 16);
    if (!pass) {
      let short = 0;
      for (const p of hand.slice(5)) {
        const up = (hips.y - p.y) / (hips.y - (place[11].y + place[12].y) / 2); // 0 at the hips, 1 at the shoulders
        const aside = Math.abs(p.x - (hips.x + ((place[11].x + place[12].x) / 2 - hips.x) * up));
        const over = Math.max(0, Math.min(1, (120 - aside) / 30)) * Math.max(0, Math.min(1, Math.min(up + 0.1, 1 - up) / 0.1));
        short = Math.max(short, (CLEAR - p.z) * over);
      }
      if (short > 0) {
        place[w] = { ...Wr, z: Wr.z + short };
        place[e] = { ...El, z: El.z + short / 3 };
        for (const [from, to, length] of [[sh, e, 165], [e, w, 142]]) {
          const d = norm({ x: place[to].x - place[from].x, y: place[to].y - place[from].y, z: place[to].z - place[from].z });
          place[to] = { x: place[from].x + d.x * length, y: place[from].y + d.y * length, z: place[from].z + d.z * length };
          set(to, place[to]);
        }
      }
      continue;
    }
    hands.push(hand.map((p) => ({ x: p.x / W, y: p.y / H, z: -(p.z - Wr.z) / W })));
  }

  // Zoom out: shrink the whole figure about a point a little below the middle of the frame
  const ZOOM = 0.78;
  const shrink = (p) => ({ ...p, x: 0.5 + (p.x - 0.5) * ZOOM, y: 0.54 + (p.y - 0.54) * ZOOM, ...(p.z === undefined ? {} : { z: p.z * ZOOM }) });
  const { face, blend } = synthFace(t, head.x - 640, head.y - 95, facing);
  return { pose: pose.map(shrink), hands: hands.map((h) => h.map(shrink)), handedness: ['Left', 'Right'], face: face.map(shrink), blend };
}

// A pistol squat: down on one leg until the thigh is folded on the calf, the other leg held out
// straight in front, the arms reaching forward to balance and the trunk leaning over the standing foot;
// then up again, and the same on the other leg. Written here, not captured. The figure stands turned
// facing the camera (turned side-on the rig draws it badly), so the free leg and the arms come straight
// at it: turn the view to see them from the side. It is laid out in the body's own terms (x to its left, y down,
// z the way it faces) and turned into the picture at the end; the standing foot never moves.
function pistolSquat(t) {
  const pose = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  const TURN = 0; // radians the figure is turned to the picture's right: none, the rig draws a body turned far side-on badly
  const [cos, sin] = [Math.cos(TURN), Math.sin(TURN)];
  // from the body's terms (about a point on the ground between the feet) to the picture's
  const way = (v) => ({ x: v.x * cos + v.z * sin, y: v.y, z: -v.x * sin + v.z * cos });
  const seen = (p) => { const q = way(p); return { x: 640 + q.x, y: 884 + q.y, z: q.z }; };
  const set = (i, p) => { const q = seen(p); pose[i] = { x: q.x / W, y: q.y / H, z: -q.z / W, visibility: 1 }; };
  const add = (p, v, s = 1) => ({ x: p.x + v.x * s, y: p.y + v.y * s, z: p.z + v.z * s });
  const norm = (v) => {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  };
  const ease = (u) => { const c = Math.max(0, Math.min(1, u)); return c * c * (3 - 2 * c); };
  const BODY = { thigh: 232, shank: 196, torso: 317, shoulders: 190, hips: 96, upperArm: 165, forearm: 142 };
  const REP = 6; // seconds: 0.6 shifting the weight, 2 down, 0.6 held, 1.8 up, 1 standing
  const rep = Math.floor(t / REP);
  const at = t - rep * REP;
  const dir = rep % 2 ? -1 : 1; // +1: standing on the figure's left leg
  const over = ease(at / 0.6) * (1 - ease((at - 5) / 1)); // weight over the standing foot
  const deep = ease((at - 0.6) / 2) * (1 - ease((at - 3.2) / 1.8)); // 0 standing, 1 at the bottom

  // the hips sink, and sit back behind the standing foot as they do
  // (at the bottom the thigh lies on the calf: the knee closed to 35 degrees, well in front of the toes,
  // the hips 90 above the ankle and 98 behind it)
  const hips = { x: dir * 40 * over, y: -427.8 + 338 * deep, z: -98 * deep };
  const lean = 0.7 * deep; // the trunk's lean forward, radians
  const chest = add(hips, { x: 0, y: -Math.cos(lean), z: Math.sin(lean) }, BODY.torso);
  // The neck. The rig tips the chest about 1.4 times as far as the line from hips to shoulders (the
  // lower back takes up the rest), 56 degrees at the bottom. The head goes forward with the chest and
  // is lifted a little to look ahead, each joint within what a neck does: the neck's base goes round
  // with the chest (it is 37 above the shoulders' middle), the neck leaves it bent back about 14
  // degrees at the bottom (it leans 0.8 of the lean), and the head is held up a further 23 (it nods
  // 0.4 of the lean); about 37 degrees of extension in all, of the 60 or so a neck has. The face's
  // middle, which is what is given, is just above the skull's base and well ahead of it, so it drops
  // as the head nods.
  const nod = 0.4 * lean;
  const neckBase = add(chest, { x: 0, y: -Math.cos(lean * 1.4), z: Math.sin(lean * 1.4) }, 37);
  const skull = add(neckBase, { x: 0, y: -Math.cos(lean * 0.8), z: Math.sin(lean * 0.8) }, 62);
  const head = { x: skull.x, y: skull.y - 10 * Math.cos(nod) + 55 * Math.sin(nod), z: skull.z + 10 * Math.sin(nod) };
  set(0, add(head, { x: 0, y: 20, z: 70 }));
  set(7, add(head, { x: 42, y: 0, z: 0 }));
  set(8, add(head, { x: -42, y: 0, z: 0 }));

  const hands = [];
  for (const side of [1, -1]) { // the figure's left, then its right
    const [sh, el, wr, hip, knee, ankle, heel, toe] = side === 1 ? [11, 13, 15, 23, 25, 27, 29, 31] : [12, 14, 16, 24, 26, 28, 30, 32];
    // Arms: hanging when standing, straight out in front at the bottom, the elbow never quite straight
    const S = add(chest, { x: side * BODY.shoulders / 2, y: 0, z: 0 });
    const lift = 1.35 * deep + 0.08;
    const upper = norm({ x: side * 0.1 * (1 - 2 * deep), y: Math.cos(lift), z: Math.sin(lift) });
    const fore = norm({ x: -side * 0.1, y: Math.cos(lift + 0.25), z: Math.sin(lift + 0.25) });
    const E = add(S, upper, BODY.upperArm);
    const Wr = add(E, fore, BODY.forearm);
    set(sh, S);
    set(el, E);
    set(wr, Wr);
    // an open hand, thumb up, palm toward the other one
    const up = fore.y * 0.5 - fore.z * 0.866;
    const across = norm({ x: -fore.x * up, y: 0.5 - fore.y * up, z: -0.866 - fore.z * up });
    const wrist = seen(Wr);
    hands.push(synthHand(wrist, way(fore), way(across), 46, 0.2, side === -1).map((p) => ({ x: p.x / W, y: p.y / H, z: -(p.z - wrist.z) / W })));

    const Hp = add(hips, { x: side * BODY.hips / 2, y: 0, z: 0 });
    set(hip, Hp);
    if (side === dir) {
      // The standing leg: the foot stays where it is, flat, and the knee goes forward over it
      const A = { x: side * 65, y: 0, z: 0 };
      const span = Math.hypot(A.x - Hp.x, A.y - Hp.y, A.z - Hp.z);
      const reach = Math.min(span, BODY.thigh + BODY.shank - 0.02);
      const mid = (BODY.thigh ** 2 - BODY.shank ** 2 + reach ** 2) / (2 * reach);
      const out = Math.sqrt(Math.max(0, BODY.thigh ** 2 - mid ** 2));
      const axis = norm({ x: A.x - Hp.x, y: A.y - Hp.y, z: A.z - Hp.z });
      const forward = norm({ x: -axis.x * axis.z, y: -axis.y * axis.z, z: 1 - axis.z * axis.z });
      set(knee, add(add(Hp, axis, mid), forward, out));
      set(ankle, A);
      set(heel, { x: A.x, y: A.y + 26, z: A.z - 36 });
      set(toe, { x: A.x + side * 6, y: A.y + 39, z: A.z + 96 });
    } else {
      // The free leg: swung up in front until it is level, the knee a little bent the way a knee bends
      // (so that the rig is never left to guess which way the thigh faces); the foot comes off the
      // ground at once and the toes point up at the end
      const bend = 0.03 * over; // all but straight
      const leg = (swing) => {
        const thigh = norm({ x: side * 0.04, y: Math.cos(swing + bend), z: Math.sin(swing + bend) });
        const shank = norm({ x: side * 0.04, y: Math.cos(swing - bend), z: Math.sin(swing - bend) });
        const K = add(Hp, thigh, BODY.thigh);
        const A = add(K, shank, BODY.shank);
        const sole = { x: 0, y: -Math.sin(swing - bend), z: Math.cos(swing - bend) }; // the way the toes point
        return { K, A, heel: add(add(A, shank, 26), sole, -36), toe: add(add(A, shank, 39), sole, 96) };
      };
      // As far up as the squat's depth asks (with the trunk's lean, about 115° at the hip: what a
      // straight leg allows), and further whenever that would leave the foot in the floor: the hips come
      // down faster than an evenly rising leg clears it, so the leg leads.
      // The leg is lifted first, half a radian while the weight shifts, as people do it, and the rest
      // of the way as the hips go down.
      let swing = 0.5 * over + 0.95 * deep;
      let free = leg(swing);
      while (Math.max(free.heel.y, free.toe.y) > 39 - 10 * over && swing < 1.7) free = leg((swing += 0.01));
      set(knee, free.K);
      set(ankle, free.A);
      set(heel, free.heel);
      set(toe, free.toe);
    }
  }

  const ZOOM = 0.78;
  const shrink = (p) => ({ ...p, x: 0.5 + (p.x - 0.5) * ZOOM, y: 0.54 + (p.y - 0.54) * ZOOM, ...(p.z === undefined ? {} : { z: p.z * ZOOM }) });
  const top = seen(head);
  const { face, blend } = synthFace(t, top.x - 640, top.y - 95, TURN, nod);
  return { pose: pose.map(shrink), hands: hands.map((h) => h.map(shrink)), handedness: ['Left', 'Right'], face: face.map(shrink), blend, stand: { side: dir === 1 ? 'left' : 'right', depth: 0 } };
}

// A Bulgarian split squat: the left foot a stride in front, flat on the ground; the right foot behind,
// its instep resting on a bench at knee height (the bench is not drawn). The hips go straight down
// until the front thigh is level and the rear knee is near the ground, then up. Written here, not
// captured, down the body tree from the hips with every bone at its length; both feet stay where they
// are throughout. Facing the camera, so the stride is toward it and away: turn the view to see it.
function bulgarianSplitSquat(t) {
  const pose = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  const seen = (p) => ({ x: 640 + p.x, y: 884 + p.y, z: p.z });
  const set = (i, p) => { const q = seen(p); pose[i] = { x: q.x / W, y: q.y / H, z: -q.z / W, visibility: 1 }; };
  const add = (p, v, s = 1) => ({ x: p.x + v.x * s, y: p.y + v.y * s, z: p.z + v.z * s });
  const norm = (v) => {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  };
  const ease = (u) => { const c = Math.max(0, Math.min(1, u)); return c * c * (3 - 2 * c); };
  const BODY = { thigh: 232, shank: 196, torso: 317, shoulders: 190, hips: 96, upperArm: 165, forearm: 142 };
  const REP = 4.4; // seconds: 1.8 down, 0.4 held, 1.6 up, 0.6 standing
  const at = t % REP;
  const deep = ease(at / 1.8) * (1 - ease((at - 2.2) / 1.6)); // 0 at the top, 1 at the bottom

  const hips = { x: 0, y: -372 + 205 * deep, z: 0 };
  const lean = 0.1 + 0.15 * deep; // the trunk's lean forward, radians
  const chest = add(hips, { x: 0, y: -Math.cos(lean), z: Math.sin(lean) }, BODY.torso);
  const head = add(chest, { x: 0, y: -1, z: 0.05 }, NECK);
  set(0, add(head, { x: 0, y: 20, z: 70 }));
  set(7, add(head, { x: 42, y: 0, z: 0 }));
  set(8, add(head, { x: -42, y: 0, z: 0 }));

  // a leg from its hip to its ankle, the knee out to the side of that line that `toward` points to
  const leg = (Hp, A, toward) => {
    const span = Math.hypot(A.x - Hp.x, A.y - Hp.y, A.z - Hp.z);
    const reach = Math.min(span, BODY.thigh + BODY.shank - 0.02);
    const mid = (BODY.thigh ** 2 - BODY.shank ** 2 + reach ** 2) / (2 * reach);
    const out = Math.sqrt(Math.max(0, BODY.thigh ** 2 - mid ** 2));
    const axis = norm({ x: A.x - Hp.x, y: A.y - Hp.y, z: A.z - Hp.z });
    const along = toward.x * axis.x + toward.y * axis.y + toward.z * axis.z;
    const side = norm({ x: toward.x - axis.x * along, y: toward.y - axis.y * along, z: toward.z - axis.z * along });
    return add(add(Hp, axis, mid), side, out);
  };
  const hands = [];
  for (const side of [1, -1]) { // the figure's left, then its right
    const [sh, el, wr, hip, knee, ankle, heel, toe] = side === 1 ? [11, 13, 15, 23, 25, 27, 29, 31] : [12, 14, 16, 24, 26, 28, 30, 32];
    // Arms folded in front of the chest, hands together at the breastbone, as in the how-to the user
    // linked; they stay there through the rep
    const S = add(chest, { x: side * BODY.shoulders / 2, y: 0, z: 0 });
    const upper = norm({ x: side * 0.15, y: Math.cos(lean + 0.25), z: Math.sin(lean + 0.25) });
    const E = add(S, upper, BODY.upperArm);
    const meet = add(chest, { x: side * 18, y: 60 * Math.cos(lean), z: 120 + 60 * Math.sin(lean) }); // where the hands meet
    const fore = norm({ x: meet.x - E.x, y: meet.y - E.y, z: meet.z - E.z });
    const Wr = add(E, fore, BODY.forearm);
    set(sh, S);
    set(el, E);
    set(wr, Wr);
    // Fists, held as a guard is: thumbs toward the chin, so the little-finger side is down and forward,
    // and the palms face each other and the chest
    const up = fore.y * 0.6 + fore.z * 0.8;
    const across = norm({ x: -fore.x * up, y: 0.6 - fore.y * up, z: 0.8 - fore.z * up });
    const wrist = seen(Wr);
    hands.push(synthHand(wrist, fore, across, 46, 0.85, side === -1).map((p) => ({ x: p.x / W, y: p.y / H, z: -(p.z - wrist.z) / W })));

    const Hp = add(hips, { x: side * BODY.hips / 2, y: 0, z: 0 });
    set(hip, Hp);
    if (side === 1) {
      // The front leg: foot flat a stride ahead, the knee going forward over it
      const A = { x: side * 55, y: 0, z: 190 };
      set(knee, leg(Hp, A, { x: 0, y: -0.3, z: 1 }));
      set(ankle, A);
      set(heel, { x: A.x, y: A.y + 26, z: A.z - 36 });
      set(toe, { x: A.x + side * 6, y: A.y + 39, z: A.z + 96 });
    } else {
      // The rear leg: the instep on the bench behind, toes pointing back, the knee dropping toward the ground
      const A = { x: side * 55, y: -200, z: -300 }; // on a bench at knee height
      const K = leg(Hp, A, { x: 0, y: 1, z: 0.3 });
      const shank = norm({ x: A.x - K.x, y: A.y - K.y, z: A.z - K.z });
      // The foot hangs from the shank the way an ankle lets it: built as a standing foot is (heel below
      // and behind the ankle, toes in front of the shin), then pointed 45 degrees, which is about as
      // far as an ankle goes. The shin's front is the side away from the thigh.
      const up = { x: Hp.x - K.x, y: Hp.y - K.y, z: Hp.z - K.z };
      const on = up.x * shank.x + up.y * shank.y + up.z * shank.z;
      const shin = norm({ x: -(up.x - shank.x * on), y: -(up.y - shank.y * on), z: -(up.z - shank.z * on) });
      const [c, sn] = [Math.cos(Math.PI / 4), Math.sin(Math.PI / 4)];
      const sole = add({ x: shin.x * c, y: shin.y * c, z: shin.z * c }, shank, sn); // heel to toe
      const below = add({ x: shank.x * c, y: shank.y * c, z: shank.z * c }, shin, -sn); // ankle to sole
      set(knee, K);
      set(ankle, A);
      set(heel, add(add(A, below, 26), sole, -36));
      set(toe, add(add(A, below, 39), sole, 96));
    }
  }

  const ZOOM = 0.78;
  const shrink = (p) => ({ ...p, x: 0.5 + (p.x - 0.5) * ZOOM, y: 0.54 + (p.y - 0.54) * ZOOM, ...(p.z === undefined ? {} : { z: p.z * ZOOM }) });
  const top = seen(head);
  const { face, blend } = synthFace(t, top.x - 640, top.y - 95);
  return { pose: pose.map(shrink), hands: hands.map((h) => h.map(shrink)), handedness: ['Left', 'Right'], face: face.map(shrink), blend };
}
