// How shortened or lengthened a muscle is, from −1 (stretched) to +1 (contracted), judged from the joint
// angles the rig solved. It is posture, not effort: a muscle holding still against a load reads as neutral.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
// 0 at `rest`, +1 at `full` (radians)
const toward = (angle, rest, full) => (angle === undefined ? 0 : clamp((angle - rest) / (full - rest), -1, 1));

// [pattern on the muscle's name, (angles for this side, blendshapes) → state]
const RULES = [
  // Elbow
  [/biceps brachii|^brachialis|brachioradialis/, (a) => toward(a.elbow, 0.5, 2.3)],
  [/triceps brachii|anconeus/, (a) => -toward(a.elbow, 0.5, 2.3)],
  // Shoulder: raising the arm
  [/deltoid|supraspinatus/, (a) => toward(a.shoulder, 0.3, 1.9)],
  [/latissimus dorsi|teres major/, (a) => -toward(a.shoulder, 0.5, 2.4)],
  [/pectoralis major/, (a) => -toward(a.shoulder, 0.9, 2.6) * 0.8],
  [/serratus anterior|trapezius/, (a) => toward(a.shoulder, 1.2, 2.8) * 0.8],
  // Knee
  [/rectus femoris|vastus/, (a) => -toward(a.knee, 0.4, 2.2)],
  [/biceps femoris|semitendinosus|semimembranosus|popliteus/, (a) => toward(a.knee, 0.4, 2.2) - toward(a.hip, 0.3, 1.6) * 0.7],
  [/gastrocnemius/, (a) => Math.max(toward(a.knee, 0.4, 2.2) * 0.5, toward(a.ankle, 1.75, 2.6))],
  // Hip
  [/iliacus|psoas|sartorius|tensor fasciae latae|pectineus/, (a) => toward(a.hip, 0.2, 1.5)],
  [/gluteus maximus/, (a) => -toward(a.hip, 0.2, 1.5)],
  // Ankle: a right angle standing, wider as the foot points
  [/soleus|plantaris|tibialis posterior|fibularis (longus|brevis)|flexor (digitorum|hallucis) longus/, (a) => toward(a.ankle, 1.75, 2.6)],
  [/tibialis anterior|extensor (digitorum|hallucis) longus|fibularis tertius/, (a) => -toward(a.ankle, 1.75, 2.6)],
  // Grip: the fingers curling
  [/flexor digitorum (superficialis|profundus)|flexor pollicis|lumbrical|palmar inteross|opponens|adductor pollicis/, (a) => toward(a.grip, 0.4, 2.4)],
  [/extensor (digitorum$|indicis|digiti minimi|pollicis)/, (a) => -toward(a.grip, 0.4, 2.4)],
  // Trunk: bending forward shortens the front and stretches the back
  [/rectus abdominis|pyramidalis/, (a, b, r) => toward(r.flex, 0.05, 0.7)],
  [/iliocostalis|longissimus thoracis|spinalis thoracis|multifidus|quadratus lumborum/, (a, b, r) => -toward(r.flex, 0.05, 0.7)],
  // Jaw
  [/masseter|temporalis|medial pterygoid/, (a, b, r) => -clamp((r.jaw ?? 0) / 0.5, 0, 1)],
  // the lateral pterygoid of one side pulls the jaw toward the other
  [/lateral pterygoid/, (a, b, r, s) => Math.max(clamp((r.jaw ?? 0) / 0.5, 0, 1), (s === 'Left' ? -1 : 1) * (r.jawSide ?? 0), Math.max(b.jawForward ?? 0, r.jawForward ?? 0))],
  [/digastric|mylohyoid|geniohyoid/, (a, b, r) => clamp((r.jaw ?? 0) / 0.5, 0, 1)],
  // Face, from the face model's blendshape scores
  [/zygomaticus|risorius|levator anguli oris/, (a, b, r, s) => (b[`mouthSmile${s}`] ?? 0) * 1.2],
  [/depressor anguli oris/, (a, b, r, s) => (b[`mouthFrown${s}`] ?? 0) * 1.5 - (b[`mouthSmile${s}`] ?? 0) * 0.6],
  // the lids' own measurement (see the rig) when there is one: the face model's blink and squint scores
  // rise for both eyes when only one is closed
  // …and the ring round the socket only joins in when the eye is squeezed shut; a blink is the lids' part alone
  [/orbital part.*orbicularis oculi/, (a, b, r, s) => r[`squeeze${s}`] ?? (b[`eyeSquint${s}`] ?? 0)],
  [/orbicularis oculi/, (a, b, r, s) => r[`eye${s}`] ?? Math.max(b[`eyeBlink${s}`] ?? 0, b[`eyeSquint${s}`] ?? 0)],
  [/orbicularis oris/, (a, b) => Math.max(b.mouthPucker ?? 0, b.mouthFunnel ?? 0) - (b.jawOpen ?? 0) * 0.6],
  [/frontal|occipitofrontalis/, (a, b, r, s) => Math.max(b.browInnerUp ?? 0, b[`browOuterUp${s}`] ?? 0)],
  [/corrugator|procerus|depressor supercilii/, (a, b, r, s) => (b[`browDown${s}`] ?? 0) * 1.3],
  [/levator labii|nasalis/, (a, b, r, s) => Math.max(b[`noseSneer${s}`] ?? 0, b[`mouthUpperUp${s}`] ?? 0)],
  [/depressor labii inferioris|mentalis/, (a, b, r, s) => Math.max(b[`mouthLowerDown${s}`] ?? 0, b.mouthShrugLower ?? 0)],
  [/buccinator/, (a, b, r, s) => Math.max(b[`mouthDimple${s}`] ?? 0, b[`mouthPress${s}`] ?? 0) - (b.cheekPuff ?? 0)],
  [/platysma/, (a, b, r, s) => Math.max(b[`mouthStretch${s}`] ?? 0, b[`mouthFrown${s}`] ?? 0, (b.jawOpen ?? 0) * 0.5)],
];

const cache = new Map();

// base: the muscle's name without its side; side: 'left' | 'right' | null
export function muscleState(base, side, rig, blend) {
  if (!cache.has(base)) cache.set(base, RULES.find(([pattern]) => pattern.test(base))?.[1] ?? null);
  const rule = cache.get(base);
  if (!rule || !rig) return 0;
  const angles = side ? { elbow: rig.angles[`${side} elbow`], shoulder: rig.angles[`${side} shoulder`], knee: rig.angles[`${side} knee`], hip: rig.angles[`${side} hip`], ankle: rig.angles[`${side} ankle`], grip: rig.angles[`${side} grip`] } : {};
  const s = rule(angles, blend ?? {}, rig.angles, side === 'left' ? 'Left' : 'Right');
  return clamp(s || 0, -1, 1);
}
