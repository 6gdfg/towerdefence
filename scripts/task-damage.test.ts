import assert from 'node:assert/strict';
import test from 'node:test';
import { addPlantDamage, getTaskWeekKey } from '../shared/taskDamage';
import { createWeeklyDamageTasks, WEEKLY_ATTACKING_PLANTS } from '../shared/tasks';
import { useTDStore } from '../src/td/store';
import { MONSTER_BASE_STATS } from '../src/td/levels';
import type { Enemy, PlantType, Projectile } from '../src/td/types';

function target(extra: Partial<Enemy> = {}): Enemy {
  return { id: 'target', shape: 'circle', pos: { x: 5, y: 5 }, hp: 100, maxHp: 100,
    speed: 0, leakDamage: 1, pathId: 0, pathIndex: 0, t: 0.25, progress: 0.25, ...extra };
}
function reset() {
  useTDStore.getState().loadLevel({ startGold: 10000, lives: 20, waves: [{ groups: [{ type: 'circle', count: 1, interval: 100, level: 1 }] }] }, {
    path: [{ x: 0, y: 5 }, { x: 20, y: 5 }], size: { w: 22, h: 12 }, roadWidthCells: 1, plantGrid: [{ x: 5, y: 3 }],
  }, { allowedPlants: ['bottleGrass', 'bubbleTree', 'hotPepper', 'electricFlower', 'pentagram'], allowedElements: ['fire', 'wind'] });
  useTDStore.setState({ nextSkySunAt: null });
}
function projectile(from: PlantType, extras: Partial<Projectile> = {}): Projectile {
  return { id: 'shot', pos: { x: 5, y: 5 }, targetId: 'target', from, damage: 99999, speed: 100, ...extras };
}

test('weekly tasks choose distinct positive-cost attacking plants and inclusive 200 to 500 cost multiples', () => {
  for (const bound of ['min', 'max']) {
    const tasks = createWeeklyDamageTasks((min, max) => bound === 'min' ? min : max - 1);
    assert.equal(tasks.length, 2);
    assert.notEqual(tasks[0].plant, tasks[1].plant);
    for (const task of tasks) {
      const plant = WEEKLY_ATTACKING_PLANTS.find(plant => plant.id === task.plant)!;
      assert.ok(plant.cost > 0 && plant.damage > 0);
      assert.equal(task.target, plant.cost * (bound === 'min' ? 200 : 500));
    }
  }
  assert.ok(!WEEKLY_ATTACKING_PLANTS.some(plant => plant.id === 'sunflower' || plant.id === 'puffShroom' || plant.id === 'pumpkinHead'));
});
test('weekly rollover is Beijing Monday midnight and not the endless ranking Sunday', () => {
  assert.equal(getTaskWeekKey(new Date('2026-12-27T15:59:59Z')), '2026-12-21');
  assert.equal(getTaskWeekKey(new Date('2026-12-27T16:00:00Z')), '2026-12-28');
  assert.equal(getTaskWeekKey(new Date('2026-12-26T16:00:00Z')), '2026-12-21');
});
test('damage totals ignore invalid and unattributed damage', () => {
  const totals = {};
  for (const amount of [-1, NaN, Infinity, 0]) addPlantDamage(totals, 'bottleGrass', amount);
  addPlantDamage(totals, undefined, 100);
  assert.deepEqual(totals, {});
});
test('projectiles count real body and armor damage rather than overkill, attributed to the original plant', () => {
  reset();
  useTDStore.setState({ enemies: [target({ armorHp: 200, maxArmorHp: 200 })], projectiles: [projectile('bottleGrass')] });
  useTDStore.getState().update(0.01);
  assert.equal(useTDStore.getState().plantDamage?.bottleGrass, 300);
  assert.equal(useTDStore.getState().enemies.length, 0);
});
test('fire burn, electric splash and wind aura retain plant attribution', () => {
  reset();
  useTDStore.setState({ enemies: [target()], projectiles: [projectile('bottleGrass', { damage: 10, burnDamagePerSec: 5, burnDuration: 4 })] });
  useTDStore.getState().update(0.01);
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().plantDamage?.bottleGrass, 15);
  assert.equal(useTDStore.getState().enemies[0].burnSourcePlant, 'bottleGrass');
  reset();
  useTDStore.setState({ enemies: [target(), target({ id: 'other', pos: { x: 5.1, y: 5 } })],
    projectiles: [projectile('bottleGrass', { damage: 10, splashRadius: 2, splashPercent: 0.5 })] });
  useTDStore.getState().update(0.01);
  assert.equal(useTDStore.getState().plantDamage?.bottleGrass, 15);
  reset();
  useTDStore.getState().placeTower('electricFlower', { x: 5, y: 3 });
  useTDStore.getState().applyElement('wind', { x: 5, y: 3 });
  useTDStore.setState({ enemies: [target({ shape: 'tank', hp: MONSTER_BASE_STATS.tank.hp, maxHp: MONSTER_BASE_STATS.tank.hp })] });
  useTDStore.getState().update(0.1);
  assert.ok((useTDStore.getState().plantDamage?.electricFlower ?? 0) > 0);
});
test('ash explosions and bubble waves count their real damage while separate elements and monster explosions do not', () => {
  reset();
  useTDStore.getState().placeTower('hotPepper', { x: 5, y: 3 });
  useTDStore.setState({ enemies: [target()] });
  useTDStore.getState().update(0.6);
  assert.equal(useTDStore.getState().plantDamage?.hotPepper, 100);
  reset();
  useTDStore.getState().placeTower('bubbleTree', { x: 5, y: 3 });
  useTDStore.setState({ enemies: [target()] });
  useTDStore.getState().update(0.01);
  useTDStore.getState().update(0.3);
  assert.equal(useTDStore.getState().plantDamage?.bubbleTree, 15);
  reset();
  useTDStore.setState({ enemies: [target()], singleUseCasts: [{ id: 'fire', element: 'fire', level: 1, pos: { x: 5, y: 5 }, triggerTime: 0 }] });
  useTDStore.getState().update(0.01);
  assert.deepEqual(useTDStore.getState().plantDamage, {});
});
test('previous-week counters reset before recording new damage and new games reset totals', () => {
  reset();
  useTDStore.setState({ damageWeekKey: '2000-01-03', plantDamage: { bottleGrass: 1000 }, enemies: [target()], projectiles: [projectile('bottleGrass')] });
  useTDStore.getState().update(0.01);
  assert.equal(useTDStore.getState().plantDamage?.bottleGrass, 100);
  assert.equal(useTDStore.getState().damageWeekKey, getTaskWeekKey());
  reset();
  assert.deepEqual(useTDStore.getState().plantDamage, {});
});
