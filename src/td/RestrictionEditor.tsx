import { useState } from 'react';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { ELEMENT_TYPES, PLANT_TYPES } from './appConfig';
import { BASE_PLANTS_CONFIG, ELEMENT_PLANT_CONFIG } from './plants';
import type { AtRestrictions, PlantType } from './types';

const NUMBER_RULES = [
  { key: 'maxLevel', label: '植物和元素等级上限', min: 1, initial: 10 },
  { key: 'maxTotalPlants', label: '场上植物总数上限', min: 0, initial: 15 },
  { key: 'minEndSun', label: '通关时至少剩余阳光', min: 0, initial: 500 },
  { key: 'plantCooldownSec', label: '每种植物放置冷却（秒）', min: 0, initial: 5 },
  { key: 'maxPlantCards', label: '可携带植物种数', min: 0, initial: 5 },
  { key: 'maxElementCards', label: '可携带元素种数', min: 0, initial: 2 },
] as const;

const RULE_OPTIONS = [
  { key: 'fixedCards', label: '指定携带的植物和元素' },
  { key: 'bannedPlants', label: '禁止使用植物或元素' },
  { key: 'maxPerPlant', label: '单种植物数量上限' },
  ...NUMBER_RULES,
] as const;
type RuleKey = (typeof RULE_OPTIONS)[number]['key'];

const PLANTS = PLANT_TYPES.map(id => ({ id, name: BASE_PLANTS_CONFIG[id].name }));
const ELEMENTS = ELEMENT_TYPES.map(id => ({ id, name: ELEMENT_PLANT_CONFIG[id].name }));

function normalizeNumber(value: unknown, min: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.floor(value)) : undefined;
}

export function normalizeRestrictions(rules?: AtRestrictions): AtRestrictions {
  const normalized: AtRestrictions = {};
  for (const { key, min } of NUMBER_RULES) {
    const value = normalizeNumber(rules?.[key], min);
    if (value != null) normalized[key] = value;
  }
  const bannedPlants = PLANT_TYPES.filter(plant => Array.isArray(rules?.bannedPlants) && rules.bannedPlants.includes(plant));
  const bannedElements = ELEMENT_TYPES.filter(element => Array.isArray(rules?.bannedElements) && rules.bannedElements.includes(element));
  if (Array.isArray(rules?.bannedPlants)) normalized.bannedPlants = bannedPlants;
  if (Array.isArray(rules?.bannedElements)) normalized.bannedElements = bannedElements;
  const fixed = rules?.fixedCards;
  if (fixed && Array.isArray(fixed.plants) && Array.isArray(fixed.elements)) {
    normalized.fixedCards = {
      plants: PLANT_TYPES.filter(plant => fixed.plants.includes(plant)),
      elements: ELEMENT_TYPES.filter(element => fixed.elements.includes(element)),
    };
  }
  const maxPerPlant = Object.fromEntries(PLANT_TYPES.flatMap(plant => {
    const value = normalizeNumber(rules?.maxPerPlant?.[plant], 0);
    return value == null ? [] : [[plant, value]];
  }));
  if (rules?.maxPerPlant && typeof rules.maxPerPlant === 'object') normalized.maxPerPlant = maxPerPlant;
  return normalized;
}

function CardPicker<T extends string>({ title, options, selected = [], onChange }: {
  title: string;
  options: { id: T; name: string }[];
  selected?: T[];
  onChange: (next: T[]) => void;
}) {
  return (
    <>
      <div className="lab-pool-title">{title}</div>
      <div className="lab-pool-grid">
        {options.map(({ id, name }) => (
          <label key={id} className={`lab-pool-chip${selected.includes(id) ? ' is-active' : ''}`}>
            <input type="checkbox" checked={selected.includes(id)} onChange={event => onChange(event.target.checked
              ? [...selected, id] : selected.filter(item => item !== id))} />
            <span>{name}</span>
          </label>
        ))}
      </div>
    </>
  );
}

export default function RestrictionEditor({ rules, onChange }: { rules: AtRestrictions; onChange: (rules: AtRestrictions) => void }) {
  const [expanded, setExpanded] = useState<RuleKey | null>(null);
  const active = (key: RuleKey) => key === 'bannedPlants'
    ? rules.bannedPlants != null || rules.bannedElements != null : rules[key] != null;
  const availableRules = RULE_OPTIONS.filter(({ key }) => !active(key));

  const addRule = (key: RuleKey) => {
    setExpanded(key);
    switch (key) {
      case 'fixedCards': onChange({ ...rules, fixedCards: { plants: [], elements: [] } }); break;
      case 'bannedPlants': onChange({ ...rules, bannedPlants: [], bannedElements: [] }); break;
      case 'maxPerPlant': onChange({ ...rules, maxPerPlant: {} }); break;
      default: onChange({ ...rules, [key]: NUMBER_RULES.find(rule => rule.key === key)?.initial });
    }
  };

  const removeRule = (key: RuleKey) => {
    if (expanded === key) setExpanded(null);
    onChange(key === 'bannedPlants'
      ? { ...rules, bannedPlants: undefined, bannedElements: undefined }
      : { ...rules, [key]: undefined });
  };

  const renderRule = (key: RuleKey) => {
    if (key === 'fixedCards') {
      const fixed = rules.fixedCards ?? { plants: [], elements: [] };
      return (
        <>
          <CardPicker title="携带的植物" options={PLANTS} selected={fixed.plants}
            onChange={plants => onChange({ ...rules, fixedCards: { ...fixed, plants } })} />
          <CardPicker title="携带的元素" options={ELEMENTS} selected={fixed.elements}
            onChange={elements => onChange({ ...rules, fixedCards: { ...fixed, elements } })} />
        </>
      );
    }
    if (key === 'bannedPlants') return (
      <>
        <CardPicker title="禁止使用的植物" options={PLANTS} selected={rules.bannedPlants}
          onChange={bannedPlants => onChange({ ...rules, bannedPlants })} />
        <CardPicker title="禁止使用的元素" options={ELEMENTS} selected={rules.bannedElements}
          onChange={bannedElements => onChange({ ...rules, bannedElements })} />
      </>
    );
    if (key === 'maxPerPlant') {
      const limits = rules.maxPerPlant ?? {};
      const remaining = PLANTS.filter(({ id }) => limits[id] == null);
      return (
        <>
          {PLANTS.filter(({ id }) => limits[id] != null).map(({ id, name }) => (
            <div key={id} className="lab-restriction-row">
              <label className="lab-field lab-restriction-value">
                <span>{name}数量上限</span>
                <input className="lab-input" type="number" min="0" step="1" value={limits[id]}
                  onChange={event => onChange({ ...rules, maxPerPlant: { ...limits,
                    [id]: normalizeNumber(event.target.valueAsNumber, 0) ?? 0 } })} />
              </label>
              <button className="lab-mini-button" type="button" aria-label={`移除${name}数量上限`}
                onClick={() => onChange({ ...rules, maxPerPlant: { ...limits, [id]: undefined } })}><X size={15} /></button>
            </div>
          ))}
          {remaining.length > 0 && (
            <select className="lab-input" aria-label="添加限量植物" value=""
              onChange={event => onChange({ ...rules, maxPerPlant: { ...limits, [event.target.value as PlantType]: 1 } })}>
              <option value="" disabled>添加限量植物</option>
              {remaining.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          )}
        </>
      );
    }
    const { min, label } = NUMBER_RULES.find(rule => rule.key === key)!;
    return <input type="number" className="lab-input lab-restriction-value" min={min} step="1" aria-label={label}
      value={rules[key]} onChange={event => onChange({ ...rules, [key]: normalizeNumber(event.target.valueAsNumber, min) ?? min })} />;
  };

  return (
    <div className="lab-at-panel lab-restrictions">
      {RULE_OPTIONS.filter(({ key }) => active(key)).map(({ key, label }) => (
        <section key={key} className="lab-restriction">
          <div className="lab-restriction-row">
            <button className="lab-mini-button lab-restriction-toggle" type="button" aria-expanded={expanded === key}
              onClick={() => setExpanded(expanded === key ? null : key)}>
              {expanded === key ? <ChevronDown size={15} /> : <ChevronRight size={15} />}{label}
            </button>
            <button className="lab-mini-button" type="button" aria-label={`移除${label}`} onClick={() => removeRule(key)}><X size={15} /></button>
          </div>
          {expanded === key && <div className="lab-restriction-body">{renderRule(key)}</div>}
        </section>
      ))}
      {availableRules.length > 0 && (
        <select className="lab-input" aria-label="添加限制条件" value="" onChange={event => addRule(event.target.value as RuleKey)}>
          <option value="" disabled>添加限制条件</option>
          {availableRules.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
        </select>
      )}
    </div>
  );
}
