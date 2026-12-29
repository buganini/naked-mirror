// Demo for when there is no camera: generates animated synthetic landmarks in MediaPipe's output format.

import { POINTS, FPS, CLIPS } from './demo-motion.js';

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

// The demo figure moves as the dancer in the "Never Gonna Give You Up" video does: its body landmarks are
// the pose model's, taken from two of the video's full-body shots (see demo-motion.js) and played back
// one after the other, each fading into the next. The hands are fists made here, along the forearms, and
// the face is made here too.
export function demoFrame(t) {
  const pose = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  const hands = [];
  const HIPS = { x: 640, y: 454 }; // where the middle of the hips goes in the demo's frame
  const FADE = 0.2; // seconds either side of a join over which one shot becomes the next

  const lengths = CLIPS.map((clip) => clip.length / FPS);
  const total = lengths.reduce((a, b) => a + b, 0);
  let at = ((t % total) + total) % total;
  let n = 0;
  while (at >= lengths[n]) at -= lengths[n++];
  // a shot's landmarks at a time within it, between its frames
  const read = (clip, time) => {
    const f = Math.min(clip.length - 1, Math.max(0, time * FPS));
    const [a, b] = [clip[Math.floor(f)], clip[Math.min(clip.length - 1, Math.floor(f) + 1)]];
    return a.map((p, k) => p.map((v, m) => v + (b[k][m] - v) * (f - Math.floor(f))));
  };
  let points = read(CLIPS[n], at);
  // near a join, part-way to the other shot's nearest frame: half and half at the join itself
  const blend = (other, share) => points.map((p, k) => p.map((v, m) => v + (other[k][m] - v) * share));
  const next = CLIPS[(n + 1) % CLIPS.length];
  const before = CLIPS[(n + CLIPS.length - 1) % CLIPS.length];
  if (lengths[n] - at < FADE) points = blend(read(next, 0), 0.5 * (1 - (lengths[n] - at) / FADE));
  else if (at < FADE) points = blend(read(before, before.length / FPS), 0.5 * (1 - at / FADE));

  const place = {}; // landmark number → { x, y, z } in demo pixels, z toward the camera
  POINTS.forEach((id, k) => {
    const [x, y, z] = points[k];
    place[id] = { x: HIPS.x + x, y: HIPS.y + y, z: -z };
    pose[id] = { x: place[id].x / W, y: place[id].y / H, z: z / W, visibility: 1 };
  });
  const norm = (v) => {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  };
  // Fists: knuckles along the forearm, thumb side up
  for (const [e, w] of [[13, 15], [14, 16]]) {
    const [E, Wr] = [place[e], place[w]];
    const fd = norm({ x: Wr.x - E.x, y: Wr.y - E.y, z: Wr.z - E.z });
    const down = fd.y; // the part of "down" along the forearm, taken out to leave the little-finger side
    const across = norm({ x: -fd.x * down, y: 1.001 - fd.y * down, z: -fd.z * down });
    const hand = synthHand(Wr, fd, across, 46, 1);
    hands.push(hand.map((p) => ({ x: p.x / W, y: p.y / H, z: -(p.z - Wr.z) / W })));
  }

  // Zoom out: shrink the whole figure about a point a little below the middle of the frame
  const ZOOM = 0.78;
  const shrink = (p) => ({ ...p, x: 0.5 + (p.x - 0.5) * ZOOM, y: 0.54 + (p.y - 0.54) * ZOOM, ...(p.z === undefined ? {} : { z: p.z * ZOOM }) });
  const { face, blend: faceBlend } = synthFace(t, place[0].x - 640, place[0].y - 20 - 95);
  return { pose: pose.map(shrink), hands: hands.map((h) => h.map(shrink)), face: face.map(shrink), blend: faceBlend };
}
