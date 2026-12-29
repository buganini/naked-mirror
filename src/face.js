// The muscles of expression: how the face landmarks' displacements are laid over the atlas's muscles and
// spread across them. No three.js here, so that it can be run on its own.

const CELL = 2; // millimetres
const FOLLOW = 24; // the most a vertex comes forward to stay over the bone, in millimetres

// How far forward the bones and teeth of the face stand, looked at from the front: a grid over x (across)
// and z (up) holding the most forward y (−Y is forward) of any bone surface there, smoothed a little so
// that flesh slides over it without catching on every tooth. `at(x, z)` reads it, null where there is no
// bone behind (or the place is off the face).
export function boneFront(parts, head) {
  const x0 = head.earRight[0] - 10;
  const x1 = head.earLeft[0] + 10;
  const z0 = head.chin[2] - 20;
  const z1 = head.top[2];
  const back = (head.earLeft[1] + head.nasion[1]) / 2; // only the front half of the head counts
  const nx = Math.ceil((x1 - x0) / CELL) + 1;
  const nz = Math.ceil((z1 - z0) / CELL) + 1;
  let grid = new Float32Array(nx * nz).fill(Infinity);
  const put = (x, y, z) => {
    if (y > back) return;
    const i = Math.round((x - x0) / CELL);
    const k = Math.round((z - z0) / CELL);
    if (i < 0 || k < 0 || i >= nx || k >= nz) return;
    if (y < grid[k * nx + i]) grid[k * nx + i] = y;
  };
  for (const part of parts) {
    if (part.kind !== 'bone' && part.kind !== 'tooth') continue;
    const p = part.positions;
    let inside = false;
    for (let v = 0; v < p.length && !inside; v += 3) inside = p[v] > x0 && p[v] < x1 && p[v + 2] > z0 && p[v + 2] < z1 && p[v + 1] < back;
    if (!inside) continue;
    // every triangle, sampled finely enough to leave no cell out
    for (let t = 0; t < part.indices.length; t += 3) {
      const [a, b, c] = [part.indices[t] * 3, part.indices[t + 1] * 3, part.indices[t + 2] * 3];
      const edge = Math.max(Math.hypot(p[b] - p[a], p[b + 2] - p[a + 2]), Math.hypot(p[c] - p[a], p[c + 2] - p[a + 2]), Math.hypot(p[c] - p[b], p[c + 2] - p[b + 2]));
      const steps = Math.min(Math.max(1, Math.ceil(edge / (CELL * 0.5))), 200);
      for (let u = 0; u <= steps; u++) for (let v = 0; v <= steps - u; v++) {
        const [s, r] = [u / steps, v / steps];
        const q = 1 - s - r;
        put(p[a] * q + p[b] * s + p[c] * r, p[a + 1] * q + p[b + 1] * s + p[c + 1] * r, p[a + 2] * q + p[b + 2] * s + p[c + 2] * r);
      }
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(grid);
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      if (grid[k * nx + i] === Infinity) continue;
      let sum = 0;
      let count = 0;
      for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) {
        const value = grid[(k + dk) * nx + i + di];
        if (i + di < 0 || i + di >= nx || k + dk < 0 || k + dk >= nz || !(value < Infinity)) continue;
        sum += value;
        count++;
      }
      next[k * nx + i] = sum / count;
    }
    grid = next;
  }
  const at = (x, z) => {
    const fx = (x - x0) / CELL;
    const fz = (z - z0) / CELL;
    const i = Math.floor(fx);
    const k = Math.floor(fz);
    if (i < 0 || k < 0 || i >= nx - 1 || k >= nz - 1) return null;
    const [a, b, c, d] = [grid[k * nx + i], grid[k * nx + i + 1], grid[(k + 1) * nx + i], grid[(k + 1) * nx + i + 1]];
    if (!(a < Infinity && b < Infinity && c < Infinity && d < Infinity)) return null;
    const [tx, tz] = [fx - i, fz - k];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  };
  return { at };
}

// A face is not the atlas's face: carried into the skull, the landmarks round your eye do not land on the
// atlas's eye. So each feature's landmarks are laid over the atlas muscle that makes that feature — same
// middle, same spread — before their displacements are handed to the muscles. `boxes` maps a feature to
// { centre, size } of its muscle in the atlas (mm; x across, y depth, z up).
export function registerField(field, boxes) {
  const { count, points, groups } = field;
  const out = new Float32Array(points);
  const members = {};
  for (let c = 0; c < count; c++) (members[groups[c]] ??= []).push(c);
  for (const [group, list] of Object.entries(members)) {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const c of list) for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], points[c * 3 + k]);
      hi[k] = Math.max(hi[k], points[c * 3 + k]);
    }
    const middle = lo.map((v, k) => (v + hi[k]) / 2);
    // which side of the face this group is on decides which eye or brow it is
    const box = boxes[group.replace(/Left|Right/, '')]?.[middle[0] >= 0 ? 'left' : 'right'];
    if (!box) continue;
    for (const c of list) for (let k = 0; k < 3; k++) {
      const spread = hi[k] - lo[k];
      const fit = k === 1 ? 0 : box.size[k] != null && spread > 1 ? box.size[k] / spread : 1; // depth: onto the muscle
      out[c * 3 + k] = box.centre[k] + (points[c * 3 + k] - middle[k]) * fit;
    }
  }
  return { ...field, points: out };
}

// Spreads the landmarks' displacements over a mesh: each vertex takes those of the landmarks near it,
// nearer ones counting for more, and nothing where no landmark is near. The landmarks move the flesh
// across the face and up and down it, and the face is not flat: a lip pulled to one side goes round the
// curve of the teeth. So with `front` (see boneFront) a vertex also comes forward by as much as the bone
// under its new place stands forward of the bone under its old one, and keeps its height over the bone
// instead of sinking into it.
export function spreadField(field, positions, out, front = null) {
  const n = out.length / 3;
  const { count, points, moves } = field;
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    let total = 0.3; // the pull of staying put
    let mx = 0;
    let my = 0;
    let mz = 0;
    for (let c = 0; c < count; c++) {
      const dx = x - points[c * 3];
      const dy = y - points[c * 3 + 1];
      const dz = z - points[c * 3 + 2];
      const d2 = dx * dx + dy * dy * 0.35 + dz * dz; // depth counts for less: the skin lies in front of the muscle
      if (d2 > 1600) continue;
      const weight = Math.exp(-d2 / 260);
      total += weight;
      mx += weight * moves[c * 3];
      my += weight * moves[c * 3 + 1];
      mz += weight * moves[c * 3 + 2];
    }
    mx /= total;
    my /= total;
    mz /= total;
    if (front && (mx || mz)) {
      const from = front.at(x, z);
      const to = from == null ? null : front.at(x + mx, z + mz);
      // (−Y is forward; never more than the flesh is thick, and only ever outward)
      if (to != null && to < from) my = Math.min(my, Math.max(to - from, -FOLLOW));
    }
    out[i * 3] = mx;
    out[i * 3 + 1] = my;
    out[i * 3 + 2] = mz;
  }
}

