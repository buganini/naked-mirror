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

export function createRenderer(glCanvas) {
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, alpha: true, antialias: true, premultipliedAlpha: false });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(-0.4, 0.5, 1);
  scene.add(key);
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, 0.1, 8000);
  camera.position.z = 4000;
  const pickTarget = new THREE.WebGLRenderTarget(1, 1);
  const pickPixel = new Uint8Array(4);

  let rig = null;
  let bones = [];
  let parents = [];
  let skeleton = null;
  let meshes = []; // { mesh, part, material, pickMaterial, base, side, id, label, name, kind, shade, mainSegment }
  let failure = null;
  let lastSolve = null;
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
      const pickMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color().setHex(i + 1) });
      if (soft) {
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
      for (let k = 0; k < part.vertices; k++) {
        tally[part.skinIndex[k * 4]] += part.skinWeight[k * 4];
        tally[part.skinIndex[k * 4 + 1]] += part.skinWeight[k * 4 + 1];
      }
      const { base, side } = splitName(part.name);
      return {
        mesh, part, material, pickMaterial, base, side,
        id: part.id, name: capital(base), label: side ? `${capital(base)} · ${side}` : capital(base),
        kind: part.kind, shade: shadeOf(base), mainSegment: meta.segments[tally.indexOf(Math.max(...tally))].name,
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

  // input: { pose, hands, handSides, blend }; opts as before. Returns the solved rig (or null).
  function render(w, h, input, opts, seconds) {
    if (!rig) return null;
    if (size[0] !== w || size[1] !== h) {
      size = [w, h];
      renderer.setSize(w, h, false);
      camera.right = w;
      camera.top = h;
      camera.updateProjectionMatrix();
    }
    const solved = input.pose ? rig.solve(input.pose, input.hands, input.handSides, input.blend, w, h, seconds) : null;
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
    for (const item of meshes) {
      const shown = solved?.centre && opts[LAYER[item.kind]] && opts.regions[item.part.region];
      item.mesh.visible = !!shown;
      if (!shown) continue;
      const m = item.material;
      if (item.kind === 'muscle') {
        const s = muscleState(item.base, item.side, solved, input.blend);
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
