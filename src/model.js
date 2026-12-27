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
  return { meta, parts };
}
