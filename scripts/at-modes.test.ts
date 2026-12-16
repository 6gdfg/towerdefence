import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getAtBaseModeType, isPhantomAtMode } from '../src/td/atMode';
import { BALANCE_LAB_LEVEL_DRAFTS } from '../src/td/balanceDraft.generated';
import CardSelectPage from '../src/td/CardSelectPage';
import { ENDLESS_MODE_MAX_ELEMENTS, ENDLESS_MODE_MAX_PLANTS } from '../src/td/funModes';
import { getPlantGrid, MAPS } from '../src/td/maps';
import { normalizeRestrictions } from '../src/td/RestrictionEditor';
import { hasFinishedWaves, hasWonLevel, useTDStore } from '../src/td/store';
import type { AtBaseModeType, AtModeConfig, AtRestrictions } from '../src/td/types';

test('all remaining AT modes resolve normally, including phantom variants', () => {
  const modes: AtBaseModeType[] = ['normal', 'conveyor', 'lastStand', 'flexible', 'whackAMole', 'restricted'];
  for (const type of modes) {
    assert.equal(getAtBaseModeType({ type }), type);
    const phantom: AtModeConfig = { type: 'phantom', phantom: { subMode: type } };
    assert.equal(getAtBaseModeType(phantom), type);
    assert.equal(isPhantomAtMode(phantom), true);
    assert.equal(getAtBaseModeType({ type, phantomSpawn: true }), type);
  }
});

test('removed modes in old caches fall back to normal without losing phantom spawning', () => {
  assert.equal(getAtBaseModeType(null), 'normal');
  for (const raw of [
    { type: 'cardSelect', cardSelect: { maxPlants: 5, maxElements: 2, monsterLevelMultiplier: 10 } },
    { type: 'phantom', phantom: { subMode: 'cardSelect' } },
    { type: 'cardSelect', phantomSpawn: true },
    { type: 'unknown' },
  ]) {
    const config = raw as unknown as AtModeConfig;
    assert.equal(getAtBaseModeType(config), 'normal');
    assert.equal(isPhantomAtMode(config), raw.type === 'phantom' || 'phantomSpawn' in raw);
  }
});

test('current level drafts do not depend on the removed AT mode', () => {
  assert.ok(BALANCE_LAB_LEVEL_DRAFTS.length > 0);
  for (const draft of BALANCE_LAB_LEVEL_DRAFTS) {
    assert.equal(JSON.stringify(draft.atModeConfig ?? {}).includes('cardSelect'), false, `${draft.sourceLevelId}:${draft.difficulty}`);
  }
});

function loadRestrictedLevel(restrictions: AtRestrictions, startGold = 3000, disableElements = false) {
  const map = MAPS[0];
  useTDStore.getState().loadLevel({ startGold, lives: 10, waves: [{ groups: [] }] }, {
    ...map, plantGrid: getPlantGrid(map),
  }, {
    atModeConfig: { type: 'restricted', restrictions }, mode: 'at',
    allowedPlants: ['sunflower', 'bottleGrass', 'pumpkinHead', 'hotPepper'],
    allowedElements: ['ice', 'fire'], towerLevels: { bottleGrass: 17, 'element:fire': 18, 'element:wind': 99 },
    disableElements,
    disableSkySun: true,
  });
  return useTDStore.getState();
}

test('fixed cards are available without selection and respect bans, loan levels and the elementless challenge', () => {
  const restrictions = normalizeRestrictions({
    fixedCards: { plants: ['cactus', 'bottleGrass', 'cactus', 'sunflower'], elements: ['wind', 'fire'] },
    bannedPlants: ['sunflower'], maxLevel: 3,
  });
  const state = loadRestrictedLevel(restrictions);
  assert.deepEqual(state.availablePlants, ['bottleGrass', 'cactus']);
  assert.deepEqual(new Set(state.availableElements), new Set(['wind', 'fire']));
  assert.equal(state.towerLevelMap?.bottleGrass, 3);
  assert.equal(state.towerLevelMap?.cactus, 1);
  assert.equal(state.towerLevelMap?.['element:fire'], 3);
  assert.equal(state.towerLevelMap?.['element:wind'], 1);
  assert.deepEqual(loadRestrictedLevel(restrictions, 3000, true).availableElements, []);
});

test('restriction bans, cooldowns, level caps and placement limits combine', () => {
  const state = loadRestrictedLevel({ bannedPlants: ['sunflower'], bannedElements: ['ice'], maxLevel: 2,
    maxPerPlant: { bottleGrass: 1 }, maxTotalPlants: 2, plantCooldownSec: 5 });
  const [first, second, third] = state.plantGrid;
  assert.deepEqual(state.availablePlants, ['bottleGrass', 'pumpkinHead', 'hotPepper']);
  assert.deepEqual(state.availableElements, ['fire']);
  state.placeTower('sunflower', first);
  assert.equal(useTDStore.getState().towers.length, 0);
  state.placeTower('bottleGrass', first);
  assert.equal(useTDStore.getState().towers[0].level, 2);
  assert.equal(useTDStore.getState().plantCooldowns.bottleGrass, 5);
  assert.equal(useTDStore.getState().plantCooldowns.pumpkinHead, undefined);
  useTDStore.setState({ gameTime: 5 });
  state.placeTower('bottleGrass', second);
  assert.equal(useTDStore.getState().towers.length, 1);
  state.placeTower('pumpkinHead', first);
  state.placeTower('hotPepper', second);
  assert.equal(useTDStore.getState().plantCovers.length, 1);
  assert.equal(useTDStore.getState().towers.length, 1);
  state.applyElement('ice', first);
  assert.equal(useTDStore.getState().towers[0].element, undefined);
  state.applyElement('fire', first);
  state.applyElement('fire', first);
  const balance = useTDStore.getState().gold;
  state.applyElement('fire', first);
  assert.equal(useTDStore.getState().towers[0].element?.level, 2);
  assert.equal(useTDStore.getState().gold, balance);
  state.applyElement('fire', third);
  assert.equal(useTDStore.getState().singleUseCasts[0].level, 2);
  state.removeTower(useTDStore.getState().towers[0].id);
  assert.equal(useTDStore.getState().plantCovers.length, 0);
  state.placeTower('hotPepper', second);
  assert.equal(useTDStore.getState().plantCooldowns.hotPepper, 10);
});

test('zero card caps and the exact final sun threshold survive normalization and runtime', () => {
  const restrictions = normalizeRestrictions({ maxPlantCards: 0, maxElementCards: 1, minEndSun: 500 });
  let state = loadRestrictedLevel(restrictions, 499);
  assert.deepEqual(state.availablePlants, []);
  assert.deepEqual(state.availableElements, ['ice']);
  state.startWave();
  state.update(0.1);
  assert.equal(hasFinishedWaves(useTDStore.getState()), true);
  assert.equal(hasWonLevel(useTDStore.getState()), false);
  assert.equal(useTDStore.getState().running, false);
  state = loadRestrictedLevel(restrictions, 500);
  state.startWave();
  state.update(0.1);
  assert.equal(hasWonLevel(useTDStore.getState()), true);
});

test('endless card selection keeps its ten-plant and three-element limits', () => {
  const markup = renderToStaticMarkup(createElement(CardSelectPage, {
    title: 'Endless', plantOptions: ['sunflower', 'bottleGrass'], elementOptions: ['fire'],
    maxPlants: ENDLESS_MODE_MAX_PLANTS, maxElements: ENDLESS_MODE_MAX_ELEMENTS,
    onBack() {}, onConfirm() {},
  }));
  assert.equal(ENDLESS_MODE_MAX_PLANTS, 10);
  assert.equal(ENDLESS_MODE_MAX_ELEMENTS, 3);
  assert.match(markup, /植物 2 \/ 10/);
  assert.match(markup, /元素 1 \/ 3/);
});
