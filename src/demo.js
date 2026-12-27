// Demo for when there is no camera: generates animated synthetic landmarks in MediaPipe's output format.

const W = 1280;
const H = 720;
export const DEMO_SIZE = { width: W, height: H };

const rot = (v, a) => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });
const at = (p, v, s) => ({ x: p.x + v.x * s, y: p.y + v.y * s });

// Synthesizes a 21-point hand. d: finger direction, p: -1..1 (palm flip), curl: 0..1 (fist)
function synthHand(wrist, d, size, p, curl) {
  const n = { x: -d.y, y: d.x };
  const pt = (along, side) => ({ x: wrist.x + (d.x * along + n.x * side * p) * size, y: wrist.y + (d.y * along + n.y * side * p) * size });
  const lm = [wrist, pt(0.25, -0.3), pt(0.5, -0.62), pt(0.74, -0.84), pt(0.94, -0.98)];
  const side = [-0.38, -0.12, 0.12, 0.36];
  const mcp = [0.95, 1.0, 0.95, 0.86];
  const fl = [0.95, 1.05, 0.98, 0.8];
  for (let f = 0; f < 4; f++) {
    let along = mcp[f];
    lm.push(pt(along, side[f]));
    [0.42, 0.26, 0.2].forEach((seg, j) => {
      along += seg * fl[f] * (1 - 0.75 * curl * ((j + 1) / 3));
      lm.push(pt(along, side[f] * (1 + 0.08 * (j + 1))));
    });
  }
  return lm;
}

export function demoFrame(t) {
  const pose = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  const set = (i, p) => (pose[i] = { x: p.x / W, y: p.y / H, visibility: 1 });
  const hands = [];
  const U = 190;

  const arm = (side, S, upperAngle, elbowAngle, pron, curl) => {
    const [s, e, w] = side === 'left' ? [11, 13, 15] : [12, 14, 16];
    const ud = rot({ x: 0, y: 1 }, upperAngle);
    const E = at(S, ud, U);
    const fd = rot(ud, elbowAngle);
    const Wr = at(E, fd, U * 0.92);
    set(s, S);
    set(e, E);
    set(w, Wr);
    hands.push(synthHand(Wr, fd, 62, pron, curl).map((p) => ({ x: p.x / W, y: p.y / H })));
  };

  const k = (Math.sin(t * 1.6) + 1) / 2;
  // The person's left arm is on the right of the unmirrored frame: repeated elbow flexion
  arm('left', { x: 780, y: 250 }, -0.35, -(0.2 + 2.2 * k), 1, k * 0.9);
  // Right arm: raised, flipping the palm
  arm('right', { x: 500, y: 250 }, 0.9 + 0.15 * Math.sin(t * 0.9), 1.5 + 0.3 * Math.sin(t * 1.3), Math.cos(t * 1.1), 0);
  return { pose, hands };
}
