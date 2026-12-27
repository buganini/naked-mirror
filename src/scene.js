// Draws the anatomy model over the picture with three.js. Every part is a skinned mesh sharing one
// skeleton whose "bones" are the rig's segments; the rig hands over one matrix per segment each frame.

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js';
import { loadAnatomy } from './model.js';
import { createRig } from './rig.js';
import { muscleState } from './muscles.js';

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

// Muscles and soft parts that lie under the skin of the face and move with it
const EXPRESSION = /orbicularis|zygomaticus|levator labii|levator anguli|depressor|risorius|mentalis|buccinator|frontalis|corrugator|procerus|nasalis/;

// A face is not the atlas's face: carried into the skull, the landmarks round your eye do not land on the
// atlas's eye. So each feature's landmarks are laid over the atlas muscle that makes that feature — same
// middle, same spread — before their displacements are handed to the muscles. `boxes` maps a feature to
// { centre, size } of its muscle in the atlas (mm; x across, y depth, z up).
function registerField(field, boxes) {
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
// nearer ones counting for more, and nothing where no landmark is near.
function spreadField(field, positions, out) {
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
    out[i * 3] = mx / total;
    out[i * 3 + 1] = my / total;
    out[i * 3 + 2] = mz / total;
  }
}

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
  let size = [0, 0];
  const view = { yaw: 0, pitch: 0 };
  const turn = new THREE.Matrix4();
  const step = new THREE.Matrix4();
  const centre = new THREE.Vector3();

  const ready = loadAnatomy().then(({ meta, parts }) => {
    rig = createRig(meta);
    parents = meta.segments.map((seg) => meta.segments.findIndex((other) => other.name === seg.parent));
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
      const lid = boxOf(`palpebral part of ${side} orbicularis oculi`);
      const ring = boxOf(`orbital part of ${side} orbicularis oculi`);
      // the lids' edges outline the opening in the middle of the palpebral part
      if (lid) faceBoxes.eye[side] = { centre: [lid.centre[0], lid.lo[1], lid.centre[2]], size: [lid.size[0] * 0.7, null, lid.size[2] * 0.4] };
      // the brow runs along the upper edge of the ring round the eye
      if (ring) faceBoxes.brow[side] = { centre: [ring.centre[0], ring.lo[1], ring.hi[2] - ring.size[2] * 0.12], size: [ring.size[0] * 0.85, null, null] };
    }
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
      turn.makeTranslation(centre.x, centre.y, centre.z)
        .multiply(step.makeRotationX(view.pitch))
        .multiply(step.makeRotationY(view.yaw))
        .multiply(step.makeTranslation(-centre.x, -centre.y, -centre.z));
      bones.forEach((bone, i) => {
        const m = resolve(i);
        if (m) bone.matrixWorld.fromArray(m).premultiply(turn);
      });
    }
    placedField = solved?.faceField ? registerField(solved.faceField, faceBoxes) : null;
    for (const item of meshes) {
      // (`hidden`: segments the rig has nothing to hang on this frame, as when only a hand is in view)
      const shown = solved?.centre && opts[LAYER[item.kind]] && opts.regions[item.part.region] && !(solved.hidden && item.hangsOn.some((name) => solved.hidden.has(name)));
      item.mesh.visible = !!shown;
      if (!shown) continue;
      const m = item.material;
      if (item.kind === 'muscle') {
        const s = muscleState(item.base, item.side, solved, input.blend);
        m.userData.state.value = s;
        const move = item.mesh.geometry.getAttribute('aMove');
        if (move && !frozen) {
          const field = placedField;
          // the ring round the eye still tightens toward its middle as it works; the others are left to the landmarks
          m.userData.pull.value = field && !/orbicularis oculi/.test(item.part.name) ? 0 : 1;
          if (field) spreadField(field, item.part.positions, move.array);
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
    for (const item of meshes) item.mesh.material = item.pickMaterial;
    renderer.setRenderTarget(pickTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(pickTarget, 0, 0, 1, 1, pickPixel);
    renderer.setRenderTarget(null);
    for (const item of meshes) item.mesh.material = item.material;
    camera.clearViewOffset();
    const hit = meshes[((pickPixel[0] << 16) | (pickPixel[1] << 8) | pickPixel[2]) - 1];
    return hit && pickPixel[3] > 0 ? { id: hit.id, label: hit.label, name: hit.name, kind: hit.kind } : null;
  }

  // Turn the view: yaw about the body's vertical axis, pitch about the horizontal one (radians)
  function setView(yaw, pitch) {
    view.yaw = yaw;
    view.pitch = pitch;
  }

  return { ready, render, pick, setView, get failure() { return failure; }, get count() { return meshes.length; } };
}
