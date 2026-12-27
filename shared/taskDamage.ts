import type { PlantType } from '../src/td/types.js';

export type PlantDamageTotals = Partial<Record<PlantType, number>>;
export type BattleDamageReport = { plantDamage: PlantDamageTotals; damageWeekKey: string; gameTime: number };
export const MAX_REPORTED_DAMAGE = 1e12;

export function getTaskWeekKey(now = new Date()) {
  const beijing = new Date(now.getTime() + 8 * 3600000);
  beijing.setUTCHours(0, 0, 0, 0);
  beijing.setUTCDate(beijing.getUTCDate() - (beijing.getUTCDay() + 6) % 7);
  return beijing.toISOString().slice(0, 10);
}

export function addPlantDamage(totals: PlantDamageTotals, plant: PlantType | undefined, damage: number) {
  if (!plant || !Number.isFinite(damage) || damage <= 0) return;
  totals[plant] = Math.min(MAX_REPORTED_DAMAGE, (totals[plant] ?? 0) + damage);
}
