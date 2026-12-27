import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BALANCE_LAB_LEVEL_DRAFTS } from '../src/td/balanceDraft.generated';
import { getLevelSpecForDifficulty, LEVELS, MONSTER_BASE_STATS } from '../src/td/levels';
import { getLevelDifficultyRatings } from '../src/td/levelRatings';
import { getPlantGrid, MAPS } from '../src/td/maps';
import { countMapPaths } from '../src/td/mapPath';
import { useTDStore } from '../src/td/store';

test('3-2 HD introduces one plant-count restriction with five progressive waves and two bosses', () => {
  const drafts = BALANCE_LAB_LEVEL_DRAFTS.filter(draft => draft.sourceLevelId === 'L18' && draft.difficulty === 'HD');
  assert.equal(drafts.length, 1);
  const draft = drafts[0];
  assert.equal(draft.levelName, '3-2');
  assert.equal(draft.rating, 13.3);
  assert.equal(draft.startGold, 1000);
  assert.equal(draft.lives, 20);
  assert.equal(draft.autoStartFirstWave, false);
  assert.equal(draft.atModeConfig, undefined);
  assert.deepEqual(draft.restrictions, { maxTotalPlants: 12 });
  assert.equal(countMapPaths(MAPS.find(map => map.id === draft.mapId)!), 1);
  assert.equal(draft.waves.length, 5);
  assert.deepEqual(draft.waves.map(wave => Math.max(...wave.groups.filter(group => !group.isBoss).map(group => group.level ?? 1))),
    [16, 26, 34, 38, 48]);
  assert.equal(draft.waves.flatMap(wave => wave.groups).reduce((count, group) => count + group.count, 0), 130);
  const bosses = draft.waves.flatMap(wave => wave.groups.filter(group => group.isBoss));
  assert.deepEqual(bosses.map(group => [group.type, group.level]), [['goldFence', 65], ['bunker', 110]]);
  assert.ok(draft.waves.every(wave => wave.groups.every(group => group.type in MONSTER_BASE_STATS && group.interval > 0 && group.count > 0)));
  const level = LEVELS.find(level => level.id === 'L18')!;
  assert.equal(getLevelDifficultyRatings('L18', 18).HD, 13.3);
  assert.deepEqual(getLevelSpecForDifficulty(level, 'HD').restrictions, { maxTotalPlants: 12 });
  assert.deepEqual(getLevelSpecForDifficulty(level, 'EZ').restrictions, { minEndSun: 5000 });
});

test('3-2 HD enforces twelve occupied plant slots and removal frees a slot', () => {
  const level = getLevelSpecForDifficulty(LEVELS.find(level => level.id === 'L18')!, 'HD');
  const map = MAPS.find(map => map.id === level.mapId)!;
  const grid = getPlantGrid(map);
  useTDStore.getState().loadLevel({ ...level, startGold: 100000 }, { ...map, plantGrid: grid }, {
    mode: 'campaign', restrictions: level.restrictions, allowedPlants: ['bottleGrass', 'pumpkinHead'],
  });
  const state = useTDStore.getState();
  for (const pos of grid.slice(0, 11)) state.placeTower('bottleGrass', pos);
  state.placeTower('pumpkinHead', grid[0]);
  assert.equal(useTDStore.getState().towers.length, 11);
  assert.equal(useTDStore.getState().plantCovers.length, 1);
  const gold = useTDStore.getState().gold;
  state.placeTower('bottleGrass', grid[11]);
  assert.equal(useTDStore.getState().towers.length, 11);
  assert.equal(useTDStore.getState().gold, gold);
  state.removeTower(useTDStore.getState().towers[1].id);
  state.placeTower('bottleGrass', grid[11]);
  assert.equal(useTDStore.getState().towers.length, 11);
  assert.equal(useTDStore.getState().plantCovers.length, 1);
});
