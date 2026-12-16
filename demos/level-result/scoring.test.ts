import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateAccuracy, calculateScore, createScore, formatChests, getRank, recordJudgement } from './scoring';

test('a broken combo earns 90% until it exceeds the previous maximum', () => {
  let state = createScore(100);
  for (let index = 0; index < 30; index++) state = recordJudgement(state, 'perfect');
  assert.equal(calculateScore(state), 300000);
  state = recordJudgement(state, 'miss');
  assert.equal(calculateScore(state), 300000);
  for (let index = 0; index < 30; index++) {
    const before = calculateScore(state);
    state = recordJudgement(state, 'perfect');
    assert.equal(calculateScore(state) - before, 9000);
  }
  const before = calculateScore(state);
  state = recordJudgement(state, 'perfect');
  assert.equal(calculateScore(state) - before, 10000);
  assert.equal(calculateAccuracy(state), 0.61);
  assert.equal(state.maxCombo, 31);
});

test('summoned enemies affect the display combo without awarding extra score or accuracy', () => {
  let state = createScore(3);
  state = recordJudgement(state, 'perfect');
  state = recordJudgement(state, 'perfect', true);
  assert.equal(state.displayCombo, 2);
  assert.equal(calculateScore(state), 333333);
  state = recordJudgement(state, 'miss', true);
  assert.equal(state.displayCombo, 0);
  assert.equal(state.combo, 0);
  assert.equal(state.miss, 0);
  state = recordJudgement(state, 'perfect');
  state = recordJudgement(state, 'perfect');
  assert.ok(calculateScore(state) <= 1000000);
  assert.equal(calculateAccuracy(state), 1);
  assert.equal(recordJudgement(state, 'perfect'), state);
});

test('full-health recovery has blue V priority, while score thresholds apply to other clears', () => {
  const base = { won: true, endLives: 9, maxLives: 10 };
  const state = { ...createScore(1000), perfect: 1000, maxCombo: 1000 };
  assert.equal(getRank({ ...base, score: state }), 'phi');
  const recovered = { ...state, perfect: 500, miss: 500, maxCombo: 50 };
  assert.equal(getRank({ ...base, endLives: 10, score: recovered }), 'blueV');
  for (const [score, rank] of [[980000, 'V'], [960000, 'S'], [930000, 'A'], [900000, 'B'], [850000, 'B'], [800000, 'C'], [799999, 'F']] as const) {
    assert.equal(getRank({ ...base, score: { ...createScore(1000000), perfect: score, maxCombo: score } }), rank);
  }
  assert.equal(formatChests({ common: 1, epic: 2 }), '1N2E');
  assert.equal(formatChests({ rare: 2, legendary: 1 }), '2R1L');
});
