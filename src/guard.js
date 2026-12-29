// A check on the pose model, by the face model. Now and then the pose model gets a frame badly wrong
// (a hand in front of the face is enough): the body lying on its side, the shoulders up beside the head.
// The face model is far steadier, and where the head is says a good deal about where the body can be. So
// each frame the two are compared, and when they clearly disagree the pose of the last frame that passed
// is used instead, carried along with the face: moved as far as the face has moved and resized as it has.
// Nothing is checked while no face is found.

const EYES_APART = 35; // degrees between the line of the eyes as the two models have it
const SHOULDERS_TURNED = 45; // degrees between the line of the shoulders and the line of the eyes
const NOSE_APART = 0.6; // how far the two models' noses may be apart, in face widths
const SHOULDERS_NEAR = 0.4; // how near the face's middle the shoulders' middle may be, in face heights…
const SHOULDERS_FAR = 3; // …and how far
const POSE = { nose: 0, eyeL: 2, eyeR: 5, shoulderL: 11, shoulderR: 12 };
const FACE = { tip: 1, top: 10, chin: 152, sideR: 234, sideL: 454, eyeR: 33, eyeL: 263 };

export function createPoseGuard() {
  let good = null; // { pose, world, centre, width }: the last pose that passed, and where the face was then

  // → { pose, world, held }: the landmarks to use, and whether they are the carried ones
  return function guard(pose, world, face, w, h) {
    if (!pose) return { pose, world, held: false };
    if (!face || !Object.values(FACE).every((i) => face[i])) return { pose, world, held: false };
    const at = (list, i) => [list[i].x * w, list[i].y * h];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
    const len = (a) => Math.hypot(a[0], a[1]);
    const between = (a, b) => (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (len(a) * len(b) || 1)))) * 180) / Math.PI;
    const seen = (i) => (pose[i]?.visibility ?? 0) > 0.5;
    const eyes = sub(at(face, FACE.eyeL), at(face, FACE.eyeR));
    const tall = len(sub(at(face, FACE.chin), at(face, FACE.top)));
    const width = len(sub(at(face, FACE.sideL), at(face, FACE.sideR)));
    const centre = [(at(face, FACE.top)[0] + at(face, FACE.chin)[0]) / 2, (at(face, FACE.top)[1] + at(face, FACE.chin)[1]) / 2];
    if (!(width > 1 && tall > 1)) return { pose, world, held: false };
    let wrong = false;
    if (seen(POSE.eyeL) && seen(POSE.eyeR) && between(sub(at(pose, POSE.eyeL), at(pose, POSE.eyeR)), eyes) > EYES_APART) wrong = true;
    if (seen(POSE.nose) && len(sub(at(pose, POSE.nose), at(face, FACE.tip))) > NOSE_APART * width) wrong = true;
    if (seen(POSE.shoulderL) && seen(POSE.shoulderR)) {
      const [left, right] = [at(pose, POSE.shoulderL), at(pose, POSE.shoulderR)];
      if (between(sub(left, right), eyes) > SHOULDERS_TURNED) wrong = true;
      const away = len(sub([(left[0] + right[0]) / 2, (left[1] + right[1]) / 2], centre)) / tall;
      if (away < SHOULDERS_NEAR || away > SHOULDERS_FAR) wrong = true;
    }
    if (!wrong) {
      good = { pose, world, centre, width };
      return { pose, world, held: false };
    }
    if (!good) return { pose, world, held: false }; // nothing better to offer
    const size = width / good.width;
    const carried = good.pose.map((p) => ({
      ...p,
      x: (centre[0] + (p.x * w - good.centre[0]) * size) / w,
      y: (centre[1] + (p.y * h - good.centre[1]) * size) / h,
      z: p.z * size,
    }));
    return { pose: carried, world: good.world, held: true };
  };
}
