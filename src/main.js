import { createRenderer } from './scene.js';
import { demoFrame, DEMO_SIZE, DEMO_MOTIONS } from './demo.js';
import { LANGUAGES, detectLanguage, withSecondary, partType, menuWord } from './i18n.js';
import { RTMW_MODELS, createRtmw, setLens } from './rtmw.js';
import { createLens } from './lens.js';

const MP_VERSION = '1.5.0';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_BASE = 'https://storage.googleapis.com/mediapipe-models';
// One bundle for the body, both hands and the face: the hands and the face are looked for where the body
// has them, so all three belong to the same person
const HOLISTIC_MODEL = `${MODEL_BASE}/holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task`;
// The models holistic took the place of, each run on its own on the whole picture and each finding its own
// person: BlazePose for the body (the heavy one; phones, for which it is too slow, get the full one), and
// the hand model. Kept as a choice of tracker.
const POSE_VARIANT = matchMedia('(pointer: coarse)').matches ? 'full' : 'heavy';
const POSE_MODEL = `${MODEL_BASE}/pose_landmarker/pose_landmarker_${POSE_VARIANT}/float16/1/pose_landmarker_${POSE_VARIANT}.task`;
const HAND_MODEL = `${MODEL_BASE}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`;
// The face model on its own, for when RTMW3D finds the body, and for the separate models
const FACE_MODEL = `${MODEL_BASE}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`;

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const video = $('video');
const thumb = $('thumb');
const canvas = $('overlay');
const ctx = canvas.getContext('2d');
const statusEl = $('status');
const intro = $('intro');
const tooltip = $('tooltip');
const selectionEl = $('selection');

const renderer = createRenderer($('gl'));
renderer.ready.then(() => setStatus(''), (err) => setStatus(`Could not load the anatomy model: ${err.message ?? err}`));
const lens = createLens(); // measures the camera's angle of view while it runs
let lensFov = 60; // degrees across, this frame
let mode = 'idle'; // idle | camera | demo
let facing = 'user';
let lastVideoTime = -1;
let lastResult = {};
let hovered = null; // { id, label }
let selected = null;

function setStatus(msg) {
  statusEl.textContent = msg;
  statusEl.hidden = !msg;
}
setStatus('Loading the anatomy model…');

const REGIONS = { arms: 'Arms & hands', torso: 'Torso', legs: 'Legs & feet', face: 'Face' };
const regionInput = (key) => $('opt' + key[0].toUpperCase() + key.slice(1));
const regions = () => Object.fromEntries(Object.keys(REGIONS).map((key) => [key, regionInput(key).checked]));

function options() {
  return {
    bones: $('optBones').checked,
    cartilage: $('optCartilage').checked,
    muscles: $('optMuscles').checked,
    ligaments: $('optLigaments').checked,
    regions: regions(),
    points: $('optPoints').checked,
    muscleAlpha: $('optAlpha').value / 100,
    // horizontal angle of view of the lens: measured as the camera runs (see lens.js), and a typical
    // webcam's until then (the body's distance makes up for most of a wrong guess); the demo's figure is
    // drawn without perspective
    // (a captured frame is replayed through the lens that took it, not the demo's)
    fov: mode === 'camera' ? lensFov : (shown?.fov ?? 3),
    // how much the lens bends the picture: the drawing is bent the same way, to lie on it (see scene.js)
    lambda: shown ? (shown.lambda ?? 0) : lens.lambda(),
    hovered: hovered?.id,
    selected: selected?.id,
  };
}

function setStageSize(w, h) {
  canvas.width = w;
  canvas.height = h;
  stage.style.setProperty('--ar', (w / h).toFixed(4));
}

// Which build this is, under the model list: the commit the deploy wrote into the page (see the workflow),
// or a note that the page is being served as it stands in the working folder
{
  const build = $('build');
  const version = build.dataset.version;
  if (/^[0-9a-f]{7,}$/.test(version)) {
    const link = document.createElement('a');
    link.href = `https://github.com/buganini/naked-mirror/commit/${version}`;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = version;
    build.append('commit ', link);
  } else build.textContent = 'local build';
}

// ---------- Detectors (each loads the first time it is needed) ----------

let visionPromise = null;
function loadVision() {
  visionPromise ??= (async () => {
    const lib = await import(`${MP_BASE}/vision_bundle.mjs`);
    return { lib, fileset: await lib.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`) };
  })();
  return visionPromise;
}

async function createTask(pick, modelAssetPath, extra) {
  const { lib, fileset } = await loadVision();
  const make = (delegate) => pick(lib).createFromOptions(fileset, { baseOptions: { modelAssetPath, delegate }, runningMode: 'VIDEO', ...extra });
  try {
    return await make('GPU');
  } catch (err) {
    console.warn('GPU delegate failed, falling back to CPU', err);
    return make('CPU');
  }
}

// The holistic model serves every region. It has no part that can be left out, so a region that is not
// wanted is still worked out and only its answer is dropped. The face model alone goes with RTMW3D; the
// pose and hand models, with the face model, are the separate-models choice, where a region that is not
// wanted is not worked out.
const detectors = { holistic: null, face: null, pose: null, hands: null };
const loading = { holistic: null, face: null, pose: null, hands: null };
const loaders = {
  pose: () => createTask((lib) => lib.PoseLandmarker, POSE_MODEL, { numPoses: 1, outputSegmentationMasks: true }),
  hands: () => createTask((lib) => lib.HandLandmarker, HAND_MODEL, { numHands: 2 }),
  holistic: () => createTask((lib) => lib.HolisticLandmarker, HOLISTIC_MODEL, { outputFaceBlendshapes: true, outputPoseSegmentationMasks: true }),
  face: () => createTask((lib) => lib.FaceLandmarker, FACE_MODEL, { numFaces: 1, outputFaceBlendshapes: true }),
};

function ensureDetector(region) {
  if (detectors[region] || loading[region]) return;
  setStatus('Loading detection models…');
  loading[region] = loaders[region]()
    .then((d) => {
      detectors[region] = d;
      if (!Object.values(loading).some(Boolean) || Object.keys(loading).every((k) => !loading[k] || detectors[k])) setStatus('');
    })
    .catch((err) => {
      console.error(err);
      setStatus(`Could not load models: ${err.message ?? err}`);
    })
    .finally(() => (loading[region] = null));
}

// ---------- Tracking model ----------
// What finds the body and hands in the picture: MediaPipe's holistic model (which finds the face too), or
// RTMW3D (one network for both, run with ONNX Runtime Web; see rtmw.js) with MediaPipe's face model beside
// it. Chosen on the welcome card and remembered.

const trackerSelect = $('optTracker');
// What the page started with, and starts with again: three models, each on the whole picture (see
// NOTES.md). Marked the best of the choices: the user's judgement after trying both on a camera.
const SEPARATE = 'mediapipe-separate';
trackerSelect.add(new Option(`MediaPipe pose ${POSE_VARIANT} + hands + face, separately (${POSE_VARIANT === 'heavy' ? 42 : 21} MB) (Best)`, SEPARATE));
trackerSelect.add(new Option('MediaPipe holistic (14 MB)', 'mediapipe'));
// The published page leaves RTMW3D out: an experiment, large, and too slow without WebGPU. It is still
// listed there, greyed out, so it is plain that a checkout has it.
const published = /^[0-9a-f]{7,}$/.test($('build').dataset.version);
for (const [file, label] of RTMW_MODELS) {
  // MoveNet runs in the page and is small, so the published page has it too
  const local = published && !file.startsWith('movenet-');
  const option = new Option(local ? `${label} · local build only` : label, file);
  option.disabled = local;
  trackerSelect.add(option);
}
const savedTracker = localStorage.getItem('tracker');
if ([...trackerSelect.options].some((option) => option.value === savedTracker && !option.disabled)) trackerSelect.value = savedTracker;
trackerSelect.addEventListener('change', () => localStorage.setItem('tracker', trackerSelect.value));

let rtmw = null; // the RTMW3D tracker in use, once loaded
let rtmwWanted = null; // the model file asked for, or null for MediaPipe
let separate = false; // MediaPipe's three models in place of its holistic one

function chooseTracker() {
  separate = trackerSelect.value === SEPARATE;
  const file = trackerSelect.value === 'mediapipe' || separate ? null : trackerSelect.value;
  if (file === rtmwWanted) return;
  rtmwWanted = file;
  rtmw?.release();
  rtmw = null;
  if (!file) return;
  const label = trackerSelect.selectedOptions[0].textContent;
  setStatus(`Loading ${label}…`);
  createRtmw(file)
    .then((tracker) => {
      if (rtmwWanted !== file) return tracker.release();
      rtmw = tracker;
      setStatus('');
    })
    .catch((err) => {
      console.error(err);
      if (rtmwWanted !== file) return;
      // back to MediaPipe, so there is still something on screen
      rtmwWanted = null;
      trackerSelect.value = SEPARATE;
      separate = true;
      setStatus(`Could not load ${label} (${err.message ?? err}); using MediaPipe`);
    });
}

// The model in use, shown top left while the camera runs: its name, and for RTMW3D where it runs and how
// long a frame takes, and how many camera frames a second it answers. Brought up to date twice a second.
const trackingEl = $('tracking');
let analysed = 0; // camera frames the tracker has answered since the count was last read
let lastAnswer = null;
let counted = performance.now();
let perSecond = 0;
function showTracking() {
  const now = performance.now();
  if (now - counted >= 1000) {
    perSecond = (analysed * 1000) / (now - counted);
    [analysed, counted] = [0, now];
  }
  trackingEl.hidden = mode !== 'camera';
  if (mode !== 'camera') return;
  const label = [...trackerSelect.options].find((option) => option.value === (rtmwWanted ?? (separate ? SEPARATE : 'mediapipe')))?.textContent ?? '';
  const fps = `${perSecond.toFixed(0)} fps`;
  if (!rtmwWanted) trackingEl.textContent = separate ? `${label} · ${fps}` : `${label} · holistic · ${fps}`;
  else if (!rtmw) trackingEl.textContent = `${label} · loading…`;
  else trackingEl.textContent = `${label} · ${rtmw.where} · ${Math.round(rtmw.milliseconds)} ms · ${fps} · face by MediaPipe`;
  // the lens: measured from what has moved in front of it, or still the guess
  const { measured, pairs } = lens.state();
  trackingEl.textContent += measured ? ` · lens ${lensFov.toFixed(0)}° (${pairs} pairs)` : ` · lens ${lensFov.toFixed(0)}° assumed`;
  // the pose model's answer was thrown out for disagreeing with the face, and the last good one is being carried
  if (renderer.held()) trackingEl.textContent += ' · pose held';
}
setInterval(showTracking, 500);

// ---------- Camera / demo ----------

function stopCamera() {
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  thumb.srcObject = null;
  thumb.hidden = true;
}

async function startCamera() {
  setPaused(false);
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera is not available in this browser (requires HTTPS or localhost)');
    stopCamera();
    setStatus('Please allow camera access…');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    video.srcObject = stream;
    await video.play();
    setStageSize(video.videoWidth, video.videoHeight);
    stage.classList.toggle('mirror', facing === 'user');
    // the plain camera picture, small, in the corner
    thumb.srcObject = stream;
    thumb.classList.toggle('mirror', facing === 'user');
    thumb.hidden = false;
    thumb.play().catch(() => {});
    lastVideoTime = -1;
    lastResult = {};
    lens.reset();
    mode = 'camera';
    intro.hidden = true;
    $('motions').hidden = true;
    $('btnFlip').hidden = false;
    setStatus('');
    chooseTracker();
  } catch (err) {
    console.error(err);
    stopCamera();
    setStatus(`Could not start: ${err.message ?? err}`);
  }
}

function startDemo() {
  setPaused(false);
  stopCamera();
  setStageSize(DEMO_SIZE.width, DEMO_SIZE.height);
  stage.classList.remove('mirror');
  mode = 'demo';
  $('motions').hidden = false;
  $('btnFlip').hidden = true; // there is no camera to flip in the demo
  intro.hidden = false; // the welcome card sits on top of the demo
  setStatus('');
}

// One frame that cannot be drawn must not stop the ones after it: the fault is reported (once per kind)
// and the loop carries on.
const reported = new Set();
function attempt(work) {
  try {
    work();
  } catch (err) {
    const what = String(err?.message ?? err);
    if (!reported.has(what)) {
      reported.add(what);
      console.error(err);
      setStatus(`A frame could not be drawn: ${what}`);
    }
  }
}

let maskTurn = 0;
// Copy frame asks for a small picture of the frame and its silhouette, taken with the very analysis that
// gave the landmarks, so the three line up
let shotWanted = false;
function shrunk(source, sourceWidth, sourceHeight, width, quality) {
  const small = document.createElement('canvas');
  [small.width, small.height] = [width, Math.round(width * sourceHeight / sourceWidth)];
  small.getContext('2d').drawImage(source, 0, 0, small.width, small.height);
  return small.toDataURL('image/jpeg', quality);
}
function shoot(mask) {
  const shot = { image: shrunk(video, video.videoWidth, video.videoHeight, 480, 0.7) };
  if (mask) {
    const [data, full] = [mask.getAsFloat32Array(), document.createElement('canvas')];
    [full.width, full.height] = [mask.width, mask.height];
    const pixels = new ImageData(mask.width, mask.height);
    for (let i = 0; i < data.length; i++) pixels.data.set([data[i] * 255, data[i] * 255, data[i] * 255, 255], i * 4);
    full.getContext('2d').putImageData(pixels, 0, 0);
    shot.mask = shrunk(full, mask.width, mask.height, 160, 0.6);
  }
  shotWanted = false;
  return shot;
}
function detect(now) {
  const want = regions();
  const out = {};
  if (rtmwWanted) {
    // RTMW3D answers a frame or so later; until it has loaded and answered there is no body to draw
    if (rtmw && (want.arms || want.torso || want.legs || want.face)) {
      // (Copy frame's picture is taken as the frame goes in, and comes back with that frame's answer)
      rtmw.feed(video, video.videoWidth, video.videoHeight, shotWanted ? () => ((shotWanted = false), shrunk(video, video.videoWidth, video.videoHeight, 480, 0.7)) : null);
      const answer = rtmw.latest;
      if (answer && answer !== lastAnswer) analysed++;
      lastAnswer = answer;
      if (answer) {
        out.pose = answer.pose;
        out.world = answer.world;
        if (want.arms) [out.hands, out.handedness] = [answer.hands, answer.handedness];
        out.rtmw = answer.raw;
        if (answer.raw.image) out.shot = { image: answer.raw.image }; // no silhouette comes with RTMW3D
      }
    }
  } else if (separate) {
    // Three models one after another on the same frame. The pose model serves the arms, torso and legs,
    // the hand model only the arms; each loads when a region first needs it.
    const first = (list) => (list?.[0]?.length ? list[0] : null);
    if (want.arms || want.torso || want.legs) {
      if (detectors.pose) {
        analysed++;
        const result = detectors.pose.detectForVideo(video, now);
        out.pose = first(result.landmarks);
        out.world = first(result.worldLandmarks);
        const mask = result.segmentationMasks?.[0];
        if (shotWanted) out.shot = shoot(mask);
        if (mask) {
          if (out.pose && maskTurn++ % 12 === 0) out.mask = { data: mask.getAsFloat32Array().slice(), width: mask.width, height: mask.height };
          mask.close();
        }
      } else ensureDetector('pose');
    }
    if (want.arms) {
      if (detectors.hands) {
        const hands = detectors.hands.detectForVideo(video, now);
        out.hands = hands.landmarks;
        out.handsWorld = hands.worldLandmarks; // the same points in metres, about the hand's own middle
        // which hand each is, as the hand model names it; the rig sorts out which wrist it belongs to
        out.handedness = hands.handedness?.map((names) => names[0]?.categoryName ?? null) ?? [];
      } else ensureDetector('hands');
    }
  } else if (want.arms || want.torso || want.legs || want.face) {
    if (detectors.holistic) {
      analysed++;
      const result = detectors.holistic.detectForVideo(video, now);
      const first = (list) => (list?.[0]?.length ? list[0] : null);
      out.pose = first(result.poseLandmarks);
      out.world = first(result.poseWorldLandmarks); // the same landmarks in the body's own space, in metres
      // The person's silhouette, used to fit the limbs' thickness. Builds change slowly, so it is only
      // read back from the GPU a couple of times a second.
      const mask = result.poseSegmentationMasks?.[0];
      if (shotWanted) out.shot = shoot(mask);
      if (mask) {
        if (out.pose && maskTurn++ % 12 === 0) out.mask = { data: mask.getAsFloat32Array().slice(), width: mask.width, height: mask.height };
        mask.close();
      }
      if (want.arms) {
        // The model's left hand is the one at the body's left wrist, so it is the person's own left
        const found = [['Left', first(result.leftHandLandmarks), first(result.leftHandWorldLandmarks)], ['Right', first(result.rightHandLandmarks), first(result.rightHandWorldLandmarks)]].filter(([, hand]) => hand);
        out.hands = found.map(([, hand]) => hand);
        out.handsWorld = found.map(([, , world]) => world);
        out.handedness = found.map(([side]) => side);
      }
      if (want.face) {
        out.face = first(result.faceLandmarks);
        out.blend = Object.fromEntries((result.faceBlendshapes?.[0]?.categories ?? []).map((c) => [c.categoryName, c.score]));
      }
    } else ensureDetector('holistic');
  }
  if (want.face && (rtmwWanted || separate)) {
    if (detectors.face) {
      const face = detectors.face.detectForVideo(video, now);
      out.face = face.faceLandmarks[0] ?? null;
      out.blend = Object.fromEntries((face.faceBlendshapes?.[0]?.categories ?? []).map((c) => [c.categoryName, c.score]));
    } else ensureDetector('face');
  }
  return out;
}

// ---------- Pause ----------
// Freezes the picture — the camera frame and its analysis, or the demo animation — so parts can be hovered
// and selected at leisure. Layers, regions and opacity still apply to the frozen frame.

let paused = false;
let demoClock = 0; // seconds of demo animation played so far; stands still while paused
// Which motion the demo plays: a drop-down at the left of the controls, there while the demo is
// Keeps a choice in the address, in place (no step is added to the browser's history); null removes it
function addressParam(name, value) {
  const url = new URL(location.href);
  if (value == null) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  if (url.href !== location.href) history.replaceState(null, '', url);
}
// The address can name it (?motion=pistol), and follows the drop-down (in place: no step is added to
// the browser's history), so a motion can be linked to.
const asked = new URLSearchParams(location.search).get('motion');
let demoMotion = DEMO_MOTIONS.some(([id]) => id === asked) ? asked : DEMO_MOTIONS[0][0];
for (const [id, label] of DEMO_MOTIONS) $('optMotion').add(new Option(label, id));
$('optMotion').value = demoMotion;
$('optMotion').addEventListener('change', () => {
  demoMotion = $('optMotion').value;
  demoClock = 0;
  setPaused(false);
  addressParam('motion', demoMotion === DEMO_MOTIONS[0][0] ? null : demoMotion);
});
let lastFrameTime = null;
const btnPause = $('btnPause');

function setPaused(on) {
  paused = on;
  btnPause.textContent = on ? 'Resume' : 'Pause';
  btnPause.setAttribute('aria-pressed', String(on));
  if (mode === 'camera') {
    if (on) video.pause();
    else video.play().catch(() => {});
  }
}
btnPause.addEventListener('click', () => setPaused(!paused));

// For bug reports: the landmarks the models gave for the frame on screen, as text. With the camera on it
// also carries a small picture of that frame (480 px wide) and, with MediaPipe, the person's silhouette, so that what the
// models were looking at can be studied offline. It goes to the clipboard and nowhere else.
$('btnCopy').addEventListener('click', async () => {
  let shot;
  if (mode === 'camera' && rtmwWanted && rtmw && video.readyState >= 2) {
    // RTMW3D answers late, so its picture is asked for and waited for; frozen, the frame on screen is put
    // through again and its answer takes the place of the one shown, so picture and landmarks are one frame
    shotWanted = true;
    for (let n = 0; n < 120 && !lastResult.shot; n++) {
      await new Promise((next) => requestAnimationFrame(next));
      if (paused) try { lastResult = detect(performance.now()); } catch { break; }
    }
    shot = lastResult.shot;
    shotWanted = false;
  } else if (mode === 'camera' && !rtmwWanted && (separate ? detectors.pose : detectors.holistic) && video.readyState >= 2) {
    shotWanted = true;
    if (paused) {
      // nothing is being analysed, so the frozen frame is analysed once more for its picture and silhouette
      try { shot = detect(performance.now()).shot; } catch { /* the landmarks are still worth copying */ }
    } else {
      for (let n = 0; n < 60 && !lastResult.shot; n++) await new Promise((next) => requestAnimationFrame(next));
      shot = lastResult.shot;
    }
    shotWanted = false;
  }
  const round = (list) => list?.map((p) => [p.x, p.y, p.z, p.visibility ?? 1].map((n) => Math.round((n ?? 0) * 1e4) / 1e4)) ?? null;
  // with the demo playing, the frame copied is the demo's own, at the moment of the copy
  const demoTime = mode === 'demo' && !shown ? demoClock : null;
  const from = demoTime === null ? lastResult : demoFrame(demoTime, demoMotion);
  const frame = {
    demo: demoTime === null ? undefined : Math.round(demoTime * 1000) / 1000,
    motion: demoTime === null ? undefined : demoMotion,
    size: [canvas.width, canvas.height],
    fov: options().fov,
    lambda: options().lambda || undefined,
    // how the lens's angle came about (camera only): whether `fov` is measured or still the guess, from how
    // many frame pairs, the estimator's own figure (degrees across; `fov` moves toward it), and whether
    // the estimator could be loaded
    lens: mode === 'camera' && !shown ? (({ measured, pairs, estimate, loaded }) => ({ measured, pairs, estimate: estimate === null ? null : Math.round(estimate * 10) / 10, loaded }))(lens.state()) : undefined,
    pose: round(from.pose),
    world: round(from.world),
    // MediaPipe's other score for each pose landmark: the chance that it is in the picture at all, where
    // visibility (the fourth number of `pose`) is the chance that it is in the picture and not covered.
    // The rig goes by it for an arm whose hand the hand model has found.
    presence: from.pose?.some((p) => p.presence != null) ? from.pose.map((p) => Math.round((p.presence ?? 0) * 100) / 100) : undefined,
    hands: from.hands?.map(round) ?? null,
    // each hand's points in metres about its own middle, which say how far it is tilted out of the picture
    handsWorld: from.handsWorld?.some((hand) => hand) ? from.handsWorld.map((hand) => (hand ? round(hand).map((p) => p.slice(0, 3)) : null)) : undefined,
    handedness: from.handedness ?? null,
    face: round(from.face),
    // the face model's expression scores, and what the rig made of the eyes (lids shut 0–1, brow and cheek
    // movement toward the eye in millimetres)
    blend: from.blend ? Object.fromEntries(Object.entries(from.blend).map(([name, score]) => [name, Math.round(score * 100) / 100])) : undefined,
    eyes: renderer.eyes?.(),
    // true when the pose above was thrown out and the last good one drawn instead
    held: renderer.held() || undefined,
    tracker: rtmwWanted ?? (separate ? SEPARATE : 'mediapipe'),
    // which build drew it (the deploy's commit; 'local' when served from a checkout)
    build: /^[0-9a-f]{7,}$/.test($('build').dataset.version) ? $('build').dataset.version : 'local',
    // what RTMW3D itself gave, before it was turned into the landmarks above: 133 × [x px, y px, depth m, score]
    // the part of the picture RTMW3D was shown for this frame: x, y, width, height
    rtmwBox: from.rtmw?.box?.map(Math.round),
    // with depth by bone lengths: the body's distance, each hand's by its size, and which answers were taken
    rtmwRules: from.rtmw?.rules,
    rtmw: from.rtmw ? from.rtmw.points.map((p, i) => [...p, from.rtmw.scores[i]].map((n) => Math.round(n * 1e3) / 1e3)) : undefined,
    image: shot?.image,
    mask: shot?.mask,
  };
  try {
    await navigator.clipboard.writeText(JSON.stringify(frame));
    setStatus(shot ? 'Frame copied, with its picture' : 'Frame copied');
  } catch {
    setStatus('Could not reach the clipboard');
  }
  setTimeout(() => setStatus(''), 1500);
});

// The anatomy goes on the WebGL canvas; the 2D canvas above it only carries the landmark dots
function draw(input, now) {
  const opts = options();
  renderer.render(canvas.width, canvas.height, input, opts, now / 1000, paused);
  follow();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!opts.points) return;
  // (only the body's points say how visible they are; the hands' and the face's carry a zero there)
  const dots = (list, colour, r, visible = () => true) => {
    ctx.fillStyle = colour;
    for (const p of list ?? []) {
      if (!visible(p)) continue;
      ctx.beginPath();
      ctx.arc(p.x * canvas.width, p.y * canvas.height, r, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  const r = Math.max(2, canvas.width / 400);
  dots(input.pose, '#39d98a', r * 1.4, (p) => (p.visibility ?? 1) >= 0.5);
  for (const hand of input.hands ?? []) dots(hand, '#ffd24d', r);
  if (opts.regions.face && input.face) dots(input.face.filter((_, i) => i % 6 === 0), '#6cc3ff', r * 0.6);
}

// For looking at a captured frame (Copy frame) with no camera: in the console, __show(frame) draws it in
// place of the demo and __show() goes back. A second argument stands in for the blendshapes, which a
// captured frame does not carry.
let shown = null;
window.__show = (captured, blend = {}) => {
  const points = (list) => list?.map(([x, y, z, visibility]) => ({ x, y, z, visibility })) ?? null;
  // (a frame copied with presences gets them back on its pose landmarks)
  const pose = points(captured?.pose);
  captured?.presence?.forEach((presence, i) => pose[i] && (pose[i].presence = presence));
  shown = captured && { pose, world: points(captured.world), hands: (captured.hands ?? []).map(points), handsWorld: captured.handsWorld?.map(points) ?? null, handedness: captured.handedness ?? [], face: points(captured.face), blend, fov: captured.fov ?? 60, lambda: captured.lambda ?? 0 };
  if (captured?.size) setStageSize(...captured.size);
};

function frame(now) {
  if (lastFrameTime !== null && !paused) demoClock += (now - lastFrameTime) / 1000;
  lastFrameTime = now;
  if (mode === 'camera' && video.readyState >= 2) {
    if (!paused && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      attempt(() => lens.feed(video, video.videoWidth, video.videoHeight, video.currentTime));
      lensFov = lens.fov();
      setLens(lensFov);
      attempt(() => (lastResult = detect(now)));
    }
    attempt(() => draw(lastResult, now));
  } else if (mode === 'demo') {
    attempt(() => draw(shown ?? demoFrame(demoClock, demoMotion), now));
  }
  requestAnimationFrame(frame);
}

// ---------- Secondary language ----------
// Names are always shown in English; a second language can be appended in brackets. It starts from the
// browser's language and the choice is remembered.

const langSelect = $('optLang');
for (const [code, { name }] of Object.entries(LANGUAGES)) langSelect.add(new Option(name, code));
const savedLang = localStorage.getItem('secondaryLanguage');
langSelect.value = savedLang !== null && (savedLang === '' || LANGUAGES[savedLang]) ? savedLang : detectLanguage();
// The layer and region menus carry the second language too. Each label's English is kept from the page.
const menuLabels = [...document.querySelectorAll('.menu label')].map((label) => ({ node: label.lastChild, word: label.textContent.trim() }));
function showMenuWords() {
  for (const { node, word } of menuLabels) node.textContent = ` ${menuWord(word, langSelect.value)}`;
  // (and the legend's two words)
  for (const node of document.querySelectorAll('[data-word]')) node.textContent = menuWord(node.dataset.word, langSelect.value);
}
showMenuWords();
langSelect.addEventListener('change', () => {
  localStorage.setItem('secondaryLanguage', langSelect.value);
  showSelection();
  showMenuWords();
});

// ---------- Hover and selection ----------

function pickAt(e) {
  const rect = canvas.getBoundingClientRect();
  let x = ((e.clientX - rect.left) / rect.width) * canvas.width;
  const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
  if (stage.classList.contains('mirror')) x = canvas.width - x;
  return renderer.pick(x, y);
}

function showSelection() {
  selectionEl.textContent = selected ? withSecondary(selected.label, langSelect.value) : '';
  selectionEl.hidden = !selected;
}

// ---------- Turning the view ----------
// Drag to walk around the body. Turned away from the front, the anatomy no longer lines up with the
// picture behind it, so the picture is dimmed until the View drop-down's "Front" puts it back. The
// drop-down also turns straight to either side of the body, and reads "Custom" after a drag.

const VIEWS = { front: 0, left: -Math.PI / 2, right: Math.PI / 2 }; // the turn that shows each side
const optView = $('optView');
const view = { yaw: 0, pitch: 0 };
let drag = null; // { x, y, moved }
let dragged = false;

function setView(yaw, pitch) {
  view.yaw = yaw;
  view.pitch = Math.max(-1.3, Math.min(1.3, pitch));
  renderer.setView(view.yaw, view.pitch);
  const turned = view.yaw !== 0 || view.pitch !== 0;
  stage.classList.toggle('turned', turned);
  const named = view.pitch === 0 && Object.keys(VIEWS).find((name) => VIEWS[name] === view.yaw);
  optView.querySelector('[value="custom"]').hidden = !!named;
  optView.value = named || 'custom';
  // a side view is kept in the address (?view=left), so it can be linked to; a dragged view is not
  addressParam('view', named && named !== 'front' ? named : null);
}
optView.addEventListener('change', () => setView(VIEWS[optView.value] ?? 0, 0));
{
  const asked = new URLSearchParams(location.search).get('view');
  if (asked !== 'front' && asked in VIEWS) setView(VIEWS[asked], 0);
}

// ---------- Zoom ----------
// The wheel (or a pinch on a trackpad) zooms in on the place under the pointer, up to 8 times, and
// back out no further than the whole picture. Zooming in on a part of the body makes it the focus:
// the picture then follows that part, easing it to the middle and keeping it there as the body moves
// (a drag moves it off the middle, and it is kept there instead). Zoomed all the way out, there is none.
let focus = null; // { id, x, y }: the part followed, and how far from the middle it is kept
const zoom = { scale: 1, x: 0, y: 0 }; // the picture is drawn at scale, moved by (x, y) of the stage's size
function setZoom(scale, x, y) {
  zoom.scale = Math.max(1, Math.min(8, scale));
  zoom.x = Math.max(1 - zoom.scale, Math.min(0, x));
  zoom.y = Math.max(1 - zoom.scale, Math.min(0, y));
  stage.style.setProperty('--zoom', zoom.scale);
  stage.style.setProperty('--zx', `${zoom.x * 100}%`);
  stage.style.setProperty('--zy', `${zoom.y * 100}%`);
  // the anatomy's canvas is mirrored as a whole, so its part of the picture is counted from the other side
  const left = -zoom.x / zoom.scale;
  renderer.setZoom(zoom.scale, stage.classList.contains('mirror') ? 1 - left - 1 / zoom.scale : left, -zoom.y / zoom.scale);
}
function follow() {
  const at = focus && zoom.scale > 1 && !drag?.pan && renderer.locate(focus.id);
  if (!at) return;
  if (stage.classList.contains('mirror')) at[0] = 1 - at[0];
  const [x, y] = [0.5 + focus.x - at[0] * zoom.scale, 0.5 + focus.y - at[1] * zoom.scale];
  if (Math.abs(x - zoom.x) + Math.abs(y - zoom.y) > 1e-4) setZoom(zoom.scale, zoom.x + (x - zoom.x) * 0.2, zoom.y + (y - zoom.y) * 0.2);
}
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  const rect = stage.getBoundingClientRect();
  const [px, py] = [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height];
  const scale = Math.max(1, Math.min(8, zoom.scale * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))));
  if (scale <= 1) focus = null;
  else if (scale > zoom.scale) {
    const hit = pickAt(e);
    if (hit) focus = { id: hit.id, x: 0, y: 0 };
  }
  // the place under the pointer stays under it
  setZoom(scale, px - ((px - zoom.x) * scale) / zoom.scale, py - ((py - zoom.y) * scale) / zoom.scale);
}, { passive: false });
new MutationObserver(() => setZoom(zoom.scale, zoom.x, zoom.y)).observe(stage, { attributes: true, attributeFilter: ['class'] });

stage.addEventListener('pointerdown', (e) => {
  if (e.target.closest?.('button, a, input, select')) return;
  // zoomed in, a drag moves the picture; with Shift held (or not zoomed) it turns the view
  drag = { x: e.clientX, y: e.clientY, moved: false, pan: zoom.scale > 1 && !e.shiftKey };
  dragged = false;
});
window.addEventListener('pointerup', () => {
  dragged = !!drag?.moved;
  drag = null;
});

stage.addEventListener('pointermove', (e) => {
  if (drag) {
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag = { ...drag, x: e.clientX, y: e.clientY, moved: true };
    const mirrored = stage.classList.contains('mirror') ? -1 : 1;
    if (drag.pan) {
      const rect = stage.getBoundingClientRect();
      setZoom(zoom.scale, zoom.x + dx / rect.width, zoom.y + dy / rect.height);
      if (focus) Object.assign(focus, { x: focus.x + dx / rect.width, y: focus.y + dy / rect.height });
    } else setView(view.yaw + dx * 0.01 * mirrored, view.pitch + dy * 0.01);
    hovered = null;
    tooltip.hidden = true;
    return;
  }
  hovered = e.pointerType === 'touch' ? null : pickAt(e);
  tooltip.hidden = !hovered;
  stage.style.cursor = hovered ? 'pointer' : '';
  if (hovered) {
    tooltip.textContent = withSecondary(hovered.label, langSelect.value);
    const type = document.createElement('small');
    type.textContent = partType(hovered, langSelect.value);
    tooltip.append(type);
    tooltip.style.left = `${e.clientX}px`;
    tooltip.style.top = `${e.clientY}px`;
  }
});
stage.addEventListener('pointerleave', () => {
  hovered = null;
  tooltip.hidden = true;
});
// Click a bone or muscle to keep it outlined; click it again or click empty space to clear
stage.addEventListener('click', (e) => {
  if (dragged) return; // the end of a drag, not a click
  const hit = pickAt(e);
  selected = hit && hit.id !== selected?.id ? hit : null;
  showSelection();
});

// ---------- Controls ----------

$('btnCamera').addEventListener('click', startCamera);
$('btnFlip').addEventListener('click', () => {
  facing = facing === 'user' ? 'environment' : 'user';
  startCamera();
});
$('optVideo').addEventListener('change', (e) => stage.classList.toggle('no-video', !e.target.checked));

// Dropdown menus: only one open at a time, close when clicking elsewhere
const menus = [...document.querySelectorAll('details.menu')];
for (const menu of menus) {
  menu.addEventListener('toggle', () => {
    if (menu.open) menus.forEach((m) => m !== menu && (m.open = false));
  });
}
document.addEventListener('pointerdown', (e) => {
  for (const menu of menus) if (!menu.contains(e.target)) menu.open = false;
});
// Show what is ticked in the Regions menu on its button
function syncRegionSummary() {
  const names = Object.keys(REGIONS).filter((key) => regionInput(key).checked).map((key) => REGIONS[key]);
  $('regionSummary').textContent = names.length === Object.keys(REGIONS).length ? 'Whole body' : names.length ? names.join(' + ') : 'None';
}
for (const key of Object.keys(REGIONS)) regionInput(key).addEventListener('change', syncRegionSummary);
syncRegionSummary();

// Muscle opacity: the button cycles through presets, the slider fine-tunes
const ALPHA_PRESETS = [100, 65, 30];
const alphaInput = $('optAlpha');
const alphaBtn = $('btnAlpha');
const syncAlphaLabel = () => (alphaBtn.textContent = `Muscle ${alphaInput.value}%`);
function cycleAlpha() {
  const cur = Number(alphaInput.value);
  // Pick the next preset more transparent than the current value; wrap back to opaque at the end
  alphaInput.value = ALPHA_PRESETS.find((v) => v < cur) ?? ALPHA_PRESETS[0];
  $('optMuscles').checked = true;
  syncAlphaLabel();
}
alphaBtn.addEventListener('click', cycleAlpha);
alphaInput.addEventListener('input', syncAlphaLabel);
// The system's screenshot shortcuts (Cmd+Shift+4 then Space on a Mac, Win+Shift+S) end with plain keys that
// still reach the page, so for a few seconds after the Cmd/Win key goes down the page's own keys stand aside.
let systemKeyAt = -Infinity;
window.addEventListener('keydown', (e) => {
  if (e.key === 'Meta' || e.key === 'OS') systemKeyAt = performance.now();
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || performance.now() - systemKeyAt < 8000) return;
  if (e.key.toLowerCase() === 'm') cycleAlpha();
  // Space pauses, unless it is being used to press a button or tick a box
  if (e.key === ' ' && !e.target.closest?.('button, input, select, summary, a')) {
    e.preventDefault();
    setPaused(!paused);
  }
});

// The page opens on the demo animation; the camera only starts when asked
startDemo();
requestAnimationFrame(frame);
