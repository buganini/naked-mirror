# Naked Mirror

A web page that analyses your pose from the camera in real time and puts a real 3D anatomical model — bones, cartilage, muscles — on top of you, moving as you move. Covers the whole body: head, trunk, arms and hands down to each finger bone, legs and feet.

Live: <https://buganini.github.io/naked-mirror/>

## Privacy

Camera frames and detection results never leave the page. The one way anything gets out is by your own hand: *Copy frame* puts the current frame's landmarks (with MediaPipe's visibility and presence for each body landmark, and each hand's points in metres), a small picture of it and your silhouette on your clipboard, for you to paste into a bug report if you choose. All processing runs in your browser (MediaPipe Tasks Vision compiled to WebAssembly, three.js for drawing); there is no backend and no code that uploads anything. The only network requests are one-way downloads: the page itself and its anatomy model, the MediaPipe, three.js and compress-utils libraries (jsDelivr), and the detection models (Google Storage).

### Tracking model

The welcome card's **with** list chooses what finds the body and hands:

- **MediaPipe pose + hands + face, separately (Best)** (the default, and the best of the choices here) — the three models the page used before holistic: [BlazePose](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) for the body (the heavy model, 31 MB; phones get the full one, 9 MB), the hand model (8 MB) and the face model (4 MB), each run on the whole picture and each finding its own person. A hand is found even when the body's wrist does not lead to it (a hand alone in the picture, hands over the face); small hands and a small face are found less often than holistic finds them, and three models take longer than one. A region that is switched off is not worked out. It runs in the browser like the default, on the published page too.
- **MediaPipe holistic** — its holistic model: one bundle (14 MB) that finds the body, then looks for the hands and the face where the body has them, so all three belong to the same person. It follows one person.
- **RTMW3D-L** (experimental, **local build only**: greyed out on the published page) — one network for body, feet and hands with a depth for each point. With `make run` it is run by the page's own server, in native ONNX Runtime (CoreML on a Mac, CUDA or the CPU on Linux); served any other way it runs in the browser with ONNX Runtime Web on WebGPU (or the CPU without it), with the runtime from jsDelivr. The model is 230 MB, from Hugging Face ([RabbitDaisuke/rtmw3d-webgpu-onnx](https://huggingface.co/RabbitDaisuke/rtmw3d-webgpu-onnx), a third-party export of [OpenMMLab's RTMW3D](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose3d)), kept in `.cache/rtmw/`. Its training data includes sets limited to non-commercial use.

- **NLF-S** (experimental, **local build only**) — [Neural Localizer Fields](https://github.com/isarandi/nlf) (Sárándi and Pons-Moll, NeurIPS 2024): a small network that finds any point of the body it is asked for, in 3D, from a square crop of the person. Here it is asked for the same points RTMW3D gives. It is fast (on an Apple M2: 9 ms a frame in CoreML, 29 ms on the CPU, about 25 ms a frame through the local server, about 40 ms in the browser on WebGPU) and steady for the body and arms; its fingers are coarse, a cluster on the palm rather than five fingers. Its code is MIT but its **models are released for non-commercial research use only**, so nothing here downloads or publishes them: the file the page runs, `.cache/nlf/nlf-s.onnx` (86 MB), is made on your own machine by `tools/convert-nlf.py` (see below). Without that file the choice fails and the page goes back to MediaPipe.
- **MoveNet Thunder + Lucas–Kanade + bone-length depth (NG)** (experimental, kept for reference: tried and not good enough) — a 2D model (17 body points, 13 MB, run in the page with TensorFlow.js) that gives no depth at all; the depth is worked out by rule: the body is taken as square to the camera, each arm joint stays on its line of sight with its bones at their lengths, and of the two answers that leaves the one reaching at the camera is taken. A point the model drops is carried along for up to twelve frames by Lucas–Kanade optical flow. No hands or fingers. Entirely in the browser, so the published page has it too. Sitting close to the camera it finds a head and no shoulders on more than half the frames.
- **RTMO-s + Lucas–Kanade + bone-length depth (NG)** (experimental, **local build only**, kept for reference) — the same on another 2D model ([RTMO-s](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmo), Apache-2.0, 40 MB), which finds joints MoveNet misses and takes about twice as long. It runs in the browser with ONNX Runtime Web and needs the model's ONNX export at `.cache/rtmo/pkg/end2end.onnx`; nothing here downloads it. Its elbows turned the wrong way.

With any of these the face is still MediaPipe's, from its face model alone. On the published page everything happens in the browser. In a local build started with `make run`, RTMW3D's and NLF's frames go from the browser to the server on the same computer, which listens on `127.0.0.1` only; nothing leaves the machine.

## Features

- **A real anatomical model** — 715 separate parts from the BodyParts3D atlas: 203 bones, 41 cartilages and intervertebral discs, 28 teeth, 422 muscles (deep layers included, each head of a muscle its own part) and 21 tendons, ligaments and membranes.
- **Posed in 3D from the camera** — every limb segment gets its full 3D orientation from the pose landmarks: how far it leans toward or away from the camera is worked out from how much shorter than its real length it looks, and its twist from the next joint along (the forearm for the upper arm, the knuckles for the forearm, the foot for the shank). Muscles therefore stay on their own side of the bone: the biceps is always in front of the humerus, the triceps behind.
- **Perspective undone, then drawn back** — a camera makes near things big, and the atlas has no perspective in it, so the landmarks are first taken back to real space. Each stays on the line of sight through its place in the picture; how far along that line it is comes from the pose model's 3D reconstruction of the body (metres, no perspective). The skeleton is posed on those points, and the scene is drawn by a pinhole camera with the same lens, so a hand held toward the camera is bigger because it is nearer. The lens's angle of view is measured while the camera runs, by [unperspector](https://github.com/buganini/unperspector) from how things move in front of it (shown top left; it needs some turning and moving about, and gets better with time); until then it is taken to be a typical webcam's (60° across), and the body's distance makes up for most of a wrong guess. A lens that bends straight lines is allowed for too: the landmarks are straightened before the skeleton is posed on them, and the drawing is bent the way the lens bends the picture, so it lies on the picture as taken. How much is not measured yet (unperspector's figure for it is not reliable), so it is none unless the page's address gives it for a lens that is known, as `?lambda=-0.12` (unperspector's division model; negative is barrel). The reconstruction itself, seen back through the lens, misses the picture by a good tenth of the frame, which is why it is used for depth only. The demo figure is drawn without perspective.
- **Forearm twist** — turning the palm over rolls the radius round the ulna by up to half a turn. The flesh's share of that roll is spread along the forearm (none at the elbow, all of it at the wrist) over two in-between steps added when the model loads; blending straight between two bones half a turn apart would wring the forearm flat.
- **A hand on its own** — a hand the hand model finds is drawn even when no arm reaches it (the arm is out of frame). The holistic model looks for a hand where the body has it, so it may need some of the body in view to find one (not yet tried with a hand alone).
- **Fingers** — with the hand model running, each phalanx turns about the head of the bone before it and follows its own landmarks, so a fist is a fist; the long tendons bend through the knuckles with the finger they run along. Hands are matched to arms by where they are, not by the hand model's left/right label.
- **A forearm that turns the way a forearm does** — the elbow is a hinge, so the ulna keeps the upper arm's axis; turning the palm over is the radius rolling round the ulna (about the line from the head of the radius to the head of the ulna), taking the hand and the muscles that lie on it along.
- **One skeleton, real joints** — the rig is a tree rooted at the pelvis (`pelvis → waist → chest → neck → head → jaw`, `chest → shoulder girdle → upper arm → forearm → radius → hand → fingers`, `pelvis → thigh → shank → foot → toes`), and every segment turns about the centre of its real joint, found from the bones: the ball of the humerus and of the femur, the condyles at elbow and knee, the head of the capitate, the dome of the talus, the condyles of the jaw. The build prints the tree with every pivot.
- **Landmarks the skeleton will not believe are corrected** — a bone cannot stretch past 2.8 times its length (the allowance is wide because a limb held toward the camera looks bigger), the head cannot tilt or turn further than a neck allows nor leave the end of the neck, hips guessed from outside the picture are ignored, and the body cannot be much bigger than the face says it is.
- **A spine with joints** — pelvis and ribcage are rigid blocks; the lower back and the neck are segments of their own that bridge them, with each vertebra shared between its neighbours. A trunk that looks shorter than it is is bending toward the camera, and the lower back takes up the curve.
- **Shoulder girdle** — collarbone and shoulder blade swing about the breastbone to follow each shoulder: a shrug, a reach, an arm overhead.
- **Head and jaw from the face** — with the face model running, the skull is placed, sized and turned by points fixed to it (forehead, bridge and base of the nose, the sides of the face); otherwise by the pose model's ears and nose. The jaw is solved in the skull's own coordinates: it opens by the gap between the lips, slides sideways with the chin against the face's midline, and juts forward by how far the chin stands ahead of where it rests. The hyoid and larynx hang on the neck.
- **Toes** — when the heel lifts, the toes bend at the ball of the foot and stay flat.
- **Muscles change shape** — a shortening muscle swells at its belly and a stretched one thins. The muscles of expression are moved by the face itself: some fifty landmarks on the lips, brows, eyelids and cheeks are compared with where they rest in a neutral face (learnt while the face is still), and each muscle vertex takes the displacement of the landmarks near it. No bone moves for an expression. How far each eye is closed is measured on the lids themselves (their gap against the eye's width), which colours and tightens the ring of muscle round it.
- **Fitted to you** — every segment is stretched to the length the picture shows, and the thickness of the upper arms, forearms, thighs and shanks is measured on your silhouette (the pose model's segmentation mask) whenever a limb is seen clear of the body.
- **Muscles follow the bones** — every vertex of a muscle is tied to the bones nearest to it in the atlas, so a belly stays wrapped round its bone, its far end goes with the bone it inserts on, and the part crossing the joint blends between the two. The vertebrae of the neck and lower back are shared between the segments above and below, so the spine bends rather than hinging.
- **Arms stay out of the body** — a hand or forearm that the depth estimate would put inside the trunk is moved toward the camera until it is clear.
- **Zoom** — scroll (or pinch on a trackpad) to zoom in on the place under the pointer; zooming out stops at the whole picture. Zooming in on a part of the body makes it the focus: the picture follows it and keeps it in the middle as the body moves. Zoomed in, dragging moves the picture; hold Shift while dragging to turn the view instead.
- **Turn the view** — drag to walk around the body and see it from the side or the back (the picture behind is dimmed while it no longer lines up); the *View* drop-down turns straight to the body's left or right side, and its *Front* snaps back to the camera's view. A side view can be linked to: `?view=left` or `?view=right`.
- **Muscle state colouring** — a muscle shifts toward red as it shortens and toward blue as it is stretched. Limb and trunk states come from joint angles (elbow, shoulder, hip, knee, ankle, grip, forward bend); jaw and face states from the face model's blendshape scores.
- **Hover and select** — hover a part to see its name; click it to keep it highlighted (click again or click empty space to clear). The tooltip's second line says what the part is — bone, cartilage, tooth, ligament/tendon, or skeletal muscle with its fibre arrangement where that is clear-cut.
- **Secondary language** — names are in English, with a second language in brackets after them, for example `Long head of biceps brachii · left (左肱二頭肌長頭)`. It is picked from the browser's language and can be changed or turned off. Traditional Chinese (zh-TW) and Japanese (ja) so far. The Japanese names are the atlas's own, from BodyParts3D's `parts_list.txt`; the Chinese ones were written for this page.
- **Regions** — choose any combination of *Arms & hands*, *Torso*, *Legs & feet* and *Face*.
- **Layers** — toggle video, bones, cartilage, muscles, ligaments & tendons, and landmarks. Muscle opacity: the button (or the `M` key) cycles 100% → 65% → 30%; the slider fine-tunes it. It starts at 65%.
- **Camera thumbnail** — the untouched camera picture stays in the bottom-right corner, so the model can be compared with it even when the view is turned.
- **Pause** — the Pause button (or Space) freezes the camera frame or the demo, and the pose with it, so the body can be turned and its parts hovered without holding still.
- Switch between front and rear cameras. The page opens on a demo animation, so it can be explored without a camera; a drop-down picks its motion (Rick Roll, Pistol Squat, Bulgarian Split Squat), and so can the address: `?motion=rickroll`, `?motion=pistol` or `?motion=bulgarian`.

## Anatomy data

The 3D model is **BodyParts3D**, © The Database Center for Life Science (DBCLS), licensed under [CC Attribution-Share Alike 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en).

- Release: BodyParts3D 3.0, polygon-reduced OBJ set `BodyParts3D_3.0_obj_99.zip` (934 parts named by FMA id), with `parts_list_e.txt` and `conventional_part_of.txt` for the names and the part-of tree
- Source: <https://dbarchive.biosciencedbc.jp/data/bodyparts3d/20110915/> — project page <https://lifesciencedb.jp/bp3d/>
- SHA-256 of the archive as downloaded in December 2026: `5ca7f9c4e1663174dfedc8d5a4e8f7efdc7779fd3df307c2c85a4f768ccc5edc`
- Reference: Mitsuhashi N, Fujieda K, Tamura T, Kawamoto S, Takagi T, Okubo K. *BodyParts3D: 3D structure database for anatomical concepts.* Nucleic Acids Res. 2009;37:D782–D785.

**Why release 3.0.** It is not the newest, and that is on purpose:

- Release 4.x leaves out muscles this page needs. In the site's viewer, 4.3 lists 19 muscles of the head where 3.0 lists 24; the missing ones are the muscles of expression and of chewing (orbicularis oculi and oris, frontalis, temporalis, the pterygoids). The 4.0 parts list, as far as it was read, has none of them either. The 4.0 release note says the skeleton was reworked to make room for the organs and does not say why these are gone.
- The last release published as a whole archive is 4.0 (2013). Releases 4.1 to 4.3 exist only in the viewer, part by part, and 4.3 is marked there as a beta still under inspection. (A trailing "i", as in 4.3i, means the FMA tree was augmented by DBCLS so that small parts aggregate into larger ones; the meshes are the same.)
- 3.0 comes as one polygon-reduced archive with a table of names and a part-of tree, which is all the build needs.

The model files are **not in this repository**. `tools/build-models.mjs` downloads the release and derives them; the derived files are a modified form of BodyParts3D and carry the same licence. What the script changes: it keeps the skeletal and muscular parts (organs, vessels, nerves, eyes and gums are left out), thins every mesh by vertex clustering (about 4.4 million triangles down to 1 million), stores positions as 16-bit numbers, works out joint centres from the bones, gives every vertex its skinning weights, and packs the result into `models/anatomy.json` (index, 0.14 MB) and `models/anatomy.bin.zst` (9.7 MB, 5.3 MB after Zstandard at level 19). The browser decompresses it with [compress-utils](https://github.com/dupontcyborg/compress-utils) (its decompress-only zstd build).

One correction is made to the names: BodyParts3D 3.0 has the orbital and palpebral parts of orbicularis oculi under each other's names (its "orbital part" is the inner mesh, on the lids), and the build exchanges them.

### Joint ranges

BodyParts3D has shapes only: no joints and no ranges of motion. The skeleton tree and its joints are written out in `tools/build-models.mjs`, with the pivots measured from the bones. The ranges below decide which way a finger leans when the picture shows it shorter than it is (see [NOTES.md](NOTES.md)).

| Joint | Back (extension) | Closed (flexion) |
|---|---|---|
| Finger, metacarpophalangeal | 45° | 90° |
| Finger, proximal interphalangeal | 0° | 100° |
| Finger, distal interphalangeal | 10° | 90° |
| Thumb, carpometacarpal | 40° | 57° |
| Thumb, metacarpophalangeal | 0° | 50° |
| Thumb, interphalangeal | 20° | 80° |

- Source: the normal ranges of motion of the American Academy of Orthopaedic Surgeons, *Joint Motion: Method of Measuring and Recording* (1965), **as commonly quoted**. The original table was not checked, and other reproductions of it differ by 10–25° in places.
- The thumb's carpometacarpal range is an estimate, not an AAOS figure: the AAOS gives that joint on separate axes (flexion 15°, extension 20°, abduction 70°), and here it is measured along one slanted axis from the thumb's resting direction.
- No other joint has a range from a published table; the limits on the neck, elbow and the rest are estimates.

## Run locally

Build the model once (needs Node 18+, `unzip`, and optionally `zstd`; downloads 134 MB into `.cache/`):

```bash
node tools/build-models.mjs
```

Then serve the folder:

```bash
python3 tools/serve.py   # like `python3 -m http.server 8731`, but nothing is cached, so edits show on reload
```

Or let `make` do all of it (macOS and Linux):

```bash
make run
```

That builds the anatomy model if it is missing, makes a Python environment in `.venv` with ONNX Runtime ([uv](https://docs.astral.sh/uv/) is used when installed, otherwise `python3 -m venv`), downloads the RTMW3D-L model (230 MB) into `.cache/rtmw/`, and starts the same server, which then also runs RTMW3D for the page. `make run PORT=9000` changes the port; on Linux with an NVIDIA card, `make run ORT=onnxruntime-gpu` (needs a matching CUDA and cuDNN). Measured on an Apple M2: 33 ms a frame through the server on CoreML, against about 100 ms in the browser on WebGPU. Linux has not been tried.

Open <http://localhost:8731> (camera access requires localhost or HTTPS).

**NLF-S** is not set up by `make run`. To try it, download the published model (298 MB, non-commercial research use only) and convert it once; the conversion needs PyTorch 2.6 with torchvision, which is easiest in an environment of its own:

```bash
mkdir -p .cache/nlf
curl -L -o .cache/nlf/nlf_s_multi_0.2.2.torchscript https://github.com/isarandi/nlf/releases/download/v0.2.2/nlf_s_multi_0.2.2.torchscript
uv venv --python 3.12 /tmp/nlf && uv pip install --python /tmp/nlf/bin/python torch==2.6.0 torchvision==0.21.0
/tmp/nlf/bin/python tools/convert-nlf.py
```

Then restart the server and choose NLF-S on the welcome card.

## Deploy to GitHub Pages

Pushing to `main` runs `.github/workflows/pages.yml` (Settings → Pages → Source: GitHub Actions). It builds the anatomy model with the script above (the downloaded release is cached between runs), replaces `__VERSION__` in `index.html` with the commit hash so every script, the stylesheet and the model get a new URL per release, and deploys the page. When adding a module under `src/`, list it in the import map in `index.html` too.

## Structure

- `Makefile` — `make run`: Python environment, models and the server in one step
- `tools/serve.py` — the local server: nothing cached, and RTMW3D and NLF inference when ONNX Runtime is installed
- `tools/convert-nlf.py` — makes the NLF tracker's ONNX file from the published NLF-S model (local build only)
- `src/flow.js` — Lucas–Kanade optical flow, which carries a joint along when a 2D model drops it for a few frames
- `src/rtmw.js` — RTMW3D and NLF as the tracker (on the local server or in the browser), MoveNet as the tracker, and the depth by bone lengths
- `tools/build-models.mjs` — BodyParts3D → web model: selection, thinning, joints, rig segments, skinning, packing
- `src/model.js` — loads and decompresses the model
- `src/rig.js` — pose, hand and face landmarks → one 3D transform per rig segment (limb depth and twist, spine, shoulder girdle, fingers, toes, head, trunk collision, girth fitting, smoothing)
- `src/face.js` — spreading the face landmarks' movement over the muscles of expression, and keeping them on the bone
- `src/guard.js` — throws out a pose the face model contradicts and carries the last good one instead
- `src/scene.js` — three.js drawing, muscle shape change, view turning, picking, highlights
- `src/muscles.js` — shortened/stretched state per muscle from joint angles and blendshapes
- `src/main.js` — camera, detection models (MediaPipe's holistic model, its separate pose, hand and face models, or RTMW3D or NLF with MediaPipe's face model), controls, hover/selection
- `src/demo.js` — synthetic landmarks for the demo animation
- `src/i18n.js` — secondary-language names (zh-TW), part types, browser language detection

## Limitations

- The model is one person's body (the atlas's), scaled to yours segment by segment. Limb thickness is fitted to the silhouette but trunk depth and the build of individual muscles are not; the swelling of a working muscle is a fixed proportion of its size.
- Depth comes from a single camera: a limb pointing straight at the lens, or a segment much shorter or longer than the atlas's proportions, is placed approximately, and which way a foreshortened limb leans relies on the pose model's rough depth. The overlay has no perspective, so feet seen from above look tipped downward.
- The pose model gives no landmarks along the spine, so its curve is inferred from the shoulders, hips and head: the ribcage itself does not flex, and a forward bend cannot be told from a backward one unless the pose model's depth says so clearly. The shoulder blade follows the shoulder joint but does not rotate on the ribcage on its own.
- The muscles of expression follow the skin landmarks over them, in the plane of the face only (the landmarks' depth is too coarse to push a muscle inward). The neutral face is learnt as you go, so the first seconds, or a held expression, can read as neutral. The toes move together, not one by one, and only in response to a raised heel.
- Pronation is measured from the knuckle line, so it needs the hand model (or the pose model's rougher knuckles) to see the hand.
- Muscle state is inferred from posture (shortened vs lengthened) for the main movers only, not measured: an isometric contraction looks the same as a relaxed muscle.
- The atlas has very few ligaments and tendons, so that layer is sparse.
- When the hips are out of frame the pelvis is assumed to sit level below the shoulders, and the legs hang straight from it.

See [NOTES.md](NOTES.md) for how the rig decides things (skeleton tree and pivots, undoing the lens, how the head is sized), what was measured on real frames, and what was tried and dropped.
