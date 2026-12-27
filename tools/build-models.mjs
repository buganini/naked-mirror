#!/usr/bin/env node
// Builds the web-ready anatomy model from the BodyParts3D 3.0 OBJ release.
//
//   node tools/build-models.mjs [--src <dir>] [--out <dir>] [--any-archive]
//
// --src  a directory holding BodyParts3D_3.0_obj_99/ (extracted), parts_list_e.txt and
//        conventional_part_of.txt. Without it they are downloaded into .cache/bodyparts3d/.
// --out  where to write anatomy.json and anatomy.bin (default: models/, which is not committed).
//
// BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution-Share Alike 2.1 Japan.
// The files this script writes are derived from it and carry the same licence.
//
// What it does: picks the bones, cartilages, teeth and muscles; thins each mesh by vertex clustering;
// works out the joint centres from the bones themselves; gives every vertex its skinning weights to the
// rig's segments; and packs everything into one binary with a JSON index.
// No dependencies: Node 18+ and the `unzip` command.

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, createWriteStream, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const BASE_URL = 'https://dbarchive.biosciencedbc.jp/data/bodyparts3d/20110915/';
const ARCHIVE = 'BodyParts3D_3.0_obj_99';
// SHA-256 of the archive as served in December 2026. A different file is refused unless --any-archive is given.
const ARCHIVE_SHA256 = '5ca7f9c4e1663174dfedc8d5a4e8f7efdc7779fd3df307c2c85a4f768ccc5edc';
const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const SRC = arg('--src', '.cache/bodyparts3d');
const OUT = arg('--out', 'models');

// ---------- Source files ----------

async function download(file) {
  const target = join(SRC, file);
  if (existsSync(target)) return;
  console.log(`downloading ${file} …`);
  const res = await fetch(BASE_URL + file);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(target));
}

mkdirSync(SRC, { recursive: true });
for (const f of ['parts_list_e.txt', 'conventional_part_of.txt']) await download(f);
if (!existsSync(join(SRC, ARCHIVE))) {
  await download(`${ARCHIVE}.zip`);
  const sha = createHash('sha256').update(readFileSync(join(SRC, `${ARCHIVE}.zip`))).digest('hex');
  if (sha !== ARCHIVE_SHA256 && !args.includes('--any-archive')) {
    throw new Error(`${ARCHIVE}.zip has SHA-256 ${sha}, expected ${ARCHIVE_SHA256}. Pass --any-archive to use it anyway.`);
  }
  execFileSync('unzip', ['-qo', join(SRC, `${ARCHIVE}.zip`), '-d', SRC]);
}

// ---------- Names and the part-of tree ----------

const rows = (file) => readFileSync(join(SRC, file), 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split('\t'));
const nameOf = new Map();
const children = new Map();
for (const [id, name] of rows('parts_list_e.txt')) nameOf.set(id, name);
for (const [id, name, childId, childName] of rows('conventional_part_of.txt')) {
  if (!nameOf.has(id)) nameOf.set(id, name);
  if (!nameOf.has(childId)) nameOf.set(childId, childName);
  if (!children.has(id)) children.set(id, []);
  children.get(id).push(childId);
}
const available = new Set(readdirSync(join(SRC, ARCHIVE)).filter((f) => f.endsWith('.obj')).map((f) => f.slice(0, -4)));
const idOf = (name) => [...nameOf].find(([, n]) => n === name)?.[0];
function meshesUnder(rootName) {
  const out = new Set();
  const seen = new Set();
  const stack = [idOf(rootName)];
  while (stack.length) {
    const id = stack.pop();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (available.has(id)) out.add(id);
    stack.push(...(children.get(id) ?? []));
  }
  return out;
}

// ---------- Selection ----------

const skeletal = meshesUnder('skeletal system');
const muscular = meshesUnder('muscular system');
const SKIP = /eyeball|gingiva|bony nasal cavity/;
const selected = [];
for (const id of available) {
  const name = nameOf.get(id) ?? id;
  if (SKIP.test(name)) continue;
  let kind = null;
  if (/tooth/.test(name)) kind = 'tooth';
  else if (/tendon|ligament|linea alba|aponeurosis|retinaculum|fascia|membrane|iliotibial tract|tendinous arch/.test(name)) kind = 'ligament';
  else if (muscular.has(id)) kind = 'muscle';
  else if (/cartilage|intervertebral dis[ck]/.test(name)) kind = 'cartilage';
  else if (skeletal.has(id)) kind = 'bone';
  if (kind) selected.push({ id, name, kind });
}

// ---------- OBJ reading and thinning ----------

function readObj(id) {
  const text = readFileSync(join(SRC, ARCHIVE, `${id}.obj`), 'utf8');
  const pos = [];
  const tri = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('v ')) {
      const p = line.split(/\s+/);
      pos.push(+p[1], +p[2], +p[3]);
    } else if (line.startsWith('f ')) {
      const p = line.trim().split(/\s+/).slice(1).map((s) => parseInt(s, 10) - 1);
      for (let i = 1; i + 1 < p.length; i++) tri.push(p[0], p[i], p[i + 1]);
    }
  }
  return { pos, tri };
}

// Vertex clustering: every vertex in a grid cell collapses to one of them — the one nearest the cell's
// average — and triangles that lose a corner are dropped. Keeping a real vertex rather than the average
// leaves each surface where it was, so thin layers lying on one another (the abdominal wall, say) do not
// end up poking through each other. Coarse, but dependency-free and good enough at overlay size.
function thin({ pos, tri }, cell) {
  const key = new Map();
  const sum = [];
  const count = [];
  const remap = new Int32Array(pos.length / 3);
  for (let i = 0; i < pos.length; i += 3) {
    const k = `${Math.floor(pos[i] / cell)},${Math.floor(pos[i + 1] / cell)},${Math.floor(pos[i + 2] / cell)}`;
    let j = key.get(k);
    if (j === undefined) {
      j = count.length;
      key.set(k, j);
      sum.push(0, 0, 0);
      count.push(0);
    }
    sum[j * 3] += pos[i];
    sum[j * 3 + 1] += pos[i + 1];
    sum[j * 3 + 2] += pos[i + 2];
    count[j]++;
    remap[i / 3] = j;
  }
  const outPos = new Array(sum.length);
  const best = new Array(count.length).fill(Infinity);
  for (let i = 0; i < pos.length; i += 3) {
    const j = remap[i / 3];
    const d = (pos[i] - sum[j * 3] / count[j]) ** 2 + (pos[i + 1] - sum[j * 3 + 1] / count[j]) ** 2 + (pos[i + 2] - sum[j * 3 + 2] / count[j]) ** 2;
    if (d < best[j]) {
      best[j] = d;
      outPos[j * 3] = pos[i];
      outPos[j * 3 + 1] = pos[i + 1];
      outPos[j * 3 + 2] = pos[i + 2];
    }
  }
  const outTri = [];
  const seen = new Set();
  for (let i = 0; i < tri.length; i += 3) {
    const a = remap[tri[i]];
    const b = remap[tri[i + 1]];
    const c = remap[tri[i + 2]];
    if (a === b || b === c || a === c) continue;
    const m = Math.min(a, b, c);
    const k = m === a ? `${a},${b},${c}` : m === b ? `${b},${c},${a}` : `${c},${a},${b}`;
    if (seen.has(k)) continue;
    seen.add(k);
    outTri.push(a, b, c);
  }
  return { pos: outPos, tri: outTri };
}

// Grid size in millimetres by kind, finer for small parts so they keep their shape
function cellFor(kind, pos) {
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) {
    min[i % 3] = Math.min(min[i % 3], pos[i]);
    max[i % 3] = Math.max(max[i % 3], pos[i]);
  }
  const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const base = { bone: 3.2, tooth: 2.2, cartilage: 3.5, ligament: 4, muscle: 4.5 }[kind];
  return Math.max(1.2, Math.min(base, size / 14));
}

console.log(`reading ${selected.length} parts …`);
for (const part of selected) {
  const raw = readObj(part.id);
  part.rawTris = raw.tri.length / 3;
  Object.assign(part, thin(raw, cellFor(part.kind, raw.pos)));
}
const parts = selected.filter((p) => p.tri.length > 0);
const byName = new Map(parts.map((p) => [p.name, p]));

// ---------- Geometry helpers ----------

const V = (p, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(...a);
const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
const points = (...names) => names.flatMap((n) => {
  const p = byName.get(n);
  if (!p) throw new Error(`missing part: ${n}`);
  return Array.from({ length: p.pos.length / 3 }, (_, i) => V(p.pos, i));
});
const mean = (pts) => mul(pts.reduce(add, [0, 0, 0]), 1 / pts.length);
// Centroid of the points in a slice of the range along one axis (0 = lowest, 1 = highest)
const slice = (pts, axis, from, to) => {
  const lo = Math.min(...pts.map((p) => p[axis]));
  const hi = Math.max(...pts.map((p) => p[axis]));
  return mean(pts.filter((p) => (p[axis] - lo) / (hi - lo) >= from && (p[axis] - lo) / (hi - lo) <= to));
};

// ---------- Joint centres, taken from the bones ----------
// Atlas axes: +X is the subject's left, −Y is forward, +Z is up; units are millimetres.

const J = {};
for (const side of ['left', 'right']) {
  const s = (n) => `${side} ${n}`;
  const of = (n) => `${n} of ${side}`;
  const humerus = points(s('humerus'));
  const forearm = points(s('radius'), s('ulna'));
  const femur = points(s('femur'));
  const tibia = points(s('tibia'));
  // The head of the femur is the upper end's inner half
  const femurTop = femur.filter((p) => p[2] > Math.max(...femur.map((q) => q[2])) - 45);
  const inner = femurTop.sort((a, b) => Math.abs(a[0]) - Math.abs(b[0])).slice(0, Math.ceil(femurTop.length / 2));
  J[side] = {
    shoulder: slice(humerus, 2, 0.9, 1),
    elbow: slice(humerus, 2, 0, 0.05),
    wrist: slice(forearm, 2, 0, 0.04),
    indexKnuckle: slice(points(s('second metacarpal bone')), 2, 0, 0.12),
    middleKnuckle: slice(points(s('third metacarpal bone')), 2, 0, 0.12),
    pinkyKnuckle: slice(points(s('fifth metacarpal bone')), 2, 0, 0.12),
    middleTip: slice(points(`distal phalanx of ${side} middle finger`), 2, 0, 0.2),
    hip: mean(inner),
    knee: slice(femur, 2, 0, 0.04),
    ankle: slice(tibia, 2, 0, 0.04),
    heel: slice(points(s('calcaneus')), 1, 0.85, 1), // rearmost
    toe: slice(points(`distal phalanx of ${side} big toe`), 1, 0, 0.3), // foremost
  };
}
const skullParts = parts.filter((p) => /^(frontal|occipital|left parietal|right parietal|left temporal|right temporal|sphenoid) bone$/.test(p.name)).map((p) => p.name);
const skull = points(...skullParts);
J.head = {
  top: slice(skull, 2, 0.97, 1),
  base: slice(points('atlas'), 2, 0, 1),
  earLeft: slice(points('left temporal bone'), 0, 0.92, 1),
  earRight: slice(points('right temporal bone'), 0, 0, 0.08),
  nasion: slice(points('frontal bone').filter((p) => Math.abs(p[0]) < 8), 2, 0, 0.06),
  chin: slice(points('mandible').filter((p) => Math.abs(p[0]) < 12), 2, 0, 0.1),
  jawHinge: mean([slice(points('mandible'), 2, 0.93, 1)].map((p) => [0, p[1], p[2]])),
};
J.spine = {
  neckBase: slice(points('first thoracic vertebra'), 2, 0, 1),
  chestBase: slice(points('twelfth thoracic vertebra'), 2, 0, 1),
  pelvisTop: slice(points('sacrum'), 2, 0.85, 1),
};
J.spine.hips = lerp(J.left.hip, J.right.hip, 0.5);
J.spine.shoulders = lerp(J.left.shoulder, J.right.shoulder, 0.5);

// ---------- Rig segments ----------
// Each is a line through the atlas: the bones along it move with it, and the soft parts follow the bones.

const SEGMENTS = [
  { name: 'pelvis', a: J.spine.hips, b: J.spine.pelvisTop, r: 150 },
  { name: 'chest', a: J.spine.chestBase, b: J.spine.neckBase, r: 150 },
  { name: 'head', a: J.head.base, b: J.head.top, r: 100 },
  { name: 'jaw', a: J.head.jawHinge, b: J.head.chin, r: 0 }, // by name only
];
for (const side of ['left', 'right']) {
  const j = J[side];
  SEGMENTS.push(
    { name: `${side} upper arm`, side, a: j.shoulder, b: j.elbow, r: 48 },
    { name: `${side} forearm`, side, a: j.elbow, b: j.wrist, r: 40 },
    { name: `${side} hand`, side, a: j.wrist, b: j.middleTip, r: 40 },
    { name: `${side} thigh`, side, a: j.hip, b: j.knee, r: 85 },
    { name: `${side} shank`, side, a: j.knee, b: j.ankle, r: 55 },
    { name: `${side} foot`, side, a: j.heel, b: j.toe, r: 45 },
  );
}
// Fingers: one segment per phalanx (and the thumb's metacarpal), from one end of the bone to the other.
// They carry only their own bone; the hand's muscles stay with the hand.
const FINGERS = { thumb: 'thumb', index: 'index finger', middle: 'middle finger', ring: 'ring finger', little: 'little finger' };
const fingerSegmentOf = new Map(); // bone name → segment name
for (const side of ['left', 'right']) {
  const wrist = J[side].wrist;
  for (const [finger, label] of Object.entries(FINGERS)) {
    const bones = [
      finger === 'thumb' ? `${side} first metacarpal bone` : null,
      `proximal phalanx of ${side} ${label}`,
      finger === 'thumb' ? null : `middle phalanx of ${side} ${label}`,
      `distal phalanx of ${side} ${label}`,
    ];
    let parent = `${side} hand`;
    bones.forEach((bone, i) => {
      if (!bone) return;
      const pts = points(bone);
      // ends of the bone along the line from the wrist through its middle
      const axis = sub(mean(pts), wrist);
      const along = pts.map((q) => dot(q, axis));
      const lo = Math.min(...along);
      const hi = Math.max(...along);
      const end = (from, to) => mean(pts.filter((_, n) => (along[n] - lo) / (hi - lo) >= from && (along[n] - lo) / (hi - lo) <= to));
      const name = `${side} ${finger} ${i}`;
      SEGMENTS.push({ name, side, a: end(0, 0.12), b: end(0.88, 1), r: 0, parent });
      fingerSegmentOf.set(bone, name);
      parent = name;
    });
  }
}
// Where a segment's matrix comes from when the picture has no landmarks for it
const LIMB_PARENT = { 'upper arm': 'chest', forearm: 'upper arm', hand: 'forearm', thigh: 'pelvis', shank: 'thigh', foot: 'shank' };
for (const s of SEGMENTS) {
  if (s.parent) continue;
  const m = s.name.match(/^(left|right) (.+)$/);
  if (m) s.parent = /chest|pelvis/.test(LIMB_PARENT[m[2]]) ? LIMB_PARENT[m[2]] : `${m[1]} ${LIMB_PARENT[m[2]]}`;
  else s.parent = { jaw: 'head', head: 'chest', pelvis: 'chest' }[s.name] ?? null;
}
const seg = Object.fromEntries(SEGMENTS.map((s, i) => [s.name, i]));

// Bones move rigidly with one segment, chosen by name. The neck and the lower back have no segment of
// their own: each vertebra there is shared between the segments above and below according to its height.
function rigidSegment(part) {
  const n = part.name;
  const side = /\bleft\b/.test(n) ? 'left' : /\bright\b/.test(n) ? 'right' : null;
  if (fingerSegmentOf.has(n)) return [seg[fingerSegmentOf.get(n)], seg[fingerSegmentOf.get(n)], 1];
  const between = (lowSeg, highSeg, lowZ, highZ) => {
    const z = mean(Array.from({ length: part.pos.length / 3 }, (_, i) => V(part.pos, i)))[2];
    const t = Math.max(0, Math.min(1, (z - lowZ) / (highZ - lowZ)));
    return [seg[lowSeg], seg[highSeg], 1 - t];
  };
  if (/cervical|atlas$|^axis$|hyoid/.test(n)) return between('chest', 'head', J.spine.neckBase[2], J.head.base[2]);
  if (/lumbar/.test(n)) return between('pelvis', 'chest', J.spine.pelvisTop[2], J.spine.chestBase[2]);
  if (/mandible|lower .*tooth/.test(n)) return [seg.jaw, seg.jaw, 1];
  if (/tooth|frontal|parietal|occipital|temporal|sphenoid|ethmoid|maxilla|zygomatic|nasal|lacrimal|vomer|palatine|concha/.test(n)) return [seg.head, seg.head, 1];
  if (/thoracic|rib|costal|sternum|manubrium|xiphoid|clavicle|scapula/.test(n)) return [seg.chest, seg.chest, 1];
  if (/sacrum|coccyx|hip bone/.test(n)) return [seg.pelvis, seg.pelvis, 1];
  if (!side) return null;
  const limb = (name) => [seg[`${side} ${name}`], seg[`${side} ${name}`], 1];
  if (/humerus/.test(n)) return limb('upper arm');
  if (/radius|ulna/.test(n)) return limb('forearm');
  if (/foot|toe|metatarsal|calcaneus|talus|cuboid|cuneiform|navicular/.test(n)) return limb('foot');
  if (/metacarpal|finger|thumb|scaphoid|lunate|triquetr|pisiform|trapezium|trapezoid|capitate|hamate|hand/.test(n)) return limb('hand');
  if (/femur|patella/.test(n)) return limb('thigh');
  if (/tibia|fibula/.test(n)) return limb('shank');
  return null;
}

// Soft parts follow the bones they lie on. Every vertex looks up the nearest bones around it and takes
// their segments, nearer ones counting for much more: a muscle's belly stays wrapped round its own bone,
// its far end goes with the bone it inserts on, and the stretch across the joint blends between the two.
const CELL = 24; // mm
const boneGrid = new Map(); // cell → [x, y, z, bone number, ...]
const boneRig = []; // bone number → [segment, segment, weight of the first]
const boneSide = [];
const cellKey = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
function indexBones() {
  for (const part of parts) {
    if (part.kind !== 'bone' && part.kind !== 'cartilage') continue;
    const rig = rigidSegment(part);
    if (!rig) continue;
    const number = boneRig.length;
    boneRig.push(rig);
    boneSide.push(/\bleft\b/.test(part.name) ? 'left' : /\bright\b/.test(part.name) ? 'right' : null);
    for (let i = 0; i < part.pos.length; i += 3) {
      const key = cellKey(Math.floor(part.pos[i] / CELL), Math.floor(part.pos[i + 1] / CELL), Math.floor(part.pos[i + 2] / CELL));
      if (!boneGrid.has(key)) boneGrid.set(key, []);
      boneGrid.get(key).push(part.pos[i], part.pos[i + 1], part.pos[i + 2], number);
    }
  }
}
const NEAREST = 3; // bones each vertex listens to
let boneDistance = 0; // of the vertex just weighed, in mm
function softWeights(part, i) {
  const p = V(part.pos, i);
  const side = /\bleft\b/.test(part.name) ? 'left' : /\bright\b/.test(part.name) ? 'right' : null;
  const c = p.map((x) => Math.floor(x / CELL));
  const nearest = new Map(); // bone number → squared distance
  for (let ring = 1; ring <= 8; ring++) {
    for (let x = -ring; x <= ring; x++) for (let y = -ring; y <= ring; y++) for (let z = -ring; z <= ring; z++) {
      if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) !== ring && ring > 1) continue; // only the new shell
      const list = boneGrid.get(cellKey(c[0] + x, c[1] + y, c[2] + z));
      if (!list) continue;
      for (let k = 0; k < list.length; k += 4) {
        const bone = list[k + 3];
        if (side && boneSide[bone] && boneSide[bone] !== side) continue;
        const d = (list[k] - p[0]) ** 2 + (list[k + 1] - p[1]) ** 2 + (list[k + 2] - p[2]) ** 2;
        if (d < (nearest.get(bone) ?? Infinity)) nearest.set(bone, d);
      }
    }
    // everything nearer than the shell just searched has been seen
    const sure = [...nearest.values()].filter((d) => d <= ((ring - 1) * CELL) ** 2).length;
    if (sure >= NEAREST) break;
  }
  boneDistance = nearest.size ? Math.sqrt(Math.min(...nearest.values())) : 0;
  if (!nearest.size) return [seg.chest, seg.chest, 1];
  const tally = new Map();
  for (const [bone, d] of [...nearest].sort((a, b) => a[1] - b[1]).slice(0, NEAREST)) {
    const pull = 1 / (d + 4) ** 2; // falls off with the fourth power of distance
    const [a, b, w] = boneRig[bone];
    tally.set(a, (tally.get(a) ?? 0) + pull * w);
    tally.set(b, (tally.get(b) ?? 0) + pull * (1 - w));
  }
  const [first, second] = [...tally].sort((a, b) => b[1] - a[1]);
  if (!second || second[1] < first[1] * 0.004) return [first[0], first[0], 1];
  return [first[0], second[0], first[1] / (first[1] + second[1])];
}
indexBones();

// ---------- Pack ----------

const HEAD_PARTS = /head|face|facial|scalp|ocul|oris|nasi|nasalis|labii|anguli|mentalis|risorius|zygomaticus|buccinator|masseter|temporalis|pterygoid|frontalis|occipitofrontalis|auricular|procerus|corrugator|platysma|temporoparietalis|tongue|gloss|palat|pharyn/;
let min = [Infinity, Infinity, Infinity];
let max = [-Infinity, -Infinity, -Infinity];
for (const part of parts) {
  for (let i = 0; i < part.pos.length; i++) {
    min[i % 3] = Math.min(min[i % 3], part.pos[i]);
    max[i % 3] = Math.max(max[i % 3], part.pos[i]);
  }
}
const chunks = [];
let offset = 0;
const push = (typed) => {
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  const pad = (4 - (buf.length % 4)) % 4;
  chunks.push(buf, Buffer.alloc(pad));
  const at = offset;
  offset += buf.length + pad;
  return at;
};
const index = [];
let totalTris = 0;
let totalRaw = 0;
const unplaced = [];
for (const part of parts.sort((a, b) => a.name.localeCompare(b.name))) {
  const n = part.pos.length / 3;
  // Positions are stored as 16-bit steps from the previous vertex and indices as steps from the previous
  // index (both wrapping), which leaves mostly small numbers for the compressor. Reading them back is a
  // running sum.
  const quantized = new Uint16Array(n * 3);
  const last = [0, 0, 0];
  for (let i = 0; i < n * 3; i++) {
    const q = Math.round(((part.pos[i] - min[i % 3]) / (max[i % 3] - min[i % 3])) * 65535);
    quantized[i] = q - last[i % 3];
    last[i % 3] = q;
  }
  const rigid = part.kind === 'muscle' || part.kind === 'ligament' ? null : rigidSegment(part);
  if (!rigid && part.kind !== 'muscle' && part.kind !== 'ligament') unplaced.push(part.name);
  const skin = new Uint8Array(n * 3);
  const tally = new Map();
  let depth = 0;
  for (let i = 0; i < n; i++) {
    const [a, b, w] = rigid ?? softWeights(part, i);
    if (!rigid) depth += boneDistance / n;
    skin.set([a, b, Math.round(w * 255)], i * 3);
    tally.set(a, (tally.get(a) ?? 0) + w);
    tally.set(b, (tally.get(b) ?? 0) + 1 - w);
  }
  const main = SEGMENTS[[...tally].sort((x, y) => y[1] - x[1])[0][0]].name;
  const region = HEAD_PARTS.test(part.name) || /head|jaw/.test(main) ? 'face'
    : /arm|hand/.test(main) ? 'arms' : /thigh|shank|foot/.test(main) ? 'legs' : 'torso';
  const indices = n > 65535 ? new Uint32Array(part.tri.length) : new Uint16Array(part.tri.length);
  for (let i = 0; i < part.tri.length; i++) indices[i] = part.tri[i] - (i ? part.tri[i - 1] : 0);
  index.push({
    id: part.id, name: part.name, kind: part.kind, region,
    // how far the part lies from the bones on average (mm): deep muscles hug them, superficial ones do not
    depth: Math.round(depth * 10) / 10,
    vertices: n, triangles: part.tri.length / 3, wide: n > 65535,
    positions: push(quantized), indices: push(indices), skin: push(skin),
  });
  totalTris += part.tri.length / 3;
  totalRaw += part.rawTris;
}

mkdirSync(OUT, { recursive: true });
const round = (v) => v.map((x) => Math.round(x * 100) / 100);
const joints = JSON.parse(JSON.stringify(J), (k, v) => (Array.isArray(v) && typeof v[0] === 'number' ? round(v) : v));
writeFileSync(join(OUT, 'anatomy.bin'), Buffer.concat(chunks));
writeFileSync(join(OUT, 'anatomy.json'), JSON.stringify({
  source: 'BodyParts3D 3.0 (2011-09-15), © The Database Center for Life Science, CC BY-SA 2.1 Japan',
  encoding: 'positions and indices are running differences',
  units: 'mm', axes: '+X subject left, -Y forward, +Z up',
  min: round(min), max: round(max),
  segments: SEGMENTS.map((s) => ({ name: s.name, parent: s.parent, a: round(s.a), b: round(s.b) })),
  joints, parts: index,
}));

// Compress with zstd when it is installed; the page reads either form
try {
  execFileSync('zstd', ['-19', '-q', '-f', join(OUT, 'anatomy.bin'), '-o', join(OUT, 'anatomy.bin.zst')]);
  rmSync(join(OUT, 'anatomy.bin'));
  console.log('compressed with zstd');
} catch {
  rmSync(join(OUT, 'anatomy.bin.zst'), { force: true });
  console.log('zstd not found: left uncompressed');
}

const kinds = {};
for (const p of index) kinds[p.kind] = (kinds[p.kind] ?? 0) + 1;
console.log(`parts: ${index.length}`, kinds);
console.log(`triangles: ${totalTris} (from ${totalRaw}), binary ${(offset / 1e6).toFixed(2)} MB`);
if (unplaced.length) console.log(`placed by distance rather than by name (${unplaced.length}):`, unplaced.join('; '));
