import type { AtModeConfig, AtRestrictions, SpecialEnemyConfig, WaveDef } from '../src/td/types.js';

export type BalanceLabLevelDraft = {
  sourceLevelId: string;
  levelNumber: number;
  levelName: string;
  contributor?: string;
  difficulty: 'EZ' | 'HD' | 'IN' | 'AT';
  rating: number;
  mapId: number;
  mapName: string;
  startGold: number;
  lives: number;
  autoStartFirstWave: boolean;
  firstWaveDelaySec: number;
  waves: WaveDef[];
  atModeConfig?: AtModeConfig;
  restrictions?: AtRestrictions;
  specialEnemyConfig?: SpecialEnemyConfig;
  unlockRewards?: string[];
};

export const RATING_FORMAT_ERROR = '定数必须填写一位小数且至少为 1.0，例如 9.0 或 16.4。';

export function parseRatingText(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*\.\d$/.test(value)) return null;
  const rating = Number(value);
  return Number.isFinite(rating) && rating.toFixed(1) === value ? rating : null;
}

export function formatLevelRating(rating: number | undefined, detailed = true) {
  if (rating == null || !Number.isFinite(rating)) return '-';
  return detailed ? rating.toFixed(1) : String(Math.floor(rating));
}

export function stringifyLevelDraft<T extends { rating?: unknown }>(draft: T) {
  const { rating } = draft;
  const json = JSON.stringify(draft, null, 2);
  if (typeof rating !== 'number' || !Number.isFinite(rating)) return json;
  return json.replace(/^(  "rating": )[^,\n]+/m, (_, prefix: string) => prefix + rating.toFixed(1));
}

export function formatLevelDraftSource<T extends { rating?: unknown }>(draft: T) {
  return `import type { BalanceLabLevelDraft } from './BalanceLabPage';\n\nexport const BALANCE_LAB_LEVEL_DRAFT: BalanceLabLevelDraft = ${stringifyLevelDraft(draft)};\n`;
}

export function readLevelDraftSource(source: string) {
  const declaration = /export\s+const\s+BALANCE_LAB_LEVEL_DRAFT\b[^=]*=\s*\{/.exec(source);
  if (!declaration) throw new Error('没有找到 BALANCE_LAB_LEVEL_DRAFT 关卡对象');
  const start = declaration.index + declaration[0].length - 1;
  const json = source.slice(start);
  let depth = 0;
  let ratingText: string | null = null;
  let ratingKeys = 0;
  // Keep the original number spelling alongside the parsed numeric rating.
  for (const token of json.matchAll(/"(?:[^"\\]|\\[\s\S])*"|[{}\[\]]/g)) {
    const value = token[0];
    const offset = token.index! + value.length;
    if (value === '{' || value === '[') depth += 1;
    else if (value === '}' || value === ']') depth -= 1;
    else if (depth === 1 && JSON.parse(value) === 'rating') {
      const property = /^\s*:\s*([^\s,}]+)/.exec(json.slice(offset));
      if (property) {
        ratingKeys += 1;
        ratingText = property[1];
      }
    }
    if (depth === 0) {
      const draft = JSON.parse(json.slice(0, offset)) as Record<string, unknown>;
      return { draft, ratingText: ratingKeys === 1 ? ratingText : null };
    }
  }
  throw new Error('关卡对象没有正确结束');
}
