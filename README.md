# Naked Mirror

A web page that analyses your pose from the camera in real time and draws the bones and muscles underneath. Currently covers the upper arm, elbow, forearm and hand.

- Fully static, no build step. Detection uses MediaPipe Tasks Vision (Pose + Hand Landmarker), loaded from a CDN.
- Video is processed in the browser only; nothing is uploaded.

Live: <https://buganini.github.io/naked-mirror/>

## Run locally

```bash
python3 -m http.server 8731
```

Open <http://localhost:8731> (camera access requires localhost or HTTPS). Append `?demo` to see a synthetic demo animation without a camera.

## Controls

- Toggle the video, bone, muscle and landmark layers.
- Muscle opacity: the button (or the `M` key) cycles 100% → 60% → 30%; the slider fine-tunes it.
- Switch between front and rear cameras.

## Deploy to GitHub Pages

Push to GitHub, then in Settings → Pages choose Deploy from a branch → `main` / `(root)`.

## Structure

- `src/anatomy.js` — draws bones and muscles from landmarks
- `src/main.js` — camera, model loading, main loop
- `src/demo.js` — synthetic landmarks for the demo animation

## Limitations

Everything is a 2D approximation: which side a muscle sits on is inferred from the elbow's bend direction, and muscle thickness is a fixed proportion of shoulder width and arm length rather than the actual body shape.
