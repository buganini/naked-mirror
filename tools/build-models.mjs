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
for (const f of ['parts_list_e.txt', 'parts_list.txt', 'conventional_part_of.txt']) await download(f);

// The atlas's own Japanese name for each part, by its id: parts_list.txt is parts_list_e.txt with the
// kanji and kana beside the English. Where it gives alternatives, the first.
const jaOf = new Map(readFileSync(join(SRC, 'parts_list.txt'), 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split('\t')).map(([id, , kanji]) => [id, kanji?.split(';')[0]]));
// --names-only: put the names into a model already built, without the archive
if (args.includes('--names-only')) {
  const file = join(OUT, 'anatomy.json');
  const built = JSON.parse(readFileSync(file, 'utf8'));
  for (const part of built.parts) part.ja = jaOf.get(part.id);
  writeFileSync(file, JSON.stringify(built));
  console.log(`${built.parts.filter((part) => part.ja).length} of ${built.parts.length} parts named in Japanese`);
  process.exit(0);
}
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
// BodyParts3D 3.0 has the two parts of orbicularis oculi under each other's names: the mesh it calls the
// orbital part is the inner one, on the lids (4–19 mm from the eye's middle), and the one it calls the
// palpebral part is the ring outside it (10–25 mm). Anatomically the palpebral part is in the lids and
// the orbital part surrounds the socket, so the two names are exchanged here.
const RENAME = (name) => (/orbicularis oculi/.test(name) ? name.replace(/^(orbital|palpebral) part/, (_, part) => (part === 'orbital' ? 'palpebral part' : 'orbital part')) : name);
const selected = [];
for (const id of available) {
  const name = RENAME(nameOf.get(id) ?? id);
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
// Atlas axes: +X is the subject's left, −Y is forward, +Z is up; units are millimetres. The figure stands
// with its arms hanging, so "upper end" and "lower end" of a limb bone are simply high and low Z.
// Every pivot below is the centre of the real joint, found from the shape of the bones that form it.

// The half of a set of points nearest the midline
const medial = (pts) => [...pts].sort((a, b) => Math.abs(a[0]) - Math.abs(b[0])).slice(0, Math.ceil(pts.length / 2));
// The points within `depth` mm of a bone's top (sign +1) or bottom (−1)
const cap = (pts, sign, depth) => {
  const limit = sign > 0 ? Math.max(...pts.map((p) => p[2])) - depth : Math.min(...pts.map((p) => p[2])) + depth;
  return pts.filter((p) => (sign > 0 ? p[2] >= limit : p[2] <= limit));
};
// Ends of a bone along the line from `origin` through its middle: fractions 0 (near) to 1 (far)
const alongBone = (pts, origin) => {
  const axis = sub(mean(pts), origin);
  const t = pts.map((q) => dot(q, axis));
  const lo = Math.min(...t);
  const hi = Math.max(...t);
  return (from, to) => mean(pts.filter((_, n) => (t[n] - lo) / (hi - lo) >= from && (t[n] - lo) / (hi - lo) <= to));
};

const J = {};
const FINGERS = { thumb: 'thumb', index: 'index finger', middle: 'middle finger', ring: 'ring finger', little: 'little finger' };
const METACARPAL = { thumb: 'first', index: 'second', middle: 'third', ring: 'fourth', little: 'fifth' };
const fingerChain = {}; // side → finger → [{ bone, joint, pivot, tip }]
for (const side of ['left', 'right']) {
  const s = (n) => `${side} ${n}`;
  const humerus = points(s('humerus'));
  const femur = points(s('femur'));
  const hand = alongBone(points(s('third metacarpal bone')), mean(points(s('capitate'))));
  J[side] = {
    // sternoclavicular: the collarbone's end at the breastbone
    collar: slice(points(s('clavicle')), 0, ...(side === 'left' ? [0, 0.08] : [0.92, 1])),
    // glenohumeral: the ball of the humerus — the inner half of its top
    shoulder: mean(medial(cap(humerus, 1, 38))),
    // elbow: between the two condyles at the bottom of the humerus
    elbow: mean(cap(humerus, -1, 16)),
    // wrist: the head of the capitate, about which the hand both bends and tilts
    wrist: slice(points(s('capitate')), 2, 0.65, 1),
    indexKnuckle: slice(points(s('second metacarpal bone')), 2, 0, 0.12),
    middleKnuckle: hand(0.88, 1),
    pinkyKnuckle: slice(points(s('fifth metacarpal bone')), 2, 0, 0.12),
    middleTip: slice(points(`distal phalanx of ${side} middle finger`), 2, 0, 0.2),
    // hip: the ball of the femur
    hip: mean(medial(cap(femur, 1, 45))),
    // knee: the axis through the two condyles, a little above the femur's lowest surface
    knee: mean(cap(femur, -1, 32)),
    // ankle: the dome of the talus, which the shin bones grip
    ankle: slice(points(s('talus')), 2, 0.6, 1),
    // ball of the foot: the heads of the five metatarsals
    ball: mean(['first', 'second', 'third', 'fourth', 'fifth'].map((n) => slice(points(s(`${n} metatarsal bone`)), 1, 0, 0.1))),
    heel: slice(points(s('calcaneus')), 1, 0.85, 1), // rearmost
    toe: slice(points(`distal phalanx of ${side} big toe`), 1, 0, 0.3), // foremost
    // the two ends of the axis the radius turns about as the palm is turned over: the head of the radius
    // at the elbow and the head of the ulna at the wrist
    radialHead: slice(points(s('radius')), 2, 0.95, 1),
    ulnarHead: slice(points(s('ulna')), 2, 0, 0.05),
  };
  // Fingers: each bone turns about the head of the bone before it
  fingerChain[side] = {};
  for (const [finger, label] of Object.entries(FINGERS)) {
    const metacarpal = alongBone(points(s(`${METACARPAL[finger]} metacarpal bone`)), J[side].wrist);
    const names = finger === 'thumb'
      ? [[s('first metacarpal bone'), 'carpometacarpal'], [`proximal phalanx of ${side} thumb`, 'metacarpophalangeal'], [`distal phalanx of ${side} thumb`, 'interphalangeal']]
      : [[`proximal phalanx of ${side} ${label}`, 'metacarpophalangeal'], [`middle phalanx of ${side} ${label}`, 'proximal interphalangeal'], [`distal phalanx of ${side} ${label}`, 'distal interphalangeal']];
    let pivot = finger === 'thumb' ? metacarpal(0, 0.12) : metacarpal(0.88, 1);
    fingerChain[side][finger] = names.map(([bone, joint]) => {
      const ends = alongBone(points(bone), J[side].wrist);
      const link = { bone, joint, pivot, tip: ends(0.9, 1) };
      pivot = ends(0.88, 1); // the next bone turns about this one's head
      return link;
    });
  }
}
const skullParts = parts.filter((p) => /^(frontal|occipital|left parietal|right parietal|left temporal|right temporal|sphenoid) bone$/.test(p.name)).map((p) => p.name);
const skull = points(...skullParts);
// Temporomandibular joint: the condyles are the rear pair of the mandible's two pairs of upward processes
const jawTop = cap(points('mandible'), 1, 9);
const condyles = [...jawTop].sort((a, b) => b[1] - a[1]).slice(0, Math.ceil(jawTop.length * 0.4));
J.head = {
  top: slice(skull, 2, 0.97, 1),
  // atlanto-occipital: where the skull sits on the first neck vertebra
  base: slice(points('atlas'), 2, 0.6, 1),
  earLeft: slice(points('left temporal bone'), 0, 0.92, 1),
  earRight: slice(points('right temporal bone'), 0, 0, 0.08),
  nasion: slice(points('frontal bone').filter((p) => Math.abs(p[0]) < 8), 2, 0, 0.06),
  chin: slice(points('mandible').filter((p) => Math.abs(p[0]) < 12), 2, 0, 0.1),
  jawHinge: [0, mean(condyles)[1], mean(condyles)[2]],
};
const between2 = (lower, upper) => lerp(slice(points(lower), 2, 0.7, 1), slice(points(upper), 2, 0, 0.3), 0.5);
J.spine = {
  // lumbosacral: top of the sacrum under the fifth lumbar vertebra
  pelvisTop: between2('sacrum', 'fifth lumbar vertebra'),
  // thoracolumbar: between the first lumbar and twelfth thoracic vertebrae
  chestBase: between2('first lumbar vertebra', 'twelfth thoracic vertebra'),
  // cervicothoracic: between the first thoracic and seventh cervical vertebrae
  neckBase: between2('first thoracic vertebra', 'seventh cervical vertebra'),
};
J.spine.hips = lerp(J.left.hip, J.right.hip, 0.5);
J.spine.shoulders = lerp(J.left.shoulder, J.right.shoulder, 0.5);

// ---------- The skeleton's topology ----------
// A tree of segments rooted at the pelvis. Each segment turns about `a`, the joint that ties it to its
// parent, and runs to `b`; `joint` names that joint. The bones on a segment move rigidly with it (the
// vertebrae of the neck and lower back are shared out between the segments they lie between), and the soft
// parts follow the bones. A segment the picture gives no landmarks for takes its parent's motion.
//
//   pelvis ─ waist ─ chest ─ neck ─ head ─ jaw
//      │                └─ shoulder girdle ─ upper arm ─ forearm (ulna) ─ radius ─ hand ─ thumb 0·1·2, index…little 0·1·2
//      └─ thigh ─ shank ─ foot ─ toes
const SEGMENTS = [
  { name: 'pelvis', parent: null, joint: 'root, midway between the hip joints', a: J.spine.hips, b: J.spine.pelvisTop },
  { name: 'waist', parent: 'pelvis', joint: 'lumbosacral', a: J.spine.pelvisTop, b: J.spine.chestBase },
  { name: 'chest', parent: 'waist', joint: 'thoracolumbar', a: J.spine.chestBase, b: J.spine.neckBase },
  { name: 'neck', parent: 'chest', joint: 'cervicothoracic', a: J.spine.neckBase, b: J.head.base },
  { name: 'head', parent: 'neck', joint: 'atlanto-occipital', a: J.head.base, b: J.head.top },
  { name: 'jaw', parent: 'head', joint: 'temporomandibular', a: J.head.jawHinge, b: J.head.chin },
];
const fingerSegmentOf = new Map(); // bone name → segment name
for (const side of ['left', 'right']) {
  const j = J[side];
  const s = (n) => `${side} ${n}`;
  SEGMENTS.push(
    { name: s('shoulder girdle'), side, parent: 'chest', joint: 'sternoclavicular', a: j.collar, b: j.shoulder },
    { name: s('upper arm'), side, parent: s('shoulder girdle'), joint: 'glenohumeral (shoulder)', a: j.shoulder, b: j.elbow },
    { name: s('forearm'), side, parent: s('upper arm'), joint: 'elbow', a: j.elbow, b: j.wrist },
    // the forearm segment is the ulna, hinged on the humerus; the radius rolls round it and carries the hand
    { name: s('radius'), side, parent: s('forearm'), joint: 'radioulnar (pronation and supination)', a: j.radialHead, b: j.ulnarHead },
    { name: s('hand'), side, parent: s('radius'), joint: 'wrist (radiocarpal and midcarpal)', a: j.wrist, b: j.middleKnuckle },
    { name: s('thigh'), side, parent: 'pelvis', joint: 'hip', a: j.hip, b: j.knee },
    { name: s('shank'), side, parent: s('thigh'), joint: 'knee', a: j.knee, b: j.ankle },
    // the foot is laid along the line from heel to toe, and hangs from the ankle
    { name: s('foot'), side, parent: s('shank'), joint: 'ankle (talocrural)', pivot: j.ankle, a: j.heel, b: j.toe },
    { name: s('toes'), side, parent: s('foot'), joint: 'metatarsophalangeal', a: j.ball, b: j.toe },
  );
  for (const [finger, chain] of Object.entries(fingerChain[side])) {
    let parent = s('hand');
    chain.forEach((link, i) => {
      const name = s(`${finger} ${i}`);
      SEGMENTS.push({ name, side, parent, joint: link.joint, a: link.pivot, b: link.tip });
      fingerSegmentOf.set(link.bone, name);
      parent = name;
    });
  }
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
  // through a middle segment: all of the low one at the bottom, of the middle one halfway, of the high one on top
  const through = (low, middle, high, lowZ, highZ) => {
    const t = 1 - between(low, high, lowZ, highZ)[2]; // 0 at the bottom, 1 at the top
    return t < 0.5 ? [seg[low], seg[middle], 1 - 2 * t] : [seg[middle], seg[high], 2 - 2 * t];
  };
  // the hyoid and the larynx hang in front of the neck and go with it, not with the jaw or the skull
  if (/hyoid|thyroid|cricoid|arytenoid|epiglott|corniculate|trachea/.test(n)) return [seg.neck, seg.neck, 1];
  if (/cervical|atlas$|^axis$/.test(n)) return through('chest', 'neck', 'head', J.spine.neckBase[2], J.head.base[2]);
  if (/lumbar/.test(n)) return through('pelvis', 'waist', 'chest', J.spine.pelvisTop[2], J.spine.chestBase[2]);
  if (/mandible|lower .*tooth/.test(n)) return [seg.jaw, seg.jaw, 1];
  if (/tooth|frontal|parietal|occipital|temporal|sphenoid|ethmoid|maxilla|zygomatic|nasal|lacrimal|vomer|palatine|concha/.test(n)) return [seg.head, seg.head, 1];
  if (side && /clavicle|scapula/.test(n)) return [seg[`${side} shoulder girdle`], seg[`${side} shoulder girdle`], 1];
  if (/thoracic|rib|costal|sternum|manubrium|xiphoid/.test(n)) return [seg.chest, seg.chest, 1];
  if (/sacrum|coccyx|hip bone/.test(n)) return [seg.pelvis, seg.pelvis, 1];
  if (!side) return null;
  const limb = (name) => [seg[`${side} ${name}`], seg[`${side} ${name}`], 1];
  if (/humerus/.test(n)) return limb('upper arm');
  if (/radius/.test(n)) return limb('radius');
  if (/ulna/.test(n)) return limb('forearm');
  if (/phalanx of .* toe/.test(n)) return limb('toes');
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
const boneGroup = [];
const boneIsFinger = [];
const cellKey = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
function indexBones() {
  for (const part of parts) {
    if (part.kind !== 'bone' && part.kind !== 'cartilage') continue;
    const rig = rigidSegment(part);
    if (!rig) continue;
    const number = boneRig.length;
    boneRig.push(rig);
    // Finger bones are in too, so the long tendons bend through each knuckle with the finger they run along
    boneIsFinger.push(fingerSegmentOf.has(part.name));
    boneGroup.push(null); // filled in once the segments' groups are known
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
let alongFinger = false; // whether that vertex lies along a finger bone
// A part may only follow bones of its own neighbourhood. In the atlas the hands hang beside the hips, so
// without this a forearm muscle would have vertices tied to the pelvis and be torn apart when the arm moves.
const groupOf = (segment) => {
  const name = SEGMENTS[segment].name;
  if (/forearm|radius|hand|thumb|index|middle|ring|little/.test(name)) return 'lower arm';
  if (/upper arm|girdle/.test(name)) return 'upper arm';
  if (/shank|foot|toes/.test(name)) return 'lower leg';
  if (/thigh/.test(name)) return 'thigh';
  return 'trunk';
};
const NEIGHBOURS = {
  'lower arm': ['lower arm', 'upper arm'],
  'upper arm': ['upper arm', 'lower arm', 'trunk'],
  trunk: ['trunk', 'upper arm', 'thigh'],
  thigh: ['thigh', 'trunk', 'lower leg'],
  'lower leg': ['lower leg', 'thigh'],
};
// The neighbourhoods a part may use: those of the group most of its vertices are nearest to
function allowedFor(part) {
  const votes = {};
  for (let i = 0; i < part.pos.length / 3; i += 7) {
    const [first] = softWeights(part, i, null);
    votes[groupOf(first)] = (votes[groupOf(first)] ?? 0) + 1;
  }
  const home = Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0];
  return new Set(NEIGHBOURS[home]);
}
function softWeights(part, i, allowed) {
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
        if (allowed && !allowed.has(boneGroup[bone])) continue;
        const d = (list[k] - p[0]) ** 2 + (list[k + 1] - p[1]) ** 2 + (list[k + 2] - p[2]) ** 2;
        if (d < (nearest.get(bone) ?? Infinity)) nearest.set(bone, d);
      }
    }
    // everything nearer than the shell just searched has been seen
    const sure = [...nearest.values()].filter((d) => d <= ((ring - 1) * CELL) ** 2).length;
    if (sure >= NEAREST) break;
  }
  const byDistance = [...nearest].sort((a, b) => a[1] - b[1]);
  alongFinger = false;
  const usable = byDistance;
  boneDistance = usable.length ? Math.sqrt(usable[0][1]) : 0;
  if (!usable.length) return [seg.chest, seg.chest, 1];
  const tally = new Map();
  for (const [bone, d] of usable.slice(0, NEAREST)) {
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
boneRig.forEach((rig, bone) => (boneGroup[bone] = groupOf(rig[2] >= 0.5 ? rig[0] : rig[1])));

// ---------- Pack ----------

const HEAD_PARTS = /face|facial|scalp|ocul|\boris\b|\bnasi\b|nasalis|labii|anguli|mentalis|risorius|zygomaticus|buccinator|masseter|temporalis|pterygoid|frontalis|occipitofrontalis|auricular|procerus|corrugator|platysma|temporoparietalis|tongue|gloss|palat|pharyn/;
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
  const allowed = rigid ? null : allowedFor(part);
  const cut = new Set(); // vertices beyond the knuckles
  for (let i = 0; i < n; i++) {
    const [a, b, w] = rigid ?? softWeights(part, i, allowed);
    if (!rigid) depth += boneDistance / n;
    if (!rigid && alongFinger) cut.add(i);
    skin.set([a, b, Math.round(w * 255)], i * 3);
    tally.set(a, (tally.get(a) ?? 0) + w);
    tally.set(b, (tally.get(b) ?? 0) + 1 - w);
  }
  const main = SEGMENTS[[...tally].sort((x, y) => y[1] - x[1])[0][0]].name;
  const region = HEAD_PARTS.test(part.name) || /head|jaw/.test(main) ? 'face'
    : /arm|radius|hand|thumb|index|middle|ring|little/.test(main) ? 'arms' : /thigh|shank|foot|toes/.test(main) ? 'legs' : 'torso';
  if (cut.size) {
    const kept = [];
    for (let i = 0; i < part.tri.length; i += 3) {
      if (!cut.has(part.tri[i]) && !cut.has(part.tri[i + 1]) && !cut.has(part.tri[i + 2])) kept.push(part.tri[i], part.tri[i + 1], part.tri[i + 2]);
    }
    part.tri = kept;
  }
  const indices = n > 65535 ? new Uint32Array(part.tri.length) : new Uint16Array(part.tri.length);
  for (let i = 0; i < part.tri.length; i++) indices[i] = part.tri[i] - (i ? part.tri[i - 1] : 0);
  index.push({
    id: part.id, name: part.name, ja: jaOf.get(part.id), kind: part.kind, region,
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
  segments: SEGMENTS.map((s) => ({ name: s.name, parent: s.parent, joint: s.joint, pivot: round(s.pivot ?? s.a), a: round(s.a), b: round(s.b) })),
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

// The topology, for the record
const printTree = (name, indent) => {
  const s = SEGMENTS.find((x) => x.name === name);
  if (!name.startsWith('right ')) console.log(`${indent}${name}  ← ${s.joint} at [${round(s.pivot ?? s.a).map((x) => Math.round(x)).join(', ')}]`);
  for (const child of SEGMENTS.filter((x) => x.parent === name)) printTree(child.name, indent + '  ');
};
console.log('skeleton (left side shown; the right mirrors it):');
printTree('pelvis', '  ');
