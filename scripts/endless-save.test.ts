import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEndlessSnapshot, isEndlessSnapshot, restoreEndlessSnapshot } from '../shared/endlessSave';
import { restoreEndlessGame } from '../src/td/endlessSession';
import { buildInitialEndlessWaves, createEndlessModeWave } from '../src/td/funModes';
import { MAPS, getPlantGrid } from '../src/td/maps';
import { useTDStore } from '../src/td/store';

function freshGame() {
  const map = MAPS.find(map => map.id === 1)!;
  useTDStore.getState().loadLevel({ startGold: 500, lives: 15, waves: buildInitialEndlessWaves() },
    { path: map.path, size: map.size, roadWidthCells: map.roadWidthCells, plantGrid: getPlantGrid(map) }, {
      mode: 'endless', autoStartFirstWave: true, firstWaveDelaySec: 10,
      allowedPlants: ['bottleGrass', 'bubbleTree', 'sunflower', 'windWallGrass', 'pumpkinHead'], allowedElements: ['fire', 'wind', 'ice'],
      towerLevels: { bubbleTree: 10, bottleGrass: 4, sunflower: 8, 'element:ice': 3 }, endlessWaveFactory: createEndlessModeWave,
    });
  return useTDStore;
}

test('an unstarted endless run can be saved and restored paused without store actions in its payload', () => {
  const store = freshGame();
  const snapshot = createEndlessSnapshot(store.getState());
  assert.equal(isEndlessSnapshot(snapshot), true);
  assert.equal(snapshot.state.nextWaveStartTime, 10);
  assert.ok(!JSON.stringify(snapshot).includes('endlessWaveFactory'));
  assert.ok(!('paths' in snapshot.state));
  restoreEndlessGame(snapshot);
  assert.equal(store.getState().running, false);
  assert.equal(typeof store.getState().update, 'function');
  assert.equal(store.getState().mode, 'endless');
  assert.equal(store.getState().specialEnemyConfig?.chance, 0.02);
  assert.deepEqual(createEndlessSnapshot(store.getState()), snapshot);
});

test('overlapping waves, entity references, elemental timers and bubble hit sets survive a cloud JSON round trip', () => {
  const store = freshGame();
  const pos = store.getState().paths[0][0];
  const enemy = { id: 'enemy-1', shape: 'circle' as const, pos: { ...pos }, hp: 70, maxHp: 100, speed: 0,
    leakDamage: 1, pathId: 0, pathIndex: 0, t: 0, progress: 0, endlessWaveNumber: 1,
    freezeUntil: 104, burnUntil: 108, burnDamagePerSec: 5, rewardGiven: false, specialTimer: 120 };
  const wave = createEndlessModeWave(2, () => 0);
  store.setState({ running: false, gameTime: 100, combo: 9, gold: 1700, lives: 12, waveIndex: 1,
    waves: [wave], wavesCleared: 0, endlessPendingClearWaves: [1], isWaveActive: true,
    spawnCursor: [{ groupIndex: 0, remaining: wave.groups[0].count, nextSpawnTime: 100.4 }], nextWaveStartTime: null,
    enemies: [enemy, { ...enemy, id: 'enemy-2', endlessWaveNumber: 2 }],
    towers: [{ id: 'tree', type: 'bubbleTree', pos: { x: pos.x + 1, y: pos.y + 1 }, level: 10,
      range: 8, damage: 21.75, fireRate: 0.5, lastShotTime: 99.75, frozenUntil: 103 }],
    plantCovers: [{ id: 'cover', type: 'pumpkinHead', towerId: 'tree' }],
    projectiles: [{ id: 'wave', from: 'bubbleTree', sourceTowerId: 'tree', pos: { ...pos }, damage: 15, speed: 8,
      expandingWave: { startedAt: 99.8, maxRadius: 8, hitIds: new Set(['enemy-1']) } }],
    singleUseCasts: [{ id: 'cast', element: 'ice', pos, triggerTime: 101.2, level: 3 }],
    plantCooldowns: { windWallGrass: 105 }, elementCooldowns: { ice: 112 }, nextSkySunAt: 103,
    sunPickups: [{ id: 'sun', pos, value: 33, source: 'plant', createdAt: 99, expiresAt: 110 }],
  });
  const snapshot = createEndlessSnapshot(store.getState());
  assert.deepEqual(snapshot.state.projectiles[0].expandingWave?.hitIds, ['enemy-1']);
  restoreEndlessGame(JSON.parse(JSON.stringify(snapshot)));
  assert.deepEqual(createEndlessSnapshot(store.getState()), snapshot);
  assert.ok(store.getState().projectiles[0].expandingWave?.hitIds instanceof Set);
  assert.equal(store.getState().projectiles[0].expandingWave?.hitIds.has('enemy-1'), true);
  const pausedTime = store.getState().gameTime;
  store.getState().update(60);
  assert.equal(store.getState().gameTime, pausedTime);
  store.getState().togglePause();
  store.getState().update(0.05);
  assert.equal(store.getState().gameTime, 100.05);
  assert.equal(store.getState().enemies[0].freezeUntil, 104);
});

test('invalid, defeated, oversized, inconsistent and unsupported snapshots are rejected before changing the game', () => {
  const store = freshGame();
  const snapshot = createEndlessSnapshot(store.getState());
  for (const modify of [
    (copy: any) => { copy.version = 999; },
    (copy: any) => { copy.state.lives = 0; },
    (copy: any) => { copy.state.gameTime = null; },
    (copy: any) => { copy.state.mode = 'campaign'; },
    (copy: any) => { copy.state.waveIndex = 3; },
    (copy: any) => { copy.state.availableElements = ['not-an-element']; },
    (copy: any) => { copy.state.waves[0].groups[0].count = 100000; },
    (copy: any) => { copy.state.restrictions = { maxLevel: -1 }; },
    (copy: any) => { copy.state.restrictions = { bannedPlants: 'sunflower' }; },
    (copy: any) => { copy.state.restrictions = { fixedCards: {} }; },
  ]) {
    const copy = JSON.parse(JSON.stringify(snapshot)); modify(copy);
    assert.equal(isEndlessSnapshot(copy), false);
    assert.throws(() => restoreEndlessSnapshot(copy));
  }
  const copy = JSON.parse(JSON.stringify(snapshot));
  copy.state.projectiles = Array.from({ length: 10000 }, (_, i) => ({ id: `p-${i}-${'x'.repeat(140)}`, from: 'bottleGrass', pos: { x: 1, y: 1 }, speed: 8, damage: 15 }));
  assert.equal(isEndlessSnapshot(copy), false);
  const time = store.getState().gameTime;
  assert.throws(() => restoreEndlessGame({ ...snapshot, mapId: 9999 }));
  assert.equal(store.getState().gameTime, time);
  store.setState({ lives: 0 });
  assert.throws(() => createEndlessSnapshot(store.getState()));
});

test('damage totals survive saves and older snapshots without damage fields still load', () => {
  const store = freshGame();
  store.setState({ plantDamage: { bottleGrass: 2345.25 }, damageWeekKey: '2026-12-21' });
  const snapshot = createEndlessSnapshot(store.getState());
  restoreEndlessGame(snapshot);
  assert.deepEqual(store.getState().plantDamage, { bottleGrass: 2345.25 });
  assert.equal(store.getState().damageWeekKey, '2026-12-21');
  const older = JSON.parse(JSON.stringify(snapshot));
  delete older.state.plantDamage;
  delete older.state.damageWeekKey;
  assert.equal(isEndlessSnapshot(older), true);
  restoreEndlessGame(older);
  assert.deepEqual(store.getState().plantDamage, {});
  assert.equal(store.getState().running, false);
});

test('independent restrictions survive saves and cannot leak into an older unrestricted snapshot', () => {
  const store = freshGame();
  const unrestricted = createEndlessSnapshot(store.getState());
  const restrictions = { maxLevel: 3, minEndSun: 500, bannedPlants: ['sunflower' as const],
    maxPerPlant: { bottleGrass: 2 }, fixedCards: { plants: ['bottleGrass' as const], elements: ['fire' as const] } };
  store.setState({ restrictions });
  const snapshot = createEndlessSnapshot(store.getState());
  restoreEndlessGame(snapshot);
  assert.deepEqual(store.getState().restrictions, restrictions);
  restoreEndlessGame(unrestricted);
  assert.equal(store.getState().restrictions, undefined);
});
