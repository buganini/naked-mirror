// Lucas–Kanade optical flow, in pyramids: where a small patch of one grey picture has gone to in the
// next. Used to carry a joint along for a few frames when the 2D model stops finding it (see rtmw.js).

// A grey picture and its halvings, coarsest last. `grey` is a Float32Array of w × h.
export function pyramid(grey, w, h, levels = 3) {
  const out = [{ data: grey, w, h }];
  for (let n = 1; n < levels; n++) {
    const from = out[n - 1];
    const [hw, hh] = [from.w >> 1, from.h >> 1];
    const data = new Float32Array(hw * hh);
    for (let y = 0; y < hh; y++) {
      for (let x = 0; x < hw; x++) {
        const i = y * 2 * from.w + x * 2;
        data[y * hw + x] = (from.data[i] + from.data[i + 1] + from.data[i + from.w] + from.data[i + from.w + 1]) / 4;
      }
    }
    out.push({ data, w: hw, h: hh });
  }
  return out;
}

const sample = ({ data, w, h }, x, y) => {
  x = Math.max(0, Math.min(w - 1.001, x));
  y = Math.max(0, Math.min(h - 1.001, y));
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - x0, y - y0];
  const i = y0 * w + x0;
  return (data[i] * (1 - fx) + data[i + 1] * fx) * (1 - fy) + (data[i + w] * (1 - fx) + data[i + w + 1] * fx) * fy;
};

const RADIUS = 7; // the patch is 15 × 15 at every level

// Where the patch about (x, y) in `from` is in `to`: [x, y], or null when the patch has too little in it
// to follow (a plain wall) or what is found there does not look like it.
export function follow(from, to, x, y) {
  let [gx, gy] = [0, 0];
  for (let level = from.length - 1; level >= 0; level--) {
    const [a, b] = [from[level], to[level]];
    const [px, py] = [x / 2 ** level, y / 2 ** level];
    const patch = [];
    let [xx, xy, yy] = [0, 0, 0];
    for (let dy = -RADIUS; dy <= RADIUS; dy++) {
      for (let dx = -RADIUS; dx <= RADIUS; dx++) {
        const ix = (sample(a, px + dx + 1, py + dy) - sample(a, px + dx - 1, py + dy)) / 2;
        const iy = (sample(a, px + dx, py + dy + 1) - sample(a, px + dx, py + dy - 1)) / 2;
        patch.push([sample(a, px + dx, py + dy), ix, iy]);
        xx += ix * ix;
        xy += ix * iy;
        yy += iy * iy;
      }
    }
    const det = xx * yy - xy * xy;
    // the smaller eigenvalue of the patch's gradients: under this it is flat, or an edge that slides
    const least = (xx + yy - Math.sqrt((xx - yy) ** 2 + 4 * xy * xy)) / 2 / patch.length;
    if (least < 1 || det === 0) {
      if (level === 0) return null;
      [gx, gy] = [gx * 2, gy * 2];
      continue;
    }
    let [vx, vy] = [0, 0];
    let left = 0;
    for (let turn = 0; turn < 12; turn++) {
      let [bx, by, n] = [0, 0, 0];
      left = 0;
      for (let dy = -RADIUS; dy <= RADIUS; dy++) {
        for (let dx = -RADIUS; dx <= RADIUS; dx++) {
          const [value, ix, iy] = patch[n++];
          const diff = value - sample(b, px + dx + gx + vx, py + dy + gy + vy);
          bx += diff * ix;
          by += diff * iy;
          left += Math.abs(diff);
        }
      }
      const [sx, sy] = [(yy * bx - xy * by) / det, (xx * by - xy * bx) / det];
      vx += sx;
      vy += sy;
      if (sx * sx + sy * sy < 0.0009) break;
    }
    if (level === 0) {
      if (left / patch.length > 20) return null; // of 255: not the same patch
      return [x + gx + vx, y + gy + vy];
    }
    [gx, gy] = [(gx + vx) * 2, (gy + vy) * 2];
  }
  return null;
}

// There and back again: followed forward, then back from where it got to; kept only when that returns
// to within `slack` pixels of where it started. A patch that was covered or left behind does not.
export function followSurely(from, to, x, y, slack = 0.7) {
  const there = follow(from, to, x, y);
  if (!there) return null;
  const back = follow(to, from, there[0], there[1]);
  if (!back || Math.hypot(back[0] - x, back[1] - y) > slack) return null;
  return there;
}
