import { Position } from '../types/game';

export type ShapeType = 'circle' | 'triangle' | 'square' | 'healer' | 'evilSniper' | 'rager' | 'summoner' | 'igniter' | 'armored' | 'iceShell' | 'freezer' | 'taunter' | 'purifier' | 'angryWriter' | 'bunker' | 'windShield' | 'windEye' | 'balloonSoldier' | 'armorRepairer' | 'tank' | 'jackInTheBox' | 'goldFence';

export interface Enemy {
  id: string;
  pos: Position;
  hp: number;
  maxHp: number;
  armorHp?: number;
  maxArmorHp?: number;
  speed: number; // 格/秒
  shape: ShapeType;
  leakDamage: number; // 泄漏时对玩家造成的伤害（生命扣减）
  level?: number; // 怪物等级（显示用，可选，默认1）
  isBoss?: boolean; // Boss 只影响显示体型等表现，不参与基础数值公式
  endlessWaveNumber?: number;
  specialType?: SpecialEnemyType;
  // 路径进度
  pathIndex: number; // 当前处于 path[pathIndex] -> path[pathIndex+1] 之间
  t: number; // [0,1)
  progress: number; // 全局进度，用于选取“最前进”目标
  pathId: number; // 该敌人所走的路径ID
  slowPct?: number;
  slowUntil?: number; // gameTime
  freezeUntil?: number; // gameTime
  armorBreakUntil?: number;
  elementHitTint?: { color: string; until: number };
  burnDamagePerSec?: number;
  burnSourcePlant?: PlantType;
  burnUntil?: number;
  burnAccumulator?: number;
  knockbackX?: number;
  knockbackY?: number;
  knockbackUntil?: number;
  windProjectileKnockbackUntil?: number;
  rewardGiven?: boolean;
  comboCounted?: boolean;
  deathEffectTriggered?: boolean;
  specialTimer?: number;
  explosionAt?: number;
  immobilizedUntil?: number;
  speedBoostMultiplier?: number;
  speedBoostUntil?: number;
  newspaperStunUntil?: number;
  newspaperEnraged?: boolean;
  windPressure?: {
    pos: Position;
    radius: number;
  };
}

export type PlantType = 'sunflower' | 'bottleGrass' | 'doubleBottleGrass' | 'flameBottleGrass' | 'puffShroom' | 'fourLeafClover' | 'boomerangLeaf' | 'pentagram' | 'pumpkinHead' | 'machineGun' | 'sniper' | 'rocket' | 'sunlightFlower' | 'hotPepper' | 'cycloneShroom' | 'windSailGrass' | 'windWallGrass' | 'magnetNeedle' | 'siegeRamGrass' | 'frostBlastShroom' | 'electricFlower' | 'holyFlower' | 'antiAirTree' | 'dandelion' | 'cactus' | 'bubbleTree';
export type ElementType = 'gold' | 'fire' | 'electric' | 'ice' | 'wind' | 'light';
export type TowerLevelKey = PlantType | `element:${ElementType}`;
export type TowerLevelMap = Partial<Record<TowerLevelKey, number>>;
export type CardLoadout = { plants: PlantType[]; elements: ElementType[] };

export type AtBaseModeType = 'normal' | 'conveyor' | 'lastStand' | 'flexible' | 'whackAMole';
export type AtModeType = AtBaseModeType | 'phantom' | 'restricted';
export type ConveyorItem =
  | { kind: 'plant'; id: PlantType; weight?: number }
  | { kind: 'element'; id: ElementType; weight?: number };

export type AtRestrictions = {
  fixedCards?: CardLoadout;
  bannedPlants?: PlantType[];
  bannedElements?: ElementType[];
  maxLevel?: number;
  maxPerPlant?: Partial<Record<PlantType, number>>;
  maxTotalPlants?: number;
  minEndSun?: number;
  plantCooldownSec?: number;
  maxPlantCards?: number;
  maxElementCards?: number;
};

export type AtModeConfig = {
  type: AtModeType;
  phantom?: {
    subMode: AtBaseModeType;
  };
  /** @deprecated Legacy draft compatibility. New drafts use type: 'phantom'. */
  phantomSpawn?: boolean;
  conveyor?: {
    intervalSec: number;
    maxQueue: number;
    pool: ConveyorItem[];
  };
  lastStand?: {
    startGold: number;
    bannedPlants?: PlantType[];
    disableKillRewards?: boolean;
    killReward?: number;
  };
  flexible?: {
    mode: 'sequence' | 'random';
    mapIds: number[];
  };
  whackAMole?: {
    plants: PlantType[];
    hammerBaseDamage: number;
  };
  /** @deprecated Restrictions are now an independent level option. */
  restrictions?: AtRestrictions;
};

export type SpecialEnemyType = 'charityAmbassador';

export type SpecialEnemyConfig = {
  enabled: boolean;
  type: SpecialEnemyType;
  chance: number;
};

export type LabPlantStatOverride = Partial<Record<'cost' | 'range' | 'damage' | 'fireRate' | 'projectileSpeed' | 'placementCooldown' | 'incomeInterval' | 'incomeBase' | 'incomeBonusPerLevel', number>>;
export type LabMonsterStatOverride = Partial<Record<'hp' | 'armorHp' | 'speed' | 'leakDamage', number>>;
export type LabOverrides = {
  plants?: Partial<Record<PlantType, LabPlantStatOverride>>;
  monsters?: Partial<Record<ShapeType, LabMonsterStatOverride>>;
};

export type TowerType = PlantType;
export type GameMode = 'campaign' | 'at' | 'endless' | 'endlessTest' | 'lab';

export interface Tower {
  id: string;
  pos: Position;
  type: PlantType;
  level?: number; // 塔等级（默认1）
  range: number; // 格
  damage: number;
  fireRate: number; // 次/秒
  lastShotTime: number;
  lockedTargetId?: string;
  splashRadius?: number;
  slowPct?: number;
  slowDuration?: number;
  projectileSpeed?: number;
  penetration?: boolean;
  armorPenetrationThreshold?: number;
  color?: string;
  bulletColor?: string;
  incomeInterval?: number;
  incomeBase?: number;
  incomeBonusPerLevel?: number;
  lastIncomeTime?: number;
  controlAuraLastPulseTime?: number;
  channelDamagePct?: number;
  channelNextTickTime?: number;
  frozenUntil?: number;
  expiresAt?: number;
  element?: {
    type: ElementType;
    level: number;
    color: string;
    bulletColor: string;
  };
}

export interface Projectile {
  id: string;
  pos: Position;
  targetId?: string | null;
  speed: number; // 格/秒
  damage: number;
  from: PlantType;
  splashRadius?: number;
  slowPct?: number;
  slowDuration?: number;
  color?: string;
  direction?: { x: number; y: number };
  unguided?: boolean;
  piercing?: boolean;
  pierced?: Record<string, boolean>;
  sourceTowerId?: string;
  elementType?: ElementType;
  breakArmorDuration?: number;
  armorPenetrationThreshold?: number;
  unarmoredDamageMultiplier?: number;
  armorDamageMultiplier?: number;
  healthDamageMultiplier?: number;
  armorBreakKnockback?: number;
  burnDamagePerSec?: number;
  burnDuration?: number;
  splashPercent?: number;
  knockbackDistance?: number;
  pierceLimit?: number;
  pierceHitCount?: number;
  damageDecayFactor?: number;
  bounceCount?: number;
  maxBounces?: number;
  returnToSource?: boolean;
  returning?: boolean;
  origin?: Position;
  returnRange?: number;
  expandingWave?: { startedAt: number; maxRadius: number; hitIds: ReadonlySet<string> };
}

export interface ElementCast {
  id: string;
  element: ElementType;
  pos: Position;
  triggerTime: number;
  level: number;
}

export interface DamagePopup {
  id: string;
  pos: Position;
  damage: number;
  color: string;
  until: number;
}

export interface WindWall {
  id: string;
  sourceTowerId: string;
  pathId: number;
  pathIndex: number;
  t: number;
  progress: number;
  pos: Position;
  normal: Position;
  width: number;
  activeAt: number;
  expiresAt: number;
  affectedEnemyIds: string[];
}

export interface PlantCover {
  id: string;
  type: 'pumpkinHead';
  towerId: string;
}

export interface SunPickup {
  id: string;
  pos: Position;
  value: number;
  source: 'plant' | 'sky';
  createdAt: number;
  expiresAt: number;
  falling?: boolean;
  landedAt?: number;
  collecting?: boolean;
  collectedAt?: number;
  collectFrom?: Position;
}

export interface WaveGroup {
  bossSpeed?: number;
  type: ShapeType;
  count: number;
  interval: number; // 秒
  level: number; // 怪物等级（决定HP和速度）
  reward?: number; // 兼容旧草稿；运行时击杀奖励按怪物类型/Boss写死
  isBoss?: boolean; // 是否按 Boss 体型渲染，可与多数量/自动分流共存
  startDelay?: number; // 从本波开始后延迟几秒开始刷；同一延迟可同时刷多个怪组
  pathId?: number; // 指定走哪条路径（多路径地图）
  leakDamage?: number; // 泄漏伤害（默认1）
}

export interface WaveDef {
  groups: WaveGroup[];
}

export interface SpawnCursor {
  groupIndex: number;
  nextSpawnTime: number; // 下一次刷新的绝对时间
  remaining: number; // 当前小组剩余
}

export interface TDState {
  running: boolean;
  gameTime: number;
  combo: number;
  plantDamage?: Partial<Record<PlantType, number>>;
  damageWeekKey?: string;
  gold: number;
  lives: number;
  maxLives: number;
  // 地图
  paths: Position[][];
  mapWidth: number;
  mapHeight: number;
  roadWidthCells: number; // 路宽（用于放置限制 & 渲染）
  plantGrid: Position[]; // 可种植的格子点
  // 实体
  activeMapId?: number;
  activeMapName?: string;
  enemies: Enemy[];
  towers: Tower[];
  plantCovers: PlantCover[];
  projectiles: Projectile[];
  singleUseCasts: ElementCast[];
  windWalls: WindWall[];
  damagePopups: DamagePopup[];
  sunPickups: SunPickup[];
  elementCooldowns: Partial<Record<ElementType, number>>;
  plantCooldowns: Partial<Record<PlantType, number>>;
  availablePlants: PlantType[];
  availableElements: ElementType[];
  atModeConfig?: AtModeConfig | null;
  restrictions?: AtRestrictions;
  specialEnemyConfig?: SpecialEnemyConfig | null;
  conveyorQueue: ConveyorItem[];
  nextConveyorItemAt?: number | null;
  nextSkySunAt?: number | null;
  autoCollectSun?: boolean;
  disableKillRewards?: boolean;
  killRewardOverride?: number | null;
  hammerLevel: number;
  hammerBaseDamage: number;
  // 波次
  waves: WaveDef[];
  waveIndex: number; // 当前波次（从0计）
  nextWaveStartTime?: number | null;
  isWaveActive: boolean;
  spawnCursor?: SpawnCursor[] | null;
  // 玩家塔等级映射（用于放塔时按等级缩放面板）
  towerLevelMap?: TowerLevelMap;
  labOverrides?: LabOverrides | null;
  mode?: GameMode;
  lifeBonusPerWave?: number;
  wavesCleared?: number;
  endlessPendingClearWaves?: number[];
  endlessWaveFactory?: ((waveNumber: number) => WaveDef) | null;
}
