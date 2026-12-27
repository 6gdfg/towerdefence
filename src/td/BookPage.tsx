import { MONSTER_BASE_STATS } from './levels';
import { MONSTER_LABELS } from './appConfig';
import { getMonsterThemeColor, MonsterIcon } from './TowerIcons';
import type { ElementBookEntry, PlantBookEntry } from './appTypes';
import type { ElementType, PlantType } from './types';

type MonsterEntry = [keyof typeof MONSTER_BASE_STATS, typeof MONSTER_BASE_STATS[keyof typeof MONSTER_BASE_STATS]];

type BookPageProps = {
  onBack: () => void;
  plantBookData: PlantBookEntry[];
  elementBookData: ElementBookEntry[];
  monsterEntries: MonsterEntry[];
};

const ELEMENT_LABELS: Record<ElementType, string> = {
  gold: '金',
  fire: '火',
  electric: '电',
  ice: '冰',
  wind: '风',
  light: '光',
};

function fmt(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '');
}

function BookMetric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="book-metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function FeatureTags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <div className="book-tags">
      {tags.map(tag => (
        <span key={tag} className="book-tag">{tag}</span>
      ))}
    </div>
  );
}

function plantTags(entry: PlantBookEntry) {
  const { config, stats } = entry;
  const tags: string[] = [];

  if (config.overlayType === 'pumpkinHead') tags.push('特殊护罩', '只能覆盖植物', '免疫怪物影响', '无等级');

  if (config.incomeInterval) {
    const intervalFloor = config.incomeIntervalFloor ?? 0.1;
    const levelInterval = Math.max(
      intervalFloor,
      config.incomeInterval - (config.incomeIntervalReductionPerLevel ?? 0) * (entry.level - 1),
    );
    tags.push(`${fmt(levelInterval)}s 产阳光`);
    if (config.incomeIntervalReductionPerLevel) {
      tags.push(`每级 -${config.incomeIntervalReductionPerLevel}s`, `最低 ${intervalFloor}s`);
    }
  }
  if (config.sunflowerBoostAura) {
    const speedBonus = config.sunflowerBoostAura.speedBonus + config.sunflowerBoostAura.bonusPerLevel * (entry.level - 1);
    tags.push(`5x5 向日葵产速 +${Math.round(speedBonus * 100)}%`, '不叠加');
  }
  if (config.fireRateAura) {
    const bonus = Math.min(
      config.fireRateAura.maxBonus,
      config.fireRateAura.baseBonus + config.fireRateAura.bonusPerLevel * (entry.level - 1),
    );
    tags.push(`${config.fireRateAura.radiusCells * 2 + 1}x${config.fireRateAura.radiusCells * 2 + 1} 攻速 +${Math.round(bonus * 100)}%`, '不叠加');
  }
  if (config.range >= 90 && stats.fireRate > 0) tags.push('全屏索敌');
  if (config.lifetimeSec) tags.push(`${config.lifetimeSec}s 后消失`);
  if (config.activeAbilityCost) tags.push(`主动 ${config.activeAbilityCost} 阳光`);
  if (config.penetration) tags.push('直线穿透');
  if (config.attacksAir) tags.push('可对空', '绝对优先空中', '元素控制对空生效');
  tags.push(`穿甲临界值 ${stats.armorPenetrationThreshold}`);
  if (config.pierceLimit) tags.push(`穿透 ${config.pierceLimit}`);
  if (config.damageDecayFactor) tags.push(`衰减 ${Math.round(config.damageDecayFactor * 100)}%`);
  if (config.breakArmorDuration) tags.push(`破甲 ${config.breakArmorDuration}s`);
  if (config.targetPriority === 'armorFirst') tags.push('优先护甲');
  if (config.targetPriority === 'activeArmorFirst') tags.push('优先当前有甲目标');
  if (config.armorDamageMultiplier) tags.push(`对护甲 x${config.armorDamageMultiplier}`);
  if (config.healthDamageMultiplier != null && config.healthDamageMultiplier !== 1) tags.push(`对本体 x${config.healthDamageMultiplier}`);
  if (config.armorBreakKnockback) tags.push(`破甲击退 ${fmt(config.armorBreakKnockback)}`);
  if (config.shotCount && config.shotCount > 1) tags.push(`每次 ${config.shotCount} 发`);
  if (config.randomElementShot) tags.push(`${Math.round(config.randomElementShot.chance * 100)}% 火元素子弹`);
  if (config.randomBurstShotCount) tags.push('一次性', `随机方向齐射 ${config.randomBurstShotCount} 发`, '子弹伤害随等级提升', '发射后消失');
  if (config.expandingWave) tags.push(`圆波扩张 ${fmt(stats.projectileSpeed)} 格/秒`, '每发对每只地面怪物最多命中一次');

  if (config.instantEffect?.type === 'crossDamage') {
    tags.push('一次性', `延迟 ${config.instantEffect.delaySec}s`, '横竖爆炸', '升级仅伤害');
  } else if (config.instantEffect?.type === 'radiusFrostBlast') {
    tags.push('一次性', `半径 ${config.instantEffect.radius}`, `冻结 ${config.instantEffect.freezeDuration}s`, `减速 ${Math.round(config.instantEffect.slowPct * 100)}%`, '升级仅伤害');
  }

  if (config.controlAura) {
    const slow = Math.round((config.controlAura.slowPct + config.controlAura.slowBonusPerLevel * (entry.level - 1)) * 100);
    const knockback = config.controlAura.knockbackDistance + config.controlAura.knockbackBonusPerLevel * (entry.level - 1);
    tags.push(`光环减速 ${slow}%`, `${config.controlAura.pulseInterval}s 击退 ${fmt(knockback)}`);
  }
  if (config.antiAirField) {
    const field = config.antiAirField;
    const duration = Math.min(field.maxTankStopSec, field.tankStopBaseSec + field.tankStopPerLevelSec * entry.level);
    tags.push('领域内气球兵停步', `同时超过 ${field.maxBalloons} 只时消失`, `遇坦克消耗自身 / 静止 ${fmt(duration)}s`, '重置坦克清除计时', `半径最高 ${field.maxRange}`, '仅风元素光环', '冻结时领域暂停');
  }

  if (config.windWall) {
    const duration = config.windWall.durationBaseSec + config.windWall.durationPerLevelSec * Math.max(0, entry.level - 1);
    tags.push(
      '一次性',
      '生成于最近道路',
      `延迟 ${config.windWall.delaySec}s`,
      `持续 ${fmt(duration)}s`,
      `减速 ${Math.round(config.windWall.slowPct * 100)}% / ${config.windWall.slowDurationSec}s`,
      `击退 ${fmt(config.windWall.knockbackDistance)}`,
    );
  }

  if (config.channelAttack) {
    tags.push(
      '持续锁定',
      `${config.channelAttack.tickInterval}s 跳伤`,
      `起始 ${Math.round(config.channelAttack.initialDamagePct * 100)}%`,
      `每跳 +${fmt(config.channelAttack.rampPctPerTick * 100)}%`,
      '断锁重置',
      '最高伤害每级 +3%',
    );
  }
  if (config.elementAllowed === false) {
    tags.push('禁元素');
  } else if (config.allowedElementTypes?.length) {
    tags.push(`可附 ${config.allowedElementTypes.map(el => ELEMENT_LABELS[el]).join('/')}`);
  } else {
    tags.push('可附元素');
  }

  if (stats.fireRate === 0 && !config.instantEffect && !config.randomBurstShotCount && !config.activeAbilityCost && !config.controlAura && !config.windWall) tags.push('不自动攻击');
  return tags;
}

function plantMetrics(entry: PlantBookEntry) {
  const { config, stats } = entry;
  if (config.antiAirField) {
    return [
      ['费用', config.cost],
      ['领域半径', fmt(stats.range)],
      ['放置冷却', `${config.placementCooldown}s`],
      ['攻击', '风元素光环'],
    ] as const;
  }
  if (config.overlayType === 'pumpkinHead') {
    return [
      ['费用', config.cost],
      ['放置', '已有植物'],
      ['保护', '怪物影响免疫'],
    ] as const;
  }
  if (config.channelAttack) {
    return [
      ['费用', config.cost],
      ['最高伤害', fmt(stats.damage)],
      ['射程', fmt(stats.range)],
      ['间隔', `${config.channelAttack.tickInterval}s`],
    ] as const;
  }
  if (config.randomBurstShotCount) {
    return [
      ['费用', config.cost],
      ['单发伤害', fmt(stats.damage)],
      ['齐射数量', config.randomBurstShotCount],
      ['放置冷却', `${config.placementCooldown ?? 0}s`],
    ] as const;
  }
  return [
    ['费用', config.cost],
    ['伤害', fmt(stats.damage)],
    ['射程', fmt(stats.range)],
    ['攻速', stats.fireRate > 0 ? fmt(stats.fireRate) : '0'],
  ] as const;
}

function elementTags(entry: ElementBookEntry) {
  const tags: string[] = [];
  if (entry.fireRateMultiplier !== null) tags.push(`攻速 x${entry.fireRateMultiplier}`);
  if (entry.fireRatePenalty !== null) tags.push(`攻速 -${entry.fireRatePenalty}`);
  if (entry.breakArmor) tags.push(`破甲 ${entry.breakArmor.duration}s`, `子弹对护甲 x${entry.breakArmor.multiplier}`);
  if (entry.cfg.armorPenetration) tags.push(`穿甲临界值 +${entry.cfg.armorPenetration.base + entry.cfg.armorPenetration.perLevel * Math.max(0, entry.level - 1)}`);
  if (entry.cfg.unarmoredDamageMultiplier) tags.push(`自身子弹对无甲 x${entry.cfg.unarmoredDamageMultiplier}`);
  if (entry.burn) tags.push(`灼烧 ${entry.burn.dps}/s`, `${entry.burn.duration}s`);
  if (entry.splash) tags.push(`溅射 ${entry.splash.percent}%`, `半径 ${entry.splash.radius}`);
  if (entry.slow) tags.push(`减速 ${entry.slow.pct}%`, `${entry.slow.duration}s`);
  if (entry.knockback) {
    const knockbackTag = `击退 ${entry.knockback}`;
    tags.push(entry.id === 'wind' ? `${knockbackTag}（同一目标 1.5s 冷却）` : knockbackTag);
  }
  if (entry.aura) tags.push(`光环 ${entry.aura.dps}/s`);
  if (entry.bounce) tags.push(`反弹 ${entry.bounce.maxBounces}`);
  if (entry.id === 'electric') tags.push('重置治疗/狙击倒计时');
  return tags;
}

function singleUseElementNote(entry: ElementBookEntry) {
  const level = entry.level;
  switch (entry.id) {
    case 'gold':
      return `单独放置：2秒后全场有护甲地面怪物破甲 ${5 + 0.2 * level}s，子弹对护甲伤害 x1.5；不增加穿甲值，对无护甲目标无效果；冷却20秒。`;
    case 'fire':
      return `单独放置：2秒后对半径4.4内敌人造成 ${800 + 50 * level} 伤害，对坦克双倍；冷却30秒。`;
    case 'electric':
      return `单独放置：2秒后对全场敌人造成 ${200 + 20 * level} 伤害；冷却30秒。`;
    case 'ice':
      return `单独放置：2秒后对全场敌人造成 ${20 + 4 * level} 伤害并冻结4秒；冷却20秒。`;
    case 'wind':
      return `单独放置：2秒后将全场敌人击退1.6格，并造成 ${20 + 4 * level} 伤害；冷却20秒。`;
    case 'light':
      return '单独放置：2秒后获得400阳光；冷却30秒。';
    default:
      return '';
  }
}

function monsterTags(id: MonsterEntry[0], stats: MonsterEntry[1]) {
  const tags: string[] = [];
  if (stats.armorHp) tags.push(`护甲 ${stats.armorHp}`);
  switch (id) {
    case 'triangle':
      tags.push('高速低血');
      break;
    case 'square':
      tags.push('高血低速');
      break;
    case 'healer':
      tags.push('3.5s 治疗', '半径 2.8', '治疗量为自身等级 × 0.5');
      break;
    case 'evilSniper':
      tags.push('20s 摧毁植物');
      break;
    case 'rager':
      tags.push('速度光环 x2', '半径 3.6');
      break;
    case 'summoner':
      tags.push('5s 召唤');
      break;
    case 'igniter':
      tags.push('死亡加速', '半径 2.8');
      break;
    case 'armored':
      tags.push('先扣护甲', '低于穿甲临界值可打本体');
      break;
    case 'goldFence':
      tags.push('厚甲薄血', '低于穿甲临界值可打本体', '元素命中变色');
      break;
    case 'iceShell':
      tags.push('免疫冻结/减速', '灼烧易伤 x2');
      break;
    case 'freezer':
      tags.push('免疫冻结/减速', '灼烧易伤 x2', '30s 范围冻结植物 2s', '死亡全场冻结植物 0.5s');
      break;
    case 'taunter':
      tags.push('半径 4.5 挑衅', '强制植物锁定', '五芒星/魔泡树/非攻击植物免疫');
      break;
    case 'purifier':
      tags.push('3s 净化', '半径 3', '清除负面状态');
      break;
    case 'angryWriter':
      tags.push('报纸护甲', '破报暂停 1.5s', '狂暴速度 x3.33');
      break;
    case 'bunker':
      tags.push('极高生命', '低速', '高漏怪伤害');
      break;
    case 'windShield':
      tags.push('风盾护甲', '护甲存在时击退减半', '低于穿甲临界值可打本体');
      break;
    case 'windEye':
      tags.push('首领', '3s 后释放风压', '以后每 10s 一次', '半径 2.8', '怪物加速/植物减攻速', '气旋菇可驱散');
      break;
    case 'balloonSoldier':
      tags.push('空中单位', '仙人掌可伤害及控制', '免疫其他普通植物攻击', '灰烬效果可命中', '霜爆控制生效', '火元素主动伤害可命中', '风元素主动释放可击破');
      break;
    case 'armorRepairer':
      tags.push('5s 修复护甲', '半径 3', '恢复12%最大护甲', '不修复报纸护甲');
      break;
    case 'tank':
      tags.push('风元素子弹免疫', '电击花伤害 x0.25（含风光环）', '免疫所有击退', '火元素主动伤害 x2', '每20s 随机清除 3x3 植物', '冻结/静止暂停清除计时', '漏怪直接失败', '南瓜头抵挡一次后消失');
      break;
    case 'jackInTheBox':
      tags.push('出生抽取8–20s固定计时', '预警1.5s停下', '半径2清除植物', '南瓜头替植物承受', '范围内怪物受2000伤害（含空中）', '自爆计入Combo', '提前击杀不爆炸', '冻结暂停引信及预警');
      break;
    default:
      tags.push('标准怪');
  }
  return tags;
}

function plantRole(type: PlantType) {
  const roles: Partial<Record<PlantType, string>> = {
    sunflower: '经济',
    bottleGrass: '单体',
    doubleBottleGrass: '双发',
    flameBottleGrass: '随机火弹',
    puffShroom: '临时',
    fourLeafClover: '穿透',
    pentagram: '五向弹幕',
    pumpkinHead: '植物护罩',
    machineGun: '高速',
    sniper: '高伤',
    rocket: '穿透',
    sunlightFlower: '主动',
    holyFlower: '经济辅助',
    hotPepper: '灰烬',
    frostBlastShroom: '控制',
    cycloneShroom: '光环',
    antiAirTree: '防空拦截',
    windSailGrass: '攻速光环',
    windWallGrass: '路径控制',
    magnetNeedle: '反甲',
    siegeRamGrass: '拆甲',
    electricFlower: '持续单体',
    cactus: '对空优先',
    bubbleTree: '范围攻击',
  };
  return roles[type] ?? '植物';
}

export default function BookPage({ onBack, plantBookData, elementBookData, monsterEntries }: BookPageProps) {
  return (
    <main className="page-wrap">
      <section className="glass-panel hero-panel card-enter" style={{ opacity: 0, animationDelay: '0s' }}>
        <div className="page-title-row">
          <div>
            <div className="eyebrow">Archive</div>
            <h1>图鉴</h1>
            <p>查看已解锁植物、元素和怪物基础数据。</p>
          </div>
          <button onClick={onBack} className="action-button">返回</button>
        </div>
      </section>

      <section style={{ marginTop: 18 }}>
        <h2 className="section-title">已解锁植物</h2>
        {plantBookData.length === 0 ? (
          <div className="soft-card" style={{ padding: 16 }}>
            <div className="muted">暂无解锁植物。</div>
          </div>
        ) : (
          <div className="book-grid">
            {plantBookData.map((entry, i) => (
              <article
                key={entry.type}
                className="soft-card book-card card-enter"
                style={{ animationDelay: `${i * 0.04}s`, opacity: 0 }}
              >
                <div className="book-title-row">
                  <div>
                    <div className="item-name">{entry.config.name}</div>
                    <div className="book-subtitle">{entry.config.upgradeable === false ? plantRole(entry.type) : `Lv.${entry.level} · ${plantRole(entry.type)}`}</div>
                  </div>
                </div>
                <div className="book-metrics">
                  {plantMetrics(entry).map(([label, value]) => <BookMetric key={label} label={label} value={value} />)}
                </div>
                <FeatureTags tags={plantTags(entry)} />
                <div className="book-note">{entry.config.description}</div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section style={{ marginTop: 24 }}>
        <h2 className="section-title">已解锁元素</h2>
        {elementBookData.length === 0 ? (
          <div className="soft-card" style={{ padding: 16 }}>
            <div className="muted">暂无解锁元素。</div>
          </div>
        ) : (
          <div className="book-grid">
            {elementBookData.map((entry, i) => (
              <article
                key={entry.id}
                className="soft-card book-card card-enter"
                style={{ animationDelay: `${i * 0.04}s`, opacity: 0 }}
              >
                <div className="book-title-row">
                  <div>
                    <div className="item-name">{entry.cfg.name}</div>
                    <div className="book-subtitle">Lv.{entry.level} · 元素</div>
                  </div>
                </div>
                <div className="book-metrics">
                  <BookMetric label="费用" value={entry.cfg.cost} />
                  <BookMetric label="伤害倍率" value={`x${entry.damageMultiplier}`} />
                  <BookMetric label="攻速修正" value={entry.fireRateMultiplier !== null ? `x${entry.fireRateMultiplier}` : entry.fireRatePenalty !== null ? `-${entry.fireRatePenalty}` : '无'} />
                </div>
                <FeatureTags tags={elementTags(entry)} />
                <div className="book-note">{entry.cfg.description}</div>
                <div className="book-note">{singleUseElementNote(entry)}</div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section style={{ marginTop: 24 }}>
        <h2 className="section-title">特殊怪物</h2>
        <div className="book-grid">
          <article className="soft-card book-card">
            <div className="book-title-row">
              <div>
                <div className="item-name">慈善大使</div>
                <div className="book-subtitle">怪物附加身份</div>
              </div>
              <span
                aria-hidden="true"
                style={{ width: 30, height: 30, borderRadius: '50%', border: '3px solid #ef4444', boxShadow: '0 0 0 6px rgba(239,68,68,0.14)' }}
              />
            </div>
            <FeatureTags tags={['保留原怪物特性', '击杀恢复1生命']} />
            <div className="book-note">关卡可按概率让任意怪物获得该身份；红色晕圈用于辨认，生命最多恢复至本局上限。</div>
          </article>
        </div>
      </section>

      <section style={{ marginTop: 24 }}>
        <h2 className="section-title">怪物图鉴</h2>
        <div className="book-grid">
          {monsterEntries.map(([id, stats], i) => (
            <article
              key={id}
              className="soft-card book-card card-enter"
              style={{ animationDelay: `${i * 0.04}s`, opacity: 0 }}
            >
              <div className="book-title-row">
                <div>
                  <div className="item-name">{MONSTER_LABELS[id]}</div>
                  <div className="book-subtitle">{id}</div>
                </div>
                <MonsterIcon type={id} color={stats.armorHp ? '#d97706' : getMonsterThemeColor(id)} size={34} />
              </div>
              <div className="book-metrics">
                <BookMetric label="生命" value={stats.hp} />
                <BookMetric label="护甲" value={stats.armorHp ?? 0} />
                <BookMetric label="速度" value={fmt(stats.speed)} />
                <BookMetric label="漏怪" value={stats.leakDamage} />
              </div>
              <FeatureTags tags={monsterTags(id, stats)} />
              <div className="book-note">实际生命和护甲会随关卡怪物等级提升。</div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
