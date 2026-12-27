import { BASE_PLANTS_CONFIG } from '../src/td/plants.js';
import type { PlantType } from '../src/td/types.js';

export type TaskReward = { coins: number; coinsMax?: number; experience: number; diamonds: number };
export type TaskId = 'dailySignIn' | 'levelClear' | 'chestOpen' | 'gardenHarvest' | 'weeklyDamage0' | 'weeklyDamage1';
export const WEEKLY_DAMAGE_REWARD: TaskReward = { coins: 20000, diamonds: 8, experience: 50 };
export const GARDEN_HARVEST_REWARD: TaskReward = { coins: 500, diamonds: 0, experience: 0 };
export const WEEKLY_ATTACKING_PLANTS = Object.values(BASE_PLANTS_CONFIG).filter(plant => plant.damage > 0 && plant.cost > 0);
export type DamageTask = { plant: PlantType; target: number; progress: number; claimed: boolean };

export function createWeeklyDamageTasks(randomInt: (min: number, max: number) => number): DamageTask[] {
  const pool = [...WEEKLY_ATTACKING_PLANTS];
  return Array.from({ length: 2 }, () => {
    const [plant] = pool.splice(randomInt(0, pool.length), 1);
    return { plant: plant.id, target: plant.cost * randomInt(200, 501), progress: 0, claimed: false };
  });
}

