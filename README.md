# Naked Mirror

A web page that analyses your pose from the camera in real time and draws the bones and muscles underneath. Currently covers the face, upper arm, elbow, forearm and hand.

Live: <https://buganini.github.io/naked-mirror/>

## Privacy

Camera frames and detection results never leave the page. All processing runs in your browser (MediaPipe Tasks Vision compiled to WebAssembly); there is no backend and no code that uploads anything. The only network requests are the one-way downloads of the page itself, the MediaPipe library (jsDelivr) and the model files (Google Storage).

## Features

- **Regions** — choose any combination of *Arms & hands* and *Face*; a region's models are only loaded and run while it is ticked.
- **Bones and muscles** — humerus, radius/ulna, carpals, metacarpals, phalanges, skull, mandible and teeth; deltoid, biceps, triceps, brachioradialis, forearm flexors/extensors, hand muscles, and the muscles of facial expression.
- **Muscle state colouring** — a muscle shifts toward red as it contracts and toward blue as it is stretched. Arm and hand states come from joint angles; face states come from the face model's blendshape scores.
- **Depth ordering** — segments are painted far to near using the landmarks' depth, and muscles go in front of or behind the bone depending on which side faces the camera.
- **Hover and select** — hover a bone or muscle to see its name; click it to keep it outlined (click again or click empty space to clear).
- **Layers** — toggle video, bones, muscles and landmarks. Muscle opacity: the button (or the `M` key) cycles 100% → 60% → 30%; the slider fine-tunes it.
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
- `src/main.js` — camera, model loading, controls, hover/selection
- `src/demo.js` — synthetic landmarks for the demo animation

## Limitations

- Shapes are schematic, not anatomical renderings: bones are capsules, most muscles are single spindles or flat sheets, and several groups are merged (for example the forearm flexors and extensors).
- Positions are 2D approximations driven by landmarks; muscle thickness is a fixed proportion of body size, not the actual body shape.
- Muscle state is inferred from posture (shortened vs lengthened), not measured: an isometric contraction looks the same as a relaxed muscle.
- The face is always painted behind the arms and hands.
