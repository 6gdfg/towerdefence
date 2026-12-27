import type { TDState, Projectile } from '../src/td/types.js';
import { ELEMENT_ITEM_IDS, PLANT_ITEM_IDS } from './unlocks.js';
import { ENDLESS_MODE_LIVES, ENDLESS_MODE_MAX_ELEMENTS, ENDLESS_MODE_MAX_PLANTS } from './endless.js';

export const ENDLESS_SAVE_VERSION = 1;
export const ENDLESS_SAVE_MAX_BYTES = 1024 * 1024;
const MAX_NUMBER = 1e12;
const SHAPES = ['circle', 'triangle', 'square', 'healer', 'evilSniper', 'rager', 'summoner', 'igniter', 'armored', 'iceShell', 'freezer', 'taunter', 'purifier', 'angryWriter', 'bunker', 'windShield', 'windEye', 'balloonSoldier', 'armorRepairer', 'tank', 'jackInTheBox', 'goldFence'];
const ELEMENTS: readonly string[] = ELEMENT_ITEM_IDS.map(id => id.slice(8));
const STATE_KEYS = ['gameTime', 'combo', 'plantDamage', 'damageWeekKey', 'restrictions', 'gold', 'lives', 'maxLives', 'enemies', 'towers', 'plantCovers', 'projectiles', 'singleUseCasts', 'windWalls', 'sunPickups', 'elementCooldowns', 'plantCooldowns', 'availablePlants', 'availableElements', 'towerLevelMap', 'autoCollectSun', 'waves', 'waveIndex', 'wavesCleared', 'endlessPendingClearWaves', 'isWaveActive', 'spawnCursor', 'nextWaveStartTime', 'nextSkySunAt'] as const;
type SavedProjectile = Omit<Projectile, 'expandingWave'> & {
  expandingWave?: { startedAt: number; maxRadius: number; hitIds: string[] };
};
type SavedState = Omit<Pick<TDState, typeof STATE_KEYS[number]>, 'projectiles'> & { projectiles: SavedProjectile[] };
export type EndlessSnapshot = { version: typeof ENDLESS_SAVE_VERSION; mapId: number; state: SavedState };
export type EndlessCloudSave = { runId: string; revision: number; savedAt: string; snapshot: EndlessSnapshot; compatible?: boolean };

function record(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function number(value: unknown, min = -MAX_NUMBER, max = MAX_NUMBER): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}
function integer(value: unknown, min = 0, max = 1000000): value is number {
  return number(value, min, max) && Number.isInteger(value);
}
function position(value: unknown) { return record(value) && number(value.x) && number(value.y); }
function id(value: unknown): value is string { return typeof value === 'string' && value.length > 0 && value.length <= 160; }
function ids(value: unknown, max = 10000): value is string[] {
  return Array.isArray(value) && value.length <= max && value.every(id) && new Set(value).size === value.length;
}
function entities(value: unknown, required: (entity: Record<string, any>) => boolean) {
  return Array.isArray(value) && value.length <= 10000 && value.every(entity => record(entity) && id(entity.id) && required(entity))
    && new Set(value.map(entity => entity.id)).size === value.length;
}
function numericFields(value: Record<string, any>, fields: string[]) {
  return fields.every(field => number(value[field]));
}
function optionalNumbers(value: Record<string, any>, fields: string[]) {
  return fields.every(field => value[field] === undefined || number(value[field]));
}
function optionalFlags(value: Record<string, any>, fields: string[]) {
  return fields.every(field => value[field] === undefined || typeof value[field] === 'boolean');
}
function optionalPosition(value: unknown) { return value === undefined || position(value); }
function safeJson(value: unknown, depth = 0): boolean {
  if (depth > 12) return false;
  if (value == null || typeof value === 'boolean') return true;
  if (typeof value === 'number') return number(value);
  if (typeof value === 'string') return value.length <= 160;
  if (Array.isArray(value)) return value.length <= 10000 && value.every(item => safeJson(item, depth + 1));
  return record(value) && Object.keys(value).length <= 10000 && Object.entries(value).every(([key, item]) =>
    key !== '__proto__' && key !== 'prototype' && key !== 'constructor' && key.length <= 160 && safeJson(item, depth + 1));
}
function validRestrictions(value: unknown) {
  if (value === undefined) return true;
  if (!record(value)) return false;
  const limits = ['maxLevel', 'maxTotalPlants', 'minEndSun', 'plantCooldownSec', 'maxPlantCards', 'maxElementCards'];
  const plants = (cards: unknown) => ids(cards, PLANT_ITEM_IDS.length)
    && cards.every(plant => (PLANT_ITEM_IDS as readonly string[]).includes(plant));
  const elements = (cards: unknown) => ids(cards, ELEMENTS.length) && cards.every(element => ELEMENTS.includes(element));
  return Object.keys(value).every(key => [...limits, 'bannedPlants', 'bannedElements', 'fixedCards', 'maxPerPlant'].includes(key))
    && limits.every(key => value[key] === undefined || integer(value[key], key === 'maxLevel' ? 1 : 0))
    && (value.bannedPlants === undefined || plants(value.bannedPlants))
    && (value.bannedElements === undefined || elements(value.bannedElements))
    && (value.fixedCards === undefined || (record(value.fixedCards)
      && plants(value.fixedCards.plants) && elements(value.fixedCards.elements)))
    && (value.maxPerPlant === undefined || (record(value.maxPerPlant) && Object.entries(value.maxPerPlant)
      .every(([plant, limit]) => (PLANT_ITEM_IDS as readonly string[]).includes(plant) && integer(limit))));
}

export function isEndlessSnapshot(value: unknown): value is EndlessSnapshot {
  if (!record(value) || value.version !== ENDLESS_SAVE_VERSION || !integer(value.mapId, 1, 10000)
    || Object.keys(value).some(key => !['version', 'mapId', 'state'].includes(key)) || !record(value.state) || !safeJson(value)) return false;
  if (new TextEncoder().encode(JSON.stringify(value)).length > ENDLESS_SAVE_MAX_BYTES) return false;
  const state = value.state;
  if (!validRestrictions(state.restrictions)) return false;
  if (state.plantDamage !== undefined && (!record(state.plantDamage) || !Object.entries(state.plantDamage)
    .every(([plant, damage]) => (PLANT_ITEM_IDS as readonly string[]).includes(plant) && number(damage, 0)))) return false;
  if (state.damageWeekKey !== undefined && (typeof state.damageWeekKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(state.damageWeekKey))) return false;
  if (Object.keys(state).some(key => !(STATE_KEYS as readonly string[]).includes(key))
    || !number(state.gameTime, 0) || !integer(state.combo, 0, MAX_NUMBER) || !number(state.gold, 0)
    || !integer(state.lives, 1, ENDLESS_MODE_LIVES) || state.maxLives !== ENDLESS_MODE_LIVES
    || !integer(state.waveIndex) || !integer(state.wavesCleared, 0, state.waveIndex)
    || typeof state.isWaveActive !== 'boolean' || typeof state.autoCollectSun !== 'boolean') return false;
  if (!ids(state.availablePlants, ENDLESS_MODE_MAX_PLANTS) || !state.availablePlants.every((plant: string) => (PLANT_ITEM_IDS as readonly string[]).includes(plant))
    || !ids(state.availableElements, ENDLESS_MODE_MAX_ELEMENTS) || !state.availableElements.every((element: string) => ELEMENTS.includes(element))) return false;
  for (const [field, keys] of [['elementCooldowns', ELEMENTS], ['plantCooldowns', PLANT_ITEM_IDS], ['towerLevelMap', [...PLANT_ITEM_IDS, ...ELEMENT_ITEM_IDS]]] as const) {
    if (!record(state[field]) || !Object.entries(state[field]).every(([key, amount]) => (keys as readonly string[]).includes(key)
      && (field === 'towerLevelMap' ? integer(amount, 1) : number(amount, 0)))) return false;
  }
  if (!Array.isArray(state.endlessPendingClearWaves) || state.endlessPendingClearWaves.length > 10000
    || !state.endlessPendingClearWaves.every((wave: unknown) => integer(wave, 1, state.waveIndex))
    || new Set(state.endlessPendingClearWaves).size !== state.endlessPendingClearWaves.length
    || state.wavesCleared + state.endlessPendingClearWaves.length !== state.waveIndex) return false;
  if (!Array.isArray(state.waves) || state.waves.length !== 1 || !record(state.waves[0]) || !Array.isArray(state.waves[0].groups)) return false;
  const groups = state.waves[0].groups;
  if (!groups.length || groups.length > 50 || !groups.every((group: any) => record(group) && SHAPES.includes(group.type)
    && integer(group.count, 1, 50) && group.interval === 0.4 && group.level === 1 + state.waveIndex * 2
    && optionalNumbers(group, ['startDelay', 'bossSpeed', 'leakDamage', 'pathId']) && optionalFlags(group, ['isBoss']))
    || groups.reduce((sum: number, group: any) => sum + group.count, 0) !== 50) return false;
  if (state.spawnCursor !== null && (!Array.isArray(state.spawnCursor) || state.spawnCursor.length > groups.length
    || !state.spawnCursor.every((cursor: any) => record(cursor) && integer(cursor.groupIndex, 0, groups.length - 1)
      && integer(cursor.remaining, 1, groups[cursor.groupIndex].count) && number(cursor.nextSpawnTime, 0)))) return false;
  if (state.isWaveActive !== (Array.isArray(state.spawnCursor) && state.spawnCursor.length > 0)) return false;
  if (Array.isArray(state.spawnCursor) && new Set(state.spawnCursor.map((cursor: any) => cursor.groupIndex)).size !== state.spawnCursor.length) return false;
  if (!(state.nextWaveStartTime === null || number(state.nextWaveStartTime, 0))
    || !(state.nextSkySunAt === null || number(state.nextSkySunAt, 0))) return false;
  if (!entities(state.enemies, entity => SHAPES.includes(entity.shape) && position(entity.pos)
    && numericFields(entity, ['hp', 'maxHp', 'speed', 'leakDamage', 't', 'progress'])
    && integer(entity.pathId) && integer(entity.pathIndex) && integer(entity.endlessWaveNumber, 1, state.waveIndex + 1)
    && optionalNumbers(entity, ['armorHp', 'maxArmorHp', 'level', 'slowPct', 'slowUntil', 'freezeUntil', 'armorBreakUntil', 'burnDamagePerSec', 'burnUntil', 'burnAccumulator', 'knockbackX', 'knockbackY', 'knockbackUntil', 'windProjectileKnockbackUntil', 'specialTimer', 'explosionAt', 'immobilizedUntil', 'speedBoostMultiplier', 'speedBoostUntil', 'newspaperStunUntil'])
    && optionalFlags(entity, ['isBoss', 'rewardGiven', 'comboCounted', 'deathEffectTriggered', 'newspaperEnraged'])
    && (entity.specialType === undefined || entity.specialType === 'charityAmbassador')
    && (entity.burnSourcePlant === undefined || (PLANT_ITEM_IDS as readonly string[]).includes(entity.burnSourcePlant))
    && (entity.windPressure === undefined || (record(entity.windPressure) && position(entity.windPressure.pos) && number(entity.windPressure.radius, 0)))
    && (entity.elementHitTint === undefined || (record(entity.elementHitTint) && id(entity.elementHitTint.color) && number(entity.elementHitTint.until))))
    || !entities(state.towers, entity => state.availablePlants.includes(entity.type) && position(entity.pos)
      && integer(entity.level, 1) && numericFields(entity, ['range', 'damage', 'fireRate', 'lastShotTime'])
      && optionalNumbers(entity, ['splashRadius', 'slowPct', 'slowDuration', 'projectileSpeed', 'armorPenetrationThreshold', 'incomeInterval', 'incomeBase', 'incomeBonusPerLevel', 'lastIncomeTime', 'controlAuraLastPulseTime', 'channelDamagePct', 'channelNextTickTime', 'frozenUntil', 'expiresAt'])
      && optionalFlags(entity, ['penetration']) && (entity.lockedTargetId === undefined || id(entity.lockedTargetId))
      && (entity.element === undefined || (record(entity.element) && ELEMENTS.includes(entity.element.type) && integer(entity.element.level, 1))))
    || !entities(state.projectiles, entity => (PLANT_ITEM_IDS as readonly string[]).includes(entity.from) && position(entity.pos)
      && numericFields(entity, ['speed', 'damage']) && optionalPosition(entity.direction) && optionalPosition(entity.origin)
      && optionalNumbers(entity, ['splashRadius', 'slowPct', 'slowDuration', 'breakArmorDuration', 'armorPenetrationThreshold', 'unarmoredDamageMultiplier', 'armorDamageMultiplier', 'healthDamageMultiplier', 'armorBreakKnockback', 'burnDamagePerSec', 'burnDuration', 'splashPercent', 'knockbackDistance', 'pierceLimit', 'pierceHitCount', 'damageDecayFactor', 'bounceCount', 'maxBounces', 'returnRange'])
      && optionalFlags(entity, ['unguided', 'piercing', 'returnToSource', 'returning'])
      && (entity.elementType === undefined || ELEMENTS.includes(entity.elementType))
      && (entity.targetId == null || id(entity.targetId))
      && (entity.pierced === undefined || (record(entity.pierced) && Object.values(entity.pierced).every(value => typeof value === 'boolean')))
      && (entity.expandingWave === undefined || (record(entity.expandingWave)
        && numericFields(entity.expandingWave, ['startedAt', 'maxRadius']) && ids(entity.expandingWave.hitIds))))
    || !entities(state.plantCovers, entity => entity.type === 'pumpkinHead' && id(entity.towerId))
    || !entities(state.singleUseCasts, entity => ELEMENTS.includes(entity.element) && position(entity.pos)
      && number(entity.triggerTime, 0) && integer(entity.level, 1))
    || !entities(state.windWalls, entity => id(entity.sourceTowerId) && position(entity.pos) && position(entity.normal)
      && numericFields(entity, ['t', 'progress', 'width', 'activeAt', 'expiresAt']) && integer(entity.pathId) && integer(entity.pathIndex) && ids(entity.affectedEnemyIds))
    || !entities(state.sunPickups, entity => position(entity.pos) && numericFields(entity, ['value', 'createdAt', 'expiresAt'])
      && ['plant', 'sky'].includes(entity.source) && optionalNumbers(entity, ['landedAt', 'collectedAt'])
      && optionalFlags(entity, ['falling', 'collecting']) && optionalPosition(entity.collectFrom))) return false;
  return true;
}

export function createEndlessSnapshot(state: TDState): EndlessSnapshot {
  if (state.mode !== 'endless' || state.lives <= 0 || state.activeMapId == null) throw new Error('当前对局无法保存。');
  const saved: Record<string, unknown> = Object.fromEntries(STATE_KEYS.map(key => [key, state[key] ?? (['towerLevelMap', 'elementCooldowns', 'plantCooldowns', 'plantDamage'].includes(key) ? {} : ['damageWeekKey', 'restrictions'].includes(key) ? undefined : null)]));
  saved.projectiles = state.projectiles.map(projectile => ({ ...projectile, expandingWave: projectile.expandingWave
    ? { ...projectile.expandingWave, hitIds: [...projectile.expandingWave.hitIds] } : undefined }));
  // Only battle data is serialized; store actions and derived map geometry stay local.
  const snapshot = JSON.parse(JSON.stringify({ version: ENDLESS_SAVE_VERSION, mapId: state.activeMapId, state: saved }));
  if (!isEndlessSnapshot(snapshot)) throw new Error('存档数据不完整或超过 1 MB，请稍后重试。');
  return snapshot;
}

export function restoreEndlessSnapshot(snapshot: EndlessSnapshot): Partial<TDState> {
  if (!isEndlessSnapshot(snapshot)) throw new Error('存档版本不兼容或数据损坏。');
  const copy: EndlessSnapshot = JSON.parse(JSON.stringify(snapshot));
  return { ...copy.state, plantDamage: copy.state.plantDamage ?? {}, damageWeekKey: copy.state.damageWeekKey, restrictions: copy.state.restrictions,
    running: false, damagePopups: [], projectiles: copy.state.projectiles.map(projectile => ({
    ...projectile, expandingWave: projectile.expandingWave ? { ...projectile.expandingWave, hitIds: new Set(projectile.expandingWave.hitIds) } : undefined,
  })) };
}
