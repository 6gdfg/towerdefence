import { Heart, Shield } from 'lucide-react';
import { MONSTER_LABELS } from './appConfig';
import { MonsterIcon, getMonsterThemeColor } from './TowerIcons';
import type { Enemy } from './types';

export default function EnemyInspection({ enemy }: { enemy: Enemy }) {
  const health = Math.max(0, Math.ceil(enemy.hp));
  const armor = Math.max(0, Math.ceil(enemy.armorHp ?? 0));
  const armorMax = enemy.maxArmorHp ?? 0;
  const name = MONSTER_LABELS[enemy.shape];
  return (
    <section className="enemy-inspection" aria-label="怪物信息" data-inspected-enemy-id={enemy.id}>
      <header>
        <MonsterIcon type={enemy.shape} size={18} color={getMonsterThemeColor(enemy.shape)} />
        <strong title={name}>{name}</strong>
        <span>Lv.{enemy.level ?? 1}</span>
      </header>
      <div className="enemy-inspection-stats">
        <div className="enemy-inspection-stat" aria-label={`生命 ${health} / ${enemy.maxHp}`}>
          <Heart size={12} aria-hidden="true" />
          <span>{health}/{enemy.maxHp}</span>
          <div className="enemy-inspection-track"><i style={{ width: `${Math.min(100, health / Math.max(1, enemy.maxHp) * 100)}%` }} /></div>
        </div>
        <div className="enemy-inspection-stat enemy-inspection-armor" aria-label={`护甲 ${armor} / ${armorMax}`}>
          <Shield size={12} aria-hidden="true" />
          <span>{armor}/{armorMax}</span>
          <div className="enemy-inspection-track"><i style={{ width: `${Math.min(100, armor / Math.max(1, armorMax) * 100)}%` }} /></div>
        </div>
      </div>
    </section>
  );
}
