# Development notes

How the rig decides things, what was measured along the way, and what was tried and dropped.
The README says what the page does; this says why it does it that way.

## Coordinates

| Space | Units and axes |
|---|---|
| Atlas (BodyParts3D) | millimetres; +X the subject's left, −Y forward, +Z up |
| Picture | pixels; x right, y down (as MediaPipe gives it, 0..1 of the frame) |
| Scene | pixels at the hips' depth; x right, y **up**, z toward the camera; the plane z = 0 is drawn pixel for pixel |
| Pose model's 3D reconstruction ("world") | metres about the middle of the hips; x right, y down, z away from the camera |

The rig hands the scene one 4×4 matrix per segment, atlas → scene.

## Skeleton topology

Built by `tools/build-models.mjs` (it prints the tree with every pivot at the end of a build).
The right side mirrors the left.

```
pelvis                       root, midway between the hip joints
├─ waist                     lumbosacral
│  └─ chest                  thoracolumbar
│     ├─ neck                cervicothoracic
│     │  └─ head             atlanto-occipital
│     │     └─ jaw           temporomandibular
│     └─ left shoulder girdle   sternoclavicular
│        └─ left upper arm      glenohumeral (shoulder)
│           └─ left forearm     elbow (the ulna: a hinge)
│              └─ left radius   radioulnar (pronation and supination)
│                 └─ left hand  wrist (radiocarpal and midcarpal)
│                    ├─ thumb 0 · 1 · 2     carpometacarpal, metacarpophalangeal, interphalangeal
│                    └─ index/middle/ring/little 0 · 1 · 2
│                                           metacarpophalangeal, proximal and distal interphalangeal
└─ left thigh                hip
   └─ left shank             knee
      └─ left foot           ankle (talocrural)
         └─ left toes        metatarsophalangeal
```

Each segment has `parent`, `joint`, `pivot` (the centre of the real joint) and `a`/`b` (the ends its
length is measured between). Pivots come from the shape of the bones, not from landmarks:

| Joint | Pivot |
|---|---|
| Shoulder, hip | centre of the humeral / femoral head |
| Elbow, knee | between the humeral / femoral condyles |
| Wrist | head of the capitate |
| Ankle | dome of the talus |
| Jaw | between the mandibular condyles |
| Head | atlanto-occipital joint |
| Spine | lumbosacral, thoracolumbar and cervicothoracic junctions |
| Fingers | head of the bone before |
| Pronation | the axis from the head of the radius to the head of the ulna |

Two more segments per side, `forearm twist 1` and `2`, are added when the model loads
(`src/model.js`). They carry flesh only; see *Forearm* below.

A segment the picture gives nothing for has no matrix and borrows its parent's, so it stays attached.

## Skinning

- Bones, cartilage and teeth are rigid on one segment (the hyoid and larynx on the neck).
- Every soft vertex is weighted to its two nearest bones, restricted to the part's neighbourhood,
  finger bones included so tendons bend with the fingers.
- A part's region (face, arms, torso, legs) comes from its name or its main segment. The name test once
  matched "head of …" and "…femoris", which put arm and thigh muscles in the face and gave them the
  face's shortening; it now needs whole words.

## Undoing the lens

A camera makes near things big and the atlas has no perspective in it, so landmarks are taken back to
real space before the skeleton is posed, and the scene is drawn through the same lens afterwards.

1. **Lens.** A pinhole on the picture's axis, `focal` pixels in front of the plane z = 0. The angle of
   view is fixed at 60° across (a typical webcam); the body's distance makes up for most of a wrong guess.
2. **Pixels per metre at the hips.** The reconstruction is moved in front of the camera to where it best
   falls on the picture (three unknowns, linear least squares, the body's joints deciding and the face
   only steadying). That gives `focal / tz`. The shoulders then give a better answer: the scale at which,
   put on their lines of sight at their depths, they are as far apart as the reconstruction has them.
3. **Each landmark** stays on the line of sight through its pixel; the reconstruction says only how far
   along that line it is.
4. **Body scale** = pixels per metre × the person's build against the atlas (reconstructed shoulder
   width over the atlas's, averaged slowly).
5. **Bones** go to their landmark. One that would be shorter than 0.8 or longer than 1.6 of its length
   slides along the line of sight instead of leaving it.

### Why not pose on the reconstruction directly

That was tried. On frames captured from a real camera (head and shoulders, close up), the
reconstruction seen back through the lens missed the picture's own landmarks by:

| Landmark | Front-on frame | Arm-raised frame |
|---|---|---|
| Left shoulder | 51 px | 35 px |
| Right shoulder | 63 px | 113 px |
| Right elbow | — | 109 px |
| Right ear | 187 px | 160 px |

in a 1280 px frame. Synthetic tests had shown 0 px, because a synthetic picture is consistent with its
own 3D by construction. So the reconstruction is used for depth only.

### Dropped

- **Estimating the angle of view** from the picture and the reconstruction (a per-frame pinhole fit,
  median kept). Exact on synthetic data; on the real camera it never accepted a frame.
- **A lens slider.** With every joint on its line of sight the angle changes depths by a few percent
  only, so it did little that could be seen.
- **An orthographic scene.** Near limbs then look stretched: a forearm reaching toward the camera was
  drawn up to twice as long with no more girth.

## When the pose model is wrong

Now and then the pose model gets a frame badly wrong; a hand in front of the face is enough. On a
captured frame it had the body lying on its side: the shoulders one above the other beside the head, the
hips off to the left with a visibility of 0.99. The face model on the same frame was fine. So `src/guard.js`
checks each pose against the face before the rig uses it:

| | The eleven good frames | The broken one | Thrown out past |
|---|---|---|---|
| Line of the eyes, pose model against face model | 0–15° | 61° | 35° |
| Line of the shoulders against the line of the eyes | 0–15° | 57° | 45° |
| Shoulders' middle from the face's middle, in face heights | 0.68–1.23 | 0.35 | under 0.4 or over 3 |
| The two models' noses apart, in face widths | 0.02–0.22 | 0.27 | 0.6 |

A pose thrown out is replaced by the last one that passed, moved as far as the face has moved since and
resized as the face has. The badge says `pose held` while that goes on, and Copy frame carries `held`.

- Nothing is checked while no face is found, and a wrong pose with no good one before it is still drawn.
- The carried pose only follows the face: an arm that moves while the pose is held stays where it was
  (a hand the hand model finds is still drawn where it is).
- Shoulder width is not checked, since turning side-on narrows it honestly.

## Trunk

- The pelvis sits on the hips, the chest on the shoulders; waist and neck are spans between blocks.
- Hips count only when they are really in the frame. Otherwise the pelvis is level, straight below
  where the shoulders end up at the hips' depth. (Taking the shoulders' place *before* bringing them to
  that depth slanted the trunk by about 4° on a close-up.)
- The chest does not roll with the shoulder line; a raised shoulder is the collarbone and shoulder blade
  swinging about the breastbone.

### The lean is a square root

The trunk's lean in depth comes from how much shorter than its length it looks, and `sqrt(true² − seen²)`
is wildly sensitive near upright: half a percent short is a 6° lean. In the demo the runner's body scale
breathes by 0.65% with each step, the learnt trunk length sat on the peaks of that, and so the trunk read
0–0.9% short on every stride: the chest rocked about 4° back and forth twice a second, and the breastbone,
which is the part of the rib cage furthest from the spine, bobbed up and down on it (3 px of jerk against
the spine; the spine itself moved smoothly, which is why it looked like the sternum alone was shaking).

- A shortfall under 1% is no lean at all, and it counts in full only from 5% (smoothstep between).
- The learnt trunk length climbs toward a longer reading a twentieth of the way per frame instead of
  jumping to it, so it no longer rides the peaks of a wobbling reading.

After: chest pitch swing in the demo 0.0°, sternum against the spine 0.01 px of jerk. Captured frames are
unchanged (in most the hips are out of the picture, where there is no lean anyway).

## Head and face

- **Where and which way:** from five landmarks fixed to the skull — forehead (10), bridge of the nose
  (168), base of the nose (2), the sides of the face in front of the ears (234, 454). Nothing on the jaw,
  so opening the mouth does not move the head.
- **How big:** one scale for the whole head, from its **width**: the distance between 234 and 454 over
  the atlas's ear-to-ear distance × 1.04 (the landmarks sit on skin, a little wider than the skull).
- **Through the lens:** that width was measured in a picture that already showed the sides of the head
  smaller than the face, so drawing it through the lens would shrink them twice. The head is resized
  about the bridge of the nose until its drawn width matches the picture's. Using nose-to-chin length
  here as well made the whole head grow when the mouth opened (+26% on a captured frame); width alone
  does not.
- **Limits:** tilt and turn are held within what a neck allows against the chest, and the skull stays on
  the end of the neck.
- **Jaw:** opening from the gap between the inner lips (13, 14), so it is zero with the mouth shut; side
  to side from the chin against the midline of the nose; forward from the chin's depth.
- **Expression:** about fifty lip, brow and lid landmarks move the muscles of expression, not the bones.
  Each feature's landmarks are first laid over the matching muscle in the atlas (orbicularis oris, the
  parts of orbicularis oculi), then their movement from a learnt neutral face is spread to nearby
  vertices.
- **Staying on the bone:** the landmarks move the flesh across the face and up and down it, and the face
  is not flat. A lip pulled to one side was carried straight across and ended up behind the front teeth,
  which then showed through (pulling a wry face). `src/face.js` keeps a grid of how far forward the bones
  and teeth of the face stand, seen from the front (2 mm cells, built once from the atlas, smoothed a
  little); a vertex comes forward by as much as the bone under its new place stands forward of the bone
  under its old one, up to 24 mm, and never goes back. On a captured wry face, of about 4,000 vertices
  moved more than 1 mm, 660 ended more than 1 mm behind the bone (worst 20 mm) before and none after.
  The grid is of the resting skull; the jaw's own swing is taken off the landmarks before this.
- **Eyes:** how far each is closed is measured on the lids (their gap over the eye's width, against the
  widest that eye has been). The face model's blink and squint scores rise for both eyes when one
  closes, so a wink is told from a squint by the difference between the two lids.
- **BodyParts3D has the two parts of orbicularis oculi under each other's names.** The mesh it calls the
  orbital part is the inner one, on the lids (4–19 mm from the eye's middle); the one it calls the
  palpebral part is the ring outside it (10–25 mm). The build exchanges the two names. Until it did, a
  blink lit the whole outer ring however the two were driven: on a captured blink the squeeze reading
  was 0 and the "palpebral" mesh, which is the ring, was the one following the lids.
- **Blink or squeeze:** orbicularis oculi comes as two parts in the atlas and they are driven apart. The
  palpebral part (in the lids) follows how far the lids are closed: a blink. The orbital part (the ring
  round the socket) only joins in when the eye is squeezed shut, which is read off what that ring does:
  how far the brow has come down and the cheek up toward the eye from where they rest (2.5 mm starts it,
  6.5 mm is all of it), and only as far as the lids are closed. The face model's squint score was a
  second opinion at first and was dropped: on the camera every blink took the ring with it. Copy frame
  now carries the expression scores (`blend`) and these readings (`eyes`). Checked on made-up frames only (a neutral face with the lids, brow and cheek landmarks moved):
  blink and wink leave the ring at 0, a squeeze takes it to 1, a lowered brow with open eyes leaves it at 0.
  The thresholds have not been tried on a camera.
- The model is bone and muscle with no fat or skin: its face is narrower than the real one and teeth
  show through thin lip muscle. That is not a fitting error.

## Arms and hands

- **Elbow:** a hinge; the ulna keeps the upper arm's side-to-side axis.
- **Pronation:** the radius rolls about the line from its head to the head of the ulna and carries the
  hand. The wrist is off that axis, so the ulna is aimed, the radius rolled, and the aim corrected,
  three times, until the end of the radius lands on the wrist.
- **Forearm twist:** fully pronated, the radius is about 165° round from the ulna. Flesh blended
  straight between the two collapses toward the axis. The roll is spread along the forearm over the two
  twist segments (a third and two thirds), and each soft vertex's share of ulna and radius goes to the
  two levels that bracket how far down the forearm it lies. On a captured frame the mid-forearm section
  went from 14.5 × 11.9 back to 18.0 × 15.3 (rest: 20.0 × 14.8).
  The roll is an angle, and wrapped round at half a turn — exactly where a fully pronated forearm sits
  (−2.9 and −3.0 rad on two captured frames). A little further and it read +3.0, and the flesh spread
  along the forearm flipped to twisting the other way round. The wrap is now at 0.9 rad of supination
  past the atlas's pose, where no forearm goes, so the angle runs on smoothly to about −4.
- **Wrist:** where the hand model has it. The pose model's wrist was 87 px away on one captured frame,
  and the hand had been moved onto it.
- **Hand depth:** a hand that looks bigger than the body's scale makes it is nearer by that much. This
  counts double against the pose model's own depth.
- **Fingers:** each bone starts where the last ended, keeps its length, and ends on the line of sight
  through its landmark, leaning toward the camera or away as the hand model's depth has it. Which way is
  only reconsidered when the landmarks clearly disagree with the last answer, or level fingers flicker.
- **A hand close to the camera** used to be blown up across the whole picture: its points' depths in
  front of the wrist were added in picture pixels (worth less the nearer the hand is), and a hand the arm
  could not carry near enough was drawn oversized, with fingers pointing at the camera reaching the lens,
  where the lens enlarges without limit. Now those depths are scaled by nearness, a hand more than 1.2 of
  hand size is slid nearer until it is hand-sized (the forearm following), and no finger bone ends within
  a fifth of the lens distance of the lens. On a made-up hand three times as large with fingers at the
  camera the farthest point drawn went from 5,830 px (58,993 px with no arm found) to about 1,010 px.
- **A hand over the face:** the camera sees it, so it is in front. A hand that overlaps the face in the
  picture and would be drawn inside the head slides toward the camera along its lines of sight until it
  clears the face (a dome from the ears out to the nose). The forearm swings about the elbow to
  keep ending at the wrist.
- **Which way a finger leans:** a bone that looks shorter than it is could lean toward the camera or
  away, and the two look alike in the picture. The skeleton tree settles it: each finger segment turns on
  a named joint (metacarpophalangeal, proximal and distal interphalangeal), a hinge that closes toward
  the palm and opens little the other way (back 45° / closed 90°, 0° / 100° and 10° / 90°). With the palm
  placed, the place that would bend a joint backward is out. Only when both places are within range does
  the hand model's depth choose. On a captured frame of a finger on the nose the hand model had the
  fingertip nearer the camera than the knuckle; the limits put it toward the face. (A rule that fingers
  over the face point at the face did the same for that frame and was dropped for this.) The thumb has
  limits of its own: it closes across the palm, toward the little finger, and its saddle joint at the
  wrist is measured from where the thumb rests in the atlas
  (back 40° / closed 57°, then 0° / 50° and 20° / 80°).
  The ranges are the AAOS's normal ranges of motion (*Joint Motion: Method of Measuring and Recording*,
  1965) as they are commonly quoted; the original table was not found to check against, and other
  reproductions differ by 10–25° here and there. The exception is the thumb's saddle joint, which the
  AAOS gives on separate axes (flexion 15°, extension 20°, abduction 70°) and which is measured here along
  one slanted axis, so that range is an estimate. The limits only decide between two places, by which is
  further outside its range, so a hand that goes a little past normal is still drawn.
  The tree itself (which segment hangs on which, and the joints' names) is written out in `tools/build-models.mjs`, and only the pivots are measured from BodyParts3D's bones. Fingers may come within 7 mm of the face, the palm 18 mm.
- **A hand with no arm:** drawn from the hand model alone. With no body in view everything else is
  hidden; with a body in view that side's forearm is left out. Its palm is sized by its length and its width separately, and its finger
  bones end on their landmarks' lines of sight like an arm's hand's do: on a captured frame (a finger on
  the nose) the index fingertip went from 100 px off its landmark to 0. Which hand it is comes from the hand
  model's handedness, read as it stands (its "Right" was the person's right hand on a captured frame).
  A part is left out when any segment it hangs on has nowhere to be, or its tendons would be drawn out
  to wherever that segment last was.

### An arm is only so long

Two frames with the arm held out to the side, close to the camera and the hips out of the picture, drew
the forearm at 2.2 and 3.2 times its length, and in the second the hand flew apart (fingertips 240-280 px
from their landmarks). Four things, in the order they mattered:

- **The body's scale was measured at the hips while the body was drawn at the shoulders.** `metre` is
  pixels to the metre in the hips' plane. With the hips out of frame the trunk is drawn at the shoulders'
  depth, and someone leaning in has their shoulders well in front of their hips, so the scale came out
  about a fifth small (0.98 where the shoulders, upper arm and forearm all read 1.17-1.19). Hands, head and
  arms then all looked too big for the body, and the passes that turn "looks too big" into "is nearer"
  pushed them at the camera. With the hips unseen the scale is now taken at the shoulders' depth.
- **The wrist's depth ignored the arm.** How big the hand looks still says how near the wrist is, but the
  wrist goes no nearer than 1.1 arm lengths from the shoulder, and when that leaves the forearm more than
  a tenth long the elbow comes forward along its own line of sight to where both bones are nearest their
  lengths. The last pass, which slides an oversized hand nearer, stops where the forearm would pass 1.25
  times its length and leaves the hand the size it is.
- **One size for the palm's length and width** (whichever looked bigger) drew the palm past its knuckles
  when the two disagreed. They are separate now, as on the free-hand path.
- **The hand model's depths near the edge of the picture** had a palm seen flat-on leaning steeply at the
  camera. The lean is kept only as far as leaves the hand within 1.4 times the size its longer side looks.

After: forearm 1.15 and 1.25 times its length, fingertips within 50 px on the second frame. The other
saved arm frames keep their fingertips as near or nearer; `arm`, pointing at the camera, now has its
forearm at the 0.8 floor.

### A joint that was together stays together

Everything is solved bone after bone, each starting where the last ended, so the solve itself leaves no
gaps. What can open one is moving a part afterwards. Only one thing does: `slideHand`, which slides a hand
along its lines of sight (clear of the face, or nearer when it came out oversized) and has the forearm
swing and stretch after it. The forearm gives 0.8 to 1.4 of what it was; asked for more, the hand used to
go anyway and leave the radius behind.

- `slideHand` now limits itself, for every caller: it goes as far as the forearm can follow (0.8-1.4 of
  what it was, and not past 1.25 of its own length unless it already was) and stops. A hand may therefore
  be left oversized, or not quite clear of the face.
- `rejoin()` checks it rather than trusting it: where each joint stands is noted before any after-move,
  and after the last one any joint further apart than it was (by 0.5 mm of the body) is closed by
  bringing the part beyond it, and all that hangs from it, back. Anything added later that moves parts
  after the solve is covered without knowing about it. `out.rejoined` lists what it had to close.

Checked with 120 runs: eight frames, the hand made 1 to 4 times as big and moved none, half and all the
way to the nose. Widest arm or hand joint 2.7 mm, the final pass needed in none. With `slideHand`'s own
limit switched off the final pass closed a joint in 31 of them and the widest left was 1.3 mm.

Not covered, because they are not after-moves: the jaw slides in its joint on purpose, the neck and waist
are bridges that stretch between their ends (always joined, but with no limit on their length), and a
hand with no arm has no forearm drawn to be joined to.

### The forearm wound round

Turning the palm over is measured as an angle, which wraps; the wrap sat 52° past palm-forward, the
"wrong" way. A frame with the arm raised read 56° there (the upper arm's hinge is never quite right) and
was drawn turned 304° the other way, the muscles wrapped round the bones. The wrap is now in the middle
of the impossible quarter turn (90° past), and a reading outside the real range is held at its end
(half a radian past palm-forward or past palm-back). That frame: -5.31 rad before, 0.50 after; the
other arm frames unchanged.

### Arms and hands the models are guessing

Three more cases from frames of an arm held out to the side, each of which had the forearm's muscles
wrung round the bones:

- **An arm out of the picture** is not drawn, and an arm that is drawn is whole. The elbow counts as seen
  at 0.5, as it always did (a blanket 0.65 was tried and taken back: it was not the question).
  - Elbow seen: the arm is solved; past the elbow it is drawn only if the wrist is seen too.
  - Elbow not seen: none of the arm is drawn. `out.unseen` lists its segments, and the scene hides only
    the parts whose main segment is one of them, so the chest's muscles that run onto the arm stay
    (`hidden` takes every part that touches a segment, which would strip the chest).
  - One guess is told apart: an elbow under 0.8 whose wrist is placed inside the picture yet not seen
    there, with no hand found. That is the pose model filling in an arm (drawn, it was raised beside
    the head: elbow 0.57, wrist 0.44). A wrist off the edge, or an elbow seen well, is left alone.
  - A hand found with no elbow seen gets an arm rather than floating, or sitting beside an upper arm
    with nothing between: the elbow is put where an arm of this length reaching from the shoulder to
    that wrist has it (hanging down, a little out and back), if the wrist is within 1.15 arm lengths.
    The hand itself is still drawn by the free-hand path, which lands its fingertips on their
    landmarks (0 px on the finger-on-the-nose frame; through the arm path it was 15-17). The forearm
    is laid flat to the hand, with no turn of its own.
- **One hand reported twice (the ghost hand).** With a hand resting on the cheek the hand model returned
  the same hand as both "Left" and "Right" (landmarks all but coincident) and the pose model put both
  wrists on it, so a second hand and arm were drawn beside the real one. A hand whose landmarks lie
  within 0.3 of a palm of an earlier hand's is dropped; and when both pose wrists sit within 0.8 of a
  palm of each other on the only hand found there, the hand goes to the surer wrist (the nearer, when
  equally sure) and the other wrist, with its pose knuckles, counts as not seen. Risk taken knowingly:
  two hands clasped with only one of them found would lose an arm below the elbow.
- **A forearm through the head.** The pass that keeps a hand out of the face only looked at the hand, and
  only at a dome from brow to chin. `inside()` now has a second dome for the forehead and crown, and
  after the hand is clear the forearm is sampled along its length: elbow and wrist each come nearer the
  camera along their own lines of sight by what their part needs, the upper arm swinging to the elbow,
  within the same give (0.8-1.4) as a sliding hand. Only tested on frames made up from others (no
  captured frame of an arm across the brow yet); one made-up frame, with the elbow put at ear depth
  beside the face, came out worse (0 -> 49 mm inside), which is why this needs a real frame.
- **A hand the edge of the picture cuts off** (more than two of its landmarks outside). The hand model
  draws the part it cannot see, stretched: the palm came out nearly as long as the forearm and the wrist
  75 px from where the pose model had it. The forearm, ending at that wrist, was foreshortened to 0.72 of
  its length, so it was leant 44° toward the camera, bent 99° at the wrist and read as turned 208°. Where
  an arm carries such a hand it is drawn from the pose model's wrist and knuckles, fingers at rest. After:
  forearm 0.98 of its length, wrist bent 15°, turned 60°.
- **The person's hand against the atlas's.** How big a hand looks sets the wrist's depth, taking the hand
  as the atlas's size at the body's scale. It is not (and the hand model's wrist is not the atlas's wrist
  joint): hands in the body's plane read 1.2 to 1.5 times too big, which is 200-odd units nearer the
  camera for every wrist. `state.handBuild` now learns the ratio, slowly, from hands wholly in the picture
  at the depth the reconstruction gives the wrist (starting at 1.25, kept within 0.9-1.7), and both the
  wrist's depth and the oversized-hand slide measure against it.

Also: on a straight arm the elbow has no bend to say which way the upper arm faces, so the forearm took
the whole turn to the hand. The upper arm is now rolled about its own length by half of what the forearm
read when the elbow is under 20° (fading out by 50°), and the forearm solved again
(`angles['<side> upper arm roll']`).

Copy frame now carries `build`, the deploy's commit, so a pasted frame says which version drew it.

`__show(frame)` replays a captured frame through the lens that took it (its `fov`). It used the demo's
3° lens, under which none of the depth-from-size logic runs and a hand with no arm was not drawn at all,
so what it showed was not what the camera page shows.

## Checking against real frames

The camera cannot be opened where the code is written, so:

- **Copy frame** (next to Pause) copies the current frame's landmarks as JSON — pose, reconstruction,
  hands, handedness, face. With the camera on (MediaPipe) it also carries `image`, the frame as a JPEG
  480 px wide, and `mask`, the pose model's silhouette 160 px wide, both as data URLs and both taken
  with the analysis that follows the click (or, when paused, one more analysis of the frozen frame), so
  they can be a frame later than the landmarks when not paused. Added so that image fitting and other
  2D models can be tried offline. In the demo it is numbers only; with RTMW3D there is the picture but no
  silhouette.
- Such a frame can be drawn by the page itself: with the demo showing, `__show(frame)` in the console
  draws it in place of the demo, and `__show()` goes back. Showing a neutral frame for a couple of
  seconds first lets the face learn its resting shape; a second argument stands in for the blendshapes
  (`{ mouthLeft: 1 }` keeps the resting shape from being relearnt). The demo's long lens is used.
- Such a frame can be replayed through `createRig(meta).solve(...)` in Node, the solved joints projected
  back through the lens, and the distance to their landmarks measured. Every figure in this file came
  from that.

Errors on the captured frames after the changes above (pixels in a 1280 × 720 frame):

| | Before | After |
|---|---|---|
| Shoulders | 10–113 | 0 |
| Elbow | 108 | about 10 |
| Wrist | 60–87 | about 1 |
| Knuckles | 60–100 | 12–28 |
| Middle fingertip | 91–157 | 20–24 |
| Chin (front-on) | 32 | 13 |

### Test data kept locally

Captured frames live in `.cache/frames/` (git-ignored, never committed): `<name>.json` is a Copy frame
without its pictures, `<name>.jpg` and `<name>.mask.jpg` are the picture and silhouette of the frames that
carried them (`s1`–`s4`), and `tools/` holds the scripts used above, each taking the repo path first.

## Known limits

- The upper arm is often held at its shortest allowed length (0.8): the elbow's depth is still poor.
- With the head tipped or the neck at its limit the bridge of the nose can sit 13–27 px off its landmark.
- Depth is only as good as the pose model's reconstruction; a wrong depth keeps a joint in place in the
  picture but shows from the side.
- The angle of view is assumed, not measured.
- Which hand is which, for a hand with no arm, rests on the hand model's label.

## MediaPipe: one holistic model

The body, hands and face used to come from three models run one after another on the same frame (pose
heavy, hand, face; `@mediapipe/tasks-vision` 0.10.14), each finding its own person. They now come from the
holistic model of 1.5.0 (`holistic_landmarker.task`, 14 MB): it finds the body, then looks for each hand
and the face where the body has them. `src/main.js` turns its answer into what the rig already took, so
the rig is unchanged.

- **Which hand:** its left hand is the one at the body's left wrist, so it is handed to the rig as `Left`.
- **Hand and face points** carry a visibility of 0 (only the body's points have one), so the landmark dots
  no longer go by it for them.
- **No part can be left out:** unticking a region drops its answer, not its work.
- **One person only.**
- With RTMW3D the face still comes from the face model alone.

Tried on four still pictures fed in as the camera (headless Chrome, software rendering, so no speeds):

| Picture | Three models | Holistic |
|---|---|---|
| Standing, whole body, far off | body, one hand, no face | body, both hands, face |
| Head and shoulders, arms crossed | not run | body, both hands, face |
| Warrior pose, face in profile | not run | body, both hands, no face |
| Hands held over the face | body (poor), both hands, no face | body (poor), one hand, no face |

So small hands and a small face are found more often, and a hand the body's wrist does not lead to is
lost. Not tried: a real camera, a hand with no body in view, more than one person, and how fast it runs.

What this changes elsewhere:

- `src/guard.js` checked the pose against a face found on its own. The face now comes from where the pose
  has the head, so it is a weaker second opinion than the figures under *When the pose model is wrong* show.
- The pose model inside the bundle is not named; the whole bundle is smaller than the heavy pose model was.

### The three models kept as a choice (the user: add back the option that did not use holistic)

"MediaPipe pose + hands + face, separately" in the tracker list runs what the page ran before: BlazePose
(`pose_landmarker_heavy`, or `_full` on a phone), `hand_landmarker` with two hands, and `face_landmarker`,
now on tasks-vision 1.5.0 like the rest. Holistic stays the default. Each model loads when a region first
needs it, and the hand model's own "Left"/"Right" goes to the rig as it did.

Checked with two stored frames fed in as the camera: all three load, and the body, a spread hand, a fist
and the face are drawn. On the close-up with an arm across the picture the pose model alone made the body
too small under the head. Speed was not measured: in the test pane the default holistic model showed 1
to 2 frames a second as well, so the pane says nothing about either. A real camera was not tried.

The user, after trying both: the separate models are the best. "(Best)" moved from holistic to this
choice in the list and the README, and then: make it the default. It is first in the list and what the
page starts with (42 MB to fetch, 21 on a phone, against holistic's 14); a tracker that fails to load
falls back to it. A choice someone made before is still remembered.

## An arm the hand model vouches for (January 2027)

Six frames copied from a real camera with MediaPipe's separate models (kept as `.cache/frames/u1` to
`u6`, not in git). Five drew the arm wrong and one the body:

| Frame | In the picture | Drawn |
|---|---|---|
| u1 | forearm across the brow | upper arm and hand, no forearm between them |
| u2 | seated, elbows just below the edge, no hand in view | no arms at all |
| u3 | fist held up in front of the head | arm to a made-up elbow, fist drawn open |
| u4 | hand by the ear, elbow just below the edge | a hand alone |
| u5 | hand raised beside the face | forearm coming in from the side, wrist bent a right angle |
| u6 | face close to the camera | head askew, a small trunk at the mouth |

In u1, u3, u4 and u5 the pose model had the arm in the right place. What it gave low was `visibility`:
elbows at 0.40, 0.34 and 0.46 and a wrist at 0.41. Visibility is MediaPipe's chance that a point is in the
picture and not covered, not how sure it is of the place, and these were covered by the head or the hand
or just off the edge. The rig took anything at 0.5 or under as not seen, and with the elbow gone it made
one up, hanging from the shoulder, which is what bent the wrist in u5. Setting those landmarks to 0.9 by
hand drew all four arms where the picture has them.

The change: a hand the hand model finds within 0.15 of the diagonal of a pose wrist with visibility over
0.25 vouches for that arm, and its wrist and elbow are then taken at over 0.25 (`VOUCHED` in `src/rig.js`)
instead of 0.5. An arm with no hand found keeps 0.5, so the rule that a guessed arm is not drawn stands.

Checked by drawing the frames again: u1 has its forearm across the brow, u3, u4 and u5 have the elbow
where the picture has it. Of the 30-odd frames kept from before, only `freehand` meets the new rule (elbow
0.34); it now draws the arm to the pose model's elbow, and has no picture to judge it by. Every other
stored frame is untouched by the rule. Not tried on a live camera, where a visibility wavering about 0.25
would make the arm come and go.

Left as they were: u2 and u6 (the user's call), and the fist of u3, which is still drawn open.

tasks-vision 1.5.0 also gives each pose landmark a `presence`, the chance it is in the picture at all,
which the page drops. On u1 the covered wrist had visibility 0.40 and presence 0.997.

Running the pose model again on the twelve frames that have a picture (u1 to u6 and s1 to s6, at the
480 × 270 they were copied at, so the numbers are not those of the day): five points that are in the
picture but covered had visibility 0.13 to 0.46 and presence 0.69 to 1.00; some 25 points off the edge had
presence 0.00 to 0.44. So presence tells covered from out of the picture, which visibility does not. It
does nothing for u4 and u5, whose elbows really are off the edge (0.24 and 0.14). Whether it is low for an
arm the model makes up inside the picture is not known: none of the frames kept for that has a picture.
u6 run as a single picture comes out right (nose 1.00), so that one was the tracking holding on to a wrong
place from frame to frame, not the model misreading the picture.

Copy frame now writes `presence`, 33 numbers, next to `pose`, for the two MediaPipe trackers (holistic
gives it too). Nothing in the page uses it yet.

### The arm that came and went

Three more frames (`u7` a fist over the head, `u8` a hand reached at the camera, `u9` a fist by the brow
with the forearm coming at the camera). Drawn again one at a time, u7 and u8 put the arm where the picture
has it; what the user saw was an arm that flickered. Feeding the stored pictures to the page as a camera
(a canvas stream in place of `getUserMedia`) and copying a frame every 0.7 s showed why:

- Visibility climbs slowly after the arm moves. On u8 the wrist went 0.21, 0.41, 0.60, 0.69, 0.81 ... 0.94
  over ten copies while its place did not change and its presence was 0.98 from the first. Under 0.25 the
  hand did not vouch for the arm, and under 0.5 the arm needed it to.
- The hand model drops a hand, a fist most of all (none found in 14 copies of u7 at this size), and once
  called the right hand "Left". A hand with no pose wrist to match is placed by that label, so for that
  frame the arm was drawn from the other shoulder.

So a hand now vouches for an arm by the wrist's presence (over 0.5) where the model gives one, and the
elbow and wrist of a vouched arm are taken by presence too; visibility over 0.25 stays as the test for
frames copied without presences. The hand's word holds for half a second after the hand was last found,
while the pose wrist stays within 0.15 of the diagonal of where the hand was. `__show` gives a copied
frame's presences back to its landmarks.

Checked live on the stored pictures: u8 has its arm 1.5 s after the pose changes, u1 keeps its forearm.
Not fixed: u7 when the fist is never found (no hand, so the 0.5 and guessed-arm rules apply and no arm is
drawn), and u9, where the pose model itself puts the elbow (visibility 0.35, presence 0.60) halfway along
a forearm that comes straight at the camera; the real elbow is off the bottom corner. Before this change
u9 drew a thin arm to a made-up elbow, after it an arm bent at the model's elbow: wrong either way.

### The hand behind the head

`u10`: chin in hand, the palm cupping the cheek, the elbow on a table below the picture (elbow presence
0.07, wrist presence 0.95, hand found). The hand was drawn at the nape of the neck, with no arm.

With no elbow the hand is placed on its own, and its depth came only from how big it looked: palm (wrist
to middle knuckle) 109 px over the atlas's 77.8 mm is 1.40 px/mm, against a body at 1.76 px/mm by its
shoulders, so the hand was taken as a fifth further away than the shoulders — 16 cm behind them. The palm
was not small, it was tilted: leaning back against the face, about 46° out of the plane of the picture.
A flat measure can only err that way (a tilted hand looks shorter, never longer), so the size gives the
furthest a hand can be, not where it is.

Three changes, all on the lone hand except the last:

- **No further off than the pose model's wrist.** The pose model had this wrist level with its ears, which
  is right. Where the lone hand was matched to a pose wrist that is in the picture, the hand's depth is the
  nearer of the two.
- **By the head, measured from the head that is drawn.** The head stands on the neck and is not drawn where
  the pose model has it: here 13 cm behind the pose model's ears (the head leaning into the hand is not
  carried over). Level with the pose model's ears, the wrist went in front of the nose. So within half a
  face of the head in the picture (fading out to a face and a half), the wrist keeps its depth against
  the pose model's ears and that is applied to the drawn ears.
- **The tilt is taken out of the size** (lone hands and hands on an arm alike). The hand model also gives
  its points in metres about the hand's middle; each measure's flat length over its full length is its
  tilt. Its picture points' own z barely show it (14° here). Over ten stored pictures the palm's ratio ran
  0.65 to 1.0. Only the ratio is used: the hand those points describe is not one size (palm 86 to 117 mm
  for one person), so they say nothing about distance by themselves. Palm and width are averaged by how
  flat each lies, floor one third. Copy frame writes the points as `handsWorld`, and a replay uses them;
  frames without them (all the stored ones, and the RTMW3D, NLF and 2D trackers) size a hand as before.

Checked through the live pipeline with a stored picture as the camera: u10 has its hand at the face with
a forearm running down out of the picture; u1, u3 and u8 keep their arms where the picture has them. Not
right yet: from the side the hand stands in front of the mouth and nose, some 8 cm forward of the cheek it
rests on — the dome that keeps hands out of the face pushes it there. The elbow is still the made-up one
(down, a little out and back); the real one is forward, on the table.

## Experiment: MoveNet's 2D against MediaPipe's

Run offline on four captured frames with pictures (480 px wide, so one picture pixel is 2.7 px of the
1280-wide frame), single-pose Lightning (192) and Thunder (256), float16, with a second pass cropped round
the first pass's keypoints. Difference from MediaPipe's landmark, in px of the 1280-wide frame:

| | Lightning | Thunder |
|---|---|---|
| nose, eyes, ears (20) | median 22, worst 76 | median 20, worst 75 |
| shoulders (8) | median 46, worst 107 | median 38, worst 92 |
| elbows and wrists (6) | median 56, worst 205 | median 65, worst 75 |

By eye on the pictures: on eyes and nose the two agree; on the ears MoveNet sits on the ear where MediaPipe
sits further out. On a wrist seen side-on the three agree to a few px. On a hand held up to the lens
MediaPipe's wrist is a palm's length into the hand and its elbow halfway down the forearm, while MoveNet's
wrist is on the wrist crease — but there MoveNet's own scores are 0.1–0.55 and Lightning put the elbow on
the shoulder. Neither is ground truth, and four frames of one person at a desk settle nothing about
accuracy; what they do show is that MoveNet is no better where the rig has trouble (a hand near the lens,
an arm mostly out of the picture), gives no depth, no hands and no face, and would be a second model to
download. Not adopted.

### RTMW3D-L's 2D on the same four frames

The model already in `.cache/rtmw/`, run in the page on the four pictures (three passes each, so its box
settles): face median 26 px from MediaPipe, shoulders 35 (worst 101), elbows and wrists 46 (worst 202).

The frame that matters is `s2`, an open hand held up close to the lens. MediaPipe found **no hand** there
and put the pose's wrist in the middle of the palm and its elbow halfway down the forearm. RTMW3D-L put
the wrist on the wrist crease (score 0.79) and the elbow at the sleeve (0.68), within a few px of where
MoveNet Thunder put them, and found all 21 points of the hand (lowest score 0.55). Two unrelated models
agreeing against MediaPipe, and the picture agreeing with them, makes this a MediaPipe error of about
190 px in both joints, not a difference of convention. On the other three frames the three models agree
on the arm to within what "the wrist" means (20–55 px).

So a 2D model is not a better tracker for this app, but it is a usable second opinion on the elbow and
wrist when MediaPipe has lost the hand. Not built.

### RTMO-s on five frames

RTMO-s (MMPose, Apache-2.0; one stage, so no person detector; 17 COCO points; `end2end.onnx`, 40 MB, from
OpenMMLab's `rtmo/onnx_sdk` package, unpacked in `.cache/rtmo/pkg/`). Input is the picture letterboxed
into 640×640 from the top-left corner on grey 114, BGR, 0–255, not normalised; outputs are `dets`
(1×N×5) and `keypoints` (1×N×17×3). Run in the page with ONNX Runtime Web on WebGPU, on `s1`–`s5`
(`s5` is a clawed hand reaching at the lens and hiding the face; MediaPipe found the hand, not the face).

- Against MediaPipe: face median 30 px, shoulders 49 (worst 89), elbows and wrists 50 (worst 162, on `s2`).
- On `s2` it sides with RTMW3D-L and MoveNet: wrist on the wrist crease (0.98), elbow at the sleeve (0.99).
- **Its scores mean something.** Points in the picture score 0.9–1.0; of the ten arm points MediaPipe has
  out of the picture or unseen, nine score ≤ 0.1 and one 0.42. MoveNet scores the same kind of point
  0.3–0.6 either way, and MediaPipe's own visibility was 0.87–0.91 on the two joints it had wrong on `s2`.
- It reports extra "people" on `s2` (0.40 and 0.30) made of nothing but two wrist points on the big hand;
  the real one scores 0.92, so the best box is the one to take.
- `s5` settles nothing: the wrist is hidden behind the palm and the four models put it in four places
  60–110 px apart.
- 100–270 ms a frame, but measured in a hidden pane on the first few runs, so no guide to real speed.

Of the three 2D models tried this is the one worth having as a second opinion: small, permissively
licensed, no detector, and it knows when a joint is not there. It is still only 17 points with no depth,
hands or face. **Not adopted**: the app stays on MediaPipe alone. The model file stays in `.cache/rtmo/` for
later comparisons.

## Experiment: depth guessed from 2D points

Could a 2D model's points, the bone lengths and a few rules stand in for a model's depth? Two trials
(`.cache/frames/tools/guess3d.mjs`, `guess3d_real.mjs`).

**On the demo figure, whose depth is known.** Every arm and leg bone over 12 s of the animation; the depth
step along a bone is √(length² − length seen²). The forearms point nearly straight at the camera there
(86–103 px of depth in a 103 px bone). Error in px of a 1280-wide frame:

| 2D points off by | bone length known | 5% off | 10% off |
|---|---|---|---|
| 0 px | 0 (p90 22) | 28 (51) | 45 (71) |
| 10 px | 14 (53) | 21 (67) | 38 (82) |
| 20 px | 19 (74) | 22 (83) | 29 (95) |

(median, 90th percentile in brackets). For scale: RTMW3D's own depth put the left wrist 160 px wrong on
the same figure. But this gives the size of the step only. "The far end of the bone is the nearer one"
was right for 62% of the bones: the arms and thighs yes, the shanks no. And it is the kind case: no
perspective to speak of, lengths exact.

**On the six real frames**, right arm, through a pinhole (each joint on its line of sight, each bone its
atlas length, shoulders taken as square to the camera and 0.303 m apart). Distance from the camera in
metres:

| Frame, 2D from | wrist by bone lengths | by the hand's size | tracker's own |
|---|---|---|---|
| `s1` MediaPipe | 0.39 or 0.52 | 0.65 | 0.46 |
| `s1` RTMO-s | 0.25 or 0.54 | 0.65 | 0.39 |
| `s2` MediaPipe | 0.53 or 0.89 | no hand | 0.54 |
| `s2` RTMO-s | 0.39 or 0.78 | no hand | 0.47 |
| `s4` MediaPipe | 0.23 or 0.62 | 0.45 | 0.32 |
| `s4` RTMO-s | 0.15 or 0.58 | 0.45 | 0.27 |
| `s5` MediaPipe | 0.35 or 0.71 | 0.38 | 0.54 |
| `s5` RTMO-s | 0.40 or 0.81 | 0.38 | 0.60 |
| `s6` RTMW3D | none: forearm 1.73× too long | 0.59 | 0.79 |

(taking the elbow's nearer answer; its farther one gives two more for the wrist.) There is no true depth
for these, so they can only be set against each other.

- **Each bone has two answers**, toward the camera and away, and the picture does not say which. An arm
  has four. The two for the wrist are 13–40 cm apart here.
- **The hand's size is the one cue that picks**, and only for the wrist: on `s5` it agrees with the nearer
  answer, on `s1` and `s4` it falls between the two (the elbow's other answer). Nothing picks for the elbow.
- **It all hangs on the body's scale.** On `s6` the shoulders are at the bottom edge and half hidden, read
  0.28 of the picture apart, which puts the body 1.2 m away, and then no forearm of that size can reach
  from that elbow to that wrist. The hand's size says 0.59 m.
- Without perspective the method fails exactly where depth matters: the forearm reaching at the lens looks
  1.5 (`s1`) and 2.15 (`s6`) times its length.
- Changing the 2D source (MediaPipe to RTMO-s) moves the answers by 5–15 cm.

**What it means here.** The rig already works this way for everything but the choice of direction: joints
stay on their lines of sight, bones keep their length, the hand's size sets the wrist's depth and the
arm's length limits it. What the tracker's depth adds is which of the two answers, the shoulders' turn,
and the scale with the shoulders hidden — the three things rules cannot give. So 2D plus rules is no
replacement for MediaPipe's depth; it could be a check on it (a depth that agrees with neither answer of
the bone lengths is wrong). Not built.

### Built as an experimental choice

Asked for after the above: **RTMW3D-L 2D + bone-length depth** in the welcome card's list (local build
only), `byRules` in `src/rtmw.js`. RTMW3D-L for the 2D because it is the one 2D source here with the
hands' points, which the rig needs and the rule for direction uses; RTMO-s has 17 points and no hands.

- **Scale:** the body is a board square to the camera. Pixels to the metre is the largest of the
  shoulders, the ears and the sides of the trunk against their atlas sizes (each only ever looks short),
  followed slowly; the body's distance is the focal length over that (60° lens, as the rig has it).
- **Arms, through the lens:** the shoulder is on the board; the elbow is where its line of sight meets a
  sphere of the upper arm's length about the shoulder, and the wrist likewise from the elbow. Two answers
  each, so four arms (or the line's nearest point when it does not reach).
- **Which arm:** the nearer answers by default, by a few centimetres' preference. The hand's size gives
  the wrist's distance: in full when the hand looks over 15% bigger than it would at the body, for a
  third when it does not but the palm's width and length agree to a fifth (a palm seen flat), otherwise
  not at all — a small-looking hand is as likely edge-on or a fist. The choice is kept until another is
  better by 5 cm.
- **Bone lengths are learnt:** each bone is as long as it has ever looked, between 0.75 and 1.05 of the
  atlas's. Fixed atlas lengths put the demo figure's elbows 90 px behind it and its wrists 210 px (truth
  −14 and −110): RTMW3D's shoulders and elbows on that figure are 0.8 of the atlas's upper arm apart, and
  a bone a fifth short of what is expected reads as leaning by 0.6 of its length.
- **Nearly flat is flat:** a lean under 0.3 of the bone's length is none, and counts in full from 0.6.
- **Legs** without the lens: knee forward of the hip, ankle back from the knee, by the same square root,
  lengths learnt the same way. **Head:** nose 10 cm and eyes 7 cm in front of the ears. **Fingers:** at
  the wrist's depth, curling 6 mm a joint at the camera; the rig takes only their direction from this.
- The copied frame carries `rtmwRules`: the body's distance, each hand's by its size, the answers offered
  and the one taken.

On the demo figure at eight moments (shoulders, elbows, wrists; px of depth): median 14, worst 31, against
51 and 172 for RTMW3D's own depth on the same pictures; legs 17 and 58. On `s1`, `s2`, `s4`, `s5`, `s6`
the answer is the same on every feed of a still, and `s1`, `s5`, `s6` replayed put the arm and hand on
the person's. No true depth for those. Known to be wrong by construction: the shoulders' turn (always
none), an elbow's direction (always forward, nothing in the picture says), and the scale when the
shoulders are hidden or turned and the ears are too. Not tried with the camera.

### Moved to a 2D model: MoveNet Thunder

The choice above borrowed a 3D model's x and y, which is not what was asked for: a 2D model with the
depth by rule, in the browser only, and on the published page. So the RTMW3D-L 2D choice is gone and
**MoveNet Thunder + bone-length depth** takes its place (`moveNet` in `src/rtmw.js`): TensorFlow.js
4.22.0 from jsDelivr, the model from tfhub.dev, WebGL, nothing through the local server. `byRules` is
unchanged and takes any model that gives the 17 COCO points; a tracker now says what crop it wants
(MoveNet 256×256, RTMW3D 288×384). MoveNet has no hands, so there are no fingers, and the hand's size
cannot pick the wrist's answer: the nearer one is always taken.

Shown the 288×384 crop set in a square, MoveNet scored the elbows of `s2` and `s4` 0.07–0.28 (the whole
landscape picture came to 192 pixels across); the square crop of its own was the fix for the size, not
for the elbows.

- Demo figure, eight moments: 24 ms a frame (M2, WebGL). Shoulders, elbows, wrists: median 14 px of
  depth, worst 108 (one wrist not found at one moment, one elbow 31 px forward at another); legs 16, 58.
- `s1`–`s6` (close to the camera, elbows at or below the picture's edge): the right elbow scores
  0.08–0.19 on `s2`, `s3`, `s4`, `s6` and 0.84, 0.31 on `s1`, `s5`. Below 0.35 of the best point it is
  not found, and then the arm is not solved: on `s2`, `s3`, `s4` the raised arm gets no depth. This is
  the 2D model not finding the joint, the same frames RTMW3D-L and RTMO-s found it on.
- Not looked at drawn over the pictures, and not tried with the camera.

With the camera MoveNet found nothing on many frames (the user's report). Its nobody-there threshold was
RTMW3D's 0.5 for the best point; MoveNet's best on these close frames is 0.56–0.86 and 0.05–0.21 on a
grey picture and on a strip of the room, so it is 0.3 now. Not re-tried with the camera.

### RTMO-s as a second 2D model

**RTMO-s + bone-length depth**, local build only: the file is OpenMMLab's own ONNX export, kept in
`.cache/rtmo/pkg/end2end.onnx`, with no address the published page could load it from. ONNX Runtime
Web, WebGPU, 44–61 ms a frame on the M2 (MoveNet 24).

- It is shown the whole picture on grey every frame, not a crop about the last frame's points. With the
  crop, what was not found stayed lost and the crop drew in on the rest: the right elbow of `s6` scores
  0.88 in the whole picture and 0.00 after fifteen frames of the crop (which had shrunk to 490 px about
  the face); `s5` 0.96 against 0.42.
- A grey picture gave a "person" whose points scored up to 0.88, with the box itself scoring low; a box
  under 0.3 is nobody. After that: grey and a strip of the room, nobody.
- `s1`–`s6`, right elbow's score: 0.64, 0.98, 0.06, 0.48, 0.94, 0.75 (MoveNet: 0.84, 0.18, 0.08, 0.18,
  0.31, 0.19). The arm is solved on five of the six; on `s3` neither model has the elbow.
- Not tried with the camera.

**Removed.** With the camera the user found the elbow turned the wrong way with RTMO-s and asked for the
choice to go. Likely the rule and not the model: with no hand to say how far the wrist is, the nearer
of the two answers is always taken for elbow and wrist both, so an arm whose elbow points back or
whose forearm goes away from the camera is drawn folded toward it; MoveNet has the same rule and less
often has the arm at all. Not looked into on a frame (none was copied). The code for RTMO-s is out of
`src/rtmw.js`; the model file stays in `.cache/rtmo/`. A tracker can still ask for the whole picture
each frame (`whole`, `fill`), which nothing uses now.

### Lost joints carried by optical flow

For the frames where a 2D model drops a joint it had a moment before. Lucas–Kanade in three pyramid
levels on the picture at 320 across (`src/flow.js`), chosen over a correlation-filter tracker such as
MOSSE: it follows a point rather than a box, and following it back again says whether it was lost.
Shoulders to ankles of the 2D models only. A joint the model scored last frame and not this one is
moved with the picture under it, for twelve frames at most, unless the patch is too plain to follow, does
not come back to within 0.7 px when followed back, moved over a twentieth of the picture's width, or is
farther from its parent joint than 1.4 of the bone. The copied frame lists them in `rtmw.carried`.

- Synthetic texture shifted whole: up to 11 px a frame at 320 across (44 px at 1280) followed to under
  0.05 px, 1–4 of 40 points refused; at 20 px, 29 of 40 refused and one wrong by 37 px got through,
  which the limit on the step now refuses. A plain wall: refused. 1.8 ms a point in Node.
- `s1` moved 7, 3 px a frame with the right elbow and wrist taken away from frame 5 (`tracker.blind`,
  there for this): both stayed within 1 px of where the model had them, for twelve frames, then let go.
  Same with MoveNet and with RTMO-s while it was there.
- What it cannot tell: a joint that goes behind something keeps the patch of whatever now covers it,
  and a patch of background beside a thin arm stays where it is while the arm leaves. Twelve frames is
  the bound on both. Not tried with the camera, and the frame times measured in this run were too
  unsteady to say what it costs (the grey copy is 1 ms).

## Experiment: RTMW3D

`experiments/pose_models.html` runs RTMW3D-l (MMPose; one model for body, feet, face and hands, 133 points with
depth about the pelvis) with ONNX Runtime Web next to MediaPipe's pose and hand models, over the camera,
and shows the time each takes, how much each wrist shakes, and how far the arm's wrist is from the hand's.
It is apart from the app and changes nothing in it.

- The model file is not in the repository: `rtmw3d-l-fp16.onnx` (115 MB) from the Hugging Face repository
  `RabbitDaisuke/rtmw3d-webgpu-onnx` goes in `.cache/rtmw/`, or `?model=<url>` names another. That is a
  third-party export of OpenMMLab's weights with the decoding built into the graph (output: `keypoints`
  1×133×3 in crop pixels and metres, `scores` 1×133).
- There is no person detector: the next frame's box comes from this frame's points.
- Known before measuring: the face has 68 points (no iris, no blendshapes), so the face would stay with
  MediaPipe; the training data includes sets limited to non-commercial use.

### RTMW3D as the app's tracker

`src/rtmw.js`, chosen with the welcome card's **with** list. Its 133 points are turned into what the rig
already takes, so the rig is unchanged:

- **Pose landmarks:** MediaPipe's 33, each from the matching RTMW point (eye corners and mouth corners
  from the 68-point face, knuckles and thumbs from the hands, heels and big toes from the feet).
- **Found or not:** a point counts when it scores at least 0.35 of the best body point and is inside the
  picture; nobody is there when the best scores under 0.5 (`?rtmwshare=`, `?rtmwmin=`). These are guesses
  made without a real picture to try: an empty frame scored up to 0.4.
- **Metres:** the model gives depth in metres but x and y in pixels. Pixels to a metre comes from bones of
  known length (from the atlas): how long each looks, corrected for how far it leans toward the camera;
  the middle answer, followed slowly. With that, x and y are put in metres about the hips, which is the
  layout of MediaPipe's reconstruction.
- **Depth's direction** is assumed to be MediaPipe's (larger is farther); `?zsign=-1` turns it over. Not
  yet checked on a real frame.
- **Hands:** a hand counts when 14 of its 21 points are found; depths are about its own wrist.
- **Timing:** inference is asynchronous, so the rig gets the newest finished answer, a frame or so late.
- No silhouette comes with it, so limb girth is not fitted.

### What came of it

MediaPipe stays the default; RTMW3D is kept as an experimental choice and is not being developed further.
On the published page (a build stamped with its commit) the RTMW3D choices are listed but disabled, marked
"local build only"; a checkout served locally can still pick them.

- **Speed:** much slower on the same machine. RTMW3D-L 16-bit alone, on an Apple M2, random input, six
  runs: 89–106 ms on WebGPU, 950–1030 ms on the CPU (one thread: the page is not cross-origin isolated,
  and GitHub Pages cannot send the headers that would make it so). The 8-bit file showed 1159 ms in the
  app with the session on WebGPU, which is the CPU's speed; most likely its integer operators are not
  ones the WebGPU backend has, so they fall back to the CPU (not checked against the file).
  Outside the browser the same file is far faster. Native ONNX Runtime 1.32 (Python), same machine, random
  input, model alone, median of 30 runs after 5 to warm up:

  | Backend | ms | fps |
  |---|---|---|
  | CPU, one thread | 427 | 2.3 |
  | CPU, default threads | 169 | 5.9 |
  | CoreML, NeuralNetwork format | 161 | 6.2 |
  | CoreML, MLProgram format, CPU and GPU | 27 | 37 |
  | CoreML, MLProgram format, all units | 24 | 42 |

  So a program on the same computer, fed frames over `localhost`, could run it in real time; the format
  has to be MLProgram. Cropping, sending the frame and decoding are not in these numbers. Not built.

### The 16-bit file loses depth on a GPU

`rtmw3d-l-fp32.onnx` (230 MB, same Hugging Face repository) against the 16-bit file, on `s1`–`s5`, the
whole picture as the crop. Reference: the 32-bit file on the CPU. Counted over the 516 points that score
above 0.3 there; x and y in px of a 1280-wide frame, depth in mm.

| File, backend | ms | x,y off by > 5 px | depth off by > 10 mm | > 50 mm | worst |
|---|---|---|---|---|---|
| 32-bit, native CPU (threads) | 141 | reference | | | |
| 32-bit, native CoreML | 29 | 0 | 0 | 0 | 0 px, 8 mm |
| 16-bit, native CPU (threads) | 169 | 0 | 1 | 1 | 2 px, 91 mm |
| 16-bit, native CoreML | 24 | 8 | 24 | 17 | 187 px, 272 mm |
| 32-bit, browser WebGPU | 92–99 | 0 | 0 | 0 | 0 px, 0 mm |
| 16-bit, browser WebGPU | 77–86 | 5 | 47 | 23 | 211 px, 785 mm |

(In the browser the reference is the 32-bit file on WASM, 900–980 ms.)

- The 32-bit file gives the same answer on every backend. The 16-bit file is nearly the same on the CPU
  and visibly different on a GPU: a few percent of the points get a depth 5–80 cm off, a handful move in
  the picture. Most points do not move at all (the answer is the best of a row of bins, so it either
  stays or jumps).
- The 32-bit file costs almost nothing in speed: 29 against 24 ms on CoreML, about 95 against 80 ms on
  WebGPU. It is twice the download.
- **The depth trial above was run with the 16-bit file on WebGPU**, so it was run again with both files:
  it is the model, not the file. The demo figure at eight moments of its animation, drawn on grey
  (1280×960), each fed six times, both on WebGPU; depth about the hips, in px, nearer is negative:

  | | truth | 16-bit | 32-bit |
  |---|---|---|---|
  | left wrist | −102 to −117 | +47 to +54 | +50 to +54 |
  | right wrist | −101 to −117 | −114 to −119 | −113 to −118 |
  | elbows | −14 | +37 to +47 | +36 to +47 |
  | shoulders (left, right) | 0, 0 | ±30 to 43, −20 to −30 | ±30 to 40, −20 to −30 |
  | nose | −55 | −91 to −105 | −93 to −101 |

  The right wrist is right and the left wrist is put behind the body by both, as before. The 32-bit file
  changes nothing here; in the picture both are 15–22 px off the true joints, scoring 0.87–0.90. Still a
  rendered figure and not a person.
- CoreML's older NeuralNetwork format is as fast as MLProgram with the 32-bit file (29 ms); it was the
  16-bit file that made it slow (161 ms).

### RTMW3D on the local server

What came of the two findings above. The list now has RTMW3D-L in 32-bit only (the 16- and 8-bit files and
the X size are gone), and `tools/serve.py` runs it when ONNX Runtime is installed for its Python, which
`make run` arranges.

- `GET /infer` says which models the server has; the page asks once, and uses the server when the file
  is there, the browser otherwise (`?ep=webgpu` or `?ep=wasm` forces the browser).
- `POST /infer?model=…` takes the 288×384 crop as RGBA bytes (442 kB) and answers with the 133 points and
  scores as 32-bit floats. Plain HTTP on the same origin, so no WebSocket package and no cross-origin
  headers. The first request loads the model, a few seconds.
- Backends tried in order: CoreML (MLProgram format), CUDA, CPU. Only CoreML has been run; Linux is
  written from the documentation and untested.
- The server listens on `127.0.0.1` only.
- Measured through `createRtmw` on `s1`–`s5` on the M2: 32–38 ms a frame for the whole round trip
  (crop, send, CoreML, answer), against 96–104 ms in the browser on WebGPU, and the two give the same
  points to the last digit (265 compared). Not tried with the camera: the pane used for testing has none.

### RTMW3D's hands: the crop cut them off

Reported from the camera with RTMW3D-L: better than MediaPipe with a hand over the face, but the hands
unsteady. Two copied frames showed why: many finger points had exactly the same x (957.716 in one, 360.46
and 979.815 in the other) — the edges of the crop. The model cannot answer outside the picture it is
shown, so a hand reaching past the edge comes back as a row of points on the edge, still scoring 0.45–0.55.
The crop was drawn from the body's points alone, with a third added all round; fingers go further.

- **The crop follows the hands** as well as the body, and where points are pressed against a side it is
  let out by 30% on that side for the next frame.
- **A point on the crop's edge is not found**, whatever it scores.
- **The crop lets out at once and draws in slowly** (15% a frame). Drawn afresh each frame it changed with
  whichever point came or went, and one still picture gave a different answer every time it was fed.
- **A hand needs 14 of its 21 points to appear and 10 to stay**, so one near the mark does not blink.
- **Finger depths are held to bone length.** The model's depth now and then puts one knuckle half a metre
  behind the next; going out from the wrist, each joint's depth may differ from the one before by no more
  than the bone between them (0.10 m wrist to knuckle, 0.05 m a finger bone, both generous).
- The copied frame now carries `rtmwBox`, the crop used.
- The copied frame carries the picture with RTMW3D too (no silhouette: the model gives none). The model
  answers a frame or so late, so the picture is taken as the frame goes in and comes back with that
  frame's answer; frozen, the frame on screen is put through again so the two are one frame. Checked at
  the tracker (the picture comes back with its own answer and no other); not with the camera.

A frame copied from the camera since (`s6`: the right forearm across the brow, the open hand beside the
head, the face hidden from the face model) carried its picture, so that path works. On it RTMW3D is right:
elbow, wrist on the crease, all 21 points on the hand; the left hand, out of the picture, comes back as a
row on the picture's edge scoring 0.1–0.25 and is dropped. Replayed, the forearm lies over the forehead
and not through the skull. One fault: two foot points scored 0.45–0.5, on the hand and on an air
conditioner, with both ankles at 0.09–0.15. **A foot's points now count only when its ankle is found.**
They had not reached the rig here (the heels and big toes it takes scored low) but they were in the box.

Said by the user after trying both at the camera: MediaPipe's depth is the steadier. That agrees with the
depth trial; RTMW3D's gain is where things are in the picture when a hand covers the face.

Checked on `s1`, `s2`, `s4`, `s5` pasted at 1×, 0.6× and 0.45× onto a 1280×720 grey field (smaller, so the
crop closes in on the person as it did in the report), each fed 30 times. `s2` at 0.6× and 0.45×: 16–17
of the right hand's points on the crop's edge before, none after. Depth across the hand, in px: 231–275
before on `s1`, 30–148 after; the crop's width, which wandered by up to 100 px between feeds of one still
on `s2`, `s4` and `s5`, now holds to a pixel on all but `s5`, where it is still drawing in. Not yet seen
with the camera. All of this is in `src/rtmw.js`; MediaPipe's path is untouched. It is a far larger network, the crop is read back to the
  CPU for pre-processing, and MediaPipe's face model still runs beside it.
- **Depth:** not steady enough to pose a body with. Fed the app's own demo figure (which it recognises,
  scoring 0.6–0.9), whose true depths are known: the right wrist came out within 7 px of the truth, but
  the left wrist, 104 px in front of the body, was put 51 px behind it, and the level shoulders were given
  70 px of twist. A hand put behind the body goes through it. Direction and units were right (the nose in
  front of the ears, by about the right amount), so this is the model's answer and not the conversion.
  That was a rendered figure and not a person.
- **What it does better:** the wrist of the arm and the wrist of the hand are one point. The rig already
  takes the wrist from MediaPipe's hand model, which covers most of that.
- MMPose has no other whole-body 3D model, and nothing newer than RTMW3D (mid 2024). Its 2D whole-body
  models (RTMW, DWPose) are more accurate in the picture but give no depth.

## Demo animation, after the video's full-body shots

The user's verdicts in order: the first rework (a sixteen-beat phrase of gestures from the half-body
shots) lost the side-to-side move; with a plain two-arm swing put back, "the hands do not only go left
and right, and the rhythm is wrong: part of it speeds up"; and to look at the full-body movement only.
The video has the whole singer for about a second at a time (60.7–61.8, 66.8–67.9 far off, 68.0–69.1).
68.0–69.1 read frame by frame, 27 frames: the body is turned some 45° to one side and held for about
0.35 s, goes through the front in about 0.2 s, and is held on the other side; the weight goes with it
onto a bent knee; the elbows stay in, forearms forward, fists at the waist riding round with the turn,
the arm on the side turned to a little more open. So the demo now turns the chest (0.6 rad, hips half,
head 0.7 of it) instead of sliding the fists across, and the fists bob in turn at twice the beat.

The bar — two slow turns, then three a half-beat apart and a hold, mirrored for the next four beats — is
a guess at the "part speeds up": no shot is long enough to show a bar. Looked at as sixteen stills a
quarter-beat apart; the gestures (flick, hands up, arms wide) are gone from the demo.

That version, by the user: better, still wrong — too fast, and the arm thrown out straight and the
finger snap were missing. Two more shots read frame by frame. 82.4–84.1: the body stays turned one way
for two beats and more while the arm on that side goes out straight and low at 82.4 and again at 82.9
(a beat apart) and is drawn back with the hand by the chest in between; then both open hands go up. 60.7–61.9: both arms out straight and low for about a beat,
then the hands together at the waist for about a beat. So the phrase is now eight beats in half-beat
slots: two beats turned to a side with that arm thrown out on each beat, the same the other way, both
arms wide then gathered, and one single-beat turn to each side with the fists at the waist. The
half-beat turns and the fists bobbing at twice the beat (the guess) are gone. The "snap" is the arm
going out with the hand opening; the synthesized hand has one number for how closed it is, so no
thumb meets a finger. Looked at as sixteen stills half a beat apart.

### Captured instead of written

"Why not just capture the motion?" (the user). Done: frames of four shots were drawn from the playing
video to a canvas in the browser (640×360, every 0.04 s, 135 frames), handed to a page on this computer,
and put through MediaPipe's pose model (pose_landmarker_heavy, fetched by that page for the purpose);
only the landmarks were saved, to `.cache/frames/tools/capture.json`. The far shot (66.8–67.9, the
singer about 60 px tall) gave nothing usable and the half-body one (82.4–84.1) has no legs, so the demo
replays the two full-body shots, 68.04–69.00 and 60.80–61.92: 54 frames, 2.16 s, each fading into the
next over 0.2 s either side of the join (`src/demo-motion.js`, built by `capbuild.mjs` beside the
capture). Per shot: smoothed 1-2-1 in time, centred on the hips with the drift across the picture taken
out, scaled to the demo's trunk; the fists and the face are still made up in `demo.js`.

Two mistakes on the way, both of which were on disk for a few minutes and one of which the user saw as
the figure "exploding": the pose landmarks' own z is several times too large at this scale (nose 0.48 of
the picture's width in front of the hips), so depth comes from the model's metric landmarks instead
(nose 0.14); and the first and last frames of each stretch belonged to the neighbouring shots, a jump of
228 px in 10 ms, so they are trimmed (largest step now 13 px). Looked at as 24 frames of the page's own
playback: an intact figure throughout. The phrase written by hand is gone.

### MoveNet: flow through frames with nobody

The user: neither the name nor any effect of the tracker showed. The list now says Lucas–Kanade. And
the flow only filled single joints on a frame where MoveNet still had a body; on the frames it reported
nobody at all, which is what the user described, nothing was carried. Now every point from the nose to
the ankles is kept, and a nobody frame with four or more carried points is still somebody, for the same
twelve frames. Not run on anything but the syntax check; not tried with the camera.

### Captured again: upper body only, feet planted

The user on the first capture: the rhythm is right, the landmarks are rubbish, and the figure has to
stay steady on the ground. Drawn over the frames, the reason was plain: both shots end at the knee, so
every leg landmark was the model's guess below the picture, and the hips-centred figure floated on them.
Second capture: the two shots only, cropped to a 720 square of the 1280-wide frame around the singer
(68.00–69.04 and 60.76–61.92, 57 frames, a pose on all 57), and every frame looked at with the skeleton
drawn over it: shoulders, elbows, wrists and hips sit on the singer throughout; nothing needed moving by
hand. `demo-motion.js` now holds only the nose, ears, shoulders, elbows and wrists about the hips, plus
how far the hips are off their place (walk across the picture taken out, held to ±45 px across and ±18
down). The legs are made in `demo.js` as before the capture: ankles fixed, the knee where thigh and
shank meet, the free leg's heel lifting with the hips' sway. Checked: the lower ankle is at the same
height (804 of 960) at every 10 ms of the loop, the largest step of any joint is 9 px per 10 ms, and 24
frames of the page's playback show a whole figure standing in one place. Files: `capbuild2.mjs` and
`capture2.json` in `.cache/frames/tools/`.

The user next: the demo's breastbone is not steady. In the data the middle of the shoulders sat between
255 and 335 px above the hips and 17 to 149 px in front of them: the hips are under a coat and the
model's guess at them wanders. `capbuild2.mjs` now makes the trunk rigid: shoulders' middle a fixed 290
above the hips, leaning by a reading smoothed six times over (±40 across, a fifth of the forward lean),
the shoulder line a fixed 190, its turn from the same slow reading (depth difference held to ±35 each
side); each arm moves with its shoulder, the head with the middle. In the demo: shoulder width 147–149
and trunk 226 at every 10 ms (both × the 0.78 zoom), largest joint step 8 px per 10 ms.

Then: the neck and the turn of the head are off. The captured nose and ears had been moved along with
the shoulders' middle while the made-up face stayed a front view, so the two disagreed. The head is now
built as before the capture: a fixed 126 above the shoulders' middle, nose and ears placed on it, turned
by what the capture says (nose off the middle of the ears, averaged over 0.2 s, held to ±0.4 rad, which
is as far as the front-view face can follow). Largest head step 5 px per 10 ms; 24 frames of playback
show the head upright on a straight neck throughout.

### A camera frame from MoveNet (the user: more than half the frames lost)

One Copy frame, sitting close: head and shoulders fill the picture, elbows at the bottom edge, no hips.
Scores: nose 0.52, eyes 0.73 and 0.65, ears 0.50 and 0.45, shoulders 0.12 and 0.13, elbows 0.06 and
0.21, wrists 0.03 and 0.08. So somebody is found (top 0.73) but the shoulders fall under the share of
the top score that counts as seen, and without shoulders there is no body. Nothing for the flow to
carry either: it only keeps a point the model had a moment before. MoveNet was trained on whole
figures; at a desk it sees a head. Not a threshold to tune: 0.12 is where it scores joints that are
not there at all.

### Both 2D choices kept, marked (NG)

The user: keep the model just removed, marked (NG), and MoveNet likewise. RTMO-s is back in the list
(the commit that removed it, undone) and both labels end in "(NG)"; the README says why for each.

### Demo: the head did not turn, then came and went

"Still no turn of the head": the rig takes the head's turn from the face landmarks' depth (the sides of
the face against each other), not from the pose's nose and ears, and the made-up face had no depth at
all, so it always faced front. `synthFace` now gives its points a depth as on a rounded head (middle 55
in front, sides 20 behind) and turns them by the head's angle, which is the captured reading × 1.5 held
to ±0.7 rad. Seen in the page: the head turns to either side during the loop.

"The head goes forward and back": the trunk's lean toward the camera still followed a (slow) reading of
the shoulders' depth, 0 to 30 px, and the head rides on the chest. It is a fixed 12 px now; the
shoulders' middle is at one depth at every 10 ms of the loop. In 24 frames of playback the head keeps
its size.

"The head's size is still not steady." Measured by running the rig on the demo outside the page
(`headsize.mjs`, scratch): the head's scale went from 0.497 down to 0.420 whenever it turned. The rig
filters a face landmark's depth harder than its place in the picture (0.5 Hz against 1.2), so in a quick
turn the face narrows in the picture before its depth says why, and the head is sized from a width
that looks short: asked for 0.55 rad, the rig had reached 0.25. That is the rig's behaviour with a
camera too, and it is left alone; the demo turns its head more slowly instead (the reading averaged
over 0.6 s, held to ±0.5 rad). Scale now 0.470–0.484 over the loop, against 0.476–0.482 with no turn
at all.

### Demo: the fists

"The fingers are not steady", then "impossible poses come out". The made-up fist was turned about the
forearm so that its little-finger side was whatever of "down" the forearm left over, which spins as the
forearm passes upright (finger points moving 9 px per 10 ms about the wrist), and nothing tied it to
what a wrist can do; both hands were also the same hand. Now the thumb is on the side the elbow folds
toward (a forearm at rest), which comes from the arm itself; with the arm nearly straight, where there
is no fold, it goes up and toward the camera, the two mixed by the elbow's bend. Directions are
averaged over 0.1 s, and the right hand is the left one mirrored. Largest finger step about the wrist
5.5 px per 10 ms, all of it while the arm is thrown out. Looked at as eight stills: fists on the ends
of the forearms; one still (0.4 s) has the left fist's fingers in a muddle against the belly.

"The fingers are still wrong; perhaps it is wrong from the elbow." It was. In the captured data the
upper arm was 115 to 183 long and the forearm 44 to 155: the elbow and wrist are right in the picture
(seen drawn over the frames) but the model's depths are far too flat, so a forearm pointing at the
camera was a third of its length and the rig bent the elbow and hand to make up for it.
`capbuild2.mjs` now gives the arm bones of fixed length (165 and 142): each bone's depth is what its
length leaves over its length in the picture, toward or away from the camera as a slow reading of the
model's depth says (fading through zero where that is unsure). Bones now 130–166 and 100–143, short
only while a bone swings through the picture plane.

Two more things found on the way. The demo gave no handedness, so the rig had to guess which hand was
which: it now says Left, Right. And the mirrored hand was the wrong one: with the left mirrored instead
of the right, the stills show closed fists where there were splayed fingers. One still (0.4 s, the left
fist against the belly) is still a muddle.

Copy frame with the demo playing copied nothing (pose, hands and face all null): it read the camera's
last result. It now copies the demo's own frame at that moment, with its time as `demo`.

Two Copy frames from the user (demo 4.199 and 16.231 s; "right hand", "left hand"): each time the hand
over the trunk, drawn with straight or tangled fingers while the other, out to the side, was a fist.
Tried and seen side by side at those frames: which hand is mirrored (three ways) makes no visible
difference; bringing a wrist that is over the trunk 95 px forward of the hips, clear of the belly (kept:
the capture had it in the hips' plane), does not cure it; nor does the fist's tightness, at 0.55 or 0.8.
At 0.3, a loosely open hand, the rig draws the same natural hand in all four frames tried, so the demo's
hands are that now. Why the rig cannot draw a tight fist seen from its back is not found; it is the
made-up landmarks it is given (fingertips folded inside the palm), not something a camera frame has
shown. The hand's direction is taken from the arm as placed, no longer averaged over time: largest
finger step about the wrist 3.5 px per 10 ms (5.4 once the hands were loosened).

### Demo: three motions, and the rig given the body in 3D

The demo now has a drop-down at the left of the controls: Rick Roll, Pistol Squat, Bulgarian Split
Squat. The two squats are written by hand in `src/demo.js`, down the body tree from the hips, every
bone at one length. What went wrong on the way, and what it took:

- **A forward push of the wrists made the hands twice the size.** Wrists over the trunk had been
  pushed 95 px toward the camera to keep them out of the belly. Measured with the rig in Node, the
  left hand's scale went from 0.48 to 0.86: the rig took the near wrist for a big hand. The push is
  gone.
- **Turned 63 degrees side-on, the squat came out small and crooked.** Without a 3D body the rig
  sizes the figure by its shoulders. The squats face the camera; turn the view to see them.
- **A shank flicked over.** Without a 3D body the rig works out from a bone's length which way it
  leans, and flips that answer only when the landmark's depth disagrees clearly. A shank swinging
  through the picture's plane jumped by tens of degrees (Bulgarian: 41 degrees at 1.03 s). The demo
  knows every joint's depth, so `demoFrame` now also returns `world`, as the pose model does, and the
  rig goes straight to the landmarks. Largest turn of any leg segment between frames afterwards:
  3 degrees (pistol), 1.5 (Bulgarian).
- **The pistol squat's shank spun about its own length.** I had put the hips straight above the foot,
  which laid the shank nearly flat along the foot, and the rig had nothing to face it by. The hips
  now sit back 150 px at the bottom, as in a real one.
- **The planted foot slid.** The rig hangs the body from the hips and keeps them at one depth. A
  frame may now carry `stand: { side, depth }`; the scene moves the whole body in depth to put that
  ankle there, and turns the view about a fixed point instead of the hips. Only the demo sets it.
- **Foot and shank came apart at the ankle** by 9 to 20 mm: heel and toe were not placed in the
  atlas foot's proportions (heel 57 mm behind and 41 below the ankle; toe 154 in front, 63 below).
  Now they are: 2 to 10 mm. The rear foot of the split squat hangs from its shank pointed 45 degrees.
- **Rick Roll's leg bones changed length** (shank 153 to 176): the knee was not placed square to the
  hip-ankle line, and the hips could rise past the legs' reach. Both fixed; all bones constant.
- **Fists.** Read off the video by eye: fists through the first shot (68.0 s), hands flung open at
  the start of the second (60.8 s), closed again by 61.5 s. The demo's grip follows that.
- The shoulders' turn in depth (±35 px) made the rig's body scale wander by 4%; the shoulder line is
  now kept in the picture's plane.

Checks kept in `.cache/frames/tools/`: `joints.mjs` (joint angles and bone lengths of the landmarks),
`flip.mjs` (largest turn of a segment between frames), `gap.mjs` (gaps at joints), `ankle.mjs`.

### Demo: fingers bent the wrong way, each by a different amount

The user: the fingers bend the wrong way, and the four differ a lot. The landmarks themselves curl
toward the palm (checked on a fist in front of the belly: tips go away from the camera, toward the
body). The cause was length. The rig draws each finger bone at the atlas's length on the line of
sight through its landmark; the demo's finger bones were a quarter shorter than the atlas's (index
0.40/0.25/0.19 of the palm against 0.53/0.31/0.23), so every bone was leant toward the camera or away
to make up the difference. Drawn bones were 16 to 39 degrees off their landmarks, and the drawn bend
of the four fingers ran from 74 to 92 degrees on one hand for a given 102. With the atlas's knuckle
heights and bone lengths: 8 to 18 degrees off, bend 103 to 106 on all eight fingers. The thumb is
as it was. Check: `.cache/frames/tools/fingers.mjs`.

The user: better, but one fist closes too fast. The video frame by frame (every 0.08 s from 60.76):
hands open from 60.84 to 61.24, coming in half-closed at 61.32 to 61.40, loose fists from 61.48 on,
never tight in this shot. I had closed them in 0.22 s to a tight fist. Now: open for the first 0.45 s
of the second shot, closing over 0.5 s to a loose fist (0.55), tightening to 0.8 in the last quarter
second before the loop starts over; the opening at the join takes 0.25 s instead of 0.16.

### Demo: the pelvis pushed up into the ribs

The user asked whether the pelvis crowding into the ribs in the pistol squat was right. It was not.
Measured on the rig's output, between the top of the pelvis and the base of the chest (157 mm in the
atlas):

- In every motion the gap was 115 mm: the demo's trunk was 290 for shoulders 190 wide, and the
  atlas's is 506 mm for 303, which makes 317. All three motions now use 317.
- In the pistol squat it fell to 26 mm at the bottom. Depth in `world` had been counted from the
  ground (to hold the planted foot), but the rig keeps the hips at depth 0 whatever they are given,
  so with the hips 117 px behind the foot the trunk was drawn that much shorter. `world` is about the
  hips again; the planted foot is held by `stand` alone.

After: 157 to 190 mm in the pistol squat (the waist bends up to 30 degrees at the bottom, by the
rig's own rule that the pelvis tips less than the chest), 158 to 165 in the other two. Check:
`.cache/frames/tools/waist.mjs`.

### Demo: the fist went into the belly, and the free thigh twisted

- **Fist into the trunk** (Rick Roll). A fist curls back toward the body, so with the wrist 57 px in
  front the finger joints were as little as 43 mm in front of the trunk's middle plane (the belly's
  front is about 100). The hand is now made twice: if a finger joint over the trunk is nearer than
  100 px, the wrist comes forward by what is missing, the elbow by a third of it, and the arm bones
  are given their lengths again. Least clearance after: 157 mm. This is the push that doubled the
  hand's size before the rig was given `world`; with it the hand's scale is unchanged (0.41 to 0.56).
  Check: `.cache/frames/tools/clip.mjs`.
- **Free thigh in the pistol squat.** As it came level (2.07 s going down, 3.8 s coming up) it turned
  about 25 degrees about its own length and back. The rig faces a thigh by the shank's bend, trusts
  that fully only above 20 degrees at the knee, and otherwise mixes in the pelvis's forward, which a
  level thigh points straight along. The free knee was bent 14 degrees; now 23. Largest turn of a
  thigh between frames: 2.3 degrees (was 11 to 13).

### Pistol squat: lower, and the free leg straight (after a tutorial the user linked)

The user linked a pistol squat tutorial: not low enough, leg not straight enough. In it the thigh
lies on the calf at the bottom, the knee is well past the toes, and the free leg is straight and
level just off the floor. The demo's knee now closes to 35 degrees (was 58), with the hips 90 above
the ankle and 98 behind it, the trunk leaning 0.8 rad, and the free knee bent under 4 degrees.

A straight free leg is what had made the thigh twist (see above), so that was fixed in the rig
instead of by bending the knee. With the knee nearly straight the rig faced the thigh by the
pelvis's forward, projected square to the thigh. A thigh raised level points along that, and one
raised higher has it on the wrong side. The fallback is now the pelvis's forward carried round with
the thigh by the shortest turn from straight down (no twist); for a hanging leg it is what it was.
Largest turn of a thigh between frames with the straight leg: 2.5 degrees. The old and new rig run
on the 25 stored camera frames give identical matrices (`.cache/frames/tools/rigdiff.mjs`, which
needs a copy of the old `rig.js` beside the new).

### Pistol squat: the free foot went under the floor on the way down

The free leg rose in step with the squat's depth, and the hips come down faster than that clears:
the foot was up to 30 px under the floor at 1.4 s (and again on the way up). Now the leg is lifted
first, half a radian during the weight shift, as people do it, and whenever the foot would still be
within 10 px of the floor the leg is swung further until it is not. Lowest point of the free foot
through the rep: 12 px above the floor or more once the weight is over. Check:
`.cache/frames/tools/floor.mjs`. Also: a View drop-down (Front, Left side, Right side; "Custom" after
a drag) replaces the Front view button, and `?motion=` in the address picks the demo's motion.

### Demo: the neck

The user asked whether the pistol squat's neck was right. It was not, in two ways (measured on the
rig's output, `.cache/frames/tools/neckbend.mjs`):

- At the bottom the chest tips 64 degrees forward and the demo kept the face level, so the neck was
  bent back 56 degrees, about all a neck has. The demo's face can now nod (`synthFace`'s `nod`): in
  the pistol squat it nods 0.55 of the trunk's lean and the neck carries on from the chest at 0.75
  of it. Bend at the bottom: 32 degrees, the face looking ahead and a little down.
- In every motion the neck was 126 mm long, the quarter over its 101 mm that the rig allows: the
  face was put 126 above the shoulders' middle. At 109 the neck comes out 101 to 103 mm standing.

### Split squat after a how-to the user linked; the pistol squat's neck again

- **Bulgarian split squat.** In the how-to the arms are folded in front of the chest with the hands
  in fists, the bench is at knee height, and at the bottom the front thigh is level and the rear knee
  is just off the floor. The demo had the arms hanging and open hands. Now: fists (0.85) held as a
  guard at the breastbone, thumbs toward the chin, palms facing each other and the chest; the bench
  at 200 (was 235); the hips travel 205 (was 190), which leaves the rear knee about 120 mm off the
  floor at the bottom.
- **Pistol squat, neck.** The user: still not right. Seen from the side with the muscles off, the neck
  left a nearly level chest at a sharp angle and the skull was tipped the other way on top of it. The
  head had been put along 0.75 of the trunk's lean, while the rig tips the chest about 1.4 times that
  lean. Now the trunk leans 0.7 rad (chest 56 degrees), the neck leaves the chest along 1.1 of the
  lean and the face nods 0.6 of it: bend from chest to head 25 degrees, shared along the neck.

The user, with a frame at the bottom (demo 9.017): the neck is still not reasonable. Seen from the
side with the muscles off, the neck ran forward from the chest almost level and the skull hung in
front of it, chin on the breastbone: neck 82 mm of its 101. The face's middle had been put on one
line from the shoulders, and with the head nodding the skull's base, which is behind and below the
face, was pushed down the neck. Now the neck is placed first (0.9 of the lean, 0.58 of the height)
and the face above the skull's base along the head's own nod (0.45 of the lean): neck 99 to 110 mm,
head tipped 26 degrees with the chest at 56, the head held up and looking ahead and a little down.

### Thumbs in a fist, the head going forward with the chest, zoom

- **Split squat thumbs.** The user: the thumbs point the wrong way. They stuck straight out toward the
  chest. The demo's thumb bones were shorter than the atlas's (0.38/0.35/0.29 of wrist to middle
  knuckle against 0.54/0.40/0.29), so the rig made up the length in depth and then, to keep the
  thumb's joints in range, put the next two bones on the other side of the line of sight: 28, 60 and
  98 degrees off their landmarks. The thumb is now built from atlas-length bones, open or wrapped
  over the curled fingers: 1 to 3 degrees off in the split squat and pistol squat, 11 to 16 in the
  Rick Roll (was 14 to 25).
- **Pistol squat neck, third time.** The user: the head should go forward when the trunk leans, and
  may be lifted a little; were joint ranges looked at? They had not been for the neck. The rig kept
  the skull's base at the depth of the neck's base whatever the chest did, so with the chest tipped
  56 degrees the neck stood upright on it: 44 degrees of extension at the neck's base alone.
  **Rig change (camera too):** the skull base is carried forward by 0.85 of what the chest's lean
  would carry it (`chestFrame[1][2]`). On the 25 stored camera frames, one changed (`broken.json`).
  In the demo the neck's base goes round with the chest and the face's middle sits just above and
  ahead of the skull base. At the bottom: head 82 mm ahead of the neck's base (was 21), neck leaning
  53 degrees with the chest at 56, about 14 degrees of extension at its base and 23 under the skull,
  neck 96 to 109 mm long.
- **Zoom.** The wheel zooms on the place under the pointer, 1 to 8 times, never smaller than the
  whole picture. The video and the landmark overlay are scaled in CSS; the anatomy is drawn zoomed by
  the camera's view offset, so it stays sharp. Picking still works in whole-picture pixels.
- Flip camera is hidden in the demo. The Motion drop-down was meant to be hidden with the camera on,
  but `.controls label { display: inline-flex }` overrode `hidden`.
- Zoomed in, a drag moves the picture (stopping at its edges); Shift-drag, or any drag at 1x, turns the view.
- **Zoom focus.** Zooming in on a part of the body makes that part the focus: every frame the picture
  eases (a fifth of the way) toward putting it in the middle, so it stays there as the body moves. A
  drag moves it off the middle and it is kept at that offset; zooming in on another part changes the
  focus; zoomed all the way out there is none. The part's place is its middle in the atlas carried by
  the bone it is weighted to most (`locate` in scene.js), not a pixel read back from the canvas.

### One half of the body drawn wrongly after turning the view

The user, turning back from the side view: half the body is not drawn properly. The muscles are
see-through and write their depth, and they were always drawn in the atlas's order, so a muscle drawn
early and in front stopped the ones behind it from being drawn, on whichever side the turn put it in
front. They are now given a draw order every frame from the depth of their posed middle (`middleOf`),
furthest first.

### Why BodyParts3D 3.0 and not 4.x

Decided with the user: stay on 3.0. The archive's last whole release is 4.0 (2013); 4.1 to 4.3 exist only
in the site's viewer, part by part (4.3 is marked a beta still under inspection; a trailing "i", as in
4.3i, means the FMA tree was augmented by DBCLS so small parts aggregate into larger ones: same meshes).
In the viewer, 4.3 lists 19 head muscles against 3.0's 24, and the ones missing are the ones this page
shows expressions with: orbicularis oculi and oris, frontalis, temporalis, the pterygoids. The 4.0 parts
list (as far as it was read) has none of them either. The 4.0 release note says the skeleton was reworked
and gives no reason. 3.0's swapped names for the two parts of orbicularis oculi are the same in the viewer.

### NLF tried as a 3D pose model for a local-only server (December 2026)

The user's frame: a server on the user's own machine only, so nothing leaves it and nothing is hosted.
This machine is an M2 with 16 GB. Nothing here changed the page; MediaPipe stays the default.

Sárándi and Pons-Moll, NeurIPS 2024; github.com/isarandi/nlf. Code MIT, models "for
noncommercial research use" (so not for the published page; read conservatively, the release says no
more than that). EfficientNetV2-S, one 298 MB TorchScript file with its own detector, no login. **Run**
on the six stored frames `s1`-`s6` (`nlf_s_multi_0.2.2.torchscript`, kept in `.cache/nlf/` with the
result sheet):
- Shoulders and elbows land within 10 to 130 px of MediaPipe's (in a 1280-wide picture); both look
  right by eye. Wrists: better than MediaPipe in two frames, short of the wrist in one, and the whole
  arm beside the fist in another.
- Fingers: SMPL-X hand joints come out as a coarse cluster, off the hand when it is a fist. Not a
  replacement for MediaPipe's hands.
- Bone lengths over the six frames vary by 20 to 25 mm after its body-model fit (37 to 145 mm raw)
  against 130 to 320 mm in MediaPipe's `world`. Not a fair win: the rig does not use `world` lengths,
  it places atlas-length bones on the line of sight.
- The arm out of the picture is put 100 to 400 mm in front of the shoulders where MediaPipe puts it
  beside or behind them. No ground truth, so neither is known to be right.
- These frames are upper-body close-ups, the worst case for a model that expects the whole person
  (its own uncertainty is 75 to 420). Whole-body frames were not tested.
- Running it: the file is fixed to half precision, which is slow on a CPU (3.4 s a frame, so no speed
  figure worth keeping); on the Mac's GPU it stops at float64 operations; a tight person box overflows
  to NaN and the fit fails in an SVD, a box 25% wider on each side works; its detector found nobody in
  any of the six close-ups; PyTorch 2.16 no longer loads TorchScript the usual way, 2.6 does.
- In the browser: no ONNX or TF.js build is published. The pose model alone is 106 MB, so a conversion
  is plausible but was not attempted.

Where that stood: NLF did not clearly beat MediaPipe on these frames and is worse for hands.

### NLF-S as a tracker, local build only (the user: make a local-only NLF)

The numbers above were of the published file as it is: half precision, its detector and its body-model
fit. The pose network alone, at full precision, is a different thing to run. `tools/convert-nlf.py` takes
it out of the TorchScript file and writes `.cache/nlf/nlf-s.onnx` (86 MB):

- NLF is asked for points by where they are in its own canonical body, so the 133 points of the RTMW3D
  export can be asked for directly and the file answers as that export does (`keypoints`, `scores`). 71
  are really asked for; the 62 face points the pose landmarks do not use score nought.
- Body joints and finger joints are the SMPL-X joints the file already asks for. The nose, ears, eye and
  mouth corners, toes and heels are places on the SMPL-X template, carried into NLF's pose with the rigid
  move of the head or foot they belong to (fitted on the vertices the file knows in both). A fingertip is
  put past the last finger joint, in line with the bone before it, as far as the template's fingertip is.
- The published decoding would not go through the ONNX exporter (ranks unknown inside the scripted code),
  so it is written out again in the script, and the script stops unless the two agree. They agree to
  0.0000 px and 0.000 mm on a random picture.
- No detector and no body-model fit: the crop is the tracker's own (the points of the frame before, 1.8
  times wider), and x and y are the network's 2D answer, depth its metric one about the hips. It places a
  point at the middle of one of 8×8 squares at the nearest, so a point within 16 pixels of the crop's edge
  counts as "past here".
- A score is made from the network's own doubt: 1 / (1 + (doubt / 0.06)²). On the six frames the best
  body point scores 0.75 to 0.95; on three crops of empty room, 0.02 to 0.05.

Measured on the M2: 9 ms a frame in CoreML and 29 ms on the CPU (ONNX Runtime alone); in the page, 21 to
28 ms a frame through the local server on CoreML (28 to 29 frames a second shown), about 39 ms in the
browser on WebGPU, where it gave the same wrist to three decimals.

Checked in the page with the stored frames fed in as a camera (`s1`, `s4`): the body, the raised arm and
the head are drawn in place. The fingers are as coarse as before: a cluster on the palm, and on a fist
the drawn hand stays half open. Arms out of the picture and the hips are rightly not found. Not checked:
a live camera, a whole body in the picture, more than one person (it takes whoever fills the crop).

The models are for non-commercial research only, so the choice is greyed out on the published page, the
file is never fetched from anywhere, and `make run` does not set it up.
