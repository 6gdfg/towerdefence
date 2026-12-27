import { ElementType, LabOverrides, PlantType } from './types';

export interface BasePlantConfig {
  id: PlantType;
  name: string;
  icon: string;
  cost: number;
  placementCooldown?: number;
  lifetimeSec?: number;
  range: number;
  damage: number;
  damageScalePerLevel?: number;
  fireRate: number;
  projectileSpeed: number;
  shotCount?: number;
  radialShotCount?: number;
  expandingWave?: boolean;
  randomBurstShotCount?: number;
  randomElementShot?: {
    type: ElementType;
    chance: number;
    level: number;
  };
  overlayType?: 'pumpkinHead';
  upgradeable?: boolean;
  penetration?: boolean;
  armorPenetrationThreshold?: number;
  attacksAir?: boolean;
  pierceLimit?: number;
  damageDecayFactor?: number;
  returnToSource?: boolean;
  breakArmorDuration?: number;
  armorDamageMultiplier?: number;
  healthDamageMultiplier?: number;
  armorBreakKnockback?: number;
  targetPriority?: 'armorFirst' | 'activeArmorFirst';
  activeAbilityCost?: number;
  incomeInterval?: number;
  incomeIntervalReductionPerLevel?: number;
  incomeIntervalFloor?: number;
  incomeBase?: number;
  incomeBonusPerLevel?: number;
  sunflowerBoostAura?: {
    radiusCells: number;
    speedBonus: number;
    bonusPerLevel: number;
  };
  elementAllowed?: boolean;
  allowedElementTypes?: ElementType[];
  controlAura?: {
    slowPct: number;
    slowBonusPerLevel: number;
    pulseInterval: number;
    knockbackDistance: number;
    knockbackBonusPerLevel: number;
  };
  antiAirField?: {
    maxBalloons: number;
    rangeBase: number;
    rangePerLevel: number;
    maxRange: number;
    tankStopBaseSec: number;
    tankStopPerLevelSec: number;
    maxTankStopSec: number;
  };
  fireRateAura?: {
    radiusCells: number;
    baseBonus: number;
    bonusPerLevel: number;
    maxBonus: number;
  };
  windWall?: {
    delaySec: number;
    durationBaseSec: number;
    durationPerLevelSec: number;
    slowPct: number;
    slowDurationSec: number;
    knockbackDistance: number;
    width: number;
  };
  channelAttack?: {
    tickInterval: number;
    initialDamagePct: number;
    rampPctPerTick: number;
    color: string;
  };
  instantEffect?: {
    type: 'crossDamage';
    tolerance: number;
    delaySec: number;
  } | {
    type: 'radiusFrostBlast';
    radius: number;
    delaySec: number;
    freezeDuration: number;
    slowPct: number;
    slowDuration: number;
  };
  description: string;
}

export interface ElementConfig {
  id: ElementType;
  name: string;
  description: string;
  cost: number;
  color: string;
  bulletColor: string;
  fireRateMultiplier?: number;
  fireRatePenalty?: number;
  damageMultiplier?: number;
  damageBonusPerLevel?: number;
  penetration?: boolean;
  breakArmor?: {
    multiplier: number;
    duration: number;
  };
  armorPenetration?: { base: number; perLevel: number };
  unarmoredDamageMultiplier?: number;
  burn?: {
    damagePerSecond: number;
    bonusPerLevel: number;
    duration: number;
  };
  splash?: {
    radius: number;
    damagePercent: number;
    bonusPerLevel: number;
  };
  slow?: {
    pct: number;
    duration: number;
  };
  knockback?: {
    distance: number;
  };
  aura?: {
    damagePerSecond: number;
    bonusPerLevel: number;
  };
  bounce?: {
    maxBounces: number;
  };
}

export const DEFAULT_PLANT_COLOR = '#d1d5db'; // 灰色
export const DEFAULT_BULLET_COLOR = '#9ca3af'; // 灰色

export const BASE_PLANTS_CONFIG: Record<PlantType, BasePlantConfig> = {
  sunflower: {
    id: 'sunflower',
    name: '向日葵',
    icon: '★',
    cost: 40,
    range: 0,
    damage: 0,
    fireRate: 0,
    projectileSpeed: 0,
    incomeInterval: 7,
    incomeIntervalReductionPerLevel: 0.1,
    incomeIntervalFloor: 4,
    incomeBase: 25,
    incomeBonusPerLevel: 1,
    description: '每7秒在附近生成一个基础价值25的阳光；每级阳光+1、周期-0.1秒，周期最低4秒。',
  },
  bottleGrass: {
    id: 'bottleGrass',
    name: '瓶子草',
    icon: '⚱',
    cost: 80,
    range: 3.2,
    damage: 26,
    fireRate: 1.2,
    projectileSpeed: 8,
    description: '单体攻击，综合性能均衡。',
  },
  doubleBottleGrass: {
    id: 'doubleBottleGrass',
    name: '双发瓶子草',
    icon: '▣',
    cost: 160,
    range: 3.2,
    damage: 26,
    fireRate: 1.2,
    projectileSpeed: 8,
    shotCount: 2,
    description: '一次发射两颗瓶子草子弹，其他数值与瓶子草相同。',
  },
  flameBottleGrass: {
    id: 'flameBottleGrass',
    name: '火焰瓶子草',
    icon: 'o',
    cost: 120,
    range: 3.2,
    damage: 26,
    fireRate: 1.2,
    projectileSpeed: 8,
    elementAllowed: false,
    randomElementShot: {
      type: 'fire',
      chance: 0.5,
      level: 1,
    },
    description: '每发子弹独立判定，50% 概率变为一级火元素子弹；其余数值与瓶子草相同，禁止附加元素。',
  },
  puffShroom: {
    id: 'puffShroom',
    name: '小喷菇',
    icon: '□',
    cost: 0,
    placementCooldown: 7,
    lifetimeSec: 10,
    range: 3.2,
    damage: 26,
    fireRate: 1.2,
    projectileSpeed: 8,
    description: '免费放置，10秒后消失，放置后需要短暂冷却；其余性能与瓶子草相同。',
  },
  fourLeafClover: {
    id: 'fourLeafClover',
    name: '四叶草',
    icon: '🍀',
    cost: 270,
    range: 3.8,
    damage: 21,
    fireRate: 1.0,
    projectileSpeed: 9,
    penetration: true,
    description: '子弹直线穿透敌人，射程略长。',
  },
  boomerangLeaf: {
    id: 'boomerangLeaf',
    name: '回旋叶',
    icon: '<',
    cost: 180,
    range: 4.5,
    damage: 26,
    fireRate: 1.2,
    projectileSpeed: 11,
    penetration: true,
    returnToSource: true,
    allowedElementTypes: ['gold', 'fire', 'electric', 'ice', 'wind'],
    description: '叶刃无限穿透，飞至射程边缘后折返；去程和回程均可命中敌人。',
  },
  pentagram: {
    id: 'pentagram',
    name: '五芒星',
    icon: '*',
    cost: 220,
    range: 3.2,
    damage: 26,
    fireRate: 1.2,
    projectileSpeed: 8,
    radialShotCount: 5,
    description: '无视敌人位置，始终向正五边形的五个方向发射无锁敌子弹；普通子弹在命中或到达地图边界时消失。',
  },
  pumpkinHead: {
    id: 'pumpkinHead',
    name: '南瓜头',
    icon: 'O',
    cost: 100,
    range: 0,
    damage: 0,
    fireRate: 0,
    projectileSpeed: 0,
    overlayType: 'pumpkinHead',
    upgradeable: false,
    elementAllowed: false,
      description: '只能覆盖在已有植物上，护罩存在时免疫怪物对植物施加的影响。坦克或玩偶匣怪清除植物时，南瓜头抵挡一次后消失，植物保留。独立护罩，没有等级。',
  },
  machineGun: {
    id: 'machineGun',
    name: '机枪',
    icon: '▲',
    cost: 200,
    range: 3.0,
    damage: 15,
    fireRate: 4.5,
    projectileSpeed: 9,
    description: '攻速极快，单发伤害较低。',
  },
  sniper: {
    id: 'sniper',
    name: '狙击手',
    icon: '▸',
    cost: 250,
    range: 99,
    damage: 250,
    fireRate: 0.36,
    projectileSpeed: 14,
    armorPenetrationThreshold: 200,
    description: '射程覆盖整张地图，伤害高但攻速极慢，穿甲临界值200。',
  },
  rocket: {
    id: 'rocket',
    name: '火箭',
    icon: '◆',
    cost: 250,
    range: 6.5,
    damage: 26,
    fireRate: 1.2,
    projectileSpeed: 10,
    penetration: true,
    pierceLimit: 5,
    damageDecayFactor: 0.8,
    description: '穿透型火箭，命中目标后伤害逐次递减，仅能命中有限数量敌人。',
  },
  sunlightFlower: {
    id: 'sunlightFlower',
    name: '日光花',
    icon: '▣',
    cost: 10,
    range: 3.2,
    damage: 30,
    fireRate: 0,
    projectileSpeed: 8,
    activeAbilityCost: 10,
    description: '点击任意日光花，全场可攻击的日光花一起发射，每株消耗10阳光；各自按射程索敌，冻结时不发射。阳光不足以支付整次齐射时不触发，平时不自动攻击。',
  },
  holyFlower: {
    id: 'holyFlower',
    name: '圣辉花',
    icon: '✦',
    cost: 180,
    range: 99,
    damage: 10,
    fireRate: 2,
    projectileSpeed: 14,
    sunflowerBoostAura: {
      radiusCells: 2,
      speedBonus: 0.2,
      bonusPerLevel: 0.03,
    },
    description: '辅助攻击植物：全屏索敌；自身周围 5x5 区域内向日葵产速提升，多个圣辉花不叠加。',
  },
  hotPepper: {
    id: 'hotPepper',
    name: '火爆辣椒',
    icon: '◇',
    cost: 200,
    placementCooldown: 40,
    range: 0,
    damage: 900,
    fireRate: 0,
    projectileSpeed: 0,
    elementAllowed: false,
    instantEffect: {
      type: 'crossDamage',
      tolerance: 0.55,
      delaySec: 0.5,
    },
    description: '一次性植物：种植后短暂延迟，对所在横行和竖行范围内的全部怪物造成伤害，然后消失。',
  },
  frostBlastShroom: {
    id: 'frostBlastShroom',
    name: '霜爆菇',
    icon: '◇',
    cost: 250,
    range: 0,
    damage: 150,
    fireRate: 0,
    projectileSpeed: 0,
    elementAllowed: false,
    instantEffect: {
      type: 'radiusFrostBlast',
      radius: 4.4,
      delaySec: 1,
      freezeDuration: 3,
      slowPct: 0.3,
      slowDuration: 10,
    },
    description: '一次性植物：放置 1 秒后在半径 4.4 内造成伤害，冻结 3 秒，并施加 10 秒 30% 减速。',
  },
  cycloneShroom: {
    id: 'cycloneShroom',
    name: '气旋菇',
    icon: '◎',
    cost: 70,
    range: 3.2,
    damage: 0,
    fireRate: 0,
    projectileSpeed: 0,
    allowedElementTypes: ['wind'],
    controlAura: {
      slowPct: 0.2,
      slowBonusPerLevel: 0.03,
      pulseInterval: 10,
      knockbackDistance: 0.2,
      knockbackBonusPerLevel: 0.1,
    },
    description: '永久风场植物：范围内怪物持续减速，并每隔一段时间轻微击退范围内全部怪物。',
  },
  antiAirTree: {
    id: 'antiAirTree',
    name: '防空树',
    icon: 'T',
    cost: 1000,
    placementCooldown: 90,
    range: 4.1,
    damage: 0,
    fireRate: 0,
    projectileSpeed: 0,
    allowedElementTypes: ['wind'],
    antiAirField: {
      maxBalloons: 15,
      rangeBase: 4,
      rangePerLevel: 0.1,
      maxRange: 6,
      tankStopBaseSec: 20,
      tankStopPerLevelSec: 0.5,
      maxTankStopSec: 30,
    },
    description: '阻挡半径内气球兵前进，同时阻拦超过15只时消失。坦克进入时消耗自身，令坦克静止并重置清除计时；半径为4+0.1×等级（最高6），静止为20+0.5×等级秒（最高30）。冷却90秒，仅支持风元素光环伤害。',
  },
  dandelion: {
    id: 'dandelion',
    name: '蒲公英',
    icon: '*',
    cost: 200,
    placementCooldown: 15,
    range: 0,
    damage: 26,
    fireRate: 0,
    projectileSpeed: 8,
    randomBurstShotCount: 100,
    description: '一次性植物：种下后立即向随机方向齐射100颗子弹，子弹伤害随植物等级提升；子弹速度与瓶子草相同，发射后消失。',
  },
  windSailGrass: {
    id: 'windSailGrass',
    name: '风帆草',
    icon: 'W',
    cost: 100,
    range: 0,
    damage: 0,
    fireRate: 0,
    projectileSpeed: 0,
    elementAllowed: false,
    fireRateAura: {
      radiusCells: 3,
      baseBonus: 0.18,
      bonusPerLevel: 0.02,
      maxBonus: 0.6,
    },
    description: '以自身为中心的 7x7 区域内植物获得攻速加成；加成随自身等级提升，多个风帆草不叠加。',
  },
  windWallGrass: {
    id: 'windWallGrass',
    name: '风墙草',
    icon: 'W',
    cost: 125,
    placementCooldown: 35,
    range: 0,
    damage: 0,
    fireRate: 0,
    projectileSpeed: 0,
    elementAllowed: false,
    windWall: {
      delaySec: 0.8,
      durationBaseSec: 5,
      durationPerLevelSec: 0.2,
      slowPct: 0.8,
      slowDurationSec: 1.5,
      knockbackDistance: 0.6,
      width: 2.4,
    },
    description: '一次性风场植物：种植后在最近道路生成风墙。风墙延迟0.8秒出现，持续 `5 + 0.2 * (level - 1)` 秒；怪物穿过时减速80% 1.5秒并击退0.6格。',
  },
  magnetNeedle: {
    id: 'magnetNeedle',
    name: '磁针草',
    icon: '◇',
    cost: 150,
    range: 3.4,
    damage: 40,
    fireRate: 1,
    projectileSpeed: 10,
    armorPenetrationThreshold: 500,
    breakArmorDuration: 1.5,
    targetPriority: 'armorFirst',
    description: '优先攻击拥有护甲的怪物，穿甲临界值500；命中施加1.5秒破甲，使子弹对护甲伤害变为1.5倍。',
  },
  siegeRamGrass: {
    id: 'siegeRamGrass',
    name: '破城锤草',
    icon: 'T',
    cost: 220,
    range: 3,
    damage: 36,
    fireRate: 0.6,
    projectileSpeed: 7,
    armorPenetrationThreshold: 500,
    armorDamageMultiplier: 3,
    healthDamageMultiplier: 0.5,
    armorBreakKnockback: 0.5,
    targetPriority: 'activeArmorFirst',
    allowedElementTypes: ['fire', 'ice', 'wind'],
    description: '优先攻击当前仍有护甲的怪物，穿甲临界值500；对护甲造成3倍伤害，对本体造成0.5倍伤害，亲手击碎护甲时将目标击退0.5格；支持火、冰、风元素。',
  },
  electricFlower: {
    id: 'electricFlower',
    name: '电击花',
    icon: '◇',
    cost: 250,
    range: 3.5,
    damage: 500,
    damageScalePerLevel: 0.03,
    fireRate: 2.5,
    projectileSpeed: 0,
    allowedElementTypes: ['gold', 'ice', 'wind'],
    channelAttack: {
      tickInterval: 0.4,
      initialDamagePct: 0.008,
      rampPctPerTick: 0.004,
      color: '#7c3aed',
    },
    description: '持续锁定射程内目标，每 0.4 秒造成一次伤害；首次为最高伤害 0.8%，之后每次提高 0.4%，目标离开射程后重置。',
  },
  cactus: {
    id: 'cactus',
    name: '仙人掌',
    icon: 'Y',
    cost: 150,
    range: 3.8,
    damage: 30,
    fireRate: 1.2,
    projectileSpeed: 8,
    attacksAir: true,
    description: '射程内绝对优先攻击空中目标，没有空中目标时攻击地面目标；逐次伤害至生命归零，子弹附带的元素伤害与控制对空中目标同样生效。',
  },
  bubbleTree: {
    id: 'bubbleTree',
    name: '魔泡树',
    icon: '♧',
    cost: 200,
    range: 8,
    damage: 15,
    fireRate: 0.5,
    projectileSpeed: 8,
    expandingWave: true,
    allowedElementTypes: ['gold', 'fire', 'ice', 'wind'],
    description: '射程内有地面怪物时，从自身发出每秒扩张8格的圆波。波前扫过地面怪物时每发伤害一次，到达射程边缘后消失。支持金、火、冰、风元素。',
  },
};

export const ELEMENT_PLANT_CONFIG: Record<ElementType, ElementConfig> = {
  gold: {
    id: 'gold',
    name: '金元素',
    description: '攻速变为80%，增加穿甲临界值；命中施加10秒破甲，子弹对护甲伤害1.5倍；金元素子弹对无护甲目标伤害1.2倍。',
    cost: 100,
    color: '#fbbf24',
    bulletColor: '#f59e0b',
    fireRateMultiplier: 0.8,
    armorPenetration: { base: 300, perLevel: 50 },
    unarmoredDamageMultiplier: 1.2,
    breakArmor: {
      multiplier: 1.5,
      duration: 10,
    },
  },
  fire: {
    id: 'fire',
    name: '火元素',
    description: '攻击附加灼烧效果，持续造成伤害。',
    cost: 100,
    color: '#ef4444',
    bulletColor: '#dc2626',
    fireRateMultiplier: 1.2,
    damageMultiplier: 0.95,
    burn: {
      damagePerSecond: 5,
      bonusPerLevel: 3,
      duration: 4,
    },
  },
  electric: {
    id: 'electric',
    name: '电元素',
    description: '攻击时产生小范围溅射伤害。',
    cost: 100,
    color: '#8b5cf6',
    bulletColor: '#7c3aed',
    damageMultiplier: 0.95,
    splash: {
      radius: 1.3,
      damagePercent: 0.05,
      bonusPerLevel: 0.01,
    },
  },
  ice: {
    id: 'ice',
    name: '冰元素',
    description: '攻击附加减速效果。',
    cost: 80,
    color: '#3b82f6',
    bulletColor: '#2563eb',
    fireRateMultiplier: 0.95,
    damageMultiplier: 0.95,
    damageBonusPerLevel: 0.0125,
    slow: {
      pct: 0.5,
      duration: 2.5,
    },
  },
  wind: {
    id: 'wind',
    name: '风元素',
    description: '植物周围产生光环，持续对范围内敌人造成伤害；子弹附带短击退，同一怪物短时间内不会重复触发。',
    cost: 150,
    color: '#10b981',
    bulletColor: '#059669',
    aura: {
      damagePerSecond: 1,
      bonusPerLevel: 0.5,
    },
    knockback: {
      distance: 0.5,
    },
  },
  light: {
    id: 'light',
    name: '光元素',
    description: '子弹在失去目标后会继续飞行并可反弹，最多反弹5次。',
    cost: 80,
    color: '#fde047',
    bulletColor: '#facc15',
    bounce: {
      maxBounces: 5,
    },
  },
};

export const SUNFLOWER_ELEMENT_BLOCKLIST = new Set<ElementType>(['gold', 'fire', 'electric', 'ice', 'wind', 'light']);

const TOWER_LEVEL_CONFIG = { damagePerLevel: 0.05, rangePerLevel: 0.01, fireRatePerLevel: 0.02 } as const;

export function getPlantRuntimeConfig(type: PlantType, labOverrides?: LabOverrides | null): BasePlantConfig | undefined {
  const base = BASE_PLANTS_CONFIG[type];
  if (!base) return undefined;
  const override = labOverrides?.plants?.[type];
  return override ? { ...base, ...override } : base;
}

export function isPlantUpgradeable(type: PlantType) {
  return BASE_PLANTS_CONFIG[type]?.upgradeable !== false;
}

export function scalePlantStats(base: BasePlantConfig, level: number) {
  const lv = Math.max(1, Math.floor(level || 1));
  const dmgMul = 1 + (lv - 1) * (base.damageScalePerLevel ?? TOWER_LEVEL_CONFIG.damagePerLevel);
  const rngMul = 1 + (lv - 1) * TOWER_LEVEL_CONFIG.rangePerLevel;
  const frMul = 1 + (lv - 1) * TOWER_LEVEL_CONFIG.fireRatePerLevel;
  return {
    damage: Number((base.damage * dmgMul).toFixed(2)),
    range: base.antiAirField
      ? Number(Math.min(base.antiAirField.maxRange, base.antiAirField.rangeBase + base.antiAirField.rangePerLevel * lv).toFixed(2))
      : Number((base.range * rngMul).toFixed(2)),
    fireRate: base.fireRate === 0 || base.channelAttack ? base.fireRate : Number((base.fireRate * frMul).toFixed(2)),
  };
}

export function computePlantStats(base: BasePlantConfig, level: number, element?: { type: ElementType; level: number }) {
  const scaled = scalePlantStats(base, level);
  let damage = scaled.damage;
  let range = scaled.range;
  let fireRate = scaled.fireRate;
  const projectileSpeed = base.projectileSpeed;
  let penetration = !!base.penetration;
  let armorPenetrationThreshold = Math.max(0, base.armorPenetrationThreshold ?? 0);
  let color = DEFAULT_PLANT_COLOR;
  let bulletColor = DEFAULT_BULLET_COLOR;

  if (element) {
    const elementCfg = ELEMENT_PLANT_CONFIG[element.type];
    if (elementCfg) {
      if (elementCfg.armorPenetration) {
        armorPenetrationThreshold += elementCfg.armorPenetration.base
          + elementCfg.armorPenetration.perLevel * Math.max(0, element.level - 1);
      }
      if (base.channelAttack && element.type === 'gold' && elementCfg.fireRateMultiplier != null) {
        fireRate = Number((fireRate * elementCfg.fireRateMultiplier).toFixed(2));
      }
      if (!base.channelAttack) {
        if (elementCfg.fireRateMultiplier != null) {
          fireRate = Number((fireRate * elementCfg.fireRateMultiplier).toFixed(2));
        }
        if (elementCfg.fireRatePenalty != null) {
          fireRate = Math.max(0.1, Number((fireRate - elementCfg.fireRatePenalty).toFixed(2)));
        }
        let damageMul = elementCfg.damageMultiplier ?? 1;
        if (elementCfg.damageBonusPerLevel) {
          damageMul += elementCfg.damageBonusPerLevel * (element.level - 1);
        }
        damage = Number((damage * damageMul).toFixed(2));
        penetration = penetration || !!elementCfg.penetration;
      }
      color = elementCfg.color;
      bulletColor = elementCfg.bulletColor;
    }
  }

  return { damage, range, fireRate, projectileSpeed, penetration, armorPenetrationThreshold, color, bulletColor };
}

export function getPlantStatsForLevel(type: PlantType, level: number) {
  const base = BASE_PLANTS_CONFIG[type];
  if (!base) return null;
  const stats = computePlantStats(base, level);
  return {
    ...stats,
    pierceLimit: base.pierceLimit,
    damageDecayFactor: base.damageDecayFactor,
    activeAbilityCost: base.activeAbilityCost,
  };
}
