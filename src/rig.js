// Turns pose landmarks into one 4×4 matrix per rig segment. Each matrix takes atlas coordinates
// (millimetres; +X subject's left, −Y forward, +Z up) to scene coordinates (canvas pixels; +X right,
// +Y up, +Z toward the camera), so the anatomy lands on the person in the picture.
//
// Depth: the pose model's z is only a rough hint. A limb's lean toward or away from the camera is taken
// from how much shorter than its true length it looks; z only decides which of the two ways it leans.

import { createPoseGuard } from './guard.js';

const v = (x, y, z) => [x, y, z];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const l = len(a);
  return l > 1e-9 ? mul(a, 1 / l) : [0, 1, 0];
};
const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const mid = (a, b) => lerp(a, b, 0.5);
const angle = (a, b) => Math.acos(clamp(dot(unit(a), unit(b)), -1, 1));

// Right-handed frame whose second axis is `axis` and whose first leans toward `ref`
function frame(axis, ref) {
  const y = unit(axis);
  let x = sub(ref, mul(y, dot(ref, y)));
  if (len(x) < 1e-6) x = Math.abs(y[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
  x = unit(sub(x, mul(y, dot(x, y))));
  return [x, y, cross(x, y)];
}

// Matrix (column-major, as three.js stores it) taking the atlas frame at `a` to the scene frame at `p`,
// stretched by `along` on the segment's axis and `across` on the other two
function segmentMatrix(atlas, a, scene, p, along, across) {
  const s = [across, along, across];
  const m = new Array(16).fill(0);
  // linear part L = Σ sᵢ · sceneᵢ ⊗ atlasᵢ
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let i = 0; i < 3; i++) sum += s[i] * scene[i][r] * atlas[i][c];
      m[c * 4 + r] = sum;
    }
  }
  for (let r = 0; r < 3; r++) m[12 + r] = p[r] - (m[r] * a[0] + m[4 + r] * a[1] + m[8 + r] * a[2]);
  m[15] = 1;
  return m;
}

// One Euro filter: steady at rest, quick to follow fast movement
class Smoother {
  constructor(minCutoff = 1.2, beta = 0.02) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.x = null;
    this.dx = 0;
    this.t = 0;
  }
  next(value, t) {
    if (this.x === null || t - this.t > 0.4 || t < this.t) {
      this.x = value;
      this.dx = 0;
      this.t = t;
      return value;
    }
    const dt = Math.max(t - this.t, 1e-3);
    const alpha = (cutoff) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    const dx = (value - this.x) / dt;
    this.dx += alpha(1) * (dx - this.dx);
    this.x += alpha(this.minCutoff + this.beta * Math.abs(this.dx)) * (value - this.x);
    this.t = t;
    return this.x;
  }
}

const POSE = {
  nose: 0, earL: 7, earR: 8, shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16,
  pinkyL: 17, pinkyR: 18, indexL: 19, indexR: 20, hipL: 23, hipR: 24, kneeL: 25, kneeR: 26,
  ankleL: 27, ankleR: 28, heelL: 29, heelR: 30, toeL: 31, toeR: 32,
};
// The visibility a pose landmark needs once the hand model has found that arm's hand (0.5 otherwise).
// Visibility is MediaPipe's chance that the point is in the picture and not covered, not how sure it is
// of the place: a covered elbow can be placed well and score low.
const VOUCHED = 0.25;

// [finger, its first hand landmark]: thumb 1–4, index 5–8, middle 9–12, ring 13–16, little 17–20
const FINGERS = [['thumb', 1], ['index', 5], ['middle', 9], ['ring', 13], ['little', 17]];
// How far a finger's joints bend, by the joint's name in the skeleton tree: back toward the back of the
// hand, and closed toward the palm, in degrees. The figures are the AAOS's normal ranges (Joint Motion:
// Method of Measuring and Recording, 1965) as commonly quoted; the original was not checked.
const range = (back, closed) => [(-back * Math.PI) / 180, (closed * Math.PI) / 180];
const FLEX = { metacarpophalangeal: range(45, 90), 'proximal interphalangeal': range(0, 100), 'distal interphalangeal': range(10, 90) };
// The thumb's: it closes across the palm, toward the little finger. Its first joint (a saddle at the
// wrist) is measured from where the thumb rests in the atlas, along that one slanted axis; the AAOS gives
// that joint as flexion 15, extension 20 and abduction 70 on separate axes, which does not carry over, so
// its range here is an estimate.
const THUMB_FLEX = { carpometacarpal: range(40, 57), metacarpophalangeal: range(0, 50), interphalangeal: range(20, 80) };
const apply = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);

// Typical width (mm) of each limb segment at its middle, skin included, for a body of the atlas's size
const GIRTH = { 'upper arm': 100, forearm: 85, thigh: 170, shank: 115 };

// Face landmarks that sit over the muscles of expression, by the feature they outline:
// [landmarks, how much they ride on the jaw]
const FACE_GROUPS = {
  mouth: [[0, 37, 267, 39, 269], 0, [61, 291], 0.5, [17, 84, 314, 181, 405], 1],
  chin: [[18, 200, 152], 1],
  browRight: [[70, 63, 105, 66, 107], 0],
  browLeft: [[300, 293, 334, 296, 336], 0],
  eyeRight: [[159, 160, 158, 145, 144, 153, 33, 133], 0],
  eyeLeft: [[386, 385, 387, 374, 373, 380, 263, 362], 0],
  other: [[9, 50, 280, 205, 425, 98, 327, 129, 358], 0],
};
const FACE_CONTROLS = []; // [landmark, on the jaw, group]
for (const [group, list] of Object.entries(FACE_GROUPS)) {
  for (let n = 0; n < list.length; n += 2) for (const index of list[n]) FACE_CONTROLS.push([index, list[n + 1], group]);
}

export function createRig(meta) {
  const J = meta.joints;
  const segIndex = Object.fromEntries(meta.segments.map((s, i) => [s.name, i]));
  const filters = new Map();
  const state = { scale: null, lengths: {}, girth: {}, toward: {}, eyeOpen: {} };

  // The soft parts of the face are moved by the landmarks on the lips, brows and eyelids. Each of those is
  // carried into the skull's own coordinates (atlas millimetres) and compared with where it rests in a
  // neutral face; what the jaw's own motion already accounts for is taken off, and the remainder is how far
  // the skin there has been pulled. The scene spreads that over the muscles lying under it.
  const rest = new Map(); // landmark → resting position in the skull
  function faceField(head, matrix, jawMove, open, blend) {
    const scale2 = head.along * head.along;
    const points = new Float32Array(FACE_CONTROLS.length * 3);
    const moves = new Float32Array(FACE_CONTROLS.length * 3);
    const groups = [];
    const marks = []; // which landmark each one is
    // A neutral face is learnt quickly while nothing is going on in it, and very slowly otherwise
    let busy = open > 0.04 ? 1 : 0;
    if (blend) for (const [name, score] of Object.entries(blend)) if (!/^eyeLook|^_neutral|^jaw/.test(name)) busy = Math.max(busy, score / 0.2);
    const rate = busy < 1 ? 0.06 : 0.0008;
    let count = 0;
    for (const [index, onJaw, group] of FACE_CONTROLS) {
      const p = head.face.at(index);
      if (!p) continue;
      const d = sub(p, head.face.nasion);
      const here = add(J.head.nasion, [0, 1, 2].map((c) => (matrix[c * 4] * d[0] + matrix[c * 4 + 1] * d[1] + matrix[c * 4 + 2] * d[2]) / scale2));
      let home = rest.get(index);
      if (!home) rest.set(index, (home = here));
      else if (busy < 1 || !onJaw || open < 0.04) rest.set(index, (home = lerp(home, here, rate)));
      // where the jaw's swing alone would have taken a point that rides on it
      const carried = onJaw ? lerp(home, apply(jawMove, home), onJaw) : home;
      let move = sub(here, carried);
      const far = len(move);
      if (far > 16) move = mul(move, 16 / far);
      // Depth is the landmarks' weakest reading: the skin may be pushed out (pursed lips) but never in,
      // where it would sink through the teeth and bone behind it (−Y is forward)
      move[1] = Math.min(0, move[1]) * 0.6;
      points.set(home, count * 3);
      moves.set(move, count * 3);
      groups.push(group);
      marks.push(index);
      count++;
    }
    return { count, points, moves, groups, marks };
  }
  const atlasForward = [0, -1, 0];
  const atlasLeft = [1, 0, 0];

  // solve({ pose, hands, face, blend }, w, h, seconds) → { matrices: number[16][] by segment index (null
  // where the picture gives nothing to go by), angles, centre, scale }
  const guard = createPoseGuard();
  function solve({ pose: poseSeen, hands, handsWorld, handedness, face, blend, mask, focal, world: worldSeen }, w, h, t) {
    // (a pose the face model contradicts gives way to the last one it did not: see guard.js)
    const { pose, world, held } = guard(poseSeen, worldSeen, face, w, h);
    // The camera: a pinhole on the picture's axis, `lensLength` pixels in front of the plane the hips are
    // in (z = 0), where one scene unit is one pixel. A point nearer the camera (z > 0) is seen further from
    // the picture's middle than it is, so a pixel and a depth together give a scene point (`lens`), and a
    // scene point gives back its pixel (`pixel`). An infinite length is a camera with no perspective.
    const lensLength = focal ?? 1e9;
    const out0 = { held };
    const lens = (p, z = p[2]) => [w / 2 + ((p[0] - w / 2) * (lensLength - z)) / lensLength, h / 2 + ((p[1] - h / 2) * (lensLength - z)) / lensLength, z];
    const pixel = (q) => [w / 2 + ((q[0] - w / 2) * lensLength) / (lensLength - q[2]), h / 2 + ((q[1] - h / 2) * lensLength) / (lensLength - q[2])];
    // the same pixel at another depth
    const atDepth = (q, z) => lens(pixel(q), z);
    const diag = Math.hypot(w, h);
    // A hand point's depth: the wrist's, plus how far the hand model puts the point in front of the wrist.
    // That comes in the picture's pixels, which are worth less the nearer the hand is, and nothing is
    // allowed right up against the camera, where the lens would blow it up across the whole picture.
    const handZ = (wrist, ahead) => Math.min(wrist + (ahead * Math.max(lensLength - wrist, 0)) / lensLength, lensLength * 0.85);
    const ghost = new Set(); // pose landmarks found to be a second claim on one hand (see the hand matching)
    // A wrist the hand model has a hand on is an arm that is in the picture, whatever visibility the pose
    // model gave it: for that wrist and its elbow a lower one will do (see the hand matching)
    const vouched = new Set();
    // (by presence where the model gives one: visibility takes several frames to climb after the arm moves,
    // 0.21 to 0.94 over ten frames on a wrist that had presence 0.98 from the first)
    const there = (i) => (pose[i].presence != null ? pose[i].presence > 0.5 : (pose[i].visibility ?? 1) > VOUCHED);
    const seen = (i) => !!pose && (vouched.has(i) ? there(i) : (pose[i].visibility ?? 1) > 0.5) && !ghost.has(i);
    const smooth = (id, raw) => raw.map((value, k) => {
      const key = `${id}/${k}`;
      if (!filters.has(key)) filters.set(key, new Smoother(k === 2 ? 0.5 : 1.2, k === 2 ? 0.004 : 0.02));
      // filtered in thousandths of the diagonal so the tuning does not depend on resolution
      return (filters.get(key).next((value / diag) * 1000, t) * diag) / 1000;
    });

    // A hand with no arm to hang it on: the hand model found it, but the pose model has no wrist for it
    // (only the hand is in the picture, or the arm is out of frame). It is drawn where its own landmarks
    // are, sized as it looks, and as far from the camera as that size puts it once the body's scale is
    // known. Which hand it is comes from the hand model (its "Right" is the person's right hand: checked
    // against a frame where the pose model had the same hand's wrist).
    const sideOf = (n) => (handedness?.[n] === 'Left' ? 'left' : handedness?.[n] === 'Right' ? 'right' : null);
    // ---------- Finger bones ----------
    // A finger bone keeps its length and ends on the line of sight through its landmark, so a finger
    // pointing toward the camera or away looks as short as the picture has it. That leaves two places a
    // bone-length away, one nearer the camera and one farther, which look exactly alike in the picture.
    // The hand's own build decides between them: a finger's joints are hinges that close toward the palm
    // and open hardly at all the other way (FLEX, by the joint each segment turns on in the skeleton
    // tree), so with the palm placed, a place that would bend a joint backward is out. Only when both are
    // within the joint's range does the hand model's depth choose, and it has to disagree clearly with
    // the last answer before that is changed. The thumb has limits of its own (THUMB_FLEX).
    // `chain` carries a finger's last bone: the way it points and the way its palm side faces.
    const fingerChain = (side, handMatrix, from, thumb = false) => {
      const j = J[side];
      const turn = (v) => unit([0, 1, 2].map((r) => handMatrix[r] * v[0] + handMatrix[4 + r] * v[1] + handMatrix[8 + r] * v[2]));
      // the palm's side of the hand, in the atlas: the side its resting fingers curl toward
      let palmSide = cross(sub(j.middleKnuckle, j.wrist), sub(j.indexKnuckle, j.pinkyKnuckle));
      if (dot(sub(j.middleTip, j.middleKnuckle), palmSide) < 0) palmSide = mul(palmSide, -1);
      if (thumb) {
        // The thumb closes toward the little finger and the palm together, and starts from its resting
        // direction rather than from the line of the wrist
        const first = meta.segments[segIndex[`${side} thumb 0`]];
        const along = turn(sub(first.b, first.a));
        const closing = turn(add(mul(unit(sub(j.pinkyKnuckle, j.indexKnuckle)), 0.8), mul(unit(palmSide), 0.6)));
        return { along, palm: unit(sub(closing, mul(along, dot(closing, along)))), limits: THUMB_FLEX };
      }
      const along = unit(sub(from, apply(handMatrix, j.wrist)));
      const palm = turn(palmSide);
      return { along, palm: unit(sub(palm, mul(along, dot(palm, along)))), limits: FLEX };
    };
    const fingerEnd = (name, from, spot, length, shownWay, chain) => {
      const flat = add(from, mul(unit(shownWay), length));
      let end = flat;
      if (lensLength < 1e8) {
        const base = [spot[0], spot[1], 0];
        const slope = [-(spot[0] - w / 2) / lensLength, -(spot[1] - h / 2) / lensLength, 1];
        const gap = sub(base, from);
        const a = dot(slope, slope);
        const b = 2 * dot(slope, gap);
        const root = b * b - 4 * a * (dot(gap, gap) - length * length);
        const place = (z) => add(base, mul(slope, z));
        if (root > 0) {
          const pick = (sign) => place(-b / (2 * a) + (sign * Math.sqrt(root)) / (2 * a));
          const was = state.toward[name] ?? (shownWay[2] >= 0 ? 1 : -1);
          let toward = shownWay[2] * was < -0.15 * length ? -was : was;
          const range = chain?.limits[meta.segments[segIndex[name]].joint];
          if (range) {
            // how far outside the joint's range each place would bend it
            const outside = (sign) => {
              const d = unit(sub(pick(sign), from));
              const bend = Math.atan2(dot(d, chain.palm), dot(d, chain.along));
              return Math.max(range[0] - bend, bend - range[1], 0);
            };
            const [near, far] = [outside(1), outside(-1)];
            if (Math.abs(near - far) > 0.05) toward = near < far ? 1 : -1;
          }
          // (never the place right up against the lens, if the other one is clear of it)
          if (pick(toward)[2] > lensLength * 0.8) toward = -toward;
          state.toward[name] = toward;
          end = pick(toward);
        } else {
          // too short to reach the line: it points at the nearest place on it
          end = add(from, mul(unit(sub(place(-b / (2 * a)), from)), length));
        }
        // (a bone that would end up against the lens is turned to lie across the view instead)
        if (end[2] > lensLength * 0.8) end = add(from, mul(unit([shownWay[0], shownWay[1], 0]), length));
      }
      if (chain) {
        // the next bone hangs on this one: its palm side goes round with it
        const d = unit(sub(end, from));
        const bend = Math.atan2(dot(d, chain.palm), dot(d, chain.along));
        const palm = add(mul(chain.palm, Math.cos(bend)), mul(chain.along, -Math.sin(bend)));
        chain.along = d;
        chain.palm = unit(sub(palm, mul(d, dot(palm, d))));
      }
      return end;
    };
    // How big a hand looks: pixels to the atlas millimetre, by its palm's length (wrist to middle knuckle) and
    // its width (index to little knuckle). `shown(a, b)` is how far apart two of its points are in the picture.
    // A hand tilted out of the plane of the picture looks shorter than it is. The hand model's points in
    // metres say by how much — each length lying flat over that length in full — and that is taken out
    // (its flat picture points barely show it: 14° on a palm these had at 46°). Only the tilt is taken
    // from them: the hand they describe is not one size (its palm 86 to 117 mm on one person over ten
    // frames). Each measure counts by how flat it lies, down to a third, past which it is mostly noise.
    // Without those points it is the larger of the two measures, the less tilted as a rule.
    const handLooks = (hand, side, shown) => {
      const j = J[side];
      const world = handsWorld?.[hands?.indexOf(hand) ?? -1];
      const measures = [
        [0, 9, len(sub(j.middleKnuckle, j.wrist))],
        [5, 17, len(sub(j.indexKnuckle, j.pinkyKnuckle))],
      ].map(([a, b, atlas]) => {
        const full = world?.[a] && world?.[b] ? Math.hypot(world[a].x - world[b].x, world[a].y - world[b].y, world[a].z - world[b].z) : 0;
        return [shown(a, b) / atlas, full > 1e-6 ? Math.max(Math.hypot(world[a].x - world[b].x, world[a].y - world[b].y) / full, 1 / 3) : null];
      });
      if (measures.some(([, flat]) => flat === null)) return Math.max(...measures.map(([looks]) => looks));
      return measures.reduce((sum, [looks, flat]) => sum + looks * flat, 0) / measures.reduce((sum, [, flat]) => sum + flat * flat, 0);
    };
    // `nearest`: a depth the hand is no further away than (the pose model's for this wrist, where it has one)
    const freeHand = (to, hand, side, nearest = null) => {
      const j = J[side];
      const atlasKnuckles = sub(j.indexKnuckle, j.pinkyKnuckle);
      const atlasPalm = sub(j.middleKnuckle, j.wrist);
      const at = (i) => smooth(`${side}free${i}`, [hand[i].x * w, (1 - hand[i].y) * h, -(hand[i].z ?? 0) * w]);
      const shown = (a, b) => Math.hypot(at(a)[0] - at(b)[0], at(a)[1] - at(b)[1]);
      const looks = handLooks(hand, side, shown);
      if (!(looks > 0)) return null;
      // How big the hand looks says how far away it is — at the furthest. A hand tilted out of the plane of
      // the picture looks smaller than it is and never bigger, so its size can only put it too far: one
      // cupping a cheek, its palm a quarter short, was drawn 16 cm behind the shoulders, at the nape of the
      // neck, while the pose model had that wrist level with the ears, where it was. So the hand is taken
      // no further off than the pose model has its wrist.
      const bySize = state.scale && lensLength < 1e8 ? clamp(lensLength * (1 - state.scale / looks), -lensLength * 0.5, lensLength * 0.8) : 0;
      const depth = nearest == null ? bySize : Math.max(bySize, Math.min(smooth(`${side}freeNear`, [0, 0, nearest])[2], lensLength * 0.8));
      const H = (i) => lens(at(i), handZ(depth, at(i)[2]));
      const [wrist, index, middle, pinky] = [H(0), H(5), H(9), H(17)];
      const palm = sub(middle, wrist);
      // The palm is as long as it looks and as wide as it looks (within reason): one size for both, taken
      // from the larger, put the knuckles past where the picture has them whenever a hand was narrower
      // or shorter than the atlas's
      const size = len(palm) / len(atlasPalm);
      const wide = clamp(len(sub(index, pinky)) / len(atlasKnuckles), size * 0.8, size * 1.25);
      const handMatrix = segmentMatrix(frame(atlasPalm, atlasKnuckles), j.wrist, frame(palm, sub(index, pinky)), wrist, size, wide);
      to.matrices[segIndex[`${side} hand`]] = handMatrix;
      let curl = 0; // how far the fingers are closed, which is what colours the hand's muscles
      for (const [finger, first] of FINGERS) {
        if (finger !== 'thumb') curl += angle(sub(H(first + 2), H(first + 1)), sub(H(first), H(0))) / 4;
        let from = null;
        let chain = null;
        for (let n = 0; n < 3; n++) {
          const name = `${side} ${finger} ${n}`;
          const seg = meta.segments[segIndex[name]];
          from ??= apply(handMatrix, seg.a);
          const shownWay = sub(H(first + n + 1), H(first + n));
          if (len(shownWay) < 1e-6) break;
          const length = len(sub(seg.b, seg.a)) * size;
          if (!n) chain = fingerChain(side, handMatrix, from, finger === 'thumb');
          const end = fingerEnd(name, from, pixel(H(first + n + 1)), length, shownWay, chain);
          const way = sub(end, from);
          to.matrices[segIndex[name]] = segmentMatrix(frame(sub(seg.b, seg.a), atlasKnuckles), seg.a, frame(way, sub(index, pinky)), from, size, wide);
          from = end;
        }
      }
      to.angles[`${side} grip`] = curl;
      return { wrist, size };
    };
    // the segments a hand is made of (everything else of the body is hidden while only hands are drawn)
    const handParts = (side) => [`${side} hand`, ...FINGERS.flatMap(([finger]) => [0, 1, 2].map((n) => `${side} ${finger} ${n}`))];
    if (!pose || !seen(POSE.shoulderL) || !seen(POSE.shoulderR)) {
      // No body to speak of: whatever hands there are, on their own
      const alone = { matrices: meta.segments.map(() => null), angles: {} };
      const kept = new Set();
      (hands ?? []).forEach((hand, n) => {
        const side = sideOf(n) ?? (kept.has('right hand') ? 'left' : 'right');
        if (kept.has(`${side} hand`)) return;
        const drawn = freeHand(alone, hand, side);
        if (!drawn) return;
        handParts(side).forEach((name) => kept.add(name));
        alone.centre ??= drawn.wrist;
        alone.scale ??= drawn.size;
      });
      if (kept.size) alone.hidden = new Set(meta.segments.map((seg) => seg.name).filter((name) => !kept.has(name)));
      return alone;
    }
    // Undoing the lens. The pose model gives its landmarks twice: in the picture, where the lens's
    // perspective has already made near things big, and as a 3D reconstruction of the body (`world`:
    // metres about the middle of the hips, x to the picture's right, y down, z away from the camera).
    // The reconstruction has no perspective in it, but seen back through the lens it misses the picture by
    // a good tenth of the frame, so the skeleton cannot simply be posed on it. What it is good for is
    // depth. So each landmark stays on the line of sight through its place in the picture, and the
    // reconstruction says how far along that line it is: a pixel and a depth, through the lens, is a point
    // in space with the perspective taken out. The scene is then drawn through the same lens.
    // That needs the pixels a metre covers at the hips' depth. The reconstruction, moved in front of the
    // camera to where it best falls on the picture —
    //   f·(X + tx) = u·(Z + tz),   f·(Y + ty) = v·(Z + tz)      (u, v: pixels from the picture's middle)
    // — gives a first answer (f / tz), and the shoulders a better one: the scale at which, put on their
    // lines of sight at their depths, they are as far apart as the reconstruction has them.
    let body = null;
    let metre = 0; // pixels to the metre in the hips' plane
    if (world && focal) {
      const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      const rhs = [0, 0, 0];
      let used = 0;
      const row = (r, value, weight) => {
        for (let a = 0; a < 3; a++) {
          rhs[a] += weight * r[a] * value;
          for (let b = 0; b < 3; b++) m[a][b] += weight * r[a] * r[b];
        }
      };
      for (let i = 0; i < pose.length && i < world.length; i++) {
        // The body's own joints decide (shoulders to ankles). The eleven points on the face sit close
        // together and would otherwise outvote two shoulders, fitting the camera to the head and leaving
        // the body the wrong size; they only steady the answer.
        const weight = (pose[i].visibility ?? 1) * (i < 11 ? 0.03 : i > 16 && i < 23 ? 0.2 : 1);
        if (!Number.isFinite(world[i].x + world[i].y + world[i].z)) continue;
        if ((pose[i].visibility ?? 1) < 0.5 || pose[i].x < -0.05 || pose[i].x > 1.05 || pose[i].y < -0.05 || pose[i].y > 1.05) continue;
        const u = (pose[i].x - 0.5) * w;
        const v = (pose[i].y - 0.5) * h;
        row([focal, 0, -u], u * world[i].z - focal * world[i].x, weight);
        row([0, focal, -v], v * world[i].z - focal * world[i].y, weight);
        if (i >= 11) used++;
      }
      const det3 = (a) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
      const d = det3(m);
      if (used >= 2 && Math.abs(d) > 1e-9 * Math.abs(m[0][0] * m[1][1] * m[2][2])) {
        const [tx, ty, tz] = [0, 1, 2].map((c) => det3(m.map((r, a) => r.map((value, b) => (b === c ? rhs[a] : value)))) / d);
        if (tz > 0.2 && tz < 12) {
          // the hips' plane is drawn pixel for pixel, so this many pixels are a metre there
          let perMetre = focal / tz;
          const [a, b] = [POSE.shoulderL, POSE.shoulderR];
          const apart = Math.hypot(world[a].x - world[b].x, world[a].y - world[b].y, world[a].z - world[b].z);
          const across = Math.sqrt(Math.max(0, apart * apart - (world[a].z - world[b].z) ** 2)); // without depth
          if (seen(a) && seen(b) && across > apart * 0.6) {
            // (turned well side-on the shoulders say little, and the first answer stands)
            const from = (i) => [(pose[i].x - 0.5) * w, (pose[i].y - 0.5) * h];
            for (let pass = 0; pass < 4; pass++) {
              const at = (i) => from(i).map((c) => c * (1 + (perMetre * world[i].z) / focal));
              const [p, q] = [at(a), at(b)];
              perMetre = Math.hypot(p[0] - q[0], p[1] - q[1]) / across;
            }
          }
          const eased = filters.get('metre') ?? filters.set('metre', new Smoother(1.0, 0.02)).get('metre');
          perMetre = (metre = (eased.next((perMetre / diag) * 1000, t) * diag) / 1000);
          body = (i) => lens([pose[i].x * w, (1 - pose[i].y) * h, 0], -perMetre * world[i].z);
          out0.camera = [tx, ty, tz];
        }
      }
    }
    // With the reconstruction placed, a landmark is a point in the scene. Without it (the demo, or no fit)
    // it is a pixel and a rough depth, which `lens` turns into one.
    const P = (i) => smooth(i, body ? body(i) : [pose[i].x * w, (1 - pose[i].y) * h, -(pose[i].z ?? 0) * w]);
    // a landmark moved to another depth along its line of sight
    const place = body ? (p, z = p[2]) => atDepth(p, z) : lens;
    const out = { matrices: meta.segments.map(() => null), angles: {}, ...out0 };
    const put = (name, m) => (out.matrices[segIndex[name]] = m);
    const get = (name) => out.matrices[segIndex[name]];

    const SL0 = P(POSE.shoulderL);
    const SR0 = P(POSE.shoulderR);
    // Hips count only when they are really in the picture: close to the camera the pose model still guesses
    // them, somewhere below the frame, and a trunk built on that guess leans wildly
    const inFrame = (i) => pose[i].y > 0 && pose[i].y < 1 && pose[i].x > -0.1 && pose[i].x < 1.1;
    const hipsSeen = seen(POSE.hipL) && seen(POSE.hipR) && inFrame(POSE.hipL) && inFrame(POSE.hipR);

    // Pixels per millimetre, from the shoulder width; it only shrinks slowly, so turning side-on (which
    // narrows the shoulders in the picture) does not shrink the whole body
    const atlasShoulderWidth = len(sub(J.left.shoulder, J.right.shoulder));
    const measured = len(sub(SL0, SR0)) / atlasShoulderWidth;
    if (body) {
      // On the reconstruction the size is known outright: its shoulders are so many metres apart whichever
      // way they are turned, and the camera's distance says how many pixels a metre is. Only the person's
      // build against the atlas's is left to learn, and that does not change, so it is averaged slowly.
      const [a, b] = [world[POSE.shoulderL], world[POSE.shoulderR]];
      const build = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / atlasShoulderWidth; // metres per atlas millimetre
      state.build = state.build == null ? build : state.build + (build - state.build) * 0.03;
      state.scale = metre * state.build;
      // That is the scale in the hips' plane. With the hips out of the picture the trunk is not hung from
      // them but drawn at the shoulders (see the trunk, below), and the shoulders of someone leaning in to
      // the camera are well in front of their hips, where everything looks bigger. The body is then the
      // size it looks there: measured at the hips it came out a fifth too small against its own arms,
      // hands and head, which were stretched and pushed toward the camera to make up for it.
      if (!hipsSeen && lensLength < 1e8) state.scale *= lensLength / (lensLength - clamp((SL0[2] + SR0[2]) / 2, -lensLength, lensLength * 0.6));
    } else state.scale = state.scale === null ? measured : Math.max(measured, state.scale * 0.998);
    // The face gives a second reading of the same scale that does not depend on how the shoulders are
    // turned (its height survives a turn of the head, its width a nod). Head and body belong to one
    // skeleton, so the body may not stay much bigger than the head says — as it would when stepping back.
    if (!body && face && [10, 168, 152, 234, 454].every((i) => face[i])) {
      const px = (i) => [face[i].x * w, face[i].y * h, 0];
      const byWidth = len(sub(px(454), px(234))) / (len(sub(J.head.earLeft, J.head.earRight)) * 1.04);
      const byHeight = len(sub(px(168), px(152))) / (len(sub(J.head.nasion, J.head.chin)) * 1.08);
      state.scale = Math.max(measured, Math.min(state.scale, Math.max(byWidth, byHeight) * 1.15));
    }
    const k = state.scale;

    // ---------- Trunk ----------
    const shoulders0 = mid(SL0, SR0);
    const atlasTorso = len(sub(J.spine.shoulders, J.spine.hips));
    let HL;
    let HR;
    if (hipsSeen) {
      HL = P(POSE.hipL);
      HR = P(POSE.hipR);
    } else {
      // Hips out of frame: a level pelvis straight below the shoulders
      // (below where the shoulders will be once they are brought to the hips' depth, which is not
      // straight below where they are now: through a lens the two differ, and the trunk would slant)
      const above = body ? pixel(shoulders0) : shoulders0;
      const hipsMid = [above[0], above[1] - atlasTorso * k, 0];
      const half = (len(sub(J.left.hip, J.right.hip)) * k) / 2;
      const side = Math.sign(SL0[0] - SR0[0]) || 1;
      HL = add(hipsMid, v(side * half, 0, 0));
      HR = add(hipsMid, v(-side * half, 0, 0));
    }
    const hips = [(HL[0] + HR[0]) / 2, (HL[1] + HR[1]) / 2, 0];
    HL = [HL[0], HL[1], HL[2] - (HL[2] + HR[2]) / 2 + 0];
    HR = [HR[0], HR[1], -HL[2]];
    // The trunk leans in depth like a limb: seen shorter than it is, it must be bending toward the camera
    // (or away, when the pose model says the shoulders are well behind the hips)
    const facing = SL0[0] >= SR0[0] ? 1 : -1; // +1: chest toward the camera
    const flat = [shoulders0[0] - hips[0], shoulders0[1] - hips[1], 0];
    const seenTorso = len(flat);
    // The trunk's own length is learnt as the longest it has looked lately. It used to jump straight to any
    // longer reading, so it sat on the peaks of a reading that wobbles (the scale breathes by half a
    // percent as the demo's runner bounces) and the trunk came out a little short on every frame between
    // them. Now it climbs toward a longer reading a twentieth of the way each frame.
    const looks = clamp(seenTorso / (atlasTorso * k), 0.85, 1.4);
    const learnt = state.lengths.torso ?? looks;
    state.lengths.torso = looks > learnt ? learnt + (looks - learnt) * 0.05 : Math.max(looks, learnt * 0.9995);
    const trueTorso = atlasTorso * k * state.lengths.torso;
    const back = hipsSeen && shoulders0[2] * facing < -0.12 * w;
    // (the reconstruction already says how far forward the shoulders are)
    // The lean is the square root of a shortfall, so near upright it is wildly sensitive: a trunk seen half
    // a percent short of its length would lean 6 degrees, and the demo's runner, whose trunk sways a
    // little from side to side and so changes length by that much, had its chest rocking 4 degrees
    // with every step, the breastbone bobbing up and down on it. A shortfall under 1% is no lean at all,
    // and it counts in full only from 5%.
    const short = 1 - seenTorso / trueTorso;
    const sure = clamp((short - 0.01) / 0.04, 0, 1);
    const lean = body ? (hipsSeen ? shoulders0[2] : 0) : !hipsSeen || short <= 0 ? 0 : Math.sqrt(trueTorso * trueTorso - seenTorso * seenTorso) * sure * sure * (3 - 2 * sure) * facing * (back ? -1 : 1);
    const shoulders = place(shoulders0, lean);
    // Landmarks above the hips keep their own depth differences but ride on the leaning trunk
    const lift = shoulders[2] - shoulders0[2];
    const U = (i) => {
      const p = P(i);
      return place(p, p[2] + lift);
    };
    const Q = (i) => place(P(i)); // a landmark below the hips, at its own depth
    const SL = place(SL0, SL0[2] + lift);
    const SR = place(SR0, SR0[2] + lift);
    const spineUp = unit(sub(shoulders, hips));
    // The pelvis tips less than the chest does: the lower back takes up the difference
    const tip = Math.acos(clamp(spineUp[1], -1, 1));
    const upright = tip < 1.2 ? 0.7 : 0;
    const pelvisUp = unit(add(spineUp, [0, upright, 0]));
    const chestUp = unit(sub(mul(spineUp, 2 * dot(spineUp, pelvisUp)), pelvisUp));
    const chestFrame = frame(chestUp, sub(SL, SR));
    const pelvisFrame = frame(pelvisUp, sub(HL, HR));
    const atlasTrunk = frame([0, 0, 1], atlasLeft);
    const chestForward = cross(chestFrame[0], chestFrame[1]);
    const pelvisForward = cross(pelvisFrame[0], pelvisFrame[1]);
    const chest = segmentMatrix(atlasTrunk, J.spine.shoulders, chestFrame, shoulders, k, k);
    const pelvis = segmentMatrix(atlasTrunk, J.spine.hips, pelvisFrame, hips, k, k);
    put('chest', chest);
    put('pelvis', pelvis);
    // A stretch of spine between two blocks: from the top of the lower one to the bottom of the upper one
    const bridge = (name, atlasA, atlasB, lower, upper, lateral) => {
      const from = apply(lower, atlasA);
      const to = apply(upper, atlasB);
      const along = clamp(len(sub(to, from)) / len(sub(atlasB, atlasA)), 0.4 * k, 2.5 * k);
      put(name, segmentMatrix(frame(sub(atlasB, atlasA), atlasLeft), atlasA, frame(sub(to, from), lateral), from, along, k));
    };
    bridge('waist', J.spine.pelvisTop, J.spine.chestBase, pelvis, chest, add(chestFrame[0], pelvisFrame[0]));
    out.angles.flex = Math.acos(clamp(dot(chestUp, pelvisUp), -1, 1)) * Math.sign(dot(chestUp, pelvisForward) || 1);

    // A limb segment from scene point `from` toward landmark `to`: it keeps its true length when the
    // picture shows it shorter (it must be leaning in depth) and stretches when the picture shows it longer.
    // People are not built like the atlas, so each segment's true length is learnt. It starts at the
    // atlas's proportion, grows at once when the picture shows it longer, and otherwise drifts down toward
    // the longest it has looked recently, never below 80%.
    // `fix(end)` may move the end in depth (to keep an arm out of the trunk, say).
    const reach = (name, from, to, atlasLength, scale, fix, direct = false, prefer = null) => {
      // A finger bone (see fingerEnd): `direct` is its finger's chain
      if (direct) {
        const way = sub(to, from);
        if (len(way) > 1e-6) return { end: fingerEnd(name, from, pixel(to), atlasLength * scale, way, direct === true ? null : direct), along: scale };
      }
      // Posed on the 3D reconstruction, the bone simply goes to its landmark, as long as that leaves it
      // a length a skeleton could have.
      if (body) {
        const way = sub(to, from);
        const far = len(way);
        if (far > 1e-6) {
          const full = atlasLength * scale;
          const length = clamp(far, full * 0.8, full * 1.6);
          let end = to;
          if (length !== far) {
            // Too long or too short for a bone: the depth is what is wrong, not the place in the picture,
            // so the end slides along its line of sight to where the bone does fit (the nearer of the
            // two such places), or, if it cannot reach the line at all, to the line's nearest point.
            const at = pixel(to);
            const base = [at[0], at[1], 0];
            const slope = [-(at[0] - w / 2) / lensLength, -(at[1] - h / 2) / lensLength, 1];
            const gap = sub(base, from);
            const a = dot(slope, slope);
            const b = 2 * dot(slope, gap);
            const root = b * b - 4 * a * (dot(gap, gap) - length * length);
            const middle = -b / (2 * a);
            const z = root > 0 ? middle + Math.sign(to[2] - middle || 1) * (Math.sqrt(root) / (2 * a)) : middle;
            end = add(base, mul(slope, z));
          }
          if (fix) end = atDepth(end, fix(end)[2]);
          return { end, along: len(sub(end, from)) / atlasLength };
        }
      }
      // The end of the bone is somewhere on the line of sight through its landmark's pixel. That line is
      // R(z) = base + z·slope, and the bone reaches from `from` to wherever on it is one bone-length away.
      const at = pixel(to);
      const base = [at[0], at[1], 0];
      const slope = [-(at[0] - w / 2) / lensLength, -(at[1] - h / 2) / lensLength, 1];
      const gap = sub(base, from);
      const a = dot(slope, slope);
      const b = 2 * dot(slope, gap);
      const nearestZ = -b / (2 * a);
      // the shortest the bone could be and still reach that line of sight
      const least = len(add(gap, mul(slope, nearestZ)));
      const ratio = clamp(least / (atlasLength * scale), 0.8, 1.6);
      state.lengths[name] = Math.max(ratio, (state.lengths[name] ?? 1) * 0.9995);
      const trueLength = atlasLength * scale * state.lengths[name];
      // Toward the camera or away: the landmarks' own depth decides, but it has to disagree clearly with
      // the last answer before the segment is flipped, or it would flicker whenever the two are level
      const dz = to[2] - from[2];
      const was = state.toward[name] ?? (dz >= 0 ? 1 : -1);
      let toward = dz * was < -0.12 * trueLength ? -was : was;
      // …unless something better than the landmarks' depth says how far away the end is (`prefer`, a
      // depth): then whichever of the two places is nearer that depth
      // It only ever says "nearer": a hand that looks big must be close, but one that looks small may
      // just be a small hand, or one turned edge-on.
      if (prefer != null && prefer - nearestZ > 0.18 * lensLength) toward = 1;
      state.toward[name] = toward;
      const reachable = trueLength * trueLength - least * least;
      let end;
      if (reachable > 0) {
        // two places on the line are a bone-length away: the nearer to the camera, or the further
        end = add(base, mul(slope, nearestZ + (toward * Math.sqrt(reachable)) / Math.sqrt(a)));
      } else {
        // The picture shows the bone longer than it is: it stretches to the line of sight — but not far
        // beyond what a skeleton allows (an arm held at the camera does look much bigger), past which
        // the landmark is wrong and the bone only points its way
        end = add(base, mul(slope, nearestZ));
        const longest = atlasLength * scale * 2.8;
        if (least > longest) end = add(from, mul(sub(end, from), longest / least));
      }
      if (fix) end = atDepth(end, fix(end)[2]);
      return { end, along: len(sub(end, from)) / atlasLength };
    };
    // scale: pixels per millimetre across the segment (the hand and fingers have their own, since a hand
    // held toward the camera looks bigger than the body's scale makes it)
    const limb = (name, atlasA, atlasB, atlasRef, from, to, ref, scale = k, fix = null, direct = false, prefer = null) => {
      const { end, along } = reach(name, from, to, len(sub(atlasB, atlasA)), scale, fix, direct, prefer);
      const kind = name.replace(/^(left|right) /, '');
      if (mask && GIRTH[kind]) fitGirth(name, GIRTH[kind], from, end);
      put(name, segmentMatrix(frame(sub(atlasB, atlasA), atlasRef), atlasA, frame(sub(end, from), ref), from, along, scale * (state.girth[name] ?? 1)));
      return end;
    };
    // How thick a limb is, measured on the person's silhouette: at three places along the segment, walk
    // out to both edges of the silhouette. A place is skipped when no edge turns up within reach — the limb
    // is in front of the body, or of another limb — so only clean measurements count.
    function fitGirth(name, atlasWidth, from, end) {
      const inside = (x, y) => {
        const mx = Math.round((x / w) * mask.width);
        const my = Math.round((1 - y / h) * mask.height);
        return mx >= 0 && my >= 0 && mx < mask.width && my < mask.height && mask.data[my * mask.width + mx] > 0.5;
      };
      const flatAxis = [end[0] - from[0], end[1] - from[1]];
      const length = Math.hypot(...flatAxis);
      const expected = atlasWidth * k;
      if (length < expected * 1.2) return; // pointing at the camera: no side view to measure
      const normal = [-flatAxis[1] / length, flatAxis[0] / length];
      const widths = [];
      for (const along of [0.35, 0.5, 0.65]) {
        const p = [from[0] + flatAxis[0] * along, from[1] + flatAxis[1] * along];
        if (!inside(p[0], p[1])) continue;
        let total = 0;
        for (const sign of [1, -1]) {
          let r = 0;
          while (r < expected && inside(p[0] + normal[0] * sign * r, p[1] + normal[1] * sign * r)) r += 1.5;
          total = r >= expected ? NaN : total + r;
        }
        if (!Number.isNaN(total)) widths.push(total);
      }
      if (widths.length < 2) return;
      widths.sort((a, b) => a - b);
      const target = clamp(widths[Math.floor(widths.length / 2)] / expected, 0.7, 1.7);
      state.girth[name] = (state.girth[name] ?? 1) + (target - (state.girth[name] ?? 1)) * 0.2;
    }
    // Arms do not pass through the body. The trunk is taken as a rounded slab — widest at the breastbone,
    // falling away toward the sides — and a point of the arm found inside it is moved straight toward the
    // camera until it is outside, which leaves it where the picture shows it. Only when the chest faces the
    // camera: seen from behind, an arm in front of the body is hidden anyway.
    const trunkLength = len(sub(shoulders, hips));
    const trunkHalfWidth = 165 * k;
    const outOfTrunk = (p, room = 45) => {
      if (chestForward[2] < 0.35) return p;
      const rel = sub(p, shoulders);
      const down = -dot(rel, spineUp);
      const side = dot(rel, chestFrame[0]) / trunkHalfWidth;
      if (down < -0.08 * trunkLength || down > 1.1 * trunkLength || Math.abs(side) >= 1) return p;
      const surface = (135 * Math.sqrt(1 - side * side) + room) * k; // ahead of the shoulder joints
      const short = surface - dot(rel, chestForward);
      return short > 0 ? add(p, [0, 0, short / chestForward[2]]) : p;
    };
    // The part of `a` at right angles to `axis`, or `fallback` when there is too little of it to trust
    const across = (a, axis, fallback) => {
      const u = unit(axis);
      const p = sub(a, mul(u, dot(a, u)));
      const trust = clamp(len(p) / (len(a) * 0.35 + 1e-9), 0, 1);
      const f = sub(fallback, mul(u, dot(fallback, u)));
      return add(mul(unit(p), trust), mul(unit(f), 1 - trust));
    };
    const direction = (name, atlasVector) => {
      const m = get(name);
      return [0, 1, 2].map((r) => m[r] * atlasVector[0] + m[4 + r] * atlasVector[1] + m[8 + r] * atlasVector[2]);
    };

    // Each detected hand goes to the arm whose wrist it is nearest; the hand model's own left/right label
    // is not used, so a mislabelled hand still lands on the right arm, the right way round
    const handOf = {};
    // One hand can come back twice, once as "Left" and once as "Right", the two sets of landmarks all but
    // on top of each other; and the pose model can put both wrists on that one hand. Drawn, that was a
    // second, ghost hand beside the real one. The second copy is dropped; and where both wrists sit
    // within a palm of each other on a single found hand, it goes to the arm whose wrist is the surer
    // (the nearer, if they are equally sure) and the other wrist is taken as not seen.
    const palmSpan = (hand) => Math.hypot((hand[9].x - hand[0].x) * w, (hand[9].y - hand[0].y) * h);
    const twice = new Set();
    (hands ?? []).forEach((hand, n) => {
      for (const other of hands.slice(0, n)) {
        if (twice.has(other)) continue;
        const off = hand.reduce((sum, p, i) => sum + Math.hypot((p.x - other[i].x) * w, (p.y - other[i].y) * h), 0) / hand.length;
        if (off < 0.3 * palmSpan(other)) twice.add(hand);
      }
    });
    const found = (hands ?? []).filter((hand) => !twice.has(hand));
    // The pose model gives an arm held up by the head a low visibility (an elbow at 0.34 to 0.46 and a
    // wrist at 0.41 on five captured frames: covered by the head or the hand, or just off the edge) while
    // putting it in the right place, and the hand model finds the hand right
    // on that wrist. Thrown out at 0.5, such an arm was drawn with a made-up elbow hanging from the shoulder,
    // which bent the wrist a right angle to reach a hand raised beside the face, or with no forearm at all.
    // So a hand found on a wrist the pose model gives some visibility lowers the bar for that arm.
    if (pose) {
      for (const hand of found) {
        let best = null;
        for (const side of ['L', 'R']) {
          const i = POSE['wrist' + side];
          if (!there(i)) continue;
          const d = Math.hypot((hand[0].x - pose[i].x) * w, (hand[0].y - pose[i].y) * h);
          if (d < 0.15 * diag && (!best || d < best.d)) best = { side, d };
        }
        if (best) {
          for (const part of ['wrist', 'elbow']) vouched.add(POSE[part + best.side]);
          (state.vouch ??= {})[best.side] = { t, x: hand[0].x, y: hand[0].y };
        }
      }
      // The hand model drops a hand for a frame or two (a fist most of all), and the arm went with it each
      // time: the hand's word holds for half a second while the pose wrist stays where the hand was
      for (const side of ['L', 'R']) {
        const last = state.vouch?.[side];
        const i = POSE['wrist' + side];
        if (!last || vouched.has(i) || t - last.t > 0.5 || !there(i)) continue;
        if (Math.hypot((last.x - pose[i].x) * w, (last.y - pose[i].y) * h) < 0.15 * diag) for (const part of ['wrist', 'elbow']) vouched.add(POSE[part + side]);
      }
    }
    if (pose && seen(POSE.wristL) && seen(POSE.wristR)) {
      const [l, r] = [POSE.wristL, POSE.wristR];
      const from = (hand, i) => Math.hypot(hand[0].x * w - pose[i].x * w, hand[0].y * h - pose[i].y * h);
      const near = found.filter((hand) => from(hand, l) < 0.15 * diag || from(hand, r) < 0.15 * diag);
      if (near.length === 1 && Math.hypot((pose[l].x - pose[r].x) * w, (pose[l].y - pose[r].y) * h) < 0.8 * palmSpan(near[0])) {
        const sure = (pose[l].visibility ?? 1) - (pose[r].visibility ?? 1);
        const left = Math.abs(sure) > 0.1 ? sure > 0 : from(near[0], l) < from(near[0], r);
        const side = left ? 'Right' : 'Left'; // the side that is not there
        for (const part of ['wrist', 'pinky', 'index']) ghost.add(POSE[part + side[0]]);
      }
    }
    for (const hand of found) {
      let best = null;
      for (const side of ['left', 'right']) {
        const i = POSE[side === 'left' ? 'wristL' : 'wristR'];
        if (!seen(i)) continue;
        const d = Math.hypot(hand[0].x * w - pose[i].x * w, hand[0].y * h - pose[i].y * h);
        if (d < 0.15 * diag && (!best || d < best.d)) best = { side, d };
      }
      if (best && !(handOf[best.side]?.d < best.d)) handOf[best.side] = { hand, d: best.d };
    }

    const armed = new Set(); // hands that an arm carries
    const handCut = (hand) => hand.filter((p) => p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1).length > 2;
    state.handBuild ??= 1.25;
    for (const side of ['left', 'right']) {
      const L = side === 'left';
      const j = J[side];
      const idx = (name) => POSE[name + (L ? 'L' : 'R')];
      const S = L ? SL : SR;

      // Collarbone and shoulder blade swing about the breastbone to follow the shoulder: a shrug, a reach
      // forward, an arm raised overhead
      {
        const from = apply(chest, j.collar);
        const along = clamp(len(sub(S, from)) / len(sub(j.shoulder, j.collar)), 0.7 * k, 1.4 * k);
        put(`${side} shoulder girdle`, segmentMatrix(frame(sub(j.shoulder, j.collar), [0, 0, 1]), j.collar, frame(sub(S, from), chestUp), from, along, k));
      }

      // Arm. What is drawn is an arm that is in the picture, whole:
      // - the elbow seen: the arm is solved. Past the elbow it is drawn only if the wrist is seen too
      //   (left to hang rigidly from the upper arm, the forearm and hand pointed wherever that took them);
      // - the elbow not seen: the arm is not in the picture and none of it is drawn (`unseen`, which hides
      //   only the parts that belong to these segments, so the chest's muscles that run onto the arm
      //   stay) — unless the hand model finds its hand, which is then given an arm (see the hands below).
      // One guess is told apart: the elbow only just seen (under 0.8) and the wrist placed inside the
      // picture yet not seen there, with no hand found. An arm that was there would show its wrist; this is
      // the pose model filling in an arm that is out of the picture (drawn, it was raised beside the head).
      // A wrist that is off the edge, or an elbow seen well, is an arm whose hand is simply out of sight.
      const guessed = (pose[idx('elbow')].visibility ?? 1) < 0.8 && !seen(idx('wrist')) && inFrame(idx('wrist')) && !handOf[side]?.hand;
      const elbowSeen = seen(idx('elbow')) && !guessed;
      const below = [`${side} forearm`, `${side} radius`, `${side} forearm twist 1`, `${side} forearm twist 2`, ...handParts(side)];
      // A hand the edge of the picture cuts off is not taken from the hand model. It draws the part it
      // cannot see, stretched: on two frames the palm came out nearly as long as the forearm and the wrist
      // 75 px from where the pose model, which had it right, put it, so the forearm was foreshortened
      // toward the camera and turned to meet a hand that was not there. Where there is an arm to carry
      // it, such a hand is drawn from the pose model's own wrist and knuckles, fingers at rest.
      if (elbowSeen && seen(idx('wrist')) && handOf[side]?.hand && handCut(handOf[side].hand)) {
        armed.add(handOf[side].hand);
        delete handOf[side];
      }
      if (!elbowSeen) {
        out.unseen ??= new Set();
        for (const name of [`${side} upper arm`, ...below]) out.unseen.add(name);
      } else if (!seen(idx('wrist'))) {
        out.hidden ??= new Set();
        for (const name of below) out.hidden.add(name);
      }
      if (elbowSeen) {
        const E0 = U(idx('elbow'));
        const hasWrist = seen(idx('wrist'));
        let W0 = hasWrist ? U(idx('wrist')) : null;
        // The hand model sees the wrist far better than the pose model does (the two can be a hand's
        // width apart), so where it has this hand the wrist is where it says, at the pose model's depth
        if (hasWrist && handOf[side]?.hand) {
          const root = handOf[side].hand[0];
          W0 = lens(smooth(`${side}hw`, [root.x * w, (1 - root.y) * h, 0]), W0[2]);
        }
        // The elbow bends forward, so the forearm shows which way the front of the upper arm faces
        const upperRef = hasWrist ? across(sub(W0, E0), sub(E0, S), chestForward) : chestForward;
        // How big the hand looks says how far away it is: a hand is a known size, and through a lens
        // something twice as near looks twice as big. That settles whether the forearm points toward
        // the camera or away far better than the landmarks' own depth does.
        let handDepth = null;
        if (hasWrist && handOf[side]?.hand && lensLength < 3 * w) {
          const seenHand = handOf[side].hand;
          const flat = (i) => [seenHand[i].x * w, seenHand[i].y * h, 0];
          const looks = handLooks(seenHand, side, (a, b) => len(sub(flat(a), flat(b))));
          // Known, that is, once this person's hand has been measured against the atlas's. Theirs is not
          // the atlas's size, and the hand model's wrist is not the atlas's wrist joint: taken as equal, a
          // hand in the plane of the body read a fifth to a half too big, which put every wrist a hand's
          // length nearer the camera than it was and bent a straight arm at the elbow and again at the
          // wrist. So how much bigger the hand looks than the body's scale makes it, at the depth the
          // reconstruction has the wrist, is averaged slowly into a build for the hand, as the shoulders
          // are for the body. A hand cut off by the edge of the picture is not measured, and says nothing
          // about depth either: the hand model draws the part it cannot see, stretched.
          if (looks > 0 && !handCut(seenHand)) {
            const there = (k * lensLength) / (lensLength - clamp(W0[2], -lensLength, lensLength * 0.6));
            state.handBuild += (clamp(looks / there, 0.9, 1.7) - state.handBuild) * 0.02;
            handDepth = smooth(`${side}hd`, [0, 0, clamp(lensLength * (1 - (k * state.handBuild) / looks), -lensLength * 0.5, lensLength * 0.8)])[2];
          }
        }
        // On the reconstruction that is the better word on the wrist's depth too: the pose model's own
        // is a guess, while a hand that looks half as big again as the body's scale makes it is that
        // much nearer. (People's hands differ, so the two are averaged, the hand counting double.)
        // But an arm is only so long. The wrist goes no nearer than the shoulder lets it reach, and when
        // it has come so far forward that the forearm would have to stretch to get there from where the
        // pose model has the elbow, the elbow comes forward too: to the depth, along its own line of
        // sight, that leaves the upper arm and the forearm nearest their own lengths.
        let wristWanted = null;
        let E1 = E0;
        if (hasWrist && body && handDepth != null) {
          const upperLength = len(sub(j.elbow, j.shoulder)) * k;
          const foreLength = len(sub(j.wrist, j.elbow)) * k;
          const wanted = (W0[2] + 2 * handDepth) / 3;
          wristWanted = W0[2];
          for (let n = 0; n <= 40; n++) {
            const z = wanted + ((W0[2] - wanted) * n) / 40;
            if (len(sub(atDepth(W0, z), S)) <= (upperLength + foreLength) * 1.1) {
              wristWanted = z;
              break;
            }
          }
          handDepth = Math.min(handDepth, Math.max(wristWanted, W0[2]));
          const wrist = atDepth(W0, wristWanted);
          const apart = len(sub(wrist, E0)) / foreLength;
          if (apart > 1.1 || apart < 0.7) {
            const lo = Math.min(S[2], wristWanted) - upperLength;
            const hi = Math.max(S[2], wristWanted) + upperLength;
            let best = Infinity;
            for (let n = 0; n <= 120; n++) {
              const at = atDepth(E0, lo + ((hi - lo) * n) / 120);
              const miss = (len(sub(at, S)) - upperLength) ** 2 + (len(sub(wrist, at)) - foreLength) ** 2 + 0.02 * (at[2] - E0[2]) ** 2;
              if (miss < best) [best, E1] = [miss, at];
            }
          }
        }
        const E = limb(`${side} upper arm`, j.shoulder, j.elbow, atlasForward, S, E1, upperRef, k, outOfTrunk);
        if (hasWrist) {
          const hand = handOf[side]?.hand;
          // Knuckle points: from the hand model when it has this hand, else the pose model's rougher ones
          // Hand landmarks: each a pixel, plus how far in front of the wrist it is. They are placed at
          // the depth of the wrist — first where the pose model has it, then, once the forearm is solved,
          // where the wrist really ended up — so the hand is always drawn the size and place it is seen.
          let wristDepth = W0[2];
          let tilt = 1; // how much of the hand model's depth is believed (see below)
          const handPixel = new Map();
          const H = (i) => {
            if (!handPixel.has(i)) handPixel.set(i, smooth(`${side}h${i}`, [hand[i].x * w, (1 - hand[i].y) * h, -(hand[i].z ?? 0) * w]));
            const p = handPixel.get(i);
            return lens(p, handZ(wristDepth, p[2] * tilt));
          };
          // the same for one of the pose model's own points
          const beside = (p) => atDepth(p, wristDepth + (p[2] - W0[2]));
          const rough = !hand && seen(idx('index')) && seen(idx('pinky'));
          const atlasKnuckles = sub(j.indexKnuckle, j.pinkyKnuckle);
          const wristTarget = atDepth(W0, E[2] + (W0[2] - E0[2]));
          if (hand) armed.add(hand);
          if (hand || rough) {
            let index = hand ? H(5) : U(idx('index'));
            let pinky = hand ? H(17) : U(idx('pinky'));
            let middle = hand ? H(9) : mid(index, pinky);
            // The elbow is a hinge: the ulna keeps the upper arm's side-to-side axis and cannot roll.
            // Turning the palm over is the radius rolling round the ulna, about the line from the head of
            // the radius to the head of the ulna, and it is the radius that carries the hand.
            // Solved twice when the arm is straight: see below, where the upper arm takes its share of the turn.
            let Wr = null;
            let turn = null; // how far the forearm reads as turned over, before it is held to its range
            for (let attempt = 0; attempt < 2; attempt++) {
            const hinge = direction(`${side} upper arm`, atlasLeft);
            // The wrist joint sits on the end of the radius, a little off the axis the radius rolls about,
            // so as the palm turns over the wrist swings round the head of the ulna. The ulna is therefore
            // aimed slightly aside, such that the end of the rolled radius lands on the wrist landmark:
            // aim, roll, see where the wrist came out, correct the aim, and roll again.
            // (how far away the hand's size puts the wrist was settled above, with the elbow)
            let aim = wristWanted != null ? atDepth(wristTarget, wristWanted) : wristTarget;
            Wr = null;
            for (let pass = 0; pass < 3; pass++) {
              const end = limb(`${side} forearm`, j.elbow, j.wrist, atlasLeft, E, aim, hinge, k, pass ? null : outOfTrunk, false, handDepth);
              if (!pass) aim = end;
              const goal = pass ? Wr.goal : end;
              const ulna = get(`${side} forearm`);
              const axis = unit(sub(end, E));
              const flatten = (d) => sub(d, mul(axis, dot(d, axis)));
              const resting = flatten(sub(apply(ulna, j.indexKnuckle), apply(ulna, j.pinkyKnuckle)));
              const turned = flatten(sub(index, pinky));
              let radius = ulna;
              if (len(resting) > 1e-6 && len(turned) > 1e-6) {
                let roll = Math.atan2(dot(cross(resting, turned), axis), dot(resting, turned));
                // A forearm turns one way only: from palm-forward (the atlas) over to palm-back, about half
                // a turn, and hardly at all the other way. Measured as an angle that is where it wraps
                // round, so a fully turned forearm would jump between +π and −π and the flesh spread
                // along it would flip to twisting the other way round. The wrap is moved to where no
                // forearm goes: the middle of the quarter turn the wrong way, as far from both ends of the
                // real range as it can be. (It was nearer, 52° past palm-forward, and a frame that read 56°
                // — the upper arm's hinge is never quite right — was drawn wound 304° the other way, the
                // muscles wrapped round the bones.) What still reads outside the range is held at its end:
                // a little past either way is believable, more is the hinge being wrong, not the forearm.
                const way = L ? 1 : -1; // the sign turning the palm over has on this side
                if (roll * way < -Math.PI / 2) roll += way * 2 * Math.PI;
                turn = roll;
                roll = way * clamp(roll * way, -0.5, Math.PI + 0.5);
                // the same turn, made in the atlas about the radius's own axis, before the ulna's placement
                const atlasAxis = unit(sub(j.ulnarHead, j.radialHead));
                const sense = Math.sign(dot(sub(apply(ulna, j.ulnarHead), apply(ulna, j.radialHead)), axis)) || 1;
                radius = multiply(ulna, turnAbout(j.radialHead, atlasAxis, roll * sense));
                // the flesh between elbow and wrist goes part of the way round (see the model loader)
                [1 / 3, 2 / 3].forEach((share, n) => put(`${side} forearm twist ${n + 1}`, multiply(ulna, turnAbout(j.radialHead, atlasAxis, roll * sense * share))));
                out.angles[`${side} pronation`] = roll;
              }
              put(`${side} radius`, radius);
              const at = apply(radius, j.wrist);
              Wr = Object.assign(at, { goal });
              aim = add(aim, sub(goal, at));
            }
            // Which way the front of the upper arm faces is read from the bend of the elbow, and a straight
            // arm has no bend to read: the upper arm was left however the guess fell and the forearm made
            // to turn the whole way to the hand, 140° and 200° on two frames of an arm held straight out,
            // its muscles wrung like a cloth. A real arm shares that turn between the shoulder and the
            // forearm. So on a straight arm the upper arm is rolled about its own length by half of what the
            // forearm read, and the forearm solved again; as the elbow bends (from 20° to 50°) the bend
            // takes over and nothing is shared.
            if (attempt || !hand || turn == null) break;
            const bend = angle(sub(E, S), sub(Wr, E));
            const straight = 1 - clamp((bend - 0.35) / 0.55, 0, 1);
            const share = clamp(turn * 0.5 * straight * straight * (3 - 2 * straight), -1.3, 1.3);
            if (Math.abs(share) < 0.1) break;
            const rolled = apply(turnAbout([0, 0, 0], unit(sub(E, S)), share), upperRef);
            limb(`${side} upper arm`, j.shoulder, j.elbow, atlasForward, S, E1, rolled, k, outOfTrunk);
            out.angles[`${side} upper arm roll`] = share;
            }
            wristDepth = Wr[2];
            // The hand model's depths are its weakest reading: near the picture's edge they can have a palm
            // that is seen nearly flat-on leaning steeply toward the camera, which makes it far longer in
            // space than it looks. A hand cannot be much bigger than its longer side looks (that side is
            // then the one seen least foreshortened), so only as much of the lean is kept as leaves it
            // within two fifths of that.
            if (hand) {
              const size = () => Math.max(len(sub(H(9), H(0))) / len(sub(j.middleKnuckle, j.wrist)), len(sub(H(5), H(17))) / len(atlasKnuckles));
              tilt = 0;
              const most = size() * 1.4;
              tilt = 1;
              if (size() > most) {
                let [none, all] = [0, 1];
                for (let n = 0; n < 12; n++) {
                  tilt = (none + all) / 2;
                  if (size() > most) all = tilt;
                  else none = tilt;
                }
                tilt = none;
              }
            }
            index = hand ? H(5) : beside(U(idx('index')));
            pinky = hand ? H(17) : beside(U(idx('pinky')));
            middle = hand ? H(9) : mid(index, pinky);
            const shift = sub(Wr, hand ? H(0) : beside(W0));
            // The hand: from the wrist to the middle knuckle, sized by how big the palm looks
            const palm = sub(outOfTrunk(add(middle, shift), 30), Wr);
            // (as long as it looks and as wide as it looks, within reason: one size for both, taken from
            // whichever looked bigger, drew the palm past its own knuckles whenever the two disagreed)
            const palmLong = hand ? len(palm) / len(sub(j.middleKnuckle, j.wrist)) : Math.max(len(palm) / len(sub(j.middleKnuckle, j.wrist)), len(sub(index, pinky)) / len(atlasKnuckles));
            const palmScale = clamp(palmLong, 0.7 * k, 3 * k);
            const palmWide = hand ? clamp(len(sub(index, pinky)) / len(atlasKnuckles), palmScale * 0.8, palmScale * 1.25) : palmScale;
            const handMatrix = segmentMatrix(frame(sub(j.middleKnuckle, j.wrist), atlasKnuckles), j.wrist, frame(palm, sub(index, pinky)), Wr, palmScale, palmWide);
            put(`${side} hand`, handMatrix);
            if (hand) {
              // Fingers: each bone starts where the one before it ended and points along its landmarks
              let curl = 0;
              for (const [finger, first] of FINGERS) {
                let from = null;
                let chain = true;
                for (let n = 0; n < 3; n++) {
                  const name = `${side} ${finger} ${n}`;
                  const seg = meta.segments[segIndex[name]];
                  const lm = first + n; // the landmark at this bone's near end
                  from ??= apply(handMatrix, seg.a);
                  if (!n) chain = fingerChain(side, handMatrix, from, finger === 'thumb');
                  from = limb(name, seg.a, seg.b, atlasKnuckles, from, add(from, sub(H(lm + 1), H(lm))), sub(index, pinky), palmScale, null, chain);
                }
                if (finger !== 'thumb') curl += angle(sub(H(first + 2), H(first + 1)), sub(H(first), H(0))) / 4;
              }
              out.angles[`${side} grip`] = curl;
            }
          } else {
            // No knuckles to go by: thumb forward of the upper arm, and the hand carries on from the forearm
            limb(`${side} forearm`, j.elbow, j.wrist, atlasForward, E, wristTarget, upperRef, k, outOfTrunk);
          }
          const upper = sub(E, S);
          out.angles[`${side} elbow`] = angle(upper, direction(`${side} forearm`, sub(j.wrist, j.elbow)));
          out.angles[`${side} shoulder`] = angle(upper, mul(chestUp, -1));
        }
      }

      // Leg
      if (hipsSeen && seen(idx('knee'))) {
        const Hp = L ? HL : HR;
        const K0 = Q(idx('knee'));
        const hasAnkle = seen(idx('ankle'));
        const A0 = hasAnkle ? Q(idx('ankle')) : null;
        // The knee bends backward, so the shank points away from the front of the thigh
        // With the knee nearly straight the shank says little, and the pelvis has to: its forward, carried
        // round with the thigh from where a hanging leg has it (the shortest turn from straight down to
        // where the thigh points, no twist). The pelvis's forward as it stands will not do: a thigh
        // raised level points along it, and one raised higher has its front on the other side of it.
        const hang = mul(pelvisUp, -1);
        const thighWay = unit(sub(K0, Hp));
        const both = add(hang, thighWay);
        const swung = 1 + dot(hang, thighWay);
        const thighFront = swung > 0.05 ? sub(pelvisForward, mul(both, dot(both, pelvisForward) / swung)) : pelvisForward;
        const thighRef = hasAnkle ? across(mul(sub(A0, K0), -1), sub(K0, Hp), thighFront) : thighFront;
        const K = limb(`${side} thigh`, j.hip, j.knee, atlasForward, Hp, K0, thighRef);
        if (hasAnkle) {
          const hasFoot = seen(idx('heel')) && seen(idx('toe'));
          const heel0 = hasFoot ? Q(idx('heel')) : null;
          const toe0 = hasFoot ? Q(idx('toe')) : null;
          const shankRef = hasFoot ? across(sub(toe0, heel0), sub(A0, K0), thighRef) : thighRef;
          const A = limb(`${side} shank`, j.knee, j.ankle, atlasForward, K, atDepth(A0, K[2] + (A0[2] - K0[2])), shankRef);
          if (hasFoot) {
            // heel and toe at the depth the ankle really ended up, each still on its own line of sight
            const under = (p) => atDepth(p, A[2] + (p[2] - A0[2]));
            const heel = under(heel0);
            const toe = limb(`${side} foot`, j.heel, j.toe, sub(j.ankle, j.heel), heel, under(toe0), sub(A, heel));
            // Toes: when the foot tips down onto its ball (a raised heel), the toes stay flat on the floor
            const sole = unit(sub(toe, heel));
            const tipped = clamp(Math.asin(clamp(-sole[1], -1, 1)) - 0.2, 0, 1.1);
            put(`${side} toes`, multiply(get(`${side} foot`), turnAboutX(j.ball, -tipped)));
            out.angles[`${side} ankle`] = angle(sub(A, K), sole); // a right angle standing, more when pointing the foot
          }
          const thigh = sub(K, Hp);
          out.angles[`${side} knee`] = angle(thigh, sub(A, K));
          out.angles[`${side} hip`] = angle(thigh, mul(pelvisUp, -1));
        }
      }
    }

    // ---------- Head ----------
    // Placed in the picture by the face (or, without the face model, the ears and nose), but kept at the
    // depth of the neck it sits on: the face model's own depth says nothing about where the body is.
    const neckTop = apply(chest, J.spine.neckBase);
    let head = null;
    if (face && [10, 168, 2, 234, 454].every((i) => face[i])) {
      // Only points that are fixed to the skull are used — the forehead, the bridge and base of the nose,
      // the sides of the face in front of the ears — so opening the mouth moves the jaw, not the head
      const F = (i) => smooth(`f${i}`, [face[i].x * w, (1 - face[i].y) * h, -(face[i].z ?? 0) * w]);
      const [forehead, nasion, noseBase, right, left] = [F(10), F(168), F(2), F(234), F(454)];
      const faceJaw = [152, 148, 377].every((i) => face[i]) ? { nasion, noseBase, chin: F(152), chinRight: F(148), chinLeft: F(377), lipUpper: face[13] ? F(13) : null, lipLower: face[14] ? F(14) : null, at: (i) => (face[i] ? F(i) : null) } : null;
      // One scale for the whole head, from its width (the landmarks sit on the skin, a little wider than
      // the skull), so the skull keeps its shape
      const scale = len(sub(left, right)) / (len(sub(J.head.earLeft, J.head.earRight)) * 1.04);
      head = { atlasFrame: frame(sub(J.head.nasion, J.head.chin), atlasLeft), atlasAt: J.head.nasion, sceneFrame: frame(sub(forehead, noseBase), sub(left, right)), at: nasion, along: scale, acrossScale: scale , face: faceJaw };
    } else if (seen(POSE.earL) && seen(POSE.earR) && seen(POSE.nose)) {
      const earL = U(POSE.earL);
      const earR = U(POSE.earR);
      const ears = mid(earL, earR);
      const scale = clamp(len(sub(earL, earR)) / len(sub(J.head.earLeft, J.head.earRight)), 0.75 * k, 3 * k);
      // The tip of the nose sits ahead of and a little below the ear canals
      head = { atlasFrame: frame([0, -0.96, -0.28], atlasLeft), atlasAt: mid(J.head.earLeft, J.head.earRight), sceneFrame: frame(sub(U(POSE.nose), ears), sub(earL, earR)), at: pixel(ears), along: scale, acrossScale: scale };
    }
    if (head) {
      // Depth: wherever the head turns or tips, the base of the skull stays on top of the neck. The head is
      // first placed at depth zero, then slid along the line of sight until its base is at the depth the
      // neck reaches (the atlas has the skull base a little ahead of the lowest neck vertebra).
      let matrix = segmentMatrix(head.atlasFrame, head.atlasAt, head.sceneFrame, [head.at[0], head.at[1], 0], head.along, head.acrossScale);
      // The neck only lets the head go so far. Its tilt against the chest and its turn to either side are
      // held within what a neck can do; landmarks asking for more are wrong.
      const direction = (d) => unit([0, 1, 2].map((r) => matrix[r] * d[0] + matrix[4 + r] * d[1] + matrix[8 + r] * d[2]));
      const up = limitAngle(direction([0, 0, 1]), chestFrame[1], 1.15);
      const lateral = limitAngle(direction(atlasLeft), chestFrame[0], 1.4);
      const at = apply(matrix, head.atlasAt);
      matrix = segmentMatrix(frame([0, 0, 1], atlasLeft), head.atlasAt, frame(up, lateral), at, head.along, head.acrossScale);
      // (and when the chest leans toward the camera or away, the neck goes with it: the skull base is
      // above the neck's base in the atlas, so it is carried forward by most of the chest's lean. Left
      // at the depth of the neck's base, the head of someone bent forward stood on an upright neck,
      // bent back from the chest by as much as the chest leant.)
      const ahead = (J.spine.neckBase[1] - J.head.base[1]) * k * chestForward[2] + (J.head.base[2] - J.spine.neckBase[2]) * k * chestFrame[1][2] * 0.85;
      matrix[14] += neckTop[2] + ahead - apply(matrix, J.head.base)[2];
      // So far the head has been laid out as the picture shows it, pixel for pixel. Seen through the
      // lens, something at its depth is really smaller (or bigger) than it looks by a fixed ratio, so the
      // whole head is scaled by that ratio about the point on the camera's axis at its own depth, which
      // leaves it looking the same from the camera.
      const flatMatrix = matrix;
      const headDepth = apply(matrix, head.atlasAt)[2];
      const shrink = (lensLength - headDepth) / lensLength;
      matrix = multiply([shrink, 0, 0, 0, 0, shrink, 0, 0, 0, 0, shrink, 0, (w / 2) * (1 - shrink), (h / 2) * (1 - shrink), headDepth * (1 - shrink), 1], matrix);
      // That is right for the one depth it was worked out at. But a head is deep: its sides are further
      // from the camera than its face, and the picture it was sized from already showed them smaller for
      // it, so drawn through the lens they would be made smaller twice. The head is therefore sized
      // once more, about the bridge of the nose, until it is drawn as wide as the picture has it.
      if (head.face && lensLength < 1e8 && face[234] && face[454]) {
        const inPicture = (i) => [face[i].x * w, (1 - face[i].y) * h];
        const drawn = (p) => pixel(apply(matrix, p));
        const span = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
        // (the same allowances for flesh over the bone as where the head was first sized)
        const wide = span(inPicture(234), inPicture(454)) / 1.04 / span(drawn(J.head.earLeft), drawn(J.head.earRight));
        // (by its width alone: its length down to the chin changes whenever the mouth opens)
        const grow = clamp(wide, 0.85, 1.3);
        const about = apply(matrix, J.head.nasion);
        matrix = multiply([grow, 0, 0, 0, 0, grow, 0, 0, 0, 0, grow, 0, about[0] * (1 - grow), about[1] * (1 - grow), about[2] * (1 - grow), 1], matrix);
      }
      // …and the skull stays on the end of the neck: no further from the chest than the neck is long, no
      // nearer than it can fold, and not swung out past where the neck can lean
      const neckLength = len(sub(J.head.base, J.spine.neckBase)) * k;
      const base = apply(matrix, J.head.base);
      let stem = sub(base, neckTop);
      stem = mul(limitAngle(unit(stem), chestFrame[1], 0.95), clamp(len(stem), neckLength * 0.7, neckLength * 1.25));
      const shift = sub(add(neckTop, stem), base);
      matrix[12] += shift[0];
      matrix[13] += shift[1];
      matrix[14] += shift[2];
      put('head', matrix);
      // The jaw is solved from the landmarks on it. The chin (and the points either side of it) is carried
      // back into the skull's own coordinates, where the jaw can only do three things: swing about the
      // hinge in front of the ears, slide to one side, and slide forward.
      let open = clamp((blend?.jawOpen ?? 0) * 1.3, 0, 1) * 0.5;
      let side = ((blend?.jawLeft ?? 0) - (blend?.jawRight ?? 0)) * 12; // mm, toward the subject's left
      let forward = (blend?.jawForward ?? 0) * 7; // mm
      if (head.face) {
        const scale2 = head.along * head.along;
        // scene offset from the bridge of the nose → millimetres in the atlas
        const local = (p) => {
          const d = sub(p, head.face.nasion);
          return add(J.head.nasion, [0, 1, 2].map((c) => (flatMatrix[c * 4] * d[0] + flatMatrix[c * 4 + 1] * d[1] + flatMatrix[c * 4 + 2] * d[2]) / scale2));
        };
        const chin = local(mid(head.face.chin, mid(head.face.chinRight, head.face.chinLeft)));
        const midline = local(head.face.noseBase)[0];
        // Opening: the gap between the inner edges of the lips, which is zero in a closed mouth whoever
        // it belongs to and however the head is turned, so nothing has to be calibrated. The front teeth
        // part by about as much, at the end of a lever that runs from the hinge to the chin.
        const gap = head.face.lipUpper && head.face.lipLower ? len(sub(local(head.face.lipUpper), local(head.face.lipLower))) : null;
        if (gap != null) {
          const lever = len(sub(J.head.chin, J.head.jawHinge));
          open = clamp(Math.atan(Math.max(0, gap - 2.5) / lever), 0, 0.62);
        }
        // Sideways: the chin against the midline of the face
        side = clamp((chin[0] - midline) * 0.85, -14, 14);
        // Forward: how far the chin stands ahead of where the swing alone would leave it (−Y is forward),
        // measured from the furthest back it has been, which creeps forward slowly to forget a bad frame.
        // The face model's own score for this hardly ever moves, so the larger of the two is used.
        const swung = apply(turnAboutX(J.head.jawHinge, open), J.head.chin)[1] - J.head.chin[1];
        const depth = chin[1] - swung;
        state.chinBack = Math.max(depth, (state.chinBack ?? depth) - 0.01);
        forward = Math.max(forward, clamp(state.chinBack - depth - 1.5, 0, 10));
      }
      const slide = turnAboutX(J.head.jawHinge, open);
      slide[12] += side; // the atlas's +X is the subject's left
      slide[13] -= forward; // −Y is forward
      put('jaw', multiply(matrix, slide));
      out.faceField = head.face ? faceField(head, flatMatrix, slide, open, blend) : null;
      // How far each eye is closed, measured on the lids themselves: the gap between them against the
      // eye's width, compared with the widest that eye has been (which is slowly forgotten). The face
      // model's own scores for blinking and squinting are weak, and weaker still behind glasses.
      if (head.face) {
        for (const [eye, upper, lower, inner, outer] of [['Right', 159, 145, 133, 33], ['Left', 386, 374, 362, 263]]) {
          const [a, b, c, d] = [upper, lower, inner, outer].map((i) => head.face.at(i));
          if (!a || !b || !c || !d) continue;
          const gap = len(sub(a, b)) / (len(sub(c, d)) || 1);
          const widest = (state.eyeOpen[eye] = Math.max(gap, (state.eyeOpen[eye] ?? gap) * 0.9995));
          out.angles[`eye${eye}`] = clamp(1 - (gap - 0.05) / Math.max(widest * 0.9 - 0.05, 0.02), 0, 1);
        }
        // A wink: the face model drags the open eye's lids part of the way with the closed one's. When
        // one eye is clearly more closed than the other, what the open one shows is that drag, not a squint.
        const [right, left] = [out.angles.eyeRight, out.angles.eyeLeft];
        if (right != null && left != null) {
          // the face model's own blink scores are weak, but which of the two is higher is a fair second
          // opinion on which eye is the one closing
          const scored = (blend?.eyeBlinkRight ?? 0) - (blend?.eyeBlinkLeft ?? 0);
          const lead = right - left + scored * 0.5; // > 0: the right eye is the more closed
          const apart = clamp((Math.abs(lead) - 0.06) / 0.14, 0, 1);
          const open = lead > 0 ? 'Left' : 'Right';
          out.angles[`eye${open}`] *= 1 - apart;
          // the open eye's lids are not to be moved by that drag either
          const field = out.faceField;
          if (field && apart > 0) {
            for (let c = 0; c < field.count; c++) {
              if (field.groups[c] !== `eye${open}`) continue;
              for (let a = 0; a < 3; a++) field.moves[c * 3 + a] *= 1 - apart;
            }
          }
        }
      }
      // Squeezing an eye shut is more than a blink: the ring of muscle round the eye socket (the orbital
      // part of orbicularis oculi) joins in, drawing the brow down and the cheek up toward the eye, while
      // a blink is the lids' part alone. So a squeeze is read off the brow and the cheek: how far they
      // have closed on the eye from where they rest (millimetres on the skull), and only as far as the eye
      // is closed at all. (The face model's squint score is no help: it rises with any blink, and sits
      // high all the time behind glasses.) What it found is kept in `out.eyes` for Copy frame.
      if (out.faceField) {
        const field = out.faceField;
        for (const [eye, cheek] of [['Right', 50], ['Left', 280]]) {
          const shut = out.angles[`eye${eye}`];
          if (shut == null) continue;
          let drop = 0;
          let brows = 0;
          let rise = 0;
          for (let c = 0; c < field.count; c++) {
            if (field.groups[c] === `brow${eye}`) {
              drop -= field.moves[c * 3 + 2];
              brows++;
            } else if (field.marks[c] === cheek) rise = field.moves[c * 3 + 2];
          }
          const closing = Math.max(brows ? drop / brows : 0, 0) + Math.max(rise, 0);
          out.angles[`squeeze${eye}`] = clamp((closing - 2.5) / 4, 0, 1) * clamp((shut - 0.3) / 0.4, 0, 1);
          (out.eyes ??= {})[eye] = { shut, browDown: brows ? drop / brows : 0, cheekUp: rise };
        }
      }
      out.angles.jaw = open;
      out.angles.jawSide = side / 12;
      out.angles.jawForward = forward / 10;
      bridge('neck', J.spine.neckBase, J.head.base, chest, matrix, add(chestFrame[0], head.sceneFrame[0]));
    }
    // Hands the hand model found that no arm reached: drawn on their own, and the forearm that would
    // otherwise trail off toward them (hanging where the pose model lost it) is left out
    (hands ?? []).forEach((hand, n) => {
      if (armed.has(hand) || twice.has(hand)) return;
      const side = Object.keys(handOf).find((name) => handOf[name].hand === hand) ?? sideOf(n);
      if (!side || get(`${side} hand`)) return;
      // (the pose model's wrist, if this hand was matched to one that is in the picture)
      const poseWrist = POSE[side === 'left' ? 'wristL' : 'wristR'];
      const matched = handOf[side]?.hand === hand && there(poseWrist) && !ghost.has(poseWrist);
      let nearest = matched && lensLength < 1e8 ? U(poseWrist)[2] : null;
      // That depth is the pose model's, and the head is not drawn where the pose model has it: it stands on
      // the neck, and on someone leaning their head into their hand it was 13 cm behind the pose model's
      // ears. A hand at the head belongs with the head that is drawn — level with the pose model's ears, the
      // wrist went in front of the nose. So by the head (in the picture: in full within half a face of it,
      // not at all a face and a half away) the depth is taken from the ears that are drawn, by as much
      // as the pose model has the wrist in front of its own.
      const skull = get('head');
      if (nearest != null && skull && seen(POSE.earL) && seen(POSE.earR)) {
        const [earL, earR, bridge, chin] = [J.head.earLeft, J.head.earRight, J.head.nasion, J.head.chin].map((q) => apply(skull, q));
        const centre = pixel(mid(bridge, chin));
        const across = Math.hypot(pixel(earL)[0] - pixel(earR)[0], pixel(earL)[1] - pixel(earR)[1]) / 2;
        const tall = Math.hypot(pixel(bridge)[0] - pixel(chin)[0], pixel(bridge)[1] - pixel(chin)[1]);
        const r = Math.hypot((hand[9].x * w - centre[0]) / across, ((1 - hand[9].y) * h - centre[1]) / tall);
        nearest += clamp(2.5 - r, 0, 1) * ((earL[2] + earR[2]) / 2 - (U(POSE.earL)[2] + U(POSE.earR)[2]) / 2);
      }
      if (!freeHand(out, hand, side, nearest)) return;
      out.hidden ??= new Set();
      for (const name of handParts(side)) {
        out.hidden.delete(name);
        out.unseen?.delete(name);
      }
      const arm = [`${side} forearm`, `${side} radius`, `${side} forearm twist 1`, `${side} forearm twist 2`];
      // With the body in view the hand is somebody's, and a hand has an arm: a hand floating by a
      // shoulder, or a hand and an upper arm with nothing between them, is not a picture of anyone. The
      // elbow is nowhere to be seen (or the arm would have carried this hand), so it is put where an arm
      // of this length reaching from the shoulder to this wrist has it — hanging down, a little out and
      // back — and the upper arm and forearm are drawn to it. The forearm is laid flat to the hand, with
      // no turn of its own: nothing here says how the turn is shared. Only if the wrist is within reach
      // of the shoulder; a hand further off than that (someone else's, or its depth is wrong) stays alone.
      const [S, j] = [side === 'left' ? SL : SR, J[side]];
      const wrist = apply(get(`${side} hand`), j.wrist);
      const [upper, fore] = [len(sub(j.elbow, j.shoulder)) * k, len(sub(j.wrist, j.elbow)) * k];
      const far = len(sub(wrist, S));
      if (pose && seen(POSE[side === 'left' ? 'shoulderL' : 'shoulderR']) && far < (upper + fore) * 1.15 && far > Math.abs(upper - fore) * 0.85) {
        const reach = clamp(far, Math.abs(upper - fore) + 1, upper + fore - 1);
        const way = unit(sub(wrist, S));
        const along = (upper * upper - fore * fore + reach * reach) / (2 * reach);
        const down = [Math.sign(S[0] - shoulders[0]) * 0.4, -1, -0.3];
        const aside = sub(down, mul(way, dot(down, way)));
        const off = Math.sqrt(Math.max(0, upper * upper - along * along));
        const elbow = smooth(`${side}reach`, add(add(S, mul(way, along)), len(aside) > 1e-6 ? mul(unit(aside), off) : [0, 0, 0]));
        const span = (name, atlasA, atlasB, atlasRef, from, to, ref) => put(name, segmentMatrix(frame(sub(atlasB, atlasA), atlasRef), atlasA, frame(sub(to, from), ref), from, len(sub(to, from)) / len(sub(atlasB, atlasA)), k));
        span(`${side} upper arm`, j.shoulder, j.elbow, [0, -1, 0], S, elbow, across(sub(wrist, elbow), sub(elbow, S), [0, 0, 1]));
        const atlasKnuckles = sub(j.indexKnuckle, j.pinkyKnuckle);
        const knuckles = sub(apply(get(`${side} hand`), j.indexKnuckle), apply(get(`${side} hand`), j.pinkyKnuckle));
        for (const name of arm) span(name, j.elbow, j.wrist, atlasKnuckles, elbow, wrist, knuckles);
        for (const name of [`${side} upper arm`, ...arm]) {
          out.hidden.delete(name);
          out.unseen?.delete(name);
        }
        return;
      }
      for (const name of arm) out.hidden.add(name);
    });
    // A hand the camera sees over the face is in front of the face: nothing here knows its depth well
    // enough to be trusted over that. Where a hand overlaps the face in the picture and would be drawn
    // inside the head, it slides toward the camera along its lines of sight (so it stays where it is in
    // the picture) until it clears the face, which is taken as a dome from the ears out to the nose.
    // Slides a hand along its lines of sight — nearer for s under 1 — so that it stays where it is in the
    // picture, and has the forearm follow: it swings about the elbow, and gives a little in length, so
    // that it still ends at the wrist.
    // The rule for anything moved after the skeleton is solved: a joint that was together stays together.
    // So the hand slides only as far as its forearm can follow — the forearm gives between 0.8 and 1.4 of
    // what it was, and is not stretched past a quarter over its own length (or past what it already is) —
    // and stops there, short of where it was asked to go. Returns how far it went.
    const slideHand = (side, asked) => {
      const names = handParts(side).filter((name) => get(name));
      const eye = [w / 2, h / 2, lensLength];
      let s = asked;
      const arm = get(`${side} forearm`);
      if (arm && !out.hidden?.has(`${side} forearm`)) {
        const elbow = apply(arm, J[side].elbow);
        const wrist = apply(get(`${side} hand`), J[side].wrist);
        const far = (by) => len(sub(add(eye, mul(sub(wrist, eye), by)), elbow));
        const full = len(sub(J[side].wrist, J[side].elbow)) * k;
        const follows = (by) => far(by) >= far(1) * 0.8 && far(by) <= Math.min(far(1) * 1.4, Math.max(far(1), full * 1.25));
        if (!follows(s)) {
          let [ok, not] = [1, s];
          for (let n = 0; n < 14; n++) {
            const by = (ok + not) / 2;
            if (follows(by)) ok = by;
            else not = by;
          }
          s = ok;
        }
      }
      if (s === 1) return s;
      const slide = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, eye[0] * (1 - s), eye[1] * (1 - s), eye[2] * (1 - s), 1];
      const wristWas = apply(get(`${side} hand`), J[side].wrist);
      for (const name of names) put(name, multiply(slide, get(name)));
      const fore = get(`${side} forearm`);
      if (!fore || out.hidden?.has(`${side} forearm`)) return;
      const elbow = apply(fore, J[side].elbow);
      const [was, now] = [sub(wristWas, elbow), sub(apply(get(`${side} hand`), J[side].wrist), elbow)];
      const axis = cross(was, now);
      const swing = len(axis) > 1e-6 ? turnAbout(elbow, unit(axis), angle(was, now)) : null;
      const g = clamp(len(now) / len(was), 0.8, 1.4);
      const stretch = [g, 0, 0, 0, 0, g, 0, 0, 0, 0, g, 0, elbow[0] * (1 - g), elbow[1] * (1 - g), elbow[2] * (1 - g), 1];
      const follow = swing ? multiply(stretch, swing) : stretch;
      for (const name of [`${side} forearm`, `${side} radius`, `${side} forearm twist 1`, `${side} forearm twist 2`]) if (get(name)) put(name, multiply(follow, get(name)));
      return s;
    };
    // The same rule, checked rather than trusted. Where each joint stands is noted before anything is
    // moved, and after the last move every joint is looked at again: one that has come apart since is
    // closed, by bringing the part beyond it — and all that hangs from that — back onto its joint.
    const pivotGap = (seg) => {
      const [child, parent] = [get(seg.name), seg.parent && get(seg.parent)];
      return child && parent ? sub(apply(parent, seg.pivot), apply(child, seg.pivot)) : null;
    };
    const joinedAt = meta.segments.map(pivotGap);
    const rejoin = () => {
      const carried = new Map(); // how far each moved segment was brought back
      meta.segments.forEach((seg, n) => {
        // (parents come before their children in the list, so a shift is passed down as it goes)
        const along = carried.get(seg.parent);
        if (along && get(seg.name)) put(seg.name, multiply(shiftBy(along), get(seg.name)));
        const [was, now] = [joinedAt[n], pivotGap(seg)];
        // (come apart: further from its joint than it was, by more than half a millimetre of the body)
        const shift = was && now && len(now) > len(was) + 0.5 * k ? mul(now, 1 - len(was) / len(now)) : null;
        if (shift) put(seg.name, multiply(shiftBy(shift), get(seg.name)));
        const total = along && shift ? add(along, shift) : (along ?? shift);
        if (total) carried.set(seg.name, total);
        if (shift) (out.rejoined ??= []).push(seg.name);
      });
    };
    const shiftBy = (d) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, d[0], d[1], d[2], 1];
    // A hand is the size of a hand. One that came out much bigger than the body's scale allows is really
    // nearer the camera than the arm was able to put it (the elbow's depth is the weakest thing here), and
    // an oversized hand with its fingers pointing at the camera reaches right up to the lens. It is slid
    // nearer until it is hand-sized again.
    if (lensLength < 1e8) {
      for (const side of ['left', 'right']) {
        const m = get(`${side} hand`);
        if (!m) continue;
        // (against this person's hand, and not one the edge of the picture cuts off: see the arm)
        if (handOf[side]?.hand && handCut(handOf[side].hand)) continue;
        const over = Math.hypot(m[0], m[1], m[2]) / (1.2 * k * state.handBuild);
        if (!(over > 1)) continue;
        // (as far as its arm can follow: past that the hand is left the size it is)
        slideHand(side, 1 / over);
      }
    }
    const skull = get('head');
    if (skull && lensLength < 1e8) {
      const size = Math.hypot(skull[0], skull[1], skull[2]);
      const [earL, earR, bridge, chin] = [J.head.earLeft, J.head.earRight, J.head.nasion, J.head.chin].map((p) => apply(skull, p));
      const middle = pixel(mid(bridge, chin));
      const apart = (a, b) => Math.hypot(pixel(a)[0] - pixel(b)[0], pixel(a)[1] - pixel(b)[1]);
      const acrossFace = apart(earL, earR) / 2;
      const downFace = apart(bridge, chin);
      const back = (earL[2] + earR[2]) / 2;
      const front = Math.max(bridge[2], chin[2]) + 30 * size; // the nose and lips stand out past the bridge
      // The brow and the top of the head, which the face's dome stops short of: a second one, centred above
      // the bridge of the nose and reaching forward as far as the forehead.
      const brow = pixel(bridge);
      const crown = [brow[0] + (brow[0] - pixel(chin)[0]) * 0.35, brow[1] + (brow[1] - pixel(chin)[1]) * 0.35];
      const forehead = bridge[2] + 8 * size;
      // how much nearer the camera a point must come to be outside the head, given half its own thickness
      const inside = (q, thick) => {
        const at = pixel(q);
        let need = 0;
        const r = Math.hypot((at[0] - middle[0]) / (acrossFace * 1.1), (at[1] - middle[1]) / (downFace * 1.1));
        if (r < 1) need = back + (front - back) * Math.sqrt(1 - r * r) + thick * size - q[2];
        const r2 = Math.hypot((at[0] - crown[0]) / (acrossFace * 1.15), (at[1] - crown[1]) / downFace);
        if (r2 < 1) need = Math.max(need, back + (forehead - back) * Math.sqrt(1 - r2 * r2) + thick * size - q[2]);
        return need;
      };
      for (const side of ['left', 'right']) {
        const names = handParts(side).filter((name) => get(name));
        if (!get(`${side} hand`)) continue;
        let short = 0;
        let depth = 0;
        for (const name of names) {
          const seg = meta.segments[segIndex[name]];
          for (const point of [seg.a, seg.b]) {
            const q = apply(get(name), point);
            // (half the thickness of what is there: a palm, or a finger, which can come much closer)
            const need = inside(q, name.endsWith(' hand') ? 18 : 7);
            if (need > short) [short, depth] = [need, q[2]];
          }
        }
        short = Math.max(0, smooth(`${side}overface`, [0, 0, short])[2]);
        if (short < 1) continue;
        slideHand(side, (lensLength - depth - short) / (lensLength - depth));
      }
      // Then the forearm, once its hand is clear. An arm laid across the brow has its wrist one side of the head and its elbow
      // the other, both clear of it, and went straight through the skull between them. So the forearm is
      // looked at along its length, and when part of it is inside the head the whole of it comes nearer
      // the camera by what the worst part needs: elbow and wrist each along its own line of sight, so the
      // arm stays where it is in the picture. The hand goes with the wrist and the upper arm swings about
      // the shoulder to the elbow, giving in length as a forearm does behind a sliding hand — and, like
      // it, only as far as it can give, so no joint comes apart.
      for (const side of ['left', 'right']) {
        const fore = get(`${side} forearm`);
        const upper = get(`${side} upper arm`);
        if (!fore || !upper || !get(`${side} hand`)) continue;
        if ([`${side} forearm`, `${side} upper arm`].some((name) => out.hidden?.has(name) || out.unseen?.has(name))) continue;
        const [shoulder, elbow, wrist] = [apply(upper, J[side].shoulder), apply(fore, J[side].elbow), apply(get(`${side} hand`), J[side].wrist)];
        // what each end must come forward by: the wrist by what the half nearer it needs, the elbow by
        // whatever that still leaves inside
        const needs = [];
        for (let along = 0.15; along < 1.01; along += 0.1) needs.push([along, inside(add(elbow, mul(sub(wrist, elbow), along)), 26 + 10 * (1 - along))]);
        let byWrist = Math.max(0, ...needs.filter(([along]) => along > 0.5).map(([, need]) => need));
        let byElbow = Math.max(0, ...needs.filter(([along]) => along < 0.99).map(([along, need]) => (need - along * byWrist) / (1 - along)));
        [, byElbow, byWrist] = smooth(`${side}overbrow`, [0, byElbow, byWrist]);
        if (Math.max(byElbow, byWrist) < 1) continue;
        const eye = [w / 2, h / 2, lensLength];
        const nearer = (p, by) => add(eye, mul(sub(p, eye), (lensLength - p[2] - by) / (lensLength - p[2])));
        // only as far as both bones can give
        const fullUpper = len(sub(J[side].elbow, J[side].shoulder)) * k;
        const fullFore = len(sub(J[side].wrist, J[side].elbow)) * k;
        const [wasUpper, wasFore] = [len(sub(elbow, shoulder)), len(sub(wrist, elbow))];
        const within = (far, was, full) => far >= was * 0.8 && far <= Math.min(was * 1.4, Math.max(was, full * 1.25));
        const gives = (g) => within(len(sub(nearer(elbow, byElbow * g), shoulder)), wasUpper, fullUpper)
          && within(len(sub(nearer(wrist, byWrist * g), nearer(elbow, byElbow * g))), wasFore, fullFore);
        if (!gives(1)) {
          let [ok, not] = [0, 1];
          for (let n = 0; n < 14; n++) {
            const g = (ok + not) / 2;
            if (gives(g)) ok = g;
            else not = g;
          }
          [byElbow, byWrist] = [byElbow * ok, byWrist * ok];
        }
        if (Math.max(byElbow, byWrist) < 1) continue;
        // a bone carried from one pair of ends to another: turned, stretched along itself, and moved
        const carry = (fromA, fromB, toA, toB) => {
          const [a, b] = [sub(fromB, fromA), sub(toB, toA)];
          const axis = cross(a, b);
          const g = len(b) / len(a);
          const stretch = [g, 0, 0, 0, 0, g, 0, 0, 0, 0, g, 0, fromA[0] * (1 - g), fromA[1] * (1 - g), fromA[2] * (1 - g), 1];
          const turned = len(axis) > 1e-6 ? multiply(turnAbout(fromA, unit(axis), angle(a, b)), stretch) : stretch;
          return multiply(shiftBy(sub(toA, fromA)), turned);
        };
        const [elbowTo, wristTo] = [nearer(elbow, byElbow), nearer(wrist, byWrist)];
        const upperTo = carry(shoulder, elbow, shoulder, elbowTo);
        put(`${side} upper arm`, multiply(upperTo, upper));
        const foreTo = carry(elbow, wrist, elbowTo, wristTo);
        for (const name of [`${side} forearm`, `${side} radius`, `${side} forearm twist 1`, `${side} forearm twist 2`]) if (get(name)) put(name, multiply(foreTo, get(name)));
        const s = (lensLength - wrist[2] - byWrist) / (lensLength - wrist[2]);
        const slide = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, eye[0] * (1 - s), eye[1] * (1 - s), eye[2] * (1 - s), 1];
        for (const name of handParts(side)) if (get(name)) put(name, multiply(slide, get(name)));
      }
    }
    rejoin();
    out.scale = k;
    out.centre = mid(shoulders, hips);
    return out;
  }

  return { solve, segments: meta.segments.map((s) => s.name) };
}

// Rotation by `angle` about the atlas's left–right axis through `pivot` (positive: the front goes down)
// `v` (a unit vector), brought back to within `most` radians of the unit vector `ref`
function limitAngle(v, ref, most) {
  const along = clamp(dot(v, ref), -1, 1);
  if (Math.acos(along) <= most) return v;
  const off = sub(v, mul(ref, along));
  if (len(off) < 1e-6) return ref;
  return add(mul(ref, Math.cos(most)), mul(unit(off), Math.sin(most)));
}

// Rotation by `angle` about the line through `pivot` along the unit vector `axis` (column-major)
function turnAbout(pivot, axis, angle) {
  const [x, y, z] = axis;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  const r = [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ];
  const moved = [0, 1, 2].map((i) => pivot[i] - (r[i][0] * pivot[0] + r[i][1] * pivot[1] + r[i][2] * pivot[2]));
  return [r[0][0], r[1][0], r[2][0], 0, r[0][1], r[1][1], r[2][1], 0, r[0][2], r[1][2], r[2][2], 0, moved[0], moved[1], moved[2], 1];
}

function turnAboutX(pivot, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  // column-major: y' = c·y − s·z, z' = s·y + c·z, then moved so the pivot stays put
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, pivot[1] - (c * pivot[1] - s * pivot[2]), pivot[2] - (s * pivot[1] + c * pivot[2]), 1];
}

function multiply(a, b) {
  const m = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) m[c * 4 + r] += a[i * 4 + r] * b[c * 4 + i];
  return m;
}
