import { createRenderer } from './anatomy.js';
import { demoFrame, DEMO_SIZE } from './demo.js';

const MP_VERSION = '0.10.14';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_BASE = 'https://storage.googleapis.com/mediapipe-models';
const POSE_MODEL = `${MODEL_BASE}/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task`;
const HAND_MODEL = `${MODEL_BASE}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`;

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const video = $('video');
const canvas = $('overlay');
const ctx = canvas.getContext('2d');
const statusEl = $('status');
const intro = $('intro');

const render = createRenderer();
let mode = 'idle'; // idle | camera | demo
let facing = 'user';
let detectors = null;
let lastVideoTime = -1;
let lastResult = { pose: null, hands: [], sides: [] };

const setStatus = (msg) => {
  statusEl.textContent = msg;
  statusEl.hidden = !msg;
};

function options() {
  return {
    bones: $('optBones').checked,
    muscles: $('optMuscles').checked,
    points: $('optPoints').checked,
    muscleAlpha: $('optAlpha').value / 100,
  };
}

function setStageSize(w, h) {
  canvas.width = w;
  canvas.height = h;
  stage.style.setProperty('--ar', (w / h).toFixed(4));
}

async function loadDetectors() {
  if (detectors) return detectors;
  setStatus('Loading detection models…');
  const { FilesetResolver, PoseLandmarker, HandLandmarker } = await import(`${MP_BASE}/vision_bundle.mjs`);
  const fileset = await FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
  const create = async (delegate) => ({
    pose: await PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: POSE_MODEL, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    }),
    hands: await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: HAND_MODEL, delegate },
      runningMode: 'VIDEO',
      numHands: 2,
    }),
  });
  try {
    detectors = await create('GPU');
  } catch (err) {
    console.warn('GPU delegate failed, falling back to CPU', err);
    detectors = await create('CPU');
  }
  return detectors;
}

function stopCamera() {
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
}

async function startCamera() {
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
    await loadDetectors();
    lastVideoTime = -1;
    mode = 'camera';
    intro.hidden = true;
    document.body.classList.add('running');
    setStatus('');
  } catch (err) {
    console.error(err);
    stopCamera();
    setStatus(`Could not start: ${err.message ?? err}`);
  }
}

function startDemo() {
  stopCamera();
  setStageSize(DEMO_SIZE.width, DEMO_SIZE.height);
  stage.classList.remove('mirror');
  mode = 'demo';
  intro.hidden = true;
  document.body.classList.add('running');
  setStatus('Demo animation (camera not in use)');
}

function frame(now) {
  if (mode === 'camera' && video.readyState >= 2 && detectors) {
    if (video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const pose = detectors.pose.detectForVideo(video, now);
      const hands = detectors.hands.detectForVideo(video, now);
      // The hand model labels handedness as if the image were mirrored; ours is not, so swap
      const sides = (hands.handedness ?? []).map((h) => (h[0]?.categoryName === 'Left' ? 'right' : 'left'));
      lastResult = { pose: pose.landmarks[0] ?? null, hands: hands.landmarks, sides };
    }
    render(ctx, canvas.width, canvas.height, lastResult.pose, lastResult.hands, options(), lastResult.sides);
  } else if (mode === 'demo') {
    const { pose, hands } = demoFrame(now / 1000);
    render(ctx, canvas.width, canvas.height, pose, hands, options());
  }
  requestAnimationFrame(frame);
}

$('btnCamera').addEventListener('click', startCamera);
$('btnCamera2').addEventListener('click', startCamera);
$('btnDemo').addEventListener('click', startDemo);
$('btnDemo2').addEventListener('click', startDemo);
$('btnFlip').addEventListener('click', () => {
  facing = facing === 'user' ? 'environment' : 'user';
  startCamera();
});
$('optVideo').addEventListener('change', (e) => stage.classList.toggle('no-video', !e.target.checked));

// Muscle opacity: the button cycles through presets, the slider fine-tunes
const ALPHA_PRESETS = [100, 60, 30];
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
window.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'm' && !e.metaKey && !e.ctrlKey && !e.altKey) cycleAlpha();
});

if (new URLSearchParams(location.search).has('demo')) startDemo();
requestAnimationFrame(frame);
