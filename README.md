# Naked Mirror

A web page that analyses your pose from the camera in real time and draws the bones and muscles underneath. Covers the whole body: face, trunk, arms and hands, legs and feet.

Live: <https://buganini.github.io/naked-mirror/>

## Privacy

Camera frames and detection results never leave the page. All processing runs in your browser (MediaPipe Tasks Vision compiled to WebAssembly); there is no backend and no code that uploads anything. The only network requests are the one-way downloads of the page itself, the MediaPipe library (jsDelivr) and the model files (Google Storage).

## Features

- **Regions** — choose any combination of *Arms & hands*, *Torso*, *Legs & feet* and *Face*; a model is only loaded and run while a region that needs it is ticked.
- **Bones** — each one is its own named, selectable piece: cranium, frontal, parietal, temporal, zygomatic, nasal, maxilla and mandible, drawn as a skull (vault above the hairline, round orbits, pear-shaped nasal opening, cheekbones) rather than as the outline of the face; the 24 vertebrae (C1–L5), sacrum and coccyx; 12 ribs per side and the three parts of the sternum; clavicles, scapulae and hip bones; the long bones of the limbs; the eight carpals, the metacarpals and every finger phalanx; the seven tarsals, the metatarsals and every toe phalanx.
- **A spine that bends** — the spine is a curve that leaves the pelvis square to the hip line and meets the neck square to the shoulder line, so leaning or shifting the shoulders over the hips bends it, and the vertebrae, ribs and sternum follow. The neck curves the same way between the shoulders and the head.
- **Muscles** — the muscles of facial expression and mastication; pectoralis, rectus abdominis, obliques, serratus, trapezius, latissimus, erector spinae; deltoid, biceps, brachialis, triceps and the individual forearm flexors and extensors; thenar, hypothenar, lumbrical and interosseous muscles of the hand; glutes, quadriceps, hamstrings, adductors, the calf and shin muscles, and the dorsal and plantar muscles of the foot.
- **Deep muscles** — the layer under the superficial one is drawn too and shows through as muscle opacity is lowered: intercostals, internal oblique, transversus abdominis, psoas and iliacus, pectoralis minor, rhomboids, the rotator cuff, quadratus lumborum, gluteus minimus, vastus intermedius, the deep calf flexors, and the deep forearm muscles.
- **Ligaments** — a separate layer: collateral and annular ligaments of the elbow, wrist retinacula, finger collaterals, shoulder, spine, sacroiliac, inguinal and iliofemoral ligaments, the cruciate, collateral and patellar ligaments of the knee, and the ankle ligaments.
- **Front and back views** — the trunk and legs show their front or back muscles depending on whether you face the camera.
- **Muscle state colouring** — a muscle shifts toward red as it contracts and toward blue as it is stretched. Limb and trunk states come from joint angles; face states come from the face model's blendshape scores.
- **Depth ordering** — segments are painted far to near using the landmarks' depth, and muscles go in front of or behind the bone depending on which side faces the camera.
- **Hover and select** — hover a bone, muscle, tendon or ligament to see its name; click it to keep it outlined (click again or click empty space to clear). Long tendons are named separately from their muscle belly. The tooltip's second line says what the part is — bone, ligament, tendon, or skeletal muscle with its fibre arrangement (fusiform, pennate, convergent, circular/sphincter, …).
- **Secondary language** — names are in English, with a second language in brackets after them, for example `Biceps brachii · left (左肱二頭肌)`. It is picked from the browser's language and can be changed or turned off. Traditional Chinese (zh-TW) is the only one so far.
- **Pause** — the Pause button (or Space) freezes the camera frame or the demo so parts can be hovered and selected without holding still; layers, regions and opacity keep working on the frozen frame.
- **Layers** — toggle video, bones, muscles, ligaments and landmarks. Muscle opacity: the button (or the `M` key) cycles 100% → 60% → 30%; the slider fine-tunes it.
- Switch between front and rear cameras. The page opens on a synthetic demo animation, so it can be explored without a camera.

## Run locally

```bash
python3 -m http.server 8731
```

Open <http://localhost:8731> (camera access requires localhost or HTTPS).

## Deploy to GitHub Pages

Fully static, no build step. Pushing to `main` runs `.github/workflows/pages.yml`, which deploys the repository root to GitHub Pages (Settings → Pages → Source: GitHub Actions).

The only thing the workflow changes is replacing `__VERSION__` in `index.html` with the commit hash, so the stylesheet and every script get a new URL per release and a plain reload always picks up the latest code. When adding a module under `src/`, list it in the import map in `index.html` too.

## Structure

- `src/draw.js` — vector helpers and drawing primitives (bones, spindle and sheet muscles, state colours)
- `src/anatomy.js` — arm and hand anatomy, depth sorting, renderer, hit-testing
- `src/face.js` — facial skeleton and muscles of expression
- `src/body.js` — trunk, pelvis, legs and feet
- `src/main.js` — camera, model loading, controls, hover/selection
- `src/demo.js` — synthetic landmarks for the demo animation
- `src/i18n.js` — secondary-language names (zh-TW) and browser language detection

## Limitations

- Shapes are schematic, not anatomical renderings: bones are capsules, most muscles are single spindles or flat sheets, and several groups are merged (for example the forearm flexors and extensors).
- Positions are 2D approximations driven by landmarks; muscle thickness is a fixed proportion of body size, not the actual body shape.
- Muscle state is inferred from posture (shortened vs lengthened), not measured: an isometric contraction looks the same as a relaxed muscle.
- The spine bends only sideways, in the image plane: bending forward or back and twisting are not shown, because the pose model gives no landmarks along the spine — its curve is interpolated from the shoulders, hips and head.
- Ligaments and tendons are placed from the same landmarks as the bones, at fixed anatomical proportions; they are not detected.
- Only front and back views are modelled; seen side-on, the trunk and legs are still drawn as one of the two.
- When the hips are out of frame the pelvis is assumed to sit level below the shoulders and to follow them only slowly, so the spine bends as the shoulders tilt or lean, but the amount is a guess.
- Without a visible trunk, the face is painted behind the arms and hands.
