export const RESULT_WIDTH = 1440;
export const RESULT_HEIGHT = 810;

const unit = RESULT_WIDTH / 2;
const slope = Math.PI / 12;
const coverWidth = 0.076 * 13 * 1.052 * unit;
const coverHeight = 0.076 * 7 * 1.22 * unit;
const cover = {
  left: (1 - 0.372) * unit - coverWidth / 2,
  top: RESULT_HEIGHT / 2 - 0.002 * unit - coverHeight / 2,
  width: coverWidth,
  height: coverHeight,
};
const score = {
  left: cover.left + cover.width - 0.053 * unit,
  top: cover.top,
  width: cover.width * 0.782,
  height: cover.height / 2,
};
const gap = cover.height / 15.2;
const stepLeft = 4 * gap * slope;
const accuracy = { left: score.left - stepLeft, top: score.top + score.height + gap,
  width: score.width - 5 * gap * slope, height: 2.8 * gap };

// World coordinates use the screen half-width for both axes.
export const RESULT_LAYOUT = {
  illustration: cover,
  score,
  accuracy,
  statistics: { ...accuracy, left: accuracy.left - stepLeft, top: accuracy.top + accuracy.height + gap },
} as const;

// One sampled easing per curve keeps the animation on the compositor.
function easing(fn: (progress: number) => number) {
  return `linear(${Array.from({ length: 61 }, (_, frame) => fn(frame / 60).toFixed(8)).join(', ')})`;
}

const remaining = (power: number) => easing(progress => 1 - (1 - progress) ** power);
export const RESULT_EASING = {
  '--result-main-ease': easing(progress => (1.15 ** 10 - (1.15 - progress) ** 10) / (1.15 ** 10 - 0.15 ** 10)),
  '--result-panel-ease': remaining(2),
  '--result-retry-ease': remaining(7),
  '--result-next-ease': remaining(5),
  '--result-rank-ease': easing(progress => progress ** 3),
};
