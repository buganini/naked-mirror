# Naked Mirror

A web page that analyses your pose from the camera in real time and puts a real 3D anatomical model — bones, cartilage, muscles — on top of you, moving as you move. Covers the whole body: head, trunk, arms and hands down to each finger bone, legs and feet.

Live: <https://buganini.github.io/naked-mirror/>

## Privacy

Camera frames and detection results never leave the page. All processing runs in your browser (MediaPipe Tasks Vision compiled to WebAssembly, three.js for drawing); there is no backend and no code that uploads anything. The only network requests are one-way downloads: the page itself and its anatomy model, the MediaPipe, three.js and compress-utils libraries (jsDelivr), and the detection models (Google Storage).

## Features

- **A real anatomical model** — 715 separate parts from the BodyParts3D atlas: 207 bones, 41 cartilages and intervertebral discs, 28 teeth, 425 muscles (deep layers included, each head of a muscle its own part) and a few tendons, ligaments and membranes.
- **Posed in 3D from the camera** — every limb segment gets its full 3D orientation from the pose landmarks: how far it leans toward or away from the camera is worked out from how much shorter than its real length it looks, and its twist from the next joint along (the forearm for the upper arm, the knuckles for the forearm, the foot for the shank). Muscles therefore stay on their own side of the bone: the biceps is always in front of the humerus, the triceps behind.
- **Fingers** — with the hand model running, each phalanx follows its own landmarks, so a fist is a fist.
- **Muscles follow the bones** — every vertex of a muscle is tied to the bones nearest to it in the atlas, so a belly stays wrapped round its bone, its far end goes with the bone it inserts on, and the part crossing the joint blends between the two. The vertebrae of the neck and lower back are shared between the segments above and below, so the spine bends rather than hinging.
- **Arms stay out of the body** — a hand or forearm that the depth estimate would put inside the trunk is moved toward the camera until it is clear.
- **Turn the view** — drag to walk around the body and see it from the side or the back (the picture behind is dimmed while it no longer lines up); *Front view* snaps back to the camera's view.
- **Muscle state colouring** — a muscle shifts toward red as it shortens and toward blue as it is stretched. Limb states come from joint angles; jaw and face states from the face model's blendshape scores.
- **Hover and select** — hover a part to see its name; click it to keep it highlighted (click again or click empty space to clear). The tooltip's second line says what the part is — bone, cartilage, tooth, ligament/tendon, or skeletal muscle with its fibre arrangement where that is clear-cut.
- **Secondary language** — names are in English, with a second language in brackets after them, for example `Long head of biceps brachii · left (左肱二頭肌長頭)`. It is picked from the browser's language and can be changed or turned off. Traditional Chinese (zh-TW) is the only one so far.
- **Regions** — choose any combination of *Arms & hands*, *Torso*, *Legs & feet* and *Face*.
- **Layers** — toggle video, bones, cartilage, muscles, ligaments & tendons, and landmarks. Muscle opacity: the button (or the `M` key) cycles 100% → 60% → 30%; the slider fine-tunes it.
- **Pause** — the Pause button (or Space) freezes the camera frame or the demo so the body can be turned and its parts hovered without holding still.
- Switch between front and rear cameras. The page opens on a synthetic demo animation, so it can be explored without a camera.

## Anatomy data

The 3D model is **BodyParts3D**, © The Database Center for Life Science (DBCLS), licensed under [CC Attribution-Share Alike 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en).

- Release: BodyParts3D 3.0, polygon-reduced OBJ set `BodyParts3D_3.0_obj_99.zip` (934 parts named by FMA id), with `parts_list_e.txt` and `conventional_part_of.txt` for the names and the part-of tree
- Source: <https://dbarchive.biosciencedbc.jp/data/bodyparts3d/20110915/> — project page <https://lifesciencedb.jp/bp3d/>
- SHA-256 of the archive as downloaded in December 2026: `5ca7f9c4e1663174dfedc8d5a4e8f7efdc7779fd3df307c2c85a4f768ccc5edc`
- Reference: Mitsuhashi N, Fujieda K, Tamura T, Kawamoto S, Takagi T, Okubo K. *BodyParts3D: 3D structure database for anatomical concepts.* Nucleic Acids Res. 2009;37:D782–D785.

The model files are **not in this repository**. `tools/build-models.mjs` downloads the release and derives them; the derived files are a modified form of BodyParts3D and carry the same licence. What the script changes: it keeps the skeletal and muscular parts (organs, vessels, nerves, eyes and gums are left out), thins every mesh by vertex clustering (about 4.4 million triangles down to 1 million), stores positions as 16-bit numbers, works out joint centres from the bones, gives every vertex its skinning weights, and packs the result into `models/anatomy.json` (index, 0.14 MB) and `models/anatomy.bin.zst` (9.7 MB, 5.3 MB after Zstandard at level 19). The browser decompresses it with [compress-utils](https://github.com/dupontcyborg/compress-utils) (its decompress-only zstd build).

## Run locally

Build the model once (needs Node 18+, `unzip`, and optionally `zstd`; downloads 134 MB into `.cache/`):

```bash
node tools/build-models.mjs
```

Then serve the folder:

```bash
python3 -m http.server 8731
```

Open <http://localhost:8731> (camera access requires localhost or HTTPS).

## Deploy to GitHub Pages

Pushing to `main` runs `.github/workflows/pages.yml` (Settings → Pages → Source: GitHub Actions). It builds the anatomy model with the script above (the downloaded release is cached between runs), replaces `__VERSION__` in `index.html` with the commit hash so every script, the stylesheet and the model get a new URL per release, and deploys the page. When adding a module under `src/`, list it in the import map in `index.html` too.

## Structure

- `tools/build-models.mjs` — BodyParts3D → web model: selection, thinning, joints, rig segments, skinning, packing
- `src/model.js` — loads and decompresses the model
- `src/rig.js` — pose and hand landmarks → one 3D transform per rig segment (limb depth, twist, fingers, trunk collision, smoothing)
- `src/scene.js` — three.js drawing, view turning, picking, highlights
- `src/muscles.js` — shortened/stretched state per muscle from joint angles and blendshapes
- `src/main.js` — camera, detection models, controls, hover/selection
- `src/demo.js` — synthetic landmarks for the demo animation
- `src/i18n.js` — secondary-language names (zh-TW), part types, browser language detection

## Limitations

- The model is one person's body (the atlas's), scaled to yours segment by segment; it does not take your build, and muscles do not bulge or thin as they work.
- Depth comes from a single camera: a limb pointing straight at the lens, or a segment much shorter or longer than the atlas's proportions, is placed approximately, and which way a foreshortened limb leans relies on the pose model's rough depth. The overlay has no perspective, so feet seen from above look tipped downward.
- The trunk is two rigid blocks (chest and pelvis) with the lower back blended between them; it follows a sideways lean and a twist of shoulders against hips, but bending forward only shows as a shorter trunk. The shoulder blades and collarbones do not glide: they move with the chest.
- The head is turned by the ears and nose of the pose model; expressions change muscle colours but do not deform the face, apart from the jaw opening.
- Muscle state is inferred from posture (shortened vs lengthened) for the main movers only, not measured: an isometric contraction looks the same as a relaxed muscle.
- The atlas has very few ligaments and tendons, so that layer is sparse.
- When the hips are out of frame the pelvis is assumed to sit level below the shoulders, and the legs hang straight from it.
