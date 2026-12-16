import type { AtBaseModeType, AtModeConfig, AtRestrictions, CardLoadout, PlantType, TDState, TowerLevelMap } from './types';

export const DEFAULT_WHACK_A_MOLE_PLANTS: PlantType[] = ['sunflower', 'bottleGrass'];
export const DEFAULT_WHACK_A_MOLE_HAMMER_DAMAGE = 30;

export function getConveyorItemLevel(rating: number | undefined, unlocked: boolean, playerLevel?: number) {
  if (unlocked) return Math.max(1, Math.floor(playerLevel || 1));
  const validRating = typeof rating === 'number' && Number.isFinite(rating) ? rating : 2;
  return Math.max(1, Math.floor(validRating / 2));
}

export function getAtBaseModeType(config?: AtModeConfig | null): AtBaseModeType {
  const type = config?.type === 'phantom' ? config.phantom?.subMode : config?.type;
  switch (type) {
    case 'conveyor':
    case 'lastStand':
    case 'flexible':
    case 'whackAMole':
    case 'restricted':
      return type;
    default:
      return 'normal';
  }
}

export function isPhantomAtMode(config?: AtModeConfig | null) {
  return config?.type === 'phantom' || config?.phantomSpawn === true;
}

export function getAtRestrictions(config?: AtModeConfig | null): AtRestrictions | undefined {
  return getAtBaseModeType(config) === 'restricted' ? config?.restrictions : undefined;
}

export function getRestrictedCardPool(rules: AtRestrictions | undefined, owned: CardLoadout, elementless = false): CardLoadout {
  const pool = rules?.fixedCards ?? owned;
  return {
    plants: pool.plants.filter(plant => !rules?.bannedPlants?.includes(plant)),
    elements: elementless ? [] : pool.elements.filter(element => !rules?.bannedElements?.includes(element)),
  };
}

export function getRestrictedCardLevels(levels: TowerLevelMap, rules: AtRestrictions | undefined, owned: CardLoadout): TowerLevelMap {
  if (rules?.maxLevel == null && !rules?.fixedCards) return levels;
  const result = { ...levels };
  if (rules.fixedCards) {
    for (const plant of rules.fixedCards.plants) {
      if (plant !== 'pumpkinHead' && !owned.plants.includes(plant)) result[plant] = 1;
    }
    for (const element of rules.fixedCards.elements) {
      if (!owned.elements.includes(element)) result[`element:${element}`] = 1;
    }
  }
  const maxLevel = rules.maxLevel;
  return maxLevel == null ? result : Object.fromEntries(Object.entries(result).map(([key, level]) => [key, Math.min(level, maxLevel)]));
}

export function isPlantAtPlacementLimit(state: Pick<TDState, 'atModeConfig' | 'towers' | 'plantCovers'>, plant: PlantType) {
  const rules = getAtRestrictions(state.atModeConfig);
  if (!rules) return false;
  if (rules.maxTotalPlants != null && state.towers.length + state.plantCovers.length >= rules.maxTotalPlants) return true;
  const limit = rules.maxPerPlant?.[plant];
  if (limit == null) return false;
  const count = plant === 'pumpkinHead' ? state.plantCovers.length : state.towers.filter(tower => tower.type === plant).length;
  return count >= limit;
}
