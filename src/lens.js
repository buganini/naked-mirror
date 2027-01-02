// The camera's angle of view, measured instead of guessed. The estimator is unperspector
// (https://github.com/buganini/unperspector), loaded from its own page: it follows points on whatever
// moves in front of the camera and works the focal length out of how they move, so the figure gets
// better the longer the camera runs. Until it has seen enough, and if it cannot be loaded at all, the
// lens is taken to be a typical webcam's.
const MODULE = 'https://buganini.github.io/unperspector/src/unperspector.js';
export const ASSUMED = 60; // degrees across, before anything is known
const WIDTH = 480; // the estimator is shown the picture this wide
const ENOUGH = 40; // frame pairs before its answer is used
const PLENTY = 400; // and after this many it is left alone, to spare the time
const [LOW, HIGH] = [40, 100]; // an answer outside this is not a webcam's, and is not believed
// How much the lens bends the picture (unperspector's division model; negative is barrel, 0 is none).
// The estimator does not measure it unless asked to, since its figure for it is not yet to be trusted, so
// it is 0 unless the page's address gives one for a lens that is known: ?lambda=-0.12
const GIVEN = Number(new URLSearchParams(location.search).get('lambda')) || 0;

export function createLens() {
  const small = document.createElement('canvas');
  const context = small.getContext('2d', { willReadFrequently: true });
  let estimator = null;
  let failed = false;
  let frames = 0;
  let pairs = 0;
  let measured = null; // degrees across, once believed
  let latest = null; // the estimator's own figure, believed or not
  let shown = ASSUMED; // what is handed out: eased toward `measured`, so the figure does not jump

  import(MODULE).then(
    ({ Unperspector }) => (estimator = new Unperspector()),
    (err) => {
      failed = true;
      console.warn('The lens estimator could not be loaded; the lens is taken to see 60° across', err);
    },
  );

  return {
    // A camera frame as it comes (not mirrored). Every other one is looked at: the points are followed
    // just as well, at half the cost.
    feed(source, w, h, seconds) {
      if (!estimator || pairs >= PLENTY || frames++ % 2) return;
      small.width = WIDTH;
      small.height = Math.round((WIDTH * h) / w);
      context.drawImage(source, 0, 0, small.width, small.height);
      const answer = estimator.push(context.getImageData(0, 0, small.width, small.height).data, small.width, small.height, seconds);
      if (!answer) return;
      pairs = answer.pairs;
      latest = answer.hfov;
      if (pairs >= ENOUGH && answer.hfov >= LOW && answer.hfov <= HIGH) measured = answer.hfov;
    },
    // Degrees across, to draw and solve with. Called once a frame.
    fov() {
      shown += ((measured ?? ASSUMED) - shown) * 0.05;
      return Math.round(shown * 10) / 10;
    },
    // The lens's bend, to straighten the landmarks with and to bend the drawing back by
    lambda: () => GIVEN,
    // For the line that says what is at work: whether the figure is measured, and from how much
    // (and for Copy frame: the estimator's own figure, which `fov` is eased toward, and whether it loaded)
    state: () => ({ measured: measured !== null, pairs, failed, loaded: !!estimator, estimate: latest }),
    // A different camera is a different lens
    reset() {
      estimator?.reset();
      frames = pairs = 0;
      measured = null;
      latest = null;
      shown = ASSUMED;
    },
  };
}
