import type { WaveDef } from '../../src/td/types';

export type Judgement = 'perfect' | 'miss';
export type ScoreState = {
  total: number;
  perfect: number;
  miss: number;
  combo: number;
  maxCombo: number;
  displayCombo: number;
};
export type Rank = 'phi' | 'blueV' | 'V' | 'S' | 'A' | 'B' | 'C' | 'F';
export type ChestCounts = Partial<Record<'common' | 'rare' | 'epic' | 'legendary', number>>;
export type ResultData = {
  score: ScoreState;
  duration: number;
  won: boolean;
  endLives: number;
  maxLives: number;
  experience: number;
  gold: number;
  chests: ChestCounts;
};
export type Preset = 'phi' | 'blueV' | 'brokenCombo' | 'lateMiss' | 'failed';

export function countConfiguredEnemies(waves: readonly WaveDef[]) {
  return waves.reduce((sum, wave) => sum + wave.groups.reduce((count, group) => count + group.count, 0), 0);
}

export function createScore(total: number): ScoreState {
  return { total, perfect: 0, miss: 0, combo: 0, maxCombo: 0, displayCombo: 0 };
}

export function recordJudgement(state: ScoreState, judgement: Judgement, summoned = false): ScoreState {
  if (summoned) return {
    ...state,
    displayCombo: judgement === 'perfect' ? state.displayCombo + 1 : 0,
    combo: judgement === 'miss' ? 0 : state.combo,
  };
  if (state.perfect + state.miss >= state.total) return state;
  if (judgement === 'miss') return { ...state, miss: state.miss + 1, combo: 0, displayCombo: 0 };
  const combo = state.combo + 1;
  return {
    ...state, perfect: state.perfect + 1, combo,
    maxCombo: Math.max(state.maxCombo, combo), displayCombo: state.displayCombo + 1,
  };
}

export function calculateScore(state: ScoreState) {
  if (state.total === 0) return 0;
  return Math.round((900_000 * state.perfect + 100_000 * state.maxCombo) / state.total);
}

export function calculateAccuracy(state: ScoreState) {
  return state.total === 0 ? 0 : state.perfect / state.total;
}

export function getRank(result: Pick<ResultData, 'score' | 'won' | 'endLives' | 'maxLives'>): Rank {
  if (result.won && result.score.total > 0 && result.score.perfect === result.score.total) return 'phi';
  if (result.won && result.score.miss > 0 && result.endLives >= result.maxLives) return 'blueV';
  const score = calculateScore(result.score);
  if (score >= 980_000) return 'V';
  if (score >= 960_000) return 'S';
  if (score >= 930_000) return 'A';
  if (score >= 850_000) return 'B';
  if (score >= 800_000) return 'C';
  return 'F';
}

export function formatScore(state: ScoreState) {
  return String(calculateScore(state)).padStart(7, '0');
}

export function formatChests(chests: ChestCounts) {
  const types = ['common', 'rare', 'epic', 'legendary'] as const;
  const labels = { common: 'N', rare: 'R', epic: 'E', legendary: 'L' };
  return types.filter(type => (chests[type] ?? 0) > 0).map(type => `${chests[type]}${labels[type]}`).join('') || '0';
}

export function formatDuration(seconds: number) {
  const time = Math.floor(seconds);
  return `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(time % 60).padStart(2, '0')}`;
}

export function createJudgements(total: number, preset: Preset): Judgement[] {
  const misses = preset === 'phi' ? []
    : preset === 'blueV' ? [Math.floor(total * 0.47)]
    : preset === 'lateMiss' ? [Math.max(0, total - 3)]
    : preset === 'failed' ? Array.from({ length: Math.ceil(total * 0.15) }, (_, index) => Math.floor(total * 0.5) + index)
    : [Math.floor(total * 0.45), Math.floor(total * 0.75)];
  const missIndexes = new Set(misses);
  const count = preset === 'failed' ? Math.ceil(total * 0.65) : total;
  return Array.from({ length: count }, (_, index) => missIndexes.has(index) ? 'miss' : 'perfect');
}

export function createPresetResult(total: number, preset: Preset, lives: number, duration: number): ResultData {
  const score = createJudgements(total, preset).reduce((state, judgement) => recordJudgement(state, judgement), createScore(total));
  const won = preset !== 'failed';
  return {
    score, duration, won, maxLives: lives,
    endLives: preset === 'failed' ? 0 : preset === 'blueV' ? lives : Math.max(1, lives - score.miss),
    experience: 0, gold: 0, chests: {},
  };
}
