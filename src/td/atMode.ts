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
      return type;
    default:
      return 'normal';
  }
}

export function isPhantomAtMode(config?: AtModeConfig | null) {
  return config?.type === 'phantom' || config?.phantomSpawn === true;
}

export function getAtRestrictions(config?: AtModeConfig | null): AtRestrictions | undefined {
  return config?.restrictions;
}

export function getRestrictions(config: { restrictions?: AtRestrictions; atModeConfig?: AtModeConfig | null }): AtRestrictions | undefined {
  return config.restrictions ?? getAtRestrictions(config.atModeConfig);
}

export function getModeCardPool(config: AtModeConfig | null | undefined, owned: CardLoadout): CardLoadout {
  switch (getAtBaseModeType(config)) {
    case 'conveyor': {
      const pool = config?.conveyor?.pool;
      if (!pool?.length) return owned;
      return { plants: [...new Set(pool.flatMap(item => item.kind === 'plant' ? [item.id] : []))],
        elements: [...new Set(pool.flatMap(item => item.kind === 'element' ? [item.id] : []))] };
    }
    case 'lastStand': return { ...owned, plants: owned.plants.filter(plant => plant !== 'sunflower' && !config?.lastStand?.bannedPlants?.includes(plant)) };
    case 'whackAMole': return { ...owned, plants: config?.whackAMole?.plants?.length ? config.whackAMole.plants : DEFAULT_WHACK_A_MOLE_PLANTS };
    default: return owned;
  }
}

export function getRestrictedCardPool(rules: AtRestrictions | undefined, owned: CardLoadout, elementless = false, mode?: AtModeConfig | null): CardLoadout {
  const modePool = getModeCardPool(mode, owned);
  const pool = rules?.fixedCards ?? modePool;
  const modeType = getAtBaseModeType(mode);
  const modeLimitsPlants = modeType === 'conveyor' || modeType === 'whackAMole';
  const modeLimitsElements = modeType === 'conveyor';
  return {
    plants: pool.plants.filter(plant => !rules?.bannedPlants?.includes(plant)
      && (modeType !== 'lastStand' || (plant !== 'sunflower' && !mode?.lastStand?.bannedPlants?.includes(plant)))
      && (!modeLimitsPlants || modePool.plants.includes(plant))),
    elements: elementless ? [] : pool.elements.filter(element => !rules?.bannedElements?.includes(element) && (!modeLimitsElements || modePool.elements.includes(element))),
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

export function isPlantAtPlacementLimit(state: Pick<TDState, 'atModeConfig' | 'restrictions' | 'towers' | 'plantCovers'>, plant: PlantType) {
  const rules = getRestrictions(state);
  if (!rules) return false;
  if (rules.maxTotalPlants != null && state.towers.length + state.plantCovers.length >= rules.maxTotalPlants) return true;
  const limit = rules.maxPerPlant?.[plant];
  if (limit == null) return false;
  const count = plant === 'pumpkinHead' ? state.plantCovers.length : state.towers.filter(tower => tower.type === plant).length;
  return count >= limit;
}
