// RTMW3D as the tracker for the body and hands, in place of MediaPipe's pose and hand models.
//
// RTMW3D (MMPose) is one network that finds 133 points on a person — body, feet, face and both hands —
// with a depth for each, in metres about the pelvis. It runs on the page's own server when that can run
// it (see tools/serve.py), and otherwise here with ONNX Runtime Web (WebGPU, or the CPU when there is none). Its answers are turned into what the rig already takes: MediaPipe's 33 pose
// landmarks, the same in metres, and 21 landmarks per hand. The face stays with MediaPipe: RTMW3D has 68
// points on it and no iris or expression scores.
//
// The model files are a third-party export (Hugging Face: RabbitDaisuke/rtmw3d-webgpu-onnx) of OpenMMLab's
// weights with the decoding built into the graph: input 1×3×384×288, outputs `keypoints` 1×133×3 (pixels
// in the crop, metres) and `scores` 1×133. A copy in .cache/rtmw/ beside the page is used when there is
// one.
//
// NLF (Neural Localizer Fields, Sárándi and Pons-Moll) is here too, for a local build only: its models are
// for non-commercial research, so the file is neither published nor fetched. tools/convert-nlf.py makes
// `.cache/nlf/nlf-s.onnx` from the published model, asking it for the same 133 points (71 of them; the
// rest of the face scores nought) and answering as the RTMW3D export does, from a 256×256 crop.

import { pyramid, followSurely } from './flow.js';

const params = new URLSearchParams(location.search);
const ORT_BASE = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${params.get('ort') ?? '1.27.0'}/dist/`;
const MODEL_HOME = 'https://huggingface.co/RabbitDaisuke/rtmw3d-webgpu-onnx/resolve/main/onnx/';
// Which way the model's depth runs is taken to be MediaPipe's (larger is farther); ?zsign=-1 turns it over
const Z_SIGN = Number(params.get('zsign') ?? 1);
// A point counts as found when it scores this share of the best body point…
const SHARE = Number(params.get('rtmwshare') ?? 0.35);
// …and nobody is there at all when the best scores less than this (an empty picture reaches about 0.4)
const NOBODY = Number(params.get('rtmwmin') ?? 0.5);

export const RTMW_MODELS = [
  // L in 32-bit only. X is half as fast again for the same published accuracy. The 16-bit files give a few points in a hundred a depth 5–80 cm off on a GPU, for a
  // fifth less time; the 8-bit ones run on the CPU whatever is asked for, at a frame a second.
  ['rtmw3d-l-fp32.onnx', 'RTMW3D-L (230 MB)'],
  // Any point of the body in 3D from one small network. Needs the file tools/convert-nlf.py makes.
  ['nlf-s.onnx', 'NLF-S (86 MB)'],
  // A 2D model: 17 points on the body and no depth at all. The depth is worked out from bone lengths
  // (see `byRules` below), which takes any model that gives the 17 COCO points.
  // Marked NG: on the camera, sitting close, it finds a head and no shoulders on more than half the frames.
  ['movenet-thunder#rules', 'MoveNet Thunder + Lucas–Kanade + bone-length depth (13 MB) (NG)'],
  // Another 2D model, slower and better at finding a joint. Its file is not published anywhere this page
  // can load it from, so it needs a copy in .cache/rtmo/pkg/. Marked NG: elbows turned the wrong way.
  ['rtmo-s#rules', 'RTMO-s + Lucas–Kanade + bone-length depth (40 MB) (NG)'],
];

// The ONNX files: the folder under .cache/ a copy is looked for in, where else it can be had, the crop it
// is shown, and what is taken from and divided into each colour first. NLF wants to see the whole person
// with room to spare (`room`: how much wider than the points found the crop is), and its scores are made
// from its own doubt, which is low even for a body mostly out of the picture.
const ONNX = {
  'rtmw3d-l-fp32.onnx': { folder: 'rtmw', home: MODEL_HOME, size: [288, 384], mean: [123.675, 116.28, 103.53], std: [58.395, 57.12, 57.375] },
  'nlf-s.onnx': { folder: 'nlf', home: null, size: [256, 256], mean: [0, 0, 0], std: [1, 1, 1], room: 1.8, rim: 16.5 },
};

// RTMW's order: body 0–16 (COCO), feet 17–22, face 23–90 (the 68-point scheme), left hand 91–111, right
// hand 112–132. Below, where each of MediaPipe's 33 pose landmarks is taken from.
const FACE = 23;
const [HAND_L, HAND_R] = [91, 112];
const POSE_FROM = [
  0, // nose
  FACE + 42, 1, FACE + 45, // left eye: inner corner, eye, outer corner
  FACE + 39, 2, FACE + 36, // right eye
  3, 4, // ears
  FACE + 54, FACE + 48, // corners of the mouth, left and right
  5, 6, 7, 8, 9, 10, // shoulders, elbows, wrists
  HAND_L + 17, HAND_R + 17, // little-finger knuckles
  HAND_L + 5, HAND_R + 5, // index knuckles
  HAND_L + 2, HAND_R + 2, // thumbs
  11, 12, 13, 14, 15, 16, // hips, knees, ankles
  19, 22, // heels
  17, 20, // big toes
];
// Bones whose real length is known well enough to tell how many pixels a metre is (lengths from the atlas)
const KNOWN = [[5, 6, 0.303], [5, 7, 0.284], [6, 8, 0.284], [7, 9, 0.248], [8, 10, 0.248], [5, 11, 0.511], [6, 12, 0.511], [11, 13, 0.404], [12, 14, 0.404], [13, 15, 0.357], [14, 16, 0.357]];

async function whereIs(file) {
  const { folder, home } = ONNX[file];
  const near = `.cache/${folder}/${file}`;
  const found = await fetch(near, { method: 'HEAD' }).then((r) => r.ok, () => false);
  if (!found && !home) throw new Error(`${near} is not there; tools/convert-nlf.py makes it`);
  return found ? near : home + file;
}

// The model run by the page's own server (tools/serve.py with ONNX Runtime, which `make run` sets up):
// native code on the same computer, several times faster than the browser. The crop goes to it as it is
// and the points come back; the server listens on this computer only. Null when there is no such server
// or it does not have the file.
async function onServer(file) {
  if (params.get('ep')) return null; // a backend in the browser was asked for by name
  const has = await fetch('infer').then((r) => (r.ok ? r.json() : null), () => null);
  if (!has?.models?.includes(file)) return null;
  const { size, room, rim } = ONNX[file];
  const [IN_W, IN_H] = size;
  const where = { provider: '' };
  const run = async (pixels) => {
    const response = await fetch(`infer?model=${file}`, { method: 'POST', body: pixels });
    if (!response.ok) throw new Error(`the server could not run ${file}: ${await response.text()}`);
    where.provider = response.headers.get('X-Provider') ?? '';
    const numbers = new Float32Array(await response.arrayBuffer());
    return { k: numbers.subarray(0, 399), scores: numbers.subarray(399, 532) };
  };
  await run(new Uint8ClampedArray(IN_W * IN_H * 4)); // loads the model there, which takes a few seconds
  return { size, room, rim, run, release: async () => {}, where: () => `local server · ${where.provider}` };
}

// The model run in the page with ONNX Runtime Web
async function inBrowser(file) {
  const ort = await import(`${ORT_BASE}ort.webgpu.min.mjs`);
  ort.env.wasm.wasmPaths = ORT_BASE;
  const url = await whereIs(file);
  const { size, room, rim, mean: MEAN, std: STD } = ONNX[file];
  const [IN_W, IN_H] = size;
  let session = null;
  let provider = '';
  let failure = null;
  for (const name of params.get('ep') ? [params.get('ep')] : ['webgpu', 'wasm']) {
    try {
      session = await ort.InferenceSession.create(url, { executionProviders: [name], graphOptimizationLevel: 'all' });
      provider = name;
      break;
    } catch (error) {
      console.warn(`${file} on ${name} failed`, error);
      failure = error;
    }
  }
  if (!session) throw failure;
  const input = new Float32Array(3 * IN_W * IN_H);
  const plane = IN_W * IN_H;
  const run = async (pixels) => {
    for (let i = 0; i < plane; i++) {
      input[i] = (pixels[i * 4] - MEAN[0]) / STD[0];
      input[plane + i] = (pixels[i * 4 + 1] - MEAN[1]) / STD[1];
      input[2 * plane + i] = (pixels[i * 4 + 2] - MEAN[2]) / STD[2];
    }
    const result = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, IN_H, IN_W]) });
    return { k: result.keypoints.data, scores: result.scores.data };
  };
  return { size, room, rim, run, release: () => session.release?.(), where: () => (provider === 'webgpu' ? 'WebGPU' : 'CPU') };
}

// MoveNet (Google, Apache-2.0): a 2D model, 17 body points in COCO's order, which is RTMW's first 17. It
// runs in the page with TensorFlow.js. It is shown a square crop (256 pixels for Thunder, 192 for
// Lightning) and answers as RTMW3D does, with every point it does not have scored nought.
const TFJS = `https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@${params.get('tfjs') ?? '4.22.0'}/+esm`;
async function moveNet(file) {
  const tf = await import(TFJS);
  await tf.ready();
  const kind = file.replace('movenet-', '');
  const side = kind === 'thunder' ? 256 : 192;
  const model = await tf.loadGraphModel(`https://tfhub.dev/google/tfjs-model/movenet/singlepose/${kind}/4`, { fromTFHub: true });
  const run = async (pixels) => {
    const answer = tf.tidy(() => {
      const picture = tf.tensor3d(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.length), [side, side, 4], 'int32');
      return model.predict(picture.slice([0, 0, 0], [side, side, 3]).expandDims(0));
    });
    const found = await answer.data(); // 17 × (y, x, score), as shares of the square
    answer.dispose();
    const k = new Float32Array(399);
    const scores = new Float32Array(133);
    const put = (to, from) => {
      k[to * 3] = found[from * 3 + 1] * side;
      k[to * 3 + 1] = found[from * 3] * side;
      scores[to] = found[from * 3 + 2];
    };
    for (let i = 0; i < 17; i++) put(i, i);
    // the corners of the eyes, which the pose landmarks have and this model does not, are the eyes
    for (const [to, from] of [[FACE + 42, 1], [FACE + 45, 1], [FACE + 39, 2], [FACE + 36, 2]]) put(to, from);
    return { k, scores };
  };
  await run(new Uint8ClampedArray(side * side * 4)); // compiles the shaders, which takes seconds
  // MoveNet's best point on a person close to the camera scores 0.55–0.85, and under 0.2 on an empty room
  return { size: [side, side], nobody: 0.3, flow: true, run, release: () => model.dispose(), where: () => (tf.getBackend() === 'webgl' ? 'WebGL' : tf.getBackend()) };
}

// RTMO-s (OpenMMLab, Apache-2.0): a 2D model that finds every person in a 640×640 picture in one pass,
// 17 COCO points each. It runs in the page with ONNX Runtime Web from .cache/rtmo/pkg/end2end.onnx (the
// export in OpenMMLab's own download: blue-green-red, 0–255, outputs `dets` 1×N×5 and `keypoints`
// 1×N×17×3). The person it is surest of is taken.
async function rtmo() {
  const ort = await import(`${ORT_BASE}ort.webgpu.min.mjs`);
  ort.env.wasm.wasmPaths = ORT_BASE;
  const side = 640;
  let session = null;
  let provider = '';
  let failure = null;
  for (const name of params.get('ep') ? [params.get('ep')] : ['webgpu', 'wasm']) {
    try {
      session = await ort.InferenceSession.create('.cache/rtmo/pkg/end2end.onnx', { executionProviders: [name], graphOptimizationLevel: 'all' });
      provider = name;
      break;
    } catch (error) {
      console.warn(`RTMO-s on ${name} failed`, error);
      failure = error;
    }
  }
  if (!session) throw failure;
  const plane = side * side;
  const input = new Float32Array(3 * plane);
  const run = async (pixels) => {
    for (let i = 0; i < plane; i++) {
      input[i] = pixels[i * 4 + 2];
      input[plane + i] = pixels[i * 4 + 1];
      input[2 * plane + i] = pixels[i * 4];
    }
    const result = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, side, side]) });
    const { dets, keypoints } = result;
    const k = new Float32Array(399);
    const scores = new Float32Array(133);
    let best = -1;
    for (let n = 0; n < dets.dims[1]; n++) if (best < 0 || dets.data[n * 5 + 4] > dets.data[best * 5 + 4]) best = n;
    if (best < 0 || dets.data[best * 5 + 4] < 0.3) return { k, scores }; // nobody it is sure of
    const put = (to, from) => {
      k[to * 3] = keypoints.data[(best * 17 + from) * 3];
      k[to * 3 + 1] = keypoints.data[(best * 17 + from) * 3 + 1];
      scores[to] = keypoints.data[(best * 17 + from) * 3 + 2];
    };
    for (let i = 0; i < 17; i++) put(i, i);
    for (const [to, from] of [[FACE + 42, 1], [FACE + 45, 1], [FACE + 39, 2], [FACE + 36, 2]]) put(to, from);
    return { k, scores };
  };
  await run(new Uint8ClampedArray(plane * 4));
  // its points score 0.9–1 on a person and 0.1 or less on what is not there
  // It is shown the whole picture every time, on the grey it was trained with. Shown a crop about the
  // points of the frame before, as the other models are, the crop drew in on what was found and what was
  // not found stayed lost: an elbow scoring 0.88 in the whole picture scored 0.00 in the crop.
  return { size: [side, side], nobody: 0.3, flow: true, whole: true, fill: 'rgb(114,114,114)', run, release: () => session.release?.(), where: () => (provider === 'webgpu' ? 'WebGPU' : 'CPU') };
}

// Each limb joint's parent and the bone between them, metres
const PARENT = { 7: [5, 0.284], 8: [6, 0.284], 9: [7, 0.248], 10: [8, 0.248], 13: [11, 0.404], 14: [12, 0.404], 15: [13, 0.357], 16: [14, 0.357] };

// Metres, from the atlas: the bones an arm or leg is solved with, and the sizes that give the scale
const BONE = { upperArm: 0.284, forearm: 0.248, thigh: 0.404, shank: 0.357, shoulders: 0.303, ears: 0.152, trunk: 0.511, palmWide: 0.08, palmLong: 0.095 };
let HALF_VIEW = Math.PI / 6; // half the lens's angle of view: 60° across until told otherwise, as the rig takes it
// The angle of view the rig is using, degrees across, so that both go by the same lens
export function setLens(degrees) {
  HALF_VIEW = (degrees * Math.PI) / 360;
}

export async function createRtmw(choice) {
  const [file, depthBy] = choice.split('#');
  const rules = depthBy === 'rules';
  const model = file === 'rtmo-s' ? await rtmo() : file.startsWith('movenet-') ? await moveNet(file) : ((await onServer(file)) ?? (await inBrowser(file)));
  const [IN_W, IN_H] = model.size ?? [288, 384]; // the crop the model is shown; these stand for the file's own from here on

  const crop = document.createElement('canvas');
  crop.width = IN_W;
  crop.height = IN_H;
  const context = crop.getContext('2d', { willReadFrequently: true });
  let box = null; // where the person was, in picture pixels; there is no separate person detector
  let perMetre = 0; // pixels to a metre at the person, kept steady across frames
  let busy = false;
  const had = { Left: false, Right: false }; // which hands were there last frame
  const small = document.createElement('canvas'); // the picture at 320 across, for optical flow
  small.width = 320;
  const smallContext = small.getContext('2d', { willReadFrequently: true });
  let before = null; // the last frame's grey pyramid
  const kept = new Map(); // joints known in the last frame: where, and for how many frames by flow alone
  const bent = { Left: null, Right: null }; // which way each arm's bones were taken to lean last frame
  // How long each arm bone is on this person, as a share of the atlas's for a body of this size: the
  // longest it has looked. People differ, and so does where a model puts a shoulder.
  const grown = { Left: {}, Right: {} };

  // Depth from the picture alone, for the `#rules` choice. The body is taken as a flat board square to
  // the camera, as far off as its size in the picture says. Each arm joint stays on the line of sight
  // through its point and each bone keeps its length, which leaves two places for the elbow (leaning at
  // the camera or away) and two for the wrist from each: four arms. How big the hand looks says how far
  // the wrist is, and the arm nearest that is taken; with no hand, the one reaching at the camera. The
  // choice is kept until another is clearly better, so an arm near the changeover does not flap.
  // Writes each point's depth in metres about the body's plane, nearer being negative.
  function byRules(points, found, seen, w) {
    const focal = w / 2 / Math.tan(HALF_VIEW);
    const far = focal / perMetre; // the body's distance, metres
    const ray = (i) => {
      const r = [points[i][0] - w / 2, points[i][1] - tracker.height / 2, focal];
      const l = Math.hypot(...r);
      return r.map((v) => v / l);
    };
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    // where on a line of sight a bone of this length from `from` can end: two places, or the nearest
    // the line comes when it is out of reach
    const ends = (from, r, length) => {
      const along = dot(r, from);
      const root = along * along - dot(from, from) + length * length;
      if (root < 0) return [{ at: r.map((v) => v * along), short: Math.sqrt(-root) }];
      return [-1, 1].map((sign) => ({ at: r.map((v) => v * (along + sign * Math.sqrt(root))), short: 0 }));
    };
    const px = (a, b) => Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]);
    const told = { body: Math.round(far * 100) / 100 }; // what was decided, for a copied frame
    // A bone is as long as it has ever looked (between 0.75 and 1.05 of the atlas's; a hand at the lens
    // looks longer than any arm). It climbs a fifth of the way a frame and forgets very slowly.
    const length = (side, bone, a, b) => {
      const looks = Math.max(0.75, Math.min(1.05, px(a, b) / perMetre / BONE[bone]));
      const was = grown[side][bone] || looks;
      grown[side][bone] = looks > was ? was + (looks - was) * 0.2 : Math.max(looks, was * 0.9995);
      return BONE[bone] * grown[side][bone];
    };
    for (let i = 0; i < 133; i++) points[i][2] = i >= FACE && i < HAND_L ? -0.07 : 0;
    points[0][2] = -0.1; // the nose, eyes and mouth stand in front of the ears
    points[1][2] = points[2][2] = -0.07;

    for (const [name, shoulder, elbow, wrist, hand] of [['Left', 5, 7, 9, HAND_L], ['Right', 6, 8, 10, HAND_R]]) {
      if (!found(elbow)) {
        bent[name] = null;
        continue;
      }
      const top = ray(shoulder).map((v, _, r) => (v * far) / r[2]);
      const upperArm = length(name, 'upperArm', shoulder, elbow);
      const forearm = found(wrist) ? length(name, 'forearm', elbow, wrist) : BONE.forearm;
      const arms = [];
      ends(top, ray(elbow), upperArm).forEach((e, ei) => {
        if (!found(wrist)) return arms.push({ key: `${ei}`, e, w: e, cost: e.short + 0.03 * ei });
        ends(e.at, ray(wrist), forearm).forEach((wr, wi) => arms.push({ key: `${ei}${wi}`, e, w: wr, cost: e.short + wr.short + 0.03 * ei + 0.05 * wi }));
      });
      let good = 0;
      for (let i = 0; i < 21; i++) if (seen(hand + i)) good++;
      if (found(wrist) && good >= 10) {
        // A hand can look small for many reasons (edge-on, a fist) and big for one: it is near. So a hand
        // more than 15% bigger than it would be at the body counts in full. Any other counts for a third,
        // and only when the palm's width and length agree on how far it is, which is a palm seen flat.
        const [wide, long] = [px(hand + 5, hand + 17) / BONE.palmWide, px(hand, hand + 9) / BONE.palmLong];
        const flat = Math.min(wide, long) / Math.max(wide, long) > 0.8;
        const handFar = focal / Math.max(wide, long);
        const off = handFar / far - 1;
        told[`${name} hand`] = Math.round(handFar * 100) / 100;
        for (const arm of arms) arm.cost += Math.abs(arm.w.at[2] - handFar) * (off < -0.15 ? 1 : flat ? 0.3 : 0);
      }
      arms.sort((a, b) => a.cost - b.cost);
      const kept = arms.find((arm) => arm.key === bent[name]);
      const arm = kept && kept.cost <= arms[0].cost + 0.05 ? kept : arms[0];
      bent[name] = arm.key;
      // which answers were taken (0 the nearer, 1 the farther; elbow then wrist), and all of them in metres
      told[name] = `${arm.key} of ${arms.map((a) => `${a.key}:${a.e.at[2].toFixed(2)}/${a.w.at[2].toFixed(2)}${a.e.short || a.w.short ? '!' : ''}`).join(' ')} | bones ${(upperArm / BONE.upperArm).toFixed(2)} ${(forearm / BONE.forearm).toFixed(2)}`;
      // A bone that looks nearly its full length is taken as lying flat. A tenth out in its length, or in
      // the body's scale, is enough to make a flat bone seem to lean by 0.44 of itself, so a lean counts
      // from 0.3 of the bone's length and in full from 0.6.
      const sure = (step, length) => {
        const t = Math.max(0, Math.min(1, (Math.abs(step) / length - 0.3) / 0.3));
        return step * t * t * (3 - 2 * t);
      };
      points[elbow][2] = sure(arm.e.at[2] - far, upperArm);
      points[wrist][2] = points[elbow][2] + sure(arm.w.at[2] - arm.e.at[2], forearm);
      // the fingers start at the wrist's depth and curl a little at the camera; the rig gives each bone
      // its length and takes only the direction from here
      for (let i = 0; i < 21; i++) points[hand + i][2] = points[wrist][2] - (i ? 0.006 * (((i - 1) % 4) + 1) : 0);
    }
    // Legs, without the lens: the knee forward of the hip and the ankle back from the knee
    for (const [side, hip, knee, ankleAt, toes] of [['Left', 11, 13, 15, 17], ['Right', 12, 14, 16, 20]]) {
      const lean = (bone, a, b) => {
        const full = length(side, bone, a, b);
        const step = Math.sqrt(Math.max(0, full * full - (px(a, b) / perMetre) ** 2));
        const t = Math.max(0, Math.min(1, (step / full - 0.3) / 0.3)); // as for the arms
        return step * t * t * (3 - 2 * t);
      };
      points[knee][2] = found(knee) ? -lean('thigh', hip, knee) : 0;
      points[ankleAt][2] = points[knee][2] + (found(ankleAt) ? lean('shank', knee, ankleAt) : 0);
      for (let i = 0; i < 3; i++) points[toes + i][2] = points[ankleAt][2];
    }
    for (let i = 0; i < 133; i++) points[i][2] = Math.max(-far * 0.8, Math.min(1, points[i][2]));
    return told;
  }

  const whole = (w, h) => {
    let [bw, bh] = [w, h];
    if (bw / bh > IN_W / IN_H) bh = (bw * IN_H) / IN_W; else bw = (bh * IN_W) / IN_H;
    return [(w - bw) / 2, (h - bh) / 2, bw, bh];
  };

  // `cut` says which sides of this frame's box had points pressed against them: the model cannot answer
  // outside its crop, so a hand that reaches past the edge comes back as a row of points on the edge.
  // The box is taken from the body and the hands, and let out on those sides.
  function nextBox(points, found, cut, w, h) {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    let used = 0;
    for (let i = 0; i < 133; i++) {
      if ((i >= 23 && i < HAND_L) || !found(i)) continue; // the face lies inside the body's points anyway
      x0 = Math.min(x0, points[i][0]); x1 = Math.max(x1, points[i][0]);
      y0 = Math.min(y0, points[i][1]); y1 = Math.max(y1, points[i][1]);
      if (i < 23) used++;
    }
    if (used < 4) return null;
    const [gw, gh] = [(x1 - x0) * 0.3, (y1 - y0) * 0.3];
    if (cut.left) x0 -= gw;
    if (cut.right) x1 += gw;
    if (cut.top) y0 -= gh;
    if (cut.bottom) y1 += gh;
    // room for the top of the head and the hands, which the body's points do not reach
    let bw = Math.max((x1 - x0) * (model.room ?? 1.35), 60);
    let bh = Math.max((y1 - y0) * (model.room ?? 1.35), 80);
    if (bw / bh > IN_W / IN_H) bh = (bw * IN_H) / IN_W; else bw = (bh * IN_W) / IN_H;
    if (bh > h * 1.6) return null; // grown past the picture: the whole picture will do
    return [(x0 + x1) / 2 - bw / 2, (y0 + y1) / 2 - bh / 2, bw, bh];
  }

  async function run(source, w, h, picture) {
    const [bx, by, bw, bh] = (model.whole ? null : box) ?? whole(w, h);
    context.fillStyle = model.fill ?? '#000';
    context.fillRect(0, 0, IN_W, IN_H);
    // the box may reach outside the picture; that part stays black
    context.setTransform(IN_W / bw, 0, 0, IN_H / bh, (-bx * IN_W) / bw, (-by * IN_H) / bh);
    context.drawImage(source, 0, 0, w, h);
    context.setTransform(1, 0, 0, 1, 0, 0);
    const image = picture?.(); // taken now, of the very frame the model is about to see
    let now = null; // the same frame small and grey, for following a lost joint into it
    if (model.flow) {
      small.height = Math.round((small.width * h) / w);
      smallContext.drawImage(source, 0, 0, small.width, small.height);
      const rgba = smallContext.getImageData(0, 0, small.width, small.height).data;
      const grey = new Float32Array(small.width * small.height);
      for (let i = 0; i < grey.length; i++) grey[i] = rgba[i * 4] * 0.3 + rgba[i * 4 + 1] * 0.59 + rgba[i * 4 + 2] * 0.11;
      now = pyramid(grey, small.width, small.height);
    }
    const pixels = context.getImageData(0, 0, IN_W, IN_H).data;
    const { k, scores } = await model.run(pixels);
    // back from the crop into the picture; the depth stays in metres about the pelvis
    const points = Array.from({ length: 133 }, (_, i) => [bx + (k[i * 3] / IN_W) * bw, by + (k[i * 3 + 1] / IN_H) * bh, k[i * 3 + 2] * Z_SIGN]);
    let top = 0;
    for (let i = 0; i < 17; i++) top = Math.max(top, scores[i]);
    const inside = (p) => p[0] >= 0 && p[1] >= 0 && p[0] < w && p[1] < h;
    // A point on the very edge of the crop is the model saying "somewhere past here", not a place
    // (NLF places a point in the middle of one of 8×8 squares at the nearest, so its edge is 16 pixels in)
    const rim = model.rim ?? 1.5;
    const edge = (i) => ({ left: k[i * 3] < rim, right: k[i * 3] > IN_W - 1 - rim, top: k[i * 3 + 1] < rim, bottom: k[i * 3 + 1] > IN_H - 1 - rim });
    const onEdge = (i) => Object.values(edge(i)).some(Boolean);
    // A foot's points count only when its ankle does: with the legs out of the picture the model still
    // puts toes and heels somewhere, scoring up to 0.5 (seen on a raised hand and on an air conditioner)
    const ankle = (i) => (i < 17 || i > 22 ? i : i < 20 ? 15 : 16);
    const scored = (i) => scores[i] >= top * SHARE && inside(points[i]) && !onEdge(i) && !tracker.blind?.has(i);
    // A 2D model that stops finding a point it had (nose to ankles): the point is carried along with
    // the picture under it, by optical flow from the last frame, for up to twelve frames. That goes for a
    // frame on which the model finds nobody at all, too: with four points or more carried there is still
    // somebody. Not when the
    // patch cannot be followed there and back, moved more than a twentieth of the picture's width, or
    // ends up farther from its parent joint than the bone could reach.
    const carried = new Set();
    if (now) {
      const gone = top < (model.nobody ?? NOBODY);
      const scale = small.width / w;
      for (let i = 0; i < 17; i++) {
        if (!gone && scored(i)) {
          kept.set(i, { x: points[i][0], y: points[i][1], age: 0 });
          continue;
        }
        const was = kept.get(i);
        kept.delete(i);
        if (!was || !before || was.age >= 12) continue;
        const to = followSurely(before, now, was.x * scale, was.y * scale)?.map((v) => v / scale);
        if (!to || !inside(to) || Math.hypot(to[0] - was.x, to[1] - was.y) > w / 20) continue;
        const [parent, bone] = PARENT[i] ?? [];
        if (bone && perMetre && Math.hypot(to[0] - points[parent][0], to[1] - points[parent][1]) > bone * perMetre * 1.4) continue;
        points[i][0] = to[0];
        points[i][1] = to[1];
        kept.set(i, { x: to[0], y: to[1], age: was.age + 1 });
        carried.add(i);
      }
      if (gone && carried.size < 4) {
        carried.clear();
        kept.clear();
      }
      before = now;
    }
    const seen = (i) => carried.has(i) || scored(i);
    const found = (i) => seen(i) && seen(ankle(i));
    const cut = { left: false, right: false, top: false, bottom: false };
    for (let i = 0; i < 133; i++) {
      if ((i >= 23 && i < HAND_L) || scores[i] < top * SHARE) continue;
      const at = edge(i);
      for (const side in cut) cut[side] ||= at[side];
    }
    if (top < (params.has('rtmwmin') ? NOBODY : (model.nobody ?? NOBODY)) && !carried.size) {
      box = null;
      return { pose: null, world: null, hands: [], handedness: [], mask: null, raw: { points, scores: Array.from(scores), box: [bx, by, bw, bh], image } };
    }
    // The box lets out at once and draws in slowly: redrawn afresh every frame it twitched with whichever
    // point came or went, and the same still picture gave a different answer each time.
    const fresh = nextBox(points, found, cut, w, h);
    if (fresh && box) {
      const ease = (old, now, outward) => (outward ? now : old + (now - old) * 0.15);
      const x0 = ease(box[0], fresh[0], fresh[0] < box[0]);
      const y0 = ease(box[1], fresh[1], fresh[1] < box[1]);
      const x1 = ease(box[0] + box[2], fresh[0] + fresh[2], fresh[0] + fresh[2] > box[0] + box[2]);
      const y1 = ease(box[1] + box[3], fresh[1] + fresh[3], fresh[1] + fresh[3] > box[1] + box[3]);
      // back to the crop's shape, about the same middle, by letting the short side out
      let [bw2, bh2] = [x1 - x0, y1 - y0];
      if (bw2 / bh2 > IN_W / IN_H) bh2 = (bw2 * IN_H) / IN_W; else bw2 = (bh2 * IN_W) / IN_H;
      box = bh2 > h * 1.6 ? null : [(x0 + x1) / 2 - bw2 / 2, (y0 + y1) / 2 - bh2 / 2, bw2, bh2];
    } else box = fresh;

    // Pixels to a metre: each bone of known length says, from how long it looks and how far it leans
    // toward the camera. The middle answer is taken, and followed slowly.
    const says = [];
    if (rules) {
      // Without a depth to say how a bone leans, the scale is the largest of three things that only ever
      // look too short: the shoulders, the ears, and the sides of the trunk
      const across = (a, b, metres) => (found(a) && found(b) ? Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]) / metres : 0);
      const most = Math.max(across(5, 6, BONE.shoulders), across(3, 4, BONE.ears), across(5, 11, BONE.trunk), across(6, 12, BONE.trunk));
      if (most) says.push(most);
    }
    for (const [a, b, metres] of rules ? [] : KNOWN) {
      if (!found(a) || !found(b)) continue;
      const lean = points[a][2] - points[b][2];
      const flat = metres * metres - lean * lean;
      if (flat < (0.4 * metres) ** 2) continue; // pointing at the camera: its length in the picture says little
      says.push(Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]) / Math.sqrt(flat));
    }
    if (says.length) {
      const middle = says.sort((p, q) => p - q)[says.length >> 1];
      perMetre = perMetre ? perMetre + (middle - perMetre) * 0.1 : middle;
    }
    const told = rules && perMetre ? byRules(points, found, seen, w) : undefined;

    const pose = POSE_FROM.map((i) => ({ x: points[i][0] / w, y: points[i][1] / h, z: perMetre ? (points[i][2] * perMetre) / w : 0, visibility: found(i) ? 0.95 : 0.1 }));
    // The same in metres about the middle of the hips, as MediaPipe's reconstruction is laid out
    let world = null;
    if (perMetre) {
      const hips = [(points[11][0] + points[12][0]) / 2, (points[11][1] + points[12][1]) / 2];
      world = POSE_FROM.map((i, n) => ({ x: (points[i][0] - hips[0]) / perMetre, y: (points[i][1] - hips[1]) / perMetre, z: points[i][2], visibility: pose[n].visibility }));
    }
    // A hand counts when most of its points are found; its depths are about its own wrist, in picture widths
    const hands = [];
    const handedness = [];
    for (const [first, name] of [[HAND_L, 'Left'], [HAND_R, 'Right']]) {
      let good = 0;
      for (let i = 0; i < 21; i++) if (found(first + i)) good++;
      // 14 of the 21 to appear and 10 to stay, so a hand near the mark does not blink
      if (good < (had[name] ? 10 : 14)) {
        had[name] = false;
        continue;
      }
      had[name] = true;
      // The model's depth is one of a row of steps and now and then lands a long way off, putting one
      // knuckle half a metre behind the next. A joint cannot be farther from the one before it, in
      // depth, than the bone between them is long: each is held to that, going out from the wrist.
      const depth = new Array(21).fill(0);
      for (let i = 1; i < 21; i++) {
        const before = i % 4 === 1 ? 0 : i - 1;
        const bone = i % 4 === 1 ? 0.1 : 0.05; // metres, generous: wrist to knuckle, and one finger bone
        depth[i] = depth[before] + Math.max(-bone, Math.min(bone, points[first + i][2] - points[first + before][2]));
      }
      hands.push(Array.from({ length: 21 }, (_, i) => ({ x: points[first + i][0] / w, y: points[first + i][1] / h, z: perMetre ? (depth[i] * perMetre) / w : 0 })));
      handedness.push(name);
    }
    return { pose, world, hands, handedness, mask: null, raw: { points, scores: Array.from(scores), box: [bx, by, bw, bh], image, rules: told, carried: [...carried] } };
  }

  const tracker = {
    file: choice,
    height: 0, // of the picture last fed
    blind: null, // for trying the flow out: a Set of points to take as not found
    // where the model runs, for the status line: 'WebGPU', 'CPU', or 'local server · CoreML'
    get where() {
      return model.where();
    },
    latest: null,
    milliseconds: 0,
    error: null,
    // Hands the tracker a frame. It answers when it can: `latest` is the newest finished answer, a frame
    // or so behind, and a frame that arrives while it is busy is passed over. `picture`, when given, is
    // called as the frame goes in, and what it returns comes back with that frame's answer as `raw.image`:
    // the answer is late, so a picture taken when it arrives would be of a later frame.
    feed(source, w, h, picture) {
      if (busy) return;
      busy = true;
      tracker.height = h;
      const began = performance.now();
      run(source, w, h, picture)
        .then((answer) => {
          tracker.latest = answer;
          tracker.milliseconds += (performance.now() - began - tracker.milliseconds) * 0.1;
        })
        .catch((error) => {
          console.error(error);
          tracker.error = error;
        })
        .finally(() => (busy = false));
    },
    // (a frame still on its way through the model finishes first)
    release: async () => {
      while (busy) await new Promise((done) => setTimeout(done, 20));
      busy = true; // nothing more goes in
      await model.release();
    },
  };
  return tracker;
}
