// Loads the anatomy model written by tools/build-models.mjs: a JSON index plus one binary holding every
// part's positions, triangles and skinning weights. The binary is zstd-compressed when the build had zstd.

// The decompress-only build: about 100 kB of WebAssembly. Loaded from jsDelivr, which serves the package's own
// files unchanged (a re-bundling CDN paired the module with the wrong .wasm). The package's internal "#resolver"
// import is pointed at its browser build by the import map in index.html.
const DECOMPRESS_URL = 'https://cdn.jsdelivr.net/npm/compress-utils@0.12.4/dist/algorithms/zstd/decompress/index.js';
// Always revalidated: a rebuilt model must not be mixed with a cached half of the previous one
const FRESH = { cache: 'no-cache' };
const version = new URL(import.meta.url).search; // "?v=<commit>" on the deployed site, so models are never stale

async function fetchBinary(base) {
  const packed = await fetch(`${base}anatomy.bin.zst${version}`, FRESH);
  if (packed.ok) {
    const { decompress } = await import(DECOMPRESS_URL);
    return decompress(new Uint8Array(await packed.arrayBuffer()));
  }
  const plain = await fetch(`${base}anatomy.bin${version}`, FRESH);
  if (!plain.ok) throw new Error('anatomy model not found — run `node tools/build-models.mjs` first');
  return new Uint8Array(await plain.arrayBuffer());
}

// Returns { meta, parts: [{ ...index entry, positions: Float32Array (mm), indices, skinIndex, skinWeight }] }
export async function loadAnatomy(base = 'models/') {
  const [meta, bytes] = await Promise.all([
    fetch(`${base}anatomy.json${version}`, FRESH).then((r) => {
      if (!r.ok) throw new Error('anatomy model not found — run `node tools/build-models.mjs` first');
      return r.json();
    }),
    fetchBinary(base),
  ]);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const span = meta.max.map((m, i) => (m - meta.min[i]) / 65535);
  const parts = meta.parts.map((p) => {
    // Positions and indices are stored as running differences
    const steps = new Uint16Array(buffer, p.positions, p.vertices * 3);
    const positions = new Float32Array(p.vertices * 3);
    const last = [0, 0, 0];
    for (let i = 0; i < steps.length; i++) {
      last[i % 3] = (last[i % 3] + steps[i]) & 0xffff;
      positions[i] = meta.min[i % 3] + last[i % 3] * span[i % 3];
    }
    const Index = p.wide ? Uint32Array : Uint16Array;
    const indices = new Index(buffer.slice(p.indices, p.indices + p.triangles * 3 * Index.BYTES_PER_ELEMENT));
    for (let i = 1; i < indices.length; i++) indices[i] += indices[i - 1];
    const skin = new Uint8Array(buffer, p.skin, p.vertices * 3);
    const skinIndex = new Uint16Array(p.vertices * 4);
    const skinWeight = new Float32Array(p.vertices * 4);
    for (let i = 0; i < p.vertices; i++) {
      skinIndex[i * 4] = skin[i * 3];
      skinIndex[i * 4 + 1] = skin[i * 3 + 1];
      skinWeight[i * 4] = skin[i * 3 + 2] / 255;
      skinWeight[i * 4 + 1] = 1 - skin[i * 3 + 2] / 255;
    }
    return { ...p, positions, indices, skinIndex, skinWeight };
  });
  spreadForearmTwist(meta, parts);
  return { meta, parts };
}

// Turning the palm over rolls the radius round the ulna by up to half a turn. Flesh weighted partly to
// one bone and partly to the other would be averaged between two places half a turn apart and collapse
// toward the axis: the forearm wrung flat. Really the twist is spread along the forearm: none at the
// elbow, all of it at the wrist. So two in-between "bones" are added on each side (a third and two thirds
// of the radius's roll; the rig places them), and every soft vertex's share of ulna and radius is handed
// to the two of the four levels that bracket how far down the forearm it lies. Bones themselves are left
// alone: the ulna stays, the radius rolls.
export const FOREARM_TWISTS = [1 / 3, 2 / 3];
export function spreadForearmTwist(meta, parts) {
  const index = (name) => meta.segments.findIndex((seg) => seg.name === name);
  for (const side of ['left', 'right']) {
    const ulna = index(`${side} forearm`);
    const radius = index(`${side} radius`);
    if (ulna < 0 || radius < 0 || index(`${side} forearm twist 1`) >= 0) continue;
    const levels = [ulna];
    FOREARM_TWISTS.forEach((share, n) => {
      levels.push(meta.segments.length);
      meta.segments.push({ ...meta.segments[ulna], name: `${side} forearm twist ${n + 1}`, parent: `${side} forearm`, joint: 'none: flesh only, part of the way round with the radius' });
    });
    levels.push(radius);
    const from = meta.joints[side].elbow;
    const axis = meta.joints[side].wrist.map((c, k) => c - from[k]);
    const length2 = axis[0] ** 2 + axis[1] ** 2 + axis[2] ** 2;
    for (const part of parts) {
      if (part.kind !== 'muscle' && part.kind !== 'ligament') continue;
      const { positions, skinIndex, skinWeight } = part;
      for (let v = 0; v < part.vertices; v++) {
        let share = 0; // of this vertex, on ulna and radius together
        const kept = [];
        for (let slot = 0; slot < 2; slot++) {
          const bone = skinIndex[v * 4 + slot];
          const weight = skinWeight[v * 4 + slot];
          if (bone === ulna || bone === radius) share += weight;
          else if (weight > 0) kept.push([bone, weight]);
        }
        if (share <= 0) continue;
        const along = ((positions[v * 3] - from[0]) * axis[0] + (positions[v * 3 + 1] - from[1]) * axis[1] + (positions[v * 3 + 2] - from[2]) * axis[2]) / length2;
        const place = Math.min(Math.max(along, 0), 1) * (levels.length - 1);
        const lower = Math.min(Math.floor(place), levels.length - 2);
        const slots = [...kept, [levels[lower], share * (1 - (place - lower))], [levels[lower + 1], share * (place - lower)]];
        for (let slot = 0; slot < 4; slot++) {
          skinIndex[v * 4 + slot] = slots[slot]?.[0] ?? 0;
          skinWeight[v * 4 + slot] = slots[slot]?.[1] ?? 0;
        }
      }
    }
  }
}
