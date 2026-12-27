// Works out the camera's angle of view from the pose model itself, so the model can be drawn through the
// same lens as the picture.
//
// The pose model gives every landmark twice: where it is in the picture, and where it is in the body's own
// space (metres, about the hips, turned the way the camera sees it). A pinhole camera of focal length f,
// with the hips at (Tx, Ty, Tz) in front of it, puts a body point (X, Y, Z) at picture position
//   u = f·(X + Tx) / (Z + Tz),   v = f·(Y + Ty) / (Z + Tz)        (u, v from the picture's middle)
// which, multiplied out, is linear in f, f·Tx, f·Ty and Tz:
//   f·X + (f·Tx) − u·Tz = u·Z,   f·Y + (f·Ty) − v·Tz = v·Z
// so each frame's landmarks give those four by least squares. The answer is only worth anything when the
// body has some depth to it in that frame (a flat pose looks the same through any lens from further away),
// so frames are kept only then, and the angle reported is the middle one of those kept.

const KEEP = 240; // frames remembered
const NEEDED = 15; // frames before an answer is given

// Solves the n×n system a·x = b in place (Gaussian elimination with pivoting); null if it has no one answer
function solveLinear(a, b) {
  const n = b.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    if (Math.abs(a[pivot][col]) < 1e-9) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];
    for (let row = col + 1; row < n; row++) {
      const factor = a[row][col] / a[col][col];
      for (let k = col; k < n; k++) a[row][k] -= factor * a[col][k];
      b[row] -= factor * b[col];
    }
  }
  const x = new Array(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let sum = b[row];
    for (let k = row + 1; k < n; k++) sum -= a[row][k] * x[k];
    x[row] = sum / a[row][row];
  }
  return x;
}

// One frame's focal length in pixels, or null when the frame cannot say.
// pose: landmarks in the picture (x, y in 0..1); world: the same landmarks in metres; w, h: picture size
export function focalFromFrame(pose, world, w, h, why = {}) {
  const ata = [0, 0, 0, 0].map(() => [0, 0, 0, 0]);
  const atb = [0, 0, 0, 0];
  const add = (row, value, weight) => {
    for (let i = 0; i < 4; i++) {
      atb[i] += weight * row[i] * value;
      for (let k = 0; k < 4; k++) ata[i][k] += weight * row[i] * row[k];
    }
  };
  let used = 0;
  let depthSum = 0;
  let depthSquares = 0;
  for (let i = 0; i < pose.length && i < world.length; i++) {
    const weight = Math.min(pose[i].visibility ?? 1, world[i].visibility ?? 1);
    // only landmarks really in the picture: the model guesses the rest
    if (weight < 0.5 || pose[i].x < 0 || pose[i].x > 1 || pose[i].y < 0 || pose[i].y > 1) continue;
    const u = (pose[i].x - 0.5) * w;
    const v = (pose[i].y - 0.5) * h;
    const { x, y, z } = world[i];
    add([x, 1, 0, -u], u * z, weight);
    add([y, 0, 1, -v], v * z, weight);
    used++;
    depthSum += z;
    depthSquares += z * z;
  }
  if (used < 8) return (why.reason = `only ${used} landmarks in view`), null;
  // how much depth the body has in this frame, in metres
  const depthSpread = Math.sqrt(Math.max(0, depthSquares / used - (depthSum / used) ** 2));
  if (depthSpread < 0.06) return (why.reason = `body too flat (${(depthSpread * 100).toFixed(0)} cm of depth)`), null;
  const answer = solveLinear(ata, atb);
  if (!answer) return (why.reason = 'no single answer'), null;
  const [f, , , distance] = answer;
  if (!(f > 0) || !(distance > 0.25) || distance > 8) return (why.reason = `fit off: focal ${f.toFixed(0)} px, distance ${distance.toFixed(2)} m`), null;
  return f;
}

export function createLensEstimator() {
  const angles = []; // degrees across the picture, one per frame kept
  return {
    // Takes one frame; returns the angle of view now believed (degrees across the picture), or null
    add(pose, world, w, h) {
      this.seen++;
      const why = {};
      const f = pose && world ? focalFromFrame(pose, world, w, h, why) : null;
      if (f) {
        const angle = (2 * Math.atan(w / 2 / f) * 180) / Math.PI;
        // the same range the slider has
        if (angle >= 10 && angle <= 110) {
          angles.push(angle);
          if (angles.length > KEEP) angles.shift();
        } else why.reason = `angle ${angle.toFixed(0)}° out of range`;
      } else if (!pose || !world) why.reason = world ? 'no body found' : 'no 3D landmarks';
      this.last = why.reason ?? 'used'; // what became of the latest frame
      return this.angle;
    },
    get angle() {
      if (angles.length < NEEDED) return null;
      const sorted = [...angles].sort((a, b) => a - b);
      return sorted[sorted.length >> 1];
    },
    get frames() {
      return angles.length;
    },
    get needed() {
      return NEEDED;
    },
    seen: 0, // frames offered, usable or not
    last: '',
    reset() {
      angles.length = 0;
      this.seen = 0;
    },
  };
}
