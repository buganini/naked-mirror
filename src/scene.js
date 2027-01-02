// Draws the anatomy model over the picture with three.js. Every part is a skinned mesh sharing one
// skeleton whose "bones" are the rig's segments; the rig hands over one matrix per segment each frame.

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js';
import { loadAnatomy } from './model.js';
import { officialName } from './i18n.js';
import { createRig } from './rig.js';
import { muscleState } from './muscles.js';
import { registerField, spreadField, boneFront } from './face.js';

const BONE = new THREE.Color('#ece3cc');
const CARTILAGE = new THREE.Color('#bfd3d6');
const TOOTH = new THREE.Color('#fbf8ee');
const LIGAMENT = new THREE.Color('#d6e2e6');
const MUSCLE = new THREE.Color('#a8453c');
const CONTRACTED = new THREE.Color('#e02a1c');
const STRETCHED = new THREE.Color('#2f55c8');
const HOVER = new THREE.Color('#5a5a5a');
const SELECTED = new THREE.Color('#8a7a00');
const NONE = new THREE.Color('#000000');

// "long head of left biceps femoris" → { base: "long head of biceps femoris", side: "left" }
function splitName(name) {
  const side = /\bleft\b/.test(name) ? 'left' : /\bright\b/.test(name) ? 'right' : null;
  const base = name.replace(/\b(left|right) /, '').replace(/, nsn$/, '');
  return { base, side };
}
const capital = (s) => s[0].toUpperCase() + s.slice(1);
// Same shade for the same muscle on both sides, a little different from its neighbours
function shadeOf(text) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 0.86 + ((h % 1000) / 1000) * 0.28;
}

// Per-vertex data that lets a muscle change shape as it works.
//   belly: how far (mm) the vertex moves outward along its normal at full contraction — most at the middle
//          of the muscle's length, nothing toward its ends (where the tendons are), in proportion to the muscle's thickness
//   pull:  for the muscles of the face, which do not cross a joint and so are not shortened by the rig: the
//          vector that takes the vertex toward the muscle's fixed end at full contraction (a ring-shaped
//          muscle tightens toward its centre instead)
function shapeData(part, mouth) {
  const n = part.vertices;
  const pos = part.positions;
  const centre = [0, 0, 0];
  for (let i = 0; i < n * 3; i++) centre[i % 3] += pos[i] / n;
  // Long axis: power iteration on the covariance of the vertices
  let axis = [0.3, 0.2, 1];
  for (let round = 0; round < 12; round++) {
    const next = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const d = [pos[i * 3] - centre[0], pos[i * 3 + 1] - centre[1], pos[i * 3 + 2] - centre[2]];
      const along = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2];
      next[0] += d[0] * along;
      next[1] += d[1] * along;
      next[2] += d[2] * along;
    }
    const l = Math.hypot(...next) || 1;
    axis = next.map((x) => x / l);
  }
  const along = new Float32Array(n);
  let lo = Infinity;
  let hi = -Infinity;
  let thickness = 0;
  for (let i = 0; i < n; i++) {
    const d = [pos[i * 3] - centre[0], pos[i * 3 + 1] - centre[1], pos[i * 3 + 2] - centre[2]];
    along[i] = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2];
    lo = Math.min(lo, along[i]);
    hi = Math.max(hi, along[i]);
    thickness += Math.hypot(d[0] - axis[0] * along[i], d[1] - axis[1] * along[i], d[2] - axis[2] * along[i]) / n;
  }
  const length = hi - lo || 1;
  const belly = new Float32Array(n);
  for (let i = 0; i < n; i++) belly[i] = Math.sin((Math.PI * (along[i] - lo)) / length) ** 4 * Math.min(thickness, 30) * 0.3;
  const pull = new Float32Array(n * 3);
  if (part.region === 'face' && !/platysma|sternocleidomastoid|hyoid|scalen|longus|capitis|digastric|masseter|temporalis|pterygoid/.test(part.name)) {
    if (/orbicularis/.test(part.name)) {
      for (let i = 0; i < n * 3; i++) pull[i] = (centre[i % 3] - pos[i]) * 0.22;
    } else {
      // The fixed end is the one farther from the mouth: these muscles run from bone to the lips and skin
      const end = (sign) => centre.map((c, k) => c + axis[k] * sign * length * 0.5);
      const distance = (p) => Math.hypot(p[0] - mouth[0], p[1] - mouth[1], p[2] - mouth[2]);
      const sign = distance(end(1)) > distance(end(-1)) ? 1 : -1;
      for (let i = 0; i < n; i++) {
        const fromFixed = sign > 0 ? (hi - along[i]) / length : (along[i] - lo) / length; // 0 at the fixed end
        for (let k = 0; k < 3; k++) pull[i * 3 + k] = axis[k] * sign * fromFixed * length * 0.3;
      }
    }
  }
  return { belly, pull };
}

// Adds the shape change to a material's vertex shader; `state` is the material's own uniform
// The muscles of expression (`face`) are also moved vertex by vertex by the face landmarks (aMove); while
// that is happening uPull is 0, since the landmarks already say where the muscle's free end has gone.
function addShape(material, face) {
  material.userData.state = { value: 0 };
  material.userData.pull = { value: 1 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uState = material.userData.state;
    shader.uniforms.uPull = material.userData.pull;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uState;\nuniform float uPull;\nattribute float aBelly;\nattribute vec3 aPull;${face ? '\nattribute vec3 aMove;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * aBelly * (uState > 0.0 ? uState : uState * 0.4) + aPull * max(uState, 0.0) * uPull${face ? ' + aMove' : ''};`);
  };
  material.customProgramCacheKey = () => (face ? 'shape-face' : 'shape');
}

// The lens's bend. A real lens does not keep straight lines straight: it pulls the picture toward its
// middle (barrel) or pushes it out (pincushion), more the farther from the middle. The anatomy is posed
// and projected as a pinhole camera would see it, and each vertex is then moved to where this lens would
// have put it, so the drawing lies on the picture as it was taken; the parts are finely divided, so moving
// their corners is enough. One number says how much (unperspector's division model): with places counted
// from the picture's middle in units of its longer side, straightened = bent / (1 + lambda * r²).
// Negative is barrel. At 0 nothing here does anything.
//   picture: focal length, longer side, half width, half height (pixels)
//   pane: the part of the picture that is drawn over the whole canvas: left, top, width, height (pixels)
const LENS = { lambda: { value: 0 }, picture: { value: new THREE.Vector4(1, 1, 1, 1) }, pane: { value: new THREE.Vector4(0, 0, 1, 1) } };
function addLens(material, key) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uLens = LENS.lambda;
    shader.uniforms.uPicture = LENS.picture;
    shader.uniforms.uPane = LENS.pane;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uLens;\nuniform vec4 uPicture;\nuniform vec4 uPane;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        if (uLens != 0.0 && mvPosition.z < -1.0) {
          vec2 straight = mvPosition.xy / -mvPosition.z * uPicture.x / uPicture.y;
          float r2 = dot(straight, straight);
          vec2 bent = straight * 2.0 / (1.0 + sqrt(max(1.0 - 4.0 * uLens * r2, 0.0)));
          vec2 at = vec2(uPicture.z + bent.x * uPicture.y, uPicture.w - bent.y * uPicture.y); // pixels from the picture's top left
          gl_Position.xy = vec2((at.x - uPane.x) / uPane.z * 2.0 - 1.0, 1.0 - (at.y - uPane.y) / uPane.w * 2.0) * gl_Position.w;
        }`);
  };
  material.customProgramCacheKey = () => key;
}
// The same two ways for a place in the picture, in pixels
function bend([x, y], w, h, lambda, straighten) {
  if (!lambda) return [x, y];
  const long = Math.max(w, h);
  const [u, v] = [(x - w / 2) / long, (y - h / 2) / long];
  const r2 = u * u + v * v;
  const k = straighten ? 1 / (1 + lambda * r2) : 2 / (1 + Math.sqrt(Math.max(1 - 4 * lambda * r2, 0)));
  return [w / 2 + u * k * long, h / 2 + v * k * long];
}

// Muscles and soft parts that lie under the skin of the face and move with it
const EXPRESSION = /orbicularis|zygomaticus|levator labii|levator anguli|depressor|risorius|mentalis|buccinator|frontalis|corrugator|procerus|nasalis/;

export function createRenderer(glCanvas) {
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, alpha: true, antialias: true, premultipliedAlpha: false });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(-0.4, 0.5, 1);
  scene.add(key);
  // A pinhole camera like the one that took the picture: on the picture's axis, `focal` pixels in front of
  // the plane the hips are in, so that plane is drawn pixel for pixel and nearer things come out bigger
  const camera = new THREE.PerspectiveCamera(50, 1, 10, 8000);
  let focal = 0;
  const pickTarget = new THREE.WebGLRenderTarget(1, 1);
  const pickPixel = new Uint8Array(4);

  let rig = null;
  let bones = [];
  let parents = [];
  let skeleton = null;
  let meshes = []; // { mesh, part, material, pickMaterial, base, side, id, label, name, kind, shade, mainSegment }
  let failure = null;
  let lastSolve = null;
  const faceBoxes = {};
  let placedField = null; // this frame's face landmarks, laid over the atlas
  let faceFront = null; // how far forward the bones of the face stand (see boneFront)
  let size = [0, 0];
  const view = { yaw: 0, pitch: 0 };
  const turn = new THREE.Matrix4();
  const step = new THREE.Matrix4();
  const centre = new THREE.Vector3();
  const ankles = {}; // per side: the shank's segment and the ankle's place on it

  const ready = loadAnatomy().then(({ meta, parts }) => {
    rig = createRig(meta);
    parents = meta.segments.map((seg) => meta.segments.findIndex((other) => other.name === seg.parent));
    for (const side of ['left', 'right']) ankles[side] = { segment: meta.segments.findIndex((seg) => seg.name === `${side} shank`), joint: meta.joints[side].ankle };
    bones = meta.segments.map((s) => {
      const b = new THREE.Bone();
      b.name = s.name;
      b.matrixAutoUpdate = false;
      return b;
    });
    skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
    // roughly between the lips: a little above the chin, on the midline
    const mouth = [0, meta.joints.head.chin[1], meta.joints.head.chin[2] + 28];
    // Where the features of the face are in the atlas, for laying the face landmarks over them
    const boxOf = (name) => {
      const part = parts.find((q) => q.name === name);
      if (!part) return null;
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (let v = 0; v < part.positions.length; v++) {
        lo[v % 3] = Math.min(lo[v % 3], part.positions[v]);
        hi[v % 3] = Math.max(hi[v % 3], part.positions[v]);
      }
      return { lo, hi, centre: lo.map((x, k) => (x + hi[k]) / 2), size: hi.map((x, k) => x - lo[k]) };
    };
    const lips = boxOf('orbicularis oris');
    if (lips) {
      // the lips take up the middle of the ring of muscle round them
      const mouthBox = { centre: [lips.centre[0], lips.lo[1], lips.centre[2]], size: [lips.size[0] * 0.75, null, lips.size[2] * 0.5] };
      faceBoxes.mouth = { left: mouthBox, right: mouthBox };
    }
    faceBoxes.eye = {};
    faceBoxes.brow = {};
    for (const side of ['left', 'right']) {
      // (named for where the landmarks are laid, not for the part: the lid landmarks go over the middle of
      // the outer ring, the brow's along the upper edge of the inner part)
      const lid = boxOf(`orbital part of ${side} orbicularis oculi`);
      const ring = boxOf(`palpebral part of ${side} orbicularis oculi`);
      // the lids' edges outline the opening in the middle of the muscle
      if (lid) faceBoxes.eye[side] = { centre: [lid.centre[0], lid.lo[1], lid.centre[2]], size: [lid.size[0] * 0.7, null, lid.size[2] * 0.4] };
      // the brow runs along the upper edge of the ring round the eye
      if (ring) faceBoxes.brow[side] = { centre: [ring.centre[0], ring.lo[1], ring.hi[2] - ring.size[2] * 0.12], size: [ring.size[0] * 0.85, null, null] };
    }
    faceFront = boneFront(parts, meta.joints.head);
    meshes = parts.map((part, i) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
      geometry.setAttribute('skinIndex', new THREE.BufferAttribute(part.skinIndex, 4));
      geometry.setAttribute('skinWeight', new THREE.BufferAttribute(part.skinWeight, 4));
      geometry.setIndex(new THREE.BufferAttribute(part.indices, 1));
      geometry.computeVertexNormals();
      const soft = part.kind === 'muscle';
      // Only the outside of each part is drawn: the insides of layers lying on one another would otherwise
      // show through as dark speckles
      const material = new THREE.MeshLambertMaterial({ side: THREE.FrontSide });
      const pickMaterial = new THREE.MeshBasicMaterial({
        // the part's number, written into the colour as it is (no colour-space conversion on the way)
        color: new THREE.Color().setRGB((((i + 1) >> 16) & 255) / 255, (((i + 1) >> 8) & 255) / 255, ((i + 1) & 255) / 255, THREE.LinearSRGBColorSpace),
      });
      if (soft) {
        const { belly, pull } = shapeData(part, mouth);
        geometry.setAttribute('aBelly', new THREE.BufferAttribute(belly, 1));
        geometry.setAttribute('aPull', new THREE.BufferAttribute(pull, 3));
        const face = part.region === 'face' && EXPRESSION.test(part.name);
        if (face) {
          const move = new THREE.BufferAttribute(new Float32Array(part.vertices * 3), 3);
          move.setUsage(THREE.DynamicDrawUsage);
          geometry.setAttribute('aMove', move);
        }
        addShape(material, face);
        addShape(pickMaterial, face);
        pickMaterial.userData.state = material.userData.state;
        pickMaterial.userData.pull = material.userData.pull;
        // Layers that lie on one another fight over the same pixels; nudging the more superficial muscle
        // toward the eye (by up to a few millimetres' worth of depth) settles it the way anatomy would
        material.polygonOffset = true;
        material.polygonOffsetUnits = -Math.min(part.depth, 40) * 60;
        pickMaterial.polygonOffset = true;
        pickMaterial.polygonOffsetUnits = material.polygonOffsetUnits;
      }
      addLens(material, `lens-${material.customProgramCacheKey()}`);
      addLens(pickMaterial, `lens-pick-${pickMaterial.customProgramCacheKey()}`);
      const mesh = new THREE.SkinnedMesh(geometry, material);
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.frustumCulled = false;
      mesh.renderOrder = soft ? 1 : 0;
      scene.add(mesh);
      // The segment carrying most of the part decides whether the part is on screen
      const tally = new Float32Array(meta.segments.length);
      for (let k = 0; k < part.vertices * 4; k++) tally[part.skinIndex[k]] += part.skinWeight[k];
      // …and every segment it hangs on at all is kept, so that it can be left out when one of them has
      // nowhere to be (a tendon would otherwise be drawn out to wherever that segment was last)
      const hangsOn = [...tally.keys()].filter((i) => tally[i] > part.vertices * 0.02).map((i) => meta.segments[i].name);
      const { base, side } = splitName(part.name);
      officialName('ja', side ? `${capital(base)} · ${side}` : capital(base), part.ja);
      return {
        mesh, part, material, pickMaterial, base, side,
        id: part.id, name: capital(base), label: side ? `${capital(base)} · ${side}` : capital(base),
        kind: part.kind, shade: shadeOf(base), mainSegment: meta.segments[tally.indexOf(Math.max(...tally))].name, hangsOn,
      };
    });
  }).catch((err) => {
    failure = err;
    console.error(err);
    throw err;
  });

  const LAYER = { bone: 'bones', tooth: 'bones', cartilage: 'cartilage', muscle: 'muscles', ligament: 'ligaments' };
  const BASE = { bone: BONE, tooth: TOOTH, cartilage: CARTILAGE, ligament: LIGAMENT, muscle: MUSCLE };
  const scratch = new THREE.Color();

  // input: { pose, hands, face, blend }; opts as before. Returns the solved rig (or null).
  // frozen: keep the pose solved last time (the picture is paused), so nothing drifts.
  function render(w, h, input, opts, seconds, frozen = false) {
    if (!rig) return null;
    const wanted = w / 2 / Math.tan(((opts.fov ?? 60) * Math.PI) / 360); // from the horizontal angle of view
    if (size[0] !== w || size[1] !== h || focal !== wanted) {
      if (size[0] !== w || size[1] !== h) renderer.setSize(w, h, false);
      size = [w, h];
      focal = wanted;
      camera.position.set(w / 2, h / 2, focal);
      camera.fov = (2 * Math.atan(h / 2 / focal) * 180) / Math.PI;
      camera.aspect = w / h;
      camera.near = Math.max(10, focal - 3000);
      camera.far = focal + 5000;
      camera.updateProjectionMatrix();
    }
    // The landmarks were found on the picture as the lens bent it; the rig is given them straightened
    const lambda = opts.lambda ?? 0;
    LENS.lambda.value = lambda;
    LENS.picture.value.set(focal, Math.max(w, h), w / 2, h / 2);
    setPane();
    if (lambda && !frozen) {
      const straight = (list) => list?.map((p) => {
        const [x, y] = bend([p.x * w, p.y * h], w, h, lambda, true);
        return { ...p, x: x / w, y: y / h };
      });
      input = { ...input, pose: straight(input.pose), hands: input.hands?.map(straight), face: straight(input.face) };
    }
    const solved = frozen && lastSolve ? lastSolve : input.pose || input.hands?.length ? rig.solve({ ...input, focal }, w, h, seconds) : null;
    lastSolve = solved;
    if (solved) {
      // A segment the picture has no landmarks for borrows its parent's matrix, so it stays attached
      const resolve = (i) => {
        for (let k = i; k >= 0; k = parents[k]) if (solved.matrices[k]) return solved.matrices[k];
        return null;
      };
      // The view turns the whole body about its own middle; from the front it is the identity
      if (solved.centre) centre.fromArray(solved.centre);
      // The rig hangs the body from its hips, which it keeps at one depth, so a foot on the ground
      // slides when the hips move over it. A source that knows which foot is planted, and where
      // (`stand`: the demo), has the whole body moved in depth to put that ankle there, and the view
      // turned about a point that stays put rather than about the hips.
      let sink = 0;
      const planted = input.stand && resolve(ankles[input.stand.side]?.segment ?? -1);
      if (planted) {
        const a = ankles[input.stand.side].joint;
        sink = input.stand.depth - (planted[2] * a[0] + planted[6] * a[1] + planted[10] * a[2] + planted[14]);
        centre.set(w / 2, h / 2, 0);
      }
      turn.makeTranslation(centre.x, centre.y, centre.z)
        .multiply(step.makeRotationX(view.pitch))
        .multiply(step.makeRotationY(view.yaw))
        .multiply(step.makeTranslation(-centre.x, -centre.y, sink - centre.z));
      bones.forEach((bone, i) => {
        const m = resolve(i);
        if (m) bone.matrixWorld.fromArray(m).premultiply(turn);
      });
    }
    placedField = solved?.faceField ? registerField(solved.faceField, faceBoxes) : null;
    for (const item of meshes) {
      // (`hidden`: segments the rig has nothing to hang on this frame, as when only a hand is in view;
      // `unseen`: segments not in the picture, which take only their own parts with them)
      const shown = solved?.centre && opts[LAYER[item.kind]] && opts.regions[item.part.region] && !(solved.hidden && item.hangsOn.some((name) => solved.hidden.has(name))) && !solved.unseen?.has(item.mainSegment);
      item.mesh.visible = !!shown;
      if (!shown) continue;
      // The see-through parts are drawn from the furthest to the nearest, whichever way the body is
      // turned. (They were always drawn in the atlas's order: each writes its depth, so one drawn early
      // and in front kept those behind it from being drawn at all, and that fell on different parts,
      // one side of the body more than the other, as the view turned.)
      if (item.kind === 'muscle') item.mesh.renderOrder = 1e6 + middleOf(item).z;
      const m = item.material;
      if (item.kind === 'muscle') {
        const s = muscleState(item.base, item.side, solved, input.blend);
        m.userData.state.value = s;
        const move = item.mesh.geometry.getAttribute('aMove');
        if (move && !frozen) {
          const field = placedField;
          // the ring round the eye still tightens toward its middle as it works; the others are left to the landmarks
          m.userData.pull.value = field && !/orbicularis oculi/.test(item.part.name) ? 0 : 1;
          if (field) spreadField(field, item.part.positions, move.array, faceFront);
          else if (item.moved) move.array.fill(0);
          if (field || item.moved) move.needsUpdate = true;
          item.moved = !!field;
        }
        scratch.copy(MUSCLE).multiplyScalar(item.shade);
        if (s > 0) scratch.lerp(CONTRACTED, Math.min(1, s));
        else if (s < 0) scratch.lerp(STRETCHED, Math.min(1, -s));
        m.color.copy(scratch);
        m.transparent = opts.muscleAlpha < 0.995;
        m.opacity = opts.muscleAlpha;
      } else {
        m.color.copy(BASE[item.kind]);
      }
      m.emissive.copy(item.id === opts.selected ? SELECTED : item.id === opts.hovered ? HOVER : NONE);
    }
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    return solved;
  }

  // The part drawn at canvas pixel (x, y), found by rendering that one pixel with a colour per part
  function pick(x, y) {
    if (!rig || !lastSolve) return null;
    const [w, h] = size;
    camera.setViewOffset(w, h, Math.floor(x), Math.floor(y), 1, 1);
    LENS.pane.value.set(Math.floor(x), Math.floor(y), 1, 1);
    for (const item of meshes) item.mesh.material = item.pickMaterial;
    renderer.setRenderTarget(pickTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(pickTarget, 0, 0, 1, 1, pickPixel);
    renderer.setRenderTarget(null);
    for (const item of meshes) item.mesh.material = item.material;
    applyZoom();
    setPane();
    const hit = meshes[((pickPixel[0] << 16) | (pickPixel[1] << 8) | pickPixel[2]) - 1];
    return hit && pickPixel[3] > 0 ? { id: hit.id, label: hit.label, name: hit.name, kind: hit.kind } : null;
  }

  // Zoom: only the part of the picture that starts at (x, y), as fractions of the canvas from its top
  // left, and is 1/scale of it each way is drawn, over the whole canvas, so it stays sharp
  const zoom = { scale: 1, x: 0, y: 0 };
  function applyZoom() {
    const [w, h] = size;
    if (zoom.scale > 1 && w) camera.setViewOffset(w, h, zoom.x * w, zoom.y * h, w / zoom.scale, h / zoom.scale);
    else camera.clearViewOffset();
  }
  // (the same part of the picture, for the lens's bend: see LENS)
  function setPane() {
    const [w, h] = size;
    if (zoom.scale > 1) LENS.pane.value.set(zoom.x * w, zoom.y * h, w / zoom.scale, h / zoom.scale);
    else LENS.pane.value.set(0, 0, w || 1, h || 1);
  }
  function setZoom(scale, x, y) {
    Object.assign(zoom, { scale, x, y });
    applyZoom();
  }

  // Where a part is in the picture as last drawn, as fractions of the whole canvas from its top left
  // (whatever the zoom): its middle in the atlas, carried by the bone most of it hangs from
  const spot = new THREE.Vector3();
  // (puts the part's middle, as now posed and turned, in `spot`)
  function middleOf(item) {
    if (!item.middle) {
      const at = item.mesh.geometry.getAttribute('position');
      const skin = item.mesh.geometry.getAttribute('skinIndex');
      const weight = item.mesh.geometry.getAttribute('skinWeight');
      const sum = [0, 0, 0];
      const count = {};
      for (let v = 0; v < at.count; v++) {
        sum[0] += at.getX(v);
        sum[1] += at.getY(v);
        sum[2] += at.getZ(v);
        for (let c = 0; c < 4; c++) count[skin.getComponent(v, c)] = (count[skin.getComponent(v, c)] ?? 0) + weight.getComponent(v, c);
      }
      item.middle = { at: sum.map((x) => x / at.count), bone: +Object.keys(count).sort((a, b) => count[b] - count[a])[0] };
    }
    return spot.fromArray(item.middle.at).applyMatrix4(bones[item.middle.bone].matrixWorld);
  }
  function locate(id) {
    const item = meshes.find((m) => m.id === id);
    const [w, h] = size;
    if (!item || !lastSolve || !w) return null;
    middleOf(item);
    const lens = camera.position.z; // (the camera looks down its axis from the picture's middle)
    const near = lens / (lens - spot.z);
    const [x, y] = bend([w / 2 + (spot.x - w / 2) * near, h / 2 - (spot.y - h / 2) * near], w, h, LENS.lambda.value, false);
    return [x / w, y / h];
  }

  // Turn the view: yaw about the body's vertical axis, pitch about the horizontal one (radians)
  function setView(yaw, pitch) {
    view.yaw = yaw;
    view.pitch = pitch;
  }

  // (what the rig made of the eyes on the last frame, for Copy frame)
  const eyes = () => lastSolve?.eyes && Object.fromEntries(Object.entries(lastSolve.eyes).map(([eye, v]) => [eye, Object.fromEntries(Object.entries(v).map(([k, n]) => [k, Math.round(n * 100) / 100]))]));
  // (whether the last frame's pose was the carried one: see guard.js)
  const held = () => !!lastSolve?.held;
  return { ready, render, pick, locate, setView, setZoom, eyes, held, get failure() { return failure; }, get count() { return meshes.length; } };
}
