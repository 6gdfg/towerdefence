import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHEST_SHARD_REWARD_POOL, pickChestShardReward } from '../shared/rewards';
import { ELEMENT_ITEM_IDS, NON_UPGRADEABLE_PLANT_ITEMS, PLANT_ITEM_IDS } from '../shared/unlocks';
import { BASE_PLANTS_CONFIG, getPlantStatsForLevel } from '../src/td/plants';

test('the legendary direct-unlock pool includes every configured plant exactly once, including non-upgradeable plants', () => {
  assert.deepEqual([...PLANT_ITEM_IDS].sort(), Object.keys(BASE_PLANTS_CONFIG).sort());
  assert.equal(new Set(PLANT_ITEM_IDS).size, PLANT_ITEM_IDS.length);
  assert.ok(PLANT_ITEM_IDS.includes('pumpkinHead'));
  assert.ok(PLANT_ITEM_IDS.includes('bubbleTree'));
});

test('machine gun damage starts at fifteen and retains its level scaling', () => {
  assert.equal(BASE_PLANTS_CONFIG.machineGun.damage, 15);
  assert.equal(getPlantStatsForLevel('machineGun', 1)?.damage, 15);
  assert.equal(getPlantStatsForLevel('machineGun', 10)?.damage, 21.75);
});

test('the shared chest pool includes each upgradeable plant and every element exactly once', () => {
  const expected = [...PLANT_ITEM_IDS.filter(id => !(NON_UPGRADEABLE_PLANT_ITEMS as readonly string[]).includes(id)), ...ELEMENT_ITEM_IDS];
  assert.deepEqual(CHEST_SHARD_REWARD_POOL, expected);
  assert.equal(new Set(CHEST_SHARD_REWARD_POOL).size, CHEST_SHARD_REWARD_POOL.length);
  assert.equal(CHEST_SHARD_REWARD_POOL.length, expected.length);
  assert.ok(!CHEST_SHARD_REWARD_POOL.includes('pumpkinHead'));
  for (const id of ['sniper', 'machineGun', 'sunlightFlower', 'dandelion', 'cactus', 'bubbleTree']) assert.ok(CHEST_SHARD_REWARD_POOL.includes(id));
});

test('equal-width random intervals select every fragment equally without weighted bias', context => {
  let random = 0;
  context.mock.method(Math, 'random', () => random);
  const size = CHEST_SHARD_REWARD_POOL.length;
  const counts = new Map<string, number>();
  for (let index = 0; index < size; index++) {
    for (let sample = 0; sample < 100; sample++) {
      random = (index + (sample + 0.5) / 100) / size;
      const id = pickChestShardReward();
      assert.equal(id, CHEST_SHARD_REWARD_POOL[index]);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  assert.equal(counts.size, size);
  assert.ok([...counts.values()].every(count => count === 100));
});

test('random endpoints stay in range and independent rolls may repeat', context => {
  let random = 0;
  context.mock.method(Math, 'random', () => random);
  assert.equal(pickChestShardReward(), CHEST_SHARD_REWARD_POOL[0]);
  random = 1 - Number.EPSILON;
  assert.equal(pickChestShardReward(), CHEST_SHARD_REWARD_POOL.at(-1));
  assert.equal(pickChestShardReward(), CHEST_SHARD_REWARD_POOL.at(-1));
});
