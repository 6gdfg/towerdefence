import assert from 'node:assert/strict';
import { test } from 'node:test';
import { useTDStore } from '../src/td/store';
import { BASE_PLANTS_CONFIG, computePlantStats, ELEMENT_PLANT_CONFIG } from '../src/td/plants';
import { MONSTER_BASE_STATS } from '../src/td/levels';
import { BALANCE_LAB_LEVEL_DRAFTS } from '../src/td/balanceDraft.generated';
import type { Enemy, ElementType, PlantType, Projectile, Tower } from '../src/td/types';
import { PLANT_TYPES } from '../src/td/appConfig';
import { PLANT_ITEM_IDS } from '../shared/unlocks';

const path = [{ x: 0, y: 5 }, { x: 20, y: 5 }];

function reset() {
  useTDStore.getState().loadLevel({ startGold: 10000, lives: 20, waves: [{ groups: [] }] }, {
    path, size: { w: 22, h: 12 }, roadWidthCells: 1,
    plantGrid: [{ x: 5, y: 3 }, { x: 10, y: 3 }],
  }, { allowedPlants: ['antiAirTree', 'bottleGrass', 'dandelion', 'bubbleTree'], allowedElements: ['wind', 'fire', 'ice', 'gold', 'electric', 'light'] });
}

function enemy(id = 'tank', overrides: Partial<Enemy> = {}): Enemy {
  return {
    id, shape: 'tank', pos: { x: 0, y: 5 }, hp: 10000, maxHp: 10000,
    armorHp: 5000, maxArmorHp: 5000, speed: 0.1, leakDamage: 999,
    pathId: 0, pathIndex: 0, progress: 0, t: 0, level: 1, specialTimer: 20,
    ...overrides,
  };
}

function tower(id = 'tree', type: PlantType = 'antiAirTree', x = 5, y = 3): Tower {
  return {
    id, type, pos: { x, y }, level: 1,
    ...computePlantStats(BASE_PLANTS_CONFIG[type], 1), lastShotTime: 0,
  };
}

function impact(target: Enemy, overrides: Partial<Projectile> = {}) {
  reset();
  useTDStore.setState({ enemies: [target], projectiles: [{
    id: 'test-shot', from: 'bottleGrass', damage: 100, speed: 100,
    pos: { ...target.pos }, targetId: target.id, ...overrides,
  }] });
  useTDStore.getState().update(0.01);
  return useTDStore.getState().enemies.find(enemy => enemy.id === target.id);
}

test('gold stats apply a fixed 80% fire rate and level-scaled additive armor threshold', () => {
  for (const plant of Object.values(BASE_PLANTS_CONFIG)) {
    assert.equal(computePlantStats(plant, 500).armorPenetrationThreshold, plant.armorPenetrationThreshold ?? 0);
  }
  const ordinary = computePlantStats(BASE_PLANTS_CONFIG.bottleGrass, 1, { type: 'gold', level: 1 });
  assert.equal(ordinary.fireRate, 0.96);
  assert.equal(ordinary.damage, 26);
  assert.equal(ordinary.armorPenetrationThreshold, 300);
  const magnet = computePlantStats(BASE_PLANTS_CONFIG.magnetNeedle, 1, { type: 'gold', level: 10 });
  assert.equal(magnet.armorPenetrationThreshold, 1250);
  assert.equal(BASE_PLANTS_CONFIG.magnetNeedle.armorPenetrationThreshold, 500);
  assert.equal(BASE_PLANTS_CONFIG.siegeRamGrass.armorPenetrationThreshold, 500);
  assert.equal(BASE_PLANTS_CONFIG.sniper.armorPenetrationThreshold, 200);
  assert.equal(computePlantStats(BASE_PLANTS_CONFIG.sniper, 500, { type: 'gold', level: 1 }).armorPenetrationThreshold, 500);
  assert.equal(computePlantStats(BASE_PLANTS_CONFIG.electricFlower, 1, { type: 'gold', level: 1 }).fireRate, 2);
  assert.equal(computePlantStats(BASE_PLANTS_CONFIG.electricFlower, 1, { type: 'ice', level: 1 }).fireRate, 2.5);
  assert.equal(BASE_PLANTS_CONFIG.siegeRamGrass.damage, 36);
  assert.equal(BASE_PLANTS_CONFIG.siegeRamGrass.cost, 220);
  assert.ok(PLANT_TYPES.includes('cactus'));
  assert.ok(PLANT_ITEM_IDS.includes('cactus'));
});

test('armor penetration compares current armor strictly below threshold and does not consume armor', () => {
  for (const [armorHp, bodyLoss, armorLoss] of [[499, 100, 0], [500, 0, 100], [501, 0, 100]] as const) {
    const result = impact(enemy('target', { shape: 'armored', speed: 0, armorHp, maxArmorHp: 9000 }), { armorPenetrationThreshold: 500 })!;
    assert.equal(result.hp, 10000 - bodyLoss);
    assert.equal(result.armorHp, armorHp - armorLoss);
  }
  const result = impact(enemy('target', { speed: 0, armorHp: 499 }), {
    from: 'magnetNeedle', breakArmorDuration: 1.5,
  })!;
  assert.equal(result.hp, 9900);
  assert.equal(result.armorHp, 499);
});

test('sniper uses a strict native 200 armor penetration threshold', () => {
  for (const [armorHp, bodyLoss, armorLoss] of [[199, 100, 0], [200, 0, 100], [201, 0, 100]] as const) {
    const result = impact(enemy('target', { speed: 0, armorHp }), { from: 'sniper' })!;
    assert.equal(result.hp, 10000 - bodyLoss);
    assert.equal(result.armorHp, armorHp - armorLoss);
  }
});

test('armor break boosts all projectiles by 1.5, never stacks and no longer bypasses armor', () => {
  let result = impact(enemy('target', { speed: 0 }), { breakArmorDuration: 10 })!;
  assert.equal(result.armorHp, 4850);
  assert.equal(result.hp, 10000);
  result = impact(enemy('target', { speed: 0, armorBreakUntil: 5 }), { breakArmorDuration: 10 })!;
  assert.equal(result.armorHp, 4850);
  result = impact(enemy('target', { speed: 0, armorBreakUntil: 0.005 }))!;
  assert.equal(result.armorHp, 4900);
  result = impact(enemy('target', { speed: 0, armorHp: 0, armorBreakUntil: 5 }))!;
  assert.equal(result.hp, 9900);
});

test('gold unarmored 1.2 damage is source-specific, not a debuff and not a bonus to bypassed armor', () => {
  const bare = impact(enemy('target', { speed: 0, armorHp: 0 }), { unarmoredDamageMultiplier: 1.2, breakArmorDuration: 10 })!;
  assert.equal(bare.hp, 9880);
  assert.equal(bare.armorBreakUntil, undefined);
  const bypassed = impact(enemy('target', { speed: 0, armorHp: 10 }), {
    armorPenetrationThreshold: 1000, unarmoredDamageMultiplier: 1.2,
  })!;
  assert.equal(bypassed.hp, 9900);
  assert.equal(bypassed.armorHp, 10);
});

test('breaking armor spills only unconsumed base damage to the body', () => {
  const result = impact(enemy('target', { speed: 0, armorHp: 60, armorBreakUntil: 5 }))!;
  assert.equal(result.armorHp, 0);
  assert.equal(result.hp, 9940);
  const ram = impact(enemy('target', { shape: 'armored', speed: 0, armorHp: 810, armorBreakUntil: 5 }), {
    from: 'siegeRamGrass', damage: 200, armorDamageMultiplier: 3, healthDamageMultiplier: 0.5, armorBreakKnockback: 0.5,
  })!;
  assert.equal(ram.armorHp, 0);
  assert.equal(ram.hp, 9990);
});

test('ram keeps its half-body damage when penetrating and breaks newspapers only when armor really depletes', () => {
  const penetrated = impact(enemy('target', { shape: 'angryWriter', speed: 0, armorHp: 50 }), {
    from: 'siegeRamGrass', damage: 36, healthDamageMultiplier: 0.5, armorDamageMultiplier: 3,
  })!;
  assert.equal(penetrated.hp, 9982);
  assert.equal(penetrated.armorHp, 50);
  assert.equal(penetrated.newspaperEnraged, undefined);
  const broken = impact(enemy('target', { shape: 'angryWriter', speed: 0, armorHp: 50 }))!;
  assert.equal(broken.armorHp, 0);
  assert.equal(broken.newspaperEnraged, true);
});

test('gold single use applies armor-only break, with original duration and no global penetration', () => {
  reset();
  useTDStore.setState({ enemies: [enemy('armored', { speed: 0 }), enemy('bare', { shape: 'circle', speed: 0, armorHp: 0 })],
    singleUseCasts: [{ id: 'gold', element: 'gold', level: 10, pos: { x: 0, y: 0 }, triggerTime: 0 }] });
  useTDStore.getState().update(0.01);
  let targets = useTDStore.getState().enemies;
  assert.equal(targets[0].armorBreakUntil, 7.01);
  assert.equal(targets[1].armorBreakUntil, undefined);
  useTDStore.setState({ projectiles: targets.map(target => ({ id: `hit-${target.id}`, from: 'bottleGrass',
    speed: 100, damage: 100, pos: { ...target.pos }, targetId: target.id })) });
  useTDStore.getState().update(0.01);
  targets = useTDStore.getState().enemies;
  assert.equal(targets[0].armorHp, 4850);
  assert.equal(targets[0].hp, 10000);
  assert.equal(targets[1].hp, 9900);
});

test('gold electric flower preserves continuous lock-only break, penetration and adjusted tick timing', () => {
  reset();
  const cfg = ELEMENT_PLANT_CONFIG.gold;
  useTDStore.setState({ towers: [{ ...tower('flower', 'electricFlower'),
    element: { type: 'gold', level: 1, color: cfg.color, bulletColor: cfg.bulletColor } }],
    enemies: [enemy('target', { shape: 'armored', speed: 0, pos: { x: 5, y: 5 }, t: 0.25, progress: 0.25, armorHp: 2000 })] });
  useTDStore.getState().update(0.1);
  assert.equal(useTDStore.getState().enemies[0].armorHp, 1994);
  assert.ok(Math.abs(useTDStore.getState().towers[0].channelNextTickTime! - 0.6) < 1e-8);
  useTDStore.getState().update(0.1);
  assert.equal(useTDStore.getState().enemies[0].armorHp, 1994);
  useTDStore.setState({ enemies: useTDStore.getState().enemies.map(target => ({ ...target, armorHp: 50 })) });
  useTDStore.getState().update(0.4);
  assert.equal(useTDStore.getState().enemies[0].armorHp, 50);
  assert.equal(useTDStore.getState().enemies[0].hp, 9994);
  useTDStore.setState({ towers: [] });
  useTDStore.getState().update(0.6);
  assert.equal(useTDStore.getState().enemies[0].armorBreakUntil, undefined);
});

test('ice electric flower retains its original 0.4-second ticks', () => {
  reset();
  const cfg = ELEMENT_PLANT_CONFIG.ice;
  useTDStore.setState({ towers: [{ ...tower('flower', 'electricFlower'),
    element: { type: 'ice', level: 1, color: cfg.color, bulletColor: cfg.bulletColor } }],
    enemies: [enemy('target', { speed: 0, pos: { x: 5, y: 5 }, t: 0.25, progress: 0.25 })] });
  useTDStore.getState().update(0.1);
  assert.ok(Math.abs(useTDStore.getState().towers[0].channelNextTickTime! - 0.5) < 1e-8);
});

test('burn, wind aura, ash explosions and splash ignore penetration and armor-break amplification', () => {
  reset();
  const target = enemy('target', { shape: 'armored', speed: 0, armorHp: 500, armorBreakUntil: 20,
    burnUntil: 10, burnDamagePerSec: 10, pos: { x: 5, y: 5 }, t: 0.25, progress: 0.25 });
  useTDStore.setState({ enemies: [target] });
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().enemies[0].armorHp, 490);
  const cfg = ELEMENT_PLANT_CONFIG.wind;
  useTDStore.setState({ enemies: [{ ...target, burnDamagePerSec: 0, armorHp: 500 }],
    towers: [{ ...tower(), element: { type: 'wind', level: 1, color: cfg.color, bulletColor: cfg.bulletColor } }] });
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().enemies[0].armorHp, 499);
  useTDStore.setState({ enemies: [{ ...target, burnDamagePerSec: 0, armorHp: 1000 }],
    towers: [{ ...tower('pepper', 'hotPepper', 5, 3), expiresAt: 0 }] });
  useTDStore.getState().update(0.01);
  assert.equal(useTDStore.getState().enemies[0].armorHp, 100);
  assert.equal(useTDStore.getState().enemies[0].hp, 10000);
  reset();
  useTDStore.setState({ enemies: [enemy('direct', { shape: 'circle', speed: 0, armorHp: 0 }),
    enemy('splash', { shape: 'armored', speed: 0, armorHp: 50, armorBreakUntil: 10 })],
    projectiles: [{ id: 'splash', from: 'bottleGrass', pos: { x: 0, y: 5 }, targetId: 'direct',
      damage: 100, speed: 100, splashRadius: 2, splashPercent: 0.1, armorPenetrationThreshold: 1000 }] });
  useTDStore.getState().update(0.01);
  assert.equal(useTDStore.getState().enemies[1].armorHp, 40);
  assert.equal(useTDStore.getState().enemies[1].hp, 10000);
});

test('cactus absolutely prioritizes airborne targets over progress, armor and taunts, then falls back to ground', () => {
  reset();
  useTDStore.setState({ towers: [{ ...tower('cactus', 'cactus'), lastShotTime: -999 }], enemies: [
    enemy('taunt', { shape: 'taunter', speed: 0, armorHp: 0, pos: { x: 5, y: 5 }, t: 0.25, progress: 0.25 }),
    enemy('air', { shape: 'balloonSoldier', speed: 0, hp: 50, maxHp: 50, armorHp: 0, pos: { x: 4, y: 5 }, t: 0.2, progress: 0.2 }),
  ] });
  useTDStore.getState().update(0.1);
  assert.equal(useTDStore.getState().projectiles[0].targetId, 'air');
  useTDStore.getState().update(0.3);
  assert.equal(useTDStore.getState().enemies.find(target => target.id === 'air')!.hp, 20);
  assert.equal(useTDStore.getState().enemies.find(target => target.id === 'taunt')!.hp, 10000);
  useTDStore.getState().update(1);
  assert.ok(!useTDStore.getState().enemies.some(target => target.id === 'air'));
  assert.equal(useTDStore.getState().combo, 1);
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().enemies[0].hp, 9970);
});

for (const element of ['fire', 'ice', 'wind', 'gold', 'electric', 'light'] as const) {
  test(`cactus ${element} projectile can damage airborne targets and carry its element effects`, () => {
    reset();
    const cfg = ELEMENT_PLANT_CONFIG[element];
    useTDStore.setState({ towers: [{ ...tower('cactus', 'cactus'), lastShotTime: -999,
      element: { type: element as ElementType, level: 1, color: cfg.color, bulletColor: cfg.bulletColor } }],
      enemies: [enemy('air', { shape: 'balloonSoldier', speed: 0, armorHp: 0, pos: { x: 5, y: 5 }, t: 0.25, progress: 0.25 })] });
    useTDStore.getState().update(1);
    let target = useTDStore.getState().enemies[0];
    assert.ok(target.hp < 10000);
    if (element === 'fire') assert.ok(target.burnUntil! > 1);
    if (element === 'ice') assert.equal(target.slowPct, 0.5);
    if (element === 'wind') assert.ok(target.progress < 0.25);
    if (element === 'gold') assert.equal(target.hp, 9964);
    if (element === 'light') {
      useTDStore.getState().update(1);
      target = useTDStore.getState().enemies[0];
      assert.ok(target.hp < 9970);
    }
  });
}

test('ordinary projectiles still cannot damage balloons, including their splash and bouncing shots', () => {
  for (const overrides of [{}, { bounceCount: 5, maxBounces: 5, direction: { x: 1, y: 0 } },
    { piercing: true, direction: { x: 1, y: 0 }, pierced: {} }]) {
    const result = impact(enemy('air', { shape: 'balloonSoldier', speed: 0, armorHp: 0 }), overrides)!;
    assert.equal(result.hp, 10000);
  }
});

test('ice shell and summoner spawn with revised level-scaled armor and health', () => {
  for (const [type, hp, armorHp] of [['iceShell', 220, 80], ['summoner', 200, 60]] as const) {
    assert.equal(MONSTER_BASE_STATS[type].hp, hp);
    assert.equal(MONSTER_BASE_STATS[type].armorHp, armorHp);
    reset();
    useTDStore.setState({ waves: [{ groups: [{ type, count: 1, interval: 1, level: 11 }] }] });
    useTDStore.getState().startWave();
    useTDStore.getState().update(0.01);
    const target = useTDStore.getState().enemies[0];
    assert.equal(target.hp, hp * 2);
    assert.equal(target.armorHp, armorHp * 2);
  }
});

test('anti-air radius, price, cooldown and element restrictions', () => {
  reset();
  const config = BASE_PLANTS_CONFIG.antiAirTree;
  assert.equal(computePlantStats(config, 1).range, 4.1);
  assert.equal(computePlantStats(config, 10).range, 5);
  assert.equal(computePlantStats(config, 500).range, 6);
  useTDStore.getState().placeTower('antiAirTree', { x: 5, y: 3 });
  assert.equal(useTDStore.getState().gold, 9000);
  assert.equal(useTDStore.getState().plantCooldowns.antiAirTree, 90);
  useTDStore.getState().placeTower('antiAirTree', { x: 10, y: 3 });
  assert.equal(useTDStore.getState().towers.length, 1);
  useTDStore.getState().applyElement('fire', { x: 5, y: 3 });
  assert.equal(useTDStore.getState().towers[0].element, undefined);
  useTDStore.getState().applyElement('wind', { x: 5, y: 3 });
  assert.equal(useTDStore.getState().towers[0].element?.type, 'wind');
  assert.equal(useTDStore.getState().towers[0].fireRate, 0);
});

test('tank spawns with base armor and HP; boss speed stays configurable', () => {
  reset();
  useTDStore.setState({ waves: [{ groups: [{ type: 'tank', count: 1, level: 1, interval: 1, isBoss: true, bossSpeed: 0.2 }] }] });
  useTDStore.getState().startWave();
  useTDStore.getState().update(0.1);
  const tank = useTDStore.getState().enemies[0];
  assert.equal(tank.hp, 10000);
  assert.equal(tank.armorHp, 5000);
  assert.equal(tank.speed, 0.2);
  assert.equal(tank.specialTimer, 20.1);
  assert.equal(MONSTER_BASE_STATS.tank.leakDamage, 999);
});

test('boss speed accepts 0.05 and 0.01 without raising them to 0.1', () => {
  for (const speed of [0.05, 0.01, 0]) {
    reset();
    useTDStore.setState({ waves: [{ groups: [{ type: 'tank', count: 1, level: 1, interval: 1, isBoss: true, bossSpeed: speed }] }] });
    useTDStore.getState().startWave();
    useTDStore.getState().update(0.1);
    assert.equal(useTDStore.getState().enemies[0].speed, Math.max(0.01, speed));
  }
});

test('bubble tree hits only when its wavefront reaches a target, once per pulse through its range limit', () => {
  reset();
  const store = useTDStore;
  const advance = (seconds: number) => store.getState().update(seconds);
  const health = (id: string) => store.getState().enemies.find(target => target.id === id)?.hp;
  const stationary = (id: string, x: number, shape: Enemy['shape'] = 'circle') => enemy(id, {
    shape, pos: { x, y: 5 }, speed: 0, t: x / 20, progress: x / 20, hp: 100, maxHp: 100, armorHp: 0,
  });
  const atRange = 5 + Math.sqrt(60);
  store.getState().placeTower('bubbleTree', { x: 5, y: 3 });
  store.getState().applyElement('electric', { x: 5, y: 3 });
  store.getState().applyElement('light', { x: 5, y: 3 });
  assert.equal(store.getState().gold, 9800);
  assert.equal(store.getState().towers[0].fireRate, 0.5);
  assert.equal(store.getState().towers[0].damage, 15);
  store.setState({ enemies: [stationary('near', 5), stationary('edge', atRange), stationary('outside', 13), stationary('air', 5, 'balloonSoldier')] });
  advance(0.01);
  assert.equal(store.getState().projectiles[0].expandingWave?.maxRadius, 8);
  assert.equal(health('near'), 100);
  advance(0.24);
  assert.equal(health('near'), 100);
  advance(0.02);
  assert.equal(health('near'), 85);
  assert.equal(store.getState().damagePopups.at(-1)?.damage, 15);
  assert.equal(health('edge'), 100);
  advance(0.3);
  store.setState({ enemies: [...store.getState().enemies, stationary('behind-front', 6)] });
  advance(0.5);
  assert.equal(health('near'), 85);
  assert.equal(health('edge'), 85);
  assert.equal(health('outside'), 100);
  assert.equal(health('air'), 100);
  assert.equal(health('behind-front'), 100);
  assert.equal(store.getState().projectiles.length, 0);
  advance(0.9);
  assert.equal(store.getState().projectiles.length, 0);
  advance(0.05);
  assert.equal(store.getState().projectiles.length, 1);
});

test('bubble wave detects a fast crossing between two positions outside the wavefront', () => {
  reset();
  const store = useTDStore;
  store.getState().placeTower('bubbleTree', { x: 5, y: 3 });
  store.setState({ enemies: [enemy('runner', { shape: 'circle', pos: { x: 1, y: 5 }, t: 0.05, progress: 0.05,
    speed: 0, hp: 100, maxHp: 100, armorHp: 0 })] });
  store.getState().update(0.01);
  store.getState().update(0.375);
  assert.equal(store.getState().enemies[0].hp, 100);
  store.setState({ enemies: [{ ...store.getState().enemies[0], speed: 48 }] });
  store.getState().update(0.25);
  assert.equal(store.getState().enemies[0].pos.x, 13);
  assert.equal(store.getState().enemies[0].hp, 85);
});

test('bubble waves carry each allowed element and tint a gold fence on impact', () => {
  assert.deepEqual(MONSTER_BASE_STATS.goldFence, { hp: 20, armorHp: 500, speed: 2.5, leakDamage: 2 });
  for (const element of ['gold', 'fire', 'ice', 'wind'] as const) {
    reset();
    const store = useTDStore;
    store.getState().placeTower('bubbleTree', { x: 5, y: 3 });
    store.getState().applyElement(element, { x: 5, y: 3 });
    store.setState({ enemies: [enemy('fence', { shape: 'goldFence', hp: 20, maxHp: 20, armorHp: 500, maxArmorHp: 500,
      t: 0.25, progress: 0.25, pos: { x: 5, y: 5 }, speed: 0 })] });
    store.getState().update(0.01);
    assert.equal(store.getState().projectiles[0].elementType, element);
    store.getState().update(0.26);
    const fence = store.getState().enemies[0];
    assert.equal(fence.elementHitTint?.color, ELEMENT_PLANT_CONFIG[element].bulletColor);
    assert.equal(fence.hp, 20);
    if (element === 'gold') {
      assert.equal(fence.armorHp, 477.5);
      assert.ok(fence.armorBreakUntil);
    } else if (element === 'fire') assert.equal(fence.burnDamagePerSec, 5);
    else if (element === 'ice') assert.equal(fence.slowPct, 0.5);
    else assert.equal(fence.pos.x, 4.5);
  }
  const pierced = impact(enemy('fence', { shape: 'goldFence', hp: 20, maxHp: 20, armorHp: 500, speed: 0 }), {
    from: 'magnetNeedle', armorPenetrationThreshold: 800, damage: 25, elementType: 'gold',
  });
  assert.equal(pierced, undefined);
});

test('dandelion costs 200, cools down for 15 seconds and fires a 100-seed random burst', () => {
  reset();
  useTDStore.setState({ towerLevelMap: { dandelion: 10 } });
  useTDStore.getState().placeTower('dandelion', { x: 5, y: 3 });
  assert.equal(useTDStore.getState().gold, 9800);
  assert.equal(useTDStore.getState().plantCooldowns.dandelion, 15);
  assert.equal(useTDStore.getState().towers[0].level, 10);
  assert.equal(useTDStore.getState().towers[0].damage, 37.7);

  useTDStore.getState().update(0.01);
  const state = useTDStore.getState();
  assert.equal(state.towers.length, 0);
  assert.equal(state.projectiles.length, 100);
  assert.ok(state.projectiles.every(projectile => projectile.from === 'dandelion' && projectile.unguided));
  assert.ok(state.projectiles.every(projectile => projectile.speed === 8 && projectile.damage === 37.7));
  const directions = new Set(state.projectiles.map(projectile => `${projectile.direction!.x.toFixed(3)},${projectile.direction!.y.toFixed(3)}`));
  assert.ok(directions.size > 90);
});

test('dandelion burst inherits attached-element projectile effects', () => {
  reset();
  useTDStore.getState().placeTower('dandelion', { x: 5, y: 3 });
  useTDStore.getState().applyElement('fire', { x: 5, y: 3 });
  useTDStore.getState().update(0.01);
  const projectiles = useTDStore.getState().projectiles;
  assert.equal(projectiles.length, 100);
  assert.ok(projectiles.every(projectile => projectile.elementType === 'fire'));
  assert.ok(projectiles.every(projectile => projectile.burnDamagePerSec === 5 && projectile.burnDuration === 4));
});

test('2-7 EZ and HD drafts use the revised ratings and end with a high-level boss', () => {
  const ez = BALANCE_LAB_LEVEL_DRAFTS.find(draft => draft.sourceLevelId === 'L15' && draft.difficulty === 'EZ')!;
  const hd = BALANCE_LAB_LEVEL_DRAFTS.find(draft => draft.sourceLevelId === 'L15' && draft.difficulty === 'HD')!;
  assert.equal(ez.levelName, '2-7');
  assert.equal(ez.rating, 11.2);
  assert.equal(hd.levelName, '2-7');
  assert.equal(hd.rating, 13.8);
  assert.equal(ez.waves.length, 6);
  assert.equal(hd.waves.length, 7);
  const ordinaryMax = (draft: typeof ez) => Math.max(...draft.waves.flatMap(wave => wave.groups.filter(group => !group.isBoss).map(group => group.level)));
  assert.equal(ordinaryMax(ez), 55);
  assert.equal(ordinaryMax(hd), 85);
  for (const draft of [ez, hd]) {
    const finalBoss = draft.waves.at(-1)!.groups.find(group => group.type === 'bunker' && group.isBoss);
    assert.ok(finalBoss);
    assert.ok(finalBoss.level > ordinaryMax(draft) * 2);
  }
});

test('wind projectiles cannot damage or apply statuses to a tank', () => {
  for (const piercing of [false, true]) {
    reset();
    const tank = enemy('tank', { pos: { x: 5, y: 5 }, t: 0.25, progress: 0.25, speed: 0 });
    const projectile: Projectile = {
      id: 'wind', pos: { x: 4, y: 5 }, from: 'bottleGrass', damage: 900,
      targetId: tank.id, speed: 20, elementType: 'wind', knockbackDistance: 3,
      slowPct: 0.5, slowDuration: 5, burnDamagePerSec: 10, burnDuration: 5,
      breakArmorDuration: 5, piercing, direction: { x: 1, y: 0 },
    };
    useTDStore.setState({ enemies: [tank], projectiles: [projectile] });
    useTDStore.getState().update(0.1);
    const result = useTDStore.getState().enemies[0];
    assert.equal(result.armorHp, 5000);
    assert.equal(result.hp, 10000);
    assert.equal(result.pos.x, 5);
    assert.equal(result.slowUntil, undefined);
    assert.equal(result.burnUntil, undefined);
    assert.equal(result.armorBreakUntil, undefined);
  }
});

test('active fire deals double damage; active wind still damages without knockback', () => {
  reset();
  useTDStore.setState({ enemies: [enemy('tank', { speed: 0, pos: { x: 5, y: 5 }, progress: 0.25, t: 0.25 })],
    singleUseCasts: [{ id: 'fire', element: 'fire', pos: { x: 5, y: 5 }, level: 1, triggerTime: 0 }] });
  useTDStore.getState().update(0.1);
  assert.equal(useTDStore.getState().enemies[0].armorHp, 3300);
  useTDStore.setState({ singleUseCasts: [{ id: 'wind', element: 'wind', pos: { x: 5, y: 5 }, level: 1, triggerTime: 0 }] });
  useTDStore.getState().update(0.1);
  assert.equal(useTDStore.getState().enemies[0].armorHp, 3276);
  assert.equal(useTDStore.getState().enemies[0].pos.x, 5);
});

test('tank clear consumes covers inside its 3x3 square and leaves outside covers intact', () => {
  reset();
  const originalRandom = Math.random;
  Math.random = () => 0;
  try {
    useTDStore.setState({ gameTime: 19.9, enemies: [enemy()], towers: [
      tower('center', 'bottleGrass', 5, 3), tower('corner', 'bottleGrass', 6, 4),
      tower('protected', 'bottleGrass', 4, 3), tower('outside', 'bottleGrass', 7, 3),
    ], plantCovers: [{ id: 'cover', type: 'pumpkinHead', towerId: 'protected' },
      { id: 'outside-cover', type: 'pumpkinHead', towerId: 'outside' }] });
    useTDStore.getState().update(0.2);
    assert.deepEqual(useTDStore.getState().towers.map(item => item.id), ['protected', 'outside']);
    assert.deepEqual(useTDStore.getState().plantCovers.map(cover => cover.id), ['outside-cover']);
    assert.ok(Math.abs(useTDStore.getState().enemies[0].specialTimer! - 40.1) < 1e-8);
  } finally {
    Math.random = originalRandom;
  }
});

test('a pumpkin protects once from the same tank, then the next clear destroys the plant', context => {
  reset();
  context.mock.method(Math, 'random', () => 0);
  useTDStore.setState({ gameTime: 19.9, enemies: [enemy('tank', { speed: 0 })],
    towers: [tower('protected', 'bottleGrass', 5, 3)],
    plantCovers: [{ id: 'cover', type: 'pumpkinHead', towerId: 'protected' }] });
  useTDStore.getState().update(0.2);
  assert.deepEqual(useTDStore.getState().towers.map(tower => tower.id), ['protected']);
  assert.equal(useTDStore.getState().plantCovers.length, 0);
  useTDStore.getState().update(20);
  assert.equal(useTDStore.getState().towers.length, 0);
  assert.equal(useTDStore.getState().plantCovers.length, 0);
});

test('two tanks clearing in the same frame cannot reuse the same pumpkin protection', context => {
  reset();
  context.mock.method(Math, 'random', () => 0);
  useTDStore.setState({ gameTime: 19.9, enemies: [enemy('first', { speed: 0 }), enemy('second', { speed: 0 })],
    towers: [tower('protected', 'bottleGrass', 5, 3)],
    plantCovers: [{ id: 'cover', type: 'pumpkinHead', towerId: 'protected' }] });
  useTDStore.getState().update(0.2);
  assert.equal(useTDStore.getState().towers.length, 0);
  assert.equal(useTDStore.getState().plantCovers.length, 0);
  assert.ok(useTDStore.getState().enemies.every(tank => Math.abs(tank.specialTimer! - 40.1) < 1e-8));
});

test('freeze pauses the clear countdown, including partial expiry frames', () => {
  reset();
  useTDStore.setState({ gameTime: 19, enemies: [enemy('tank', { freezeUntil: 21.5 })],
    towers: [tower('plant', 'bottleGrass', 5, 3)] });
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().enemies[0].specialTimer, 21);
  assert.equal(useTDStore.getState().enemies[0].pos.x, 0);
  useTDStore.getState().update(2);
  assert.equal(useTDStore.getState().enemies[0].specialTimer, 22.5);
  assert.equal(useTDStore.getState().towers.length, 1);
  assert.ok(Math.abs(useTDStore.getState().enemies[0].pos.x - 0.05) < 1e-8);
  useTDStore.getState().update(0.5);
  assert.equal(useTDStore.getState().towers.length, 0);
});

test('fast balloons cannot tunnel through a field, even across path turns', () => {
  reset();
  useTDStore.setState({ paths: [[{ x: 0, y: 0 }, { x: 0, y: 5 }, { x: 20, y: 5 }]],
    enemies: [enemy('balloon', { shape: 'balloonSoldier', pos: { x: 0, y: 0 }, speed: 100 })], towers: [tower()] });
  useTDStore.getState().update(1);
  const stopped = useTDStore.getState().enemies[0];
  assert.ok(stopped);
  assert.equal(stopped.pos.y, 5);
  assert.ok(Math.abs(stopped.pos.x - (5 - Math.sqrt(4.1 ** 2 - 2 ** 2))) < 1e-8);
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().enemies[0].pos.x, stopped.pos.x);
  useTDStore.setState({ towers: [] });
  useTDStore.getState().update(0.01);
  assert.ok(useTDStore.getState().enemies[0].pos.x > stopped.pos.x);
});

test('tank consumes a tree before balloon movement, stops and resets countdown', () => {
  reset();
  useTDStore.setState({ enemies: [enemy('balloon', { shape: 'balloonSoldier', speed: 2 }), enemy('tank', { speed: 10, specialTimer: 1 })], towers: [tower()] });
  useTDStore.getState().update(1);
  const state = useTDStore.getState();
  assert.equal(state.towers.length, 0);
  assert.equal(state.enemies[0].pos.x, 2);
  assert.equal(state.enemies[1].immobilizedUntil, 21.5);
  assert.equal(state.enemies[1].specialTimer, 21);
  const stoppedX = state.enemies[1].pos.x;
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().enemies[1].pos.x, stoppedX);
  assert.equal(useTDStore.getState().enemies[1].specialTimer, 22);
});

test('multiple tanks and trees are handled independently and stop duration caps at 30', () => {
  reset();
  useTDStore.setState({ towers: [tower('a'), { ...tower('b'), level: 100 }],
    enemies: [enemy('a', { speed: 10 }), enemy('b', { speed: 10 })] });
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().towers.length, 0);
  assert.equal(useTDStore.getState().enemies[0].immobilizedUntil, 31);
  assert.equal(useTDStore.getState().enemies[1].immobilizedUntil, 21.5);
});

test('frozen anti-air trees release balloons until thawed', () => {
  reset();
  useTDStore.setState({ towers: [{ ...tower(), frozenUntil: 2 }],
    enemies: [enemy('balloon', { shape: 'balloonSoldier', speed: 2 })] });
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().enemies[0].pos.x, 2);
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().enemies[0].pos.x, 2);
});

test('wind aura damages tanks without projectiles or knockback', () => {
  reset();
  const element = ELEMENT_PLANT_CONFIG.wind;
  useTDStore.setState({ towers: [{ ...tower(), element: { type: 'wind', level: 1, color: element.color, bulletColor: element.bulletColor } }],
    enemies: [enemy('tank', { pos: { x: 5, y: 5 }, progress: 0.25, t: 0.25, speed: 0, immobilizedUntil: 10 })] });
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().enemies[0].armorHp, 4999);
  assert.equal(useTDStore.getState().projectiles.length, 0);
});

test('tank leak defeats even with huge lives, leak overrides or same-frame healing', () => {
  reset();
  useTDStore.setState({ lives: 10000, maxLives: 10000, enemies: [
    enemy('tank', { pos: { x: 19.9, y: 5 }, progress: 0.995, t: 0.995, speed: 1, leakDamage: 0 }),
    enemy('charity', { hp: 0, specialType: 'charityAmbassador' }),
  ] });
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().lives, 0);
  assert.equal(useTDStore.getState().running, false);
});

test('tank resists 75% of electric flower channel damage on both armor and body', () => {
  for (const armorHp of [5000, 0]) {
    reset();
    useTDStore.setState({ towers: [tower('flower', 'electricFlower', 5, 3)], enemies: [
      enemy('tank', { pos: { x: 5, y: 5 }, t: 0.25, progress: 0.25, speed: 0, armorHp }),
    ] });
    useTDStore.getState().update(0.1);
    const tank = useTDStore.getState().enemies[0];
    assert.equal(tank.armorHp, armorHp > 0 ? armorHp - 1 : 0);
    assert.equal(tank.hp, armorHp > 0 ? 10000 : 9999);
    assert.equal(useTDStore.getState().damagePopups[0].damage, 1);
  }
});

test('electric flower wind aura receives the same tank resistance; other targets do not', () => {
  for (const shape of ['tank', 'circle'] as const) {
    reset();
    const config = ELEMENT_PLANT_CONFIG.wind;
    useTDStore.setState({ towers: [{ ...tower('flower', 'electricFlower', 5, 3),
      channelNextTickTime: 100, lockedTargetId: 'target', channelDamagePct: 0.008,
      element: { type: 'wind', level: 1, color: config.color, bulletColor: config.bulletColor },
    }], enemies: [enemy('target', { shape, pos: { x: 5, y: 5 }, t: 0.25, progress: 0.25, speed: 0 })] });
    useTDStore.getState().update(1);
    assert.equal(useTDStore.getState().enemies[0].armorHp, shape === 'tank' ? 4999.75 : 4999);
  }
});

test('a tree holds 15 balloons but collapses on the 16th and removes its cover', () => {
  reset();
  const balloons = Array.from({ length: 15 }, (_, index) => enemy(`b${index}`, { shape: 'balloonSoldier', speed: 2 }));
  useTDStore.setState({ towers: [tower()], enemies: balloons,
    plantCovers: [{ id: 'cover', type: 'pumpkinHead', towerId: 'tree' }] });
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().towers.length, 1);
  const beforeX = useTDStore.getState().enemies[0].pos.x;
  useTDStore.setState({ enemies: [...useTDStore.getState().enemies, enemy('b15', { shape: 'balloonSoldier', speed: 2 })] });
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().towers.length, 0);
  assert.equal(useTDStore.getState().plantCovers.length, 0);
  assert.ok(useTDStore.getState().enemies[0].pos.x > beforeX);
});

test('balloon capacity is simultaneous, not cumulative; dead balloons do not count', () => {
  reset();
  useTDStore.setState({ towers: [tower()], enemies: Array.from({ length: 15 }, (_, index) =>
    enemy(`old${index}`, { shape: 'balloonSoldier', speed: 2 })) });
  useTDStore.getState().update(1);
  useTDStore.setState({ enemies: [useTDStore.getState().enemies[0],
    ...Array.from({ length: 14 }, (_, index) => enemy(`new${index}`, { shape: 'balloonSoldier', speed: 2 })),
    enemy('dead', { shape: 'balloonSoldier', hp: 0, speed: 2 }),
  ] });
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().towers.length, 1);
});

test('collapsing fields release balloons into other fields and resolve cascading overloads', () => {
  reset();
  useTDStore.setState({ towers: [tower('first'), tower('second', 'antiAirTree', 10, 3)],
    enemies: Array.from({ length: 16 }, (_, index) => enemy(`b${index}`, { shape: 'balloonSoldier', speed: 10 })) });
  useTDStore.getState().update(1);
  assert.equal(useTDStore.getState().towers.length, 0);
  assert.ok(useTDStore.getState().enemies.every(balloon => balloon.pos.x === 10));
});

test('separate paths have independent tree capacities', () => {
  reset();
  useTDStore.setState({ paths: [path, [{ x: 0, y: 15 }, { x: 20, y: 15 }]],
    towers: [tower('overloaded'), tower('safe', 'antiAirTree', 5, 17)], enemies: [
      ...Array.from({ length: 16 }, (_, index) => enemy(`a${index}`, { shape: 'balloonSoldier', speed: 2 })),
      ...Array.from({ length: 15 }, (_, index) => enemy(`b${index}`, { shape: 'balloonSoldier', speed: 2, pathId: 1, pos: { x: 0, y: 15 } })),
    ] });
  useTDStore.getState().update(1);
  assert.deepEqual(useTDStore.getState().towers.map(tree => tree.id), ['safe']);
});
