import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CircleArrowUp, Hammer, Heart, Layers, LogOut, Maximize, Minimize, Pause, Play, RotateCcw, RotateCw, Save, Share, SkipForward, Smartphone, X, ZoomIn, ZoomOut } from 'lucide-react';
import { getHammerDamage, getHammerUpgradeCost, hasFinishedWaves, hasWonLevel, useTDStore } from './store';
import { CELL_SIZE } from '../config/mapConfig';
import { Position } from '../types/game';
import { BASE_PLANTS_CONFIG, ELEMENT_PLANT_CONFIG, DEFAULT_PLANT_COLOR, DEFAULT_BULLET_COLOR, getPlantRuntimeConfig } from './plants';
import { PlantType, ElementType, type AtRestrictions } from './types';
import { ELEMENT_SINGLE_USE_COOLDOWN } from './config';
import { ElementIcon, getMonsterThemeColor, MonsterIcon, PlantIcon, ShovelIcon } from './TowerIcons';
import { getAtBaseModeType, getRestrictions, isPhantomAtMode, isPlantAtPlacementLimit } from './atMode';
import BossHealthBars from './BossHealthBars';
import { useGameViewport } from './useGameViewport';
import { useMobileMapView } from './useMobileMapView';
import { enterGameFullscreen, exitGameFullscreen, getGameFullscreenElement, isAppleTouchDevice, isStandaloneWindow } from './gameFullscreen';
import TowerRange from './TowerRange';
import EnemyInspection from './EnemyInspection';
import { useCardDrag, type PlacementItem } from './useCardDrag';

function worldToPx(p: Position) { return { left: p.x * CELL_SIZE, top: p.y * CELL_SIZE }; }

const ENEMY_SHAPE_SIZE = 22;
const SUN_COLLECT_ANIMATION_SEC = 0.55;
const SUN_COLLECT_TARGET: Position = { x: 1.1, y: 1.1 };
const BOSS_HEALTH_MIN_SPACE = 64;

function clientToWorld(svg: SVGSVGElement | null, x: number, y: number): Position | null {
  if (!svg) return null;
  const rect = svg.getBoundingClientRect();
  if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  const point = svg.createSVGPoint();
  point.x = x;
  point.y = y;
  const world = point.matrixTransform(matrix.inverse());
  return { x: world.x / CELL_SIZE, y: world.y / CELL_SIZE };
}

function placementTarget(item: PlacementItem, point: Position | null) {
  const state = useTDStore.getState();
  if (!point || point.x < 0 || point.y < 0 || point.x > state.mapWidth || point.y > state.mapHeight) return null;
  let cell: Position | null = null;
  let distance = 1;
  for (const grid of state.plantGrid) {
    const d = Math.hypot(grid.x - point.x, grid.y - point.y);
    if (d < distance) { distance = d; cell = grid; }
  }
  if (!cell) return { cell: point, valid: false };
  const fromConveyor = item.conveyorIndex != null;
  if (fromConveyor && (getAtBaseModeType(state.atModeConfig) !== 'conveyor'
    || state.conveyorQueue[item.conveyorIndex!] !== item.conveyorItem)) return { cell, valid: false };
  const target = state.towers.find(tower => Math.hypot(tower.pos.x - cell!.x, tower.pos.y - cell!.y) <= 0.75);
  let valid = false;
  if (item.kind === 'plant') {
    const config = getPlantRuntimeConfig(item.id, state.labOverrides);
    valid = !!config && state.availablePlants.includes(item.id)
      && !isPlantAtPlacementLimit(state, item.id)
      && (fromConveyor ? getRestrictions(state)?.plantCooldownSec == null || (state.plantCooldowns[item.id] ?? 0) <= state.gameTime
        : state.gold >= config.cost && (state.plantCooldowns[item.id] ?? 0) <= state.gameTime)
      && (config.overlayType ? !!target && !state.plantCovers.some(cover => cover.towerId === target.id) : state.canPlaceTower(cell));
  } else {
    const config = ELEMENT_PLANT_CONFIG[item.id];
    const targetConfig = target ? getPlantRuntimeConfig(target.type, state.labOverrides) : null;
    valid = state.availableElements.includes(item.id) && (fromConveyor || state.gold >= config.cost)
      && (target ? targetConfig?.elementAllowed !== false
        && (!targetConfig?.allowedElementTypes || targetConfig.allowedElementTypes.includes(item.id))
        && (!target.element || target.element.type === item.id)
        && (target.element?.level ?? 0) < (getRestrictions(state)?.maxLevel ?? Infinity)
        : (state.elementCooldowns[item.id] ?? 0) <= state.gameTime);
  }
  return { cell, valid };
}

function describeRestrictions(rules: AtRestrictions) {
  const lines: string[] = [];
  if (rules.fixedCards) {
    const plants = rules.fixedCards.plants.map(plant => BASE_PLANTS_CONFIG[plant].name);
    const elements = rules.fixedCards.elements.map(element => ELEMENT_PLANT_CONFIG[element].name);
    const hasCardLimits = rules.maxPlantCards != null || rules.maxElementCards != null;
    lines.push(`${hasCardLimits ? '指定植物池' : '指定植物'}：${plants.join('、') || '无'}`);
    lines.push(`${hasCardLimits ? '指定元素池' : '指定元素'}：${elements.join('、') || '无'}`);
  }
  const banned = [
    ...(rules.bannedPlants ?? []).map(plant => BASE_PLANTS_CONFIG[plant].name),
    ...(rules.bannedElements ?? []).map(element => ELEMENT_PLANT_CONFIG[element].name),
  ];
  if (banned.length) lines.push(`禁止使用 ${banned.join('、')}`);
  if (rules.maxLevel != null) lines.push(`植物和元素最高 ${rules.maxLevel} 级`);
  for (const [plant, limit] of Object.entries(rules.maxPerPlant ?? {})) {
    lines.push(`场上最多 ${limit} 个${BASE_PLANTS_CONFIG[plant as PlantType].name}`);
  }
  if (rules.maxTotalPlants != null) lines.push(`场上最多 ${rules.maxTotalPlants} 株植物（含南瓜头）`);
  if (rules.minEndSun != null) lines.push(`清完最后一波时至少剩 ${rules.minEndSun} 阳光`);
  if (rules.plantCooldownSec != null) lines.push(`每种植物放置后冷却 ${rules.plantCooldownSec} 秒`);
  if (rules.maxPlantCards != null) lines.push(`最多携带 ${rules.maxPlantCards} 种植物`);
  if (rules.maxElementCards != null) lines.push(`最多携带 ${rules.maxElementCards} 种元素`);
  return lines;
}

function SunIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="5.2" fill="#fbbf24" stroke="#d97706" strokeWidth="1.6" />
      <g stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round">
        <line x1="12" y1="2.5" x2="12" y2="5.2" />
        <line x1="12" y1="18.8" x2="12" y2="21.5" />
        <line x1="2.5" y1="12" x2="5.2" y2="12" />
        <line x1="18.8" y1="12" x2="21.5" y2="12" />
        <line x1="5.3" y1="5.3" x2="7.2" y2="7.2" />
        <line x1="16.8" y1="16.8" x2="18.7" y2="18.7" />
        <line x1="18.7" y1="5.3" x2="16.8" y2="7.2" />
        <line x1="7.2" y1="16.8" x2="5.3" y2="18.7" />
      </g>
    </svg>
  );
}

type TDGameProps = {
  onWin?: () => void;
  onLose?: (reason?: string) => void;
  onExit?: () => void | Promise<void>;
  onSaveEndless?: () => Promise<void>;
  onExitSavedEndless?: () => void;
  tutorialMode?: boolean;
  onTutorialSkip?: () => void;
  difficultyLabel?: string | null;
  suspended?: boolean;
};

export default function TDGame({ onWin, onLose, onExit, onSaveEndless, onExitSavedEndless, tutorialMode = false, onTutorialSkip, difficultyLabel, suspended = false }: TDGameProps = {}) {
  const { gold, lives, enemies, towers, plantCovers, projectiles, singleUseCasts, windWalls, damagePopups, sunPickups, elementCooldowns, plantCooldowns, paths, mapWidth, mapHeight, roadWidthCells, plantGrid, activeMapId, activeMapName, waves, isWaveActive, waveIndex, running, startWave, removeTower, collectSun, autoCollectSun, setAutoCollectSun, update, togglePause, gameTime, availablePlants, availableElements, manualFireTower, mode, lifeBonusPerWave, labOverrides, atModeConfig, conveyorQueue, hammerLevel, hammerBaseDamage, hitEnemyWithHammer, upgradeHammer } = useTDStore();
  const [selectedPlant, setSelectedPlant] = useState<PlantType | null>(null);
  const [selectedElement, setSelectedElement] = useState<ElementType | null>(null);
  const [selectedConveyorIndex, setSelectedConveyorIndex] = useState<number | null>(null);
  const [shovelActive, setShovelActive] = useState(false);
  const [inspection, setInspection] = useState<{ id: string } | null>(null);
  const viewport = useGameViewport();
  const isPhone = viewport.isPhone;
  const isMobile = isPhone || viewport.isCompact;
  const orientationBlocked = isPhone && viewport.isPortrait;
  const [mobileTab, setMobileTab] = useState<'plants' | 'elements'>('plants');
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenHelp, setFullscreenHelp] = useState<'apple' | 'unsupported' | 'failed' | null>(null);
  const [fullscreenBusy, setFullscreenBusy] = useState(false);
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveDialogRef = useRef<HTMLDialogElement>(null);
  const saveBusyRef = useRef(false);
  const fullscreenDialogRef = useRef<HTMLDialogElement>(null);
  const restrictions = getRestrictions(useTDStore.getState());
  const [restrictionsAcknowledged, setRestrictionsAcknowledged] = useState(false);
  const showRestrictions = !!restrictions && !restrictionsAcknowledged;
  const restrictionDialogRef = useRef<HTMLDialogElement>(null);
  const wavesFinished = hasFinishedWaves({ mode, lives, isWaveActive, waveIndex, waves });
  const interactionBlocked = suspended || orientationBlocked || fullscreenHelp !== null || showSaveDialog || showRestrictions || wavesFinished;
  const gameShellRef = useRef<HTMLDivElement>(null);
  const resumeAfterBlockRef = useRef<boolean | null>(null);
  const combo = useTDStore(state => state.combo);
  const announcedWinRef = useRef(false);
  const announcedLoseRef = useRef(false);
  const mapWrapperRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const selectedPlantInfo = selectedPlant ? getPlantRuntimeConfig(selectedPlant, labOverrides) : null;
  const selectedElementInfo = selectedElement ? ELEMENT_PLANT_CONFIG[selectedElement] : null;
  const atBaseModeType = getAtBaseModeType(atModeConfig);
  const isConveyorMode = atBaseModeType === 'conveyor';
  const isWhackAMoleMode = atBaseModeType === 'whackAMole';
  const hammerDamage = getHammerDamage(hammerBaseDamage, hammerLevel);
  const hammerUpgradeCost = getHammerUpgradeCost(hammerLevel);
  const selectedConveyorItem = selectedConveyorIndex == null ? null : conveyorQueue[selectedConveyorIndex] ?? null;
  const selectedConveyorElementRemaining = selectedConveyorItem?.kind === 'element'
    ? Math.max(0, (elementCooldowns?.[selectedConveyorItem.id] ?? 0) - gameTime)
    : 0;
  const plantChoices = availablePlants
    .map(id => getPlantRuntimeConfig(id, labOverrides))
    .filter((cfg): cfg is NonNullable<ReturnType<typeof getPlantRuntimeConfig>> => Boolean(cfg));
  const elementChoices = availableElements.map(id => ELEMENT_PLANT_CONFIG[id]).filter(Boolean);
  const selectedElementCooldown = selectedElement ? ELEMENT_SINGLE_USE_COOLDOWN[selectedElement] : 0;
  const selectedPlantRemaining = selectedPlant ? Math.max(0, (plantCooldowns?.[selectedPlant] ?? 0) - gameTime) : 0;
  const waveNumberDisplay = Math.max(mode === 'endless' ? 1 : 0, waveIndex + (isWaveActive ? 1 : 0));
  const wonLevel = hasWonLevel({ mode, lives, isWaveActive, waveIndex, waves, gold, atModeConfig, restrictions });
  const sunFailure = wavesFinished && !wonLevel
    ? `通关需要至少 ${restrictions?.minEndSun} 阳光，最后剩余 ${gold} 阳光。`
    : undefined;
  const isFiniteMode = mode === 'campaign' || mode === 'at' || mode === 'lab';
  const atModeVariantLabel = atModeConfig
    ? `${isPhantomAtMode(atModeConfig) ? '神出鬼没 · ' : ''}${({ normal: '普通', conveyor: '传送带', lastStand: '孤注一掷', flexible: '灵活多变', whackAMole: '打地鼠' } as const)[atBaseModeType]}`
    : null;
  const modeLabel = mode === 'endless'
    ? '无尽模式'
    : mode === 'endlessTest'
      ? '测试模式'
      : mode === 'lab'
        ? `平衡测试${atModeVariantLabel ? ` · ${atModeVariantLabel}` : ''}`
        : mode === 'at'
          ? `AT · ${atModeVariantLabel ?? '普通'}`
          : '关卡模式';
  const tutorialCopy = (() => {
    if (!tutorialMode) return null;
    if (towers.length === 0) {
      return {
        title: 'Introduction',
        body: selectedPlant
          ? '在地图上的灰色小点附近点击，就能把当前植物种下去。先把攻击植物放在道路拐角旁边。'
          : '先从左侧选择一个初始植物。瓶子草负责攻击，小喷菇免费但有冷却，向日葵负责产阳光。',
      };
    }
    if (!isWaveActive && waveIndex === 0) {
      return {
        title: '准备开波',
        body: '已经有植物了。点击右上角“开始/下一波”，怪物会沿着白色道路前进。',
      };
    }
    if (isWaveActive) {
      return {
        title: '观察战斗',
        body: enemies.length > 0
          ? '植物会自动攻击进入射程的怪物。漏怪会扣生命，击败怪物会获得本局阳光。'
          : '这一波正在结束。等场上怪物清空后，就可以开始下一波。',
      };
    }
    if (waveIndex < waves.length) {
      return {
        title: '继续布置',
        body: '用击败怪物获得的阳光补植物，然后继续下一波。正式关卡也是这个循环。',
      };
    }
    return {
      title: '训练完成',
      body: '这就是基础流程：选植物、种在可种植点、开波、防住全部怪物。',
    };
  })();

  useEffect(() => {
    if (selectedPlant && !availablePlants.includes(selectedPlant)) {
      setSelectedPlant(null);
    }
  }, [availablePlants, selectedPlant]);

  useEffect(() => {
    if (selectedElement && !availableElements.includes(selectedElement)) {
      setSelectedElement(null);
    }
  }, [availableElements, selectedElement]);

  useEffect(() => {
    if (!isConveyorMode) {
      setSelectedConveyorIndex(null);
      return;
    }
    setSelectedPlant(null);
    setSelectedElement(null);
    setShovelActive(false);
    if (selectedConveyorIndex != null && selectedConveyorIndex >= conveyorQueue.length) {
      setSelectedConveyorIndex(null);
    }
  }, [conveyorQueue.length, isConveyorMode, selectedConveyorIndex]);

  useLayoutEffect(() => {
    if (interactionBlocked) {
      if (resumeAfterBlockRef.current === null) resumeAfterBlockRef.current = useTDStore.getState().running;
      useTDStore.setState({ running: false });
    } else if (resumeAfterBlockRef.current !== null) {
      const state = useTDStore.getState();
      if (resumeAfterBlockRef.current && state.lives > 0 && !hasFinishedWaves(state)) useTDStore.setState({ running: true });
      resumeAfterBlockRef.current = null;
    }
  }, [interactionBlocked]);

  useLayoutEffect(() => {
    const dialog = restrictionDialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, [showRestrictions, suspended, orientationBlocked, sunFailure]);

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(getGameFullscreenElement() === gameShellRef.current);
    updateFullscreen();
    document.addEventListener('fullscreenchange', updateFullscreen);
    document.addEventListener('webkitfullscreenchange', updateFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', updateFullscreen);
      document.removeEventListener('webkitfullscreenchange', updateFullscreen);
    };
  }, []);

  useEffect(() => {
    if (fullscreenHelp && fullscreenDialogRef.current && !fullscreenDialogRef.current.open) fullscreenDialogRef.current.showModal();
  }, [fullscreenHelp]);
  useEffect(() => {
    if (showSaveDialog && saveDialogRef.current && !saveDialogRef.current.open) saveDialogRef.current.showModal();
  }, [showSaveDialog]);

  useEffect(() => {
    if (!isPhone) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [isPhone]);

  useEffect(() => {
    const node = mapWrapperRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const updateStageSize = () => {
      const rect = node.getBoundingClientRect();
      const next = {
        width: Math.max(0, Math.round(rect.width)),
        height: Math.max(0, Math.round(rect.height)),
      };
      setStageSize(current => (
        current.width === next.width && current.height === next.height ? current : next
      ));
    };

    updateStageSize();
    const observer = new ResizeObserver(updateStageSize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);


  const corridorPx = roadWidthCells * CELL_SIZE;
  const BORDER_PX = 0.6; // 路两侧边框粗细（像素）- 细灰线
  const outerWidth = corridorPx + BORDER_PX * 2;
  const baseMapWidth = mapWidth * CELL_SIZE;
  const baseMapHeight = mapHeight * CELL_SIZE;
  const mobileMapView = useMobileMapView(svgRef, isPhone, baseMapWidth, baseMapHeight);
  const mapAspect = baseMapHeight > 0 ? baseMapWidth / baseMapHeight : 1;
  const availableStageWidth = Math.max(0, stageSize.width - 12);
  const bossHealthSpace = isPhone ? 36 : BOSS_HEALTH_MIN_SPACE;
  const availableStageHeight = Math.max(0, stageSize.height - 12 - bossHealthSpace);
  const fittedMapWidth = availableStageWidth > 0 && availableStageHeight > 0
    ? Math.min(availableStageWidth, availableStageHeight * mapAspect)
    : 0;
  const fittedMapHeight = fittedMapWidth > 0 ? fittedMapWidth / mapAspect : 0;
  const aboveMapSpace = (stageSize.height - fittedMapHeight + bossHealthSpace) / 2;
  const bossHealthAreaHeight = Math.max(0, Math.min(isPhone ? 32 : 112, aboveMapSpace - 12));
  // Combat copies path arrays each frame; only real layout changes cancel interactions.
  const mapLayoutKey = `${activeMapId}:${mapWidth}:${mapHeight}:${roadWidthCells}:${JSON.stringify(paths)}`;
  const inspectedEnemy = inspection ? enemies.find(enemy => enemy.id === inspection.id && enemy.hp > 0 && !enemy.isBoss) : undefined;

  useEffect(() => {
    if (!inspection) return;
    const timeout = window.setTimeout(() => setInspection(null), 4000);
    return () => window.clearTimeout(timeout);
  }, [inspection]);
  useEffect(() => { if (!inspectedEnemy) setInspection(null); }, [inspectedEnemy?.id]);
  useEffect(() => { setInspection(null); }, [mapLayoutKey]);

  const clearSelection = () => {
    setSelectedPlant(null);
    setSelectedElement(null);
    setSelectedConveyorIndex(null);
    setShovelActive(false);
  };
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setSelectedPlant(null);
      setSelectedElement(null);
      setSelectedConveyorIndex(null);
      setShovelActive(false);
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, []);

  useEffect(() => {
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const dt = (now - last) / 1000;
      last = now;
      if (!interactionBlocked) update(dt);
    }, 1000 / 30);
    return () => clearInterval(id);
  }, [interactionBlocked, update]);


  useEffect(() => {
    if (wonLevel && !announcedWinRef.current) {
      announcedWinRef.current = true;
      onWin && onWin();
    }
  }, [wonLevel, onWin]);

  useEffect(() => {
    if ((lives <= 0 || (sunFailure && mode !== 'lab')) && !announcedLoseRef.current) {
      announcedLoseRef.current = true;
      onLose?.(sunFailure);
    }
  }, [lives, mode, onLose, sunFailure]);

  const placeItemAt = (item: PlacementItem, x: number, y: number) => {
    const state = useTDStore.getState();
    if (interactionBlocked || state.lives <= 0 || hasFinishedWaves(state)) return;
    const point = clientToWorld(svgRef.current, x, y);
    if (!point) return;
    const sun = [...state.sunPickups].reverse().find(pickup => !pickup.collecting
      && Math.hypot(pickup.pos.x - point.x, pickup.pos.y - point.y) <= 0.95 * 0.58);
    if (sun) { state.collectSun(sun.id); return; }
    const target = placementTarget(item, point);
    if (!target?.valid) return;
    if (item.conveyorIndex != null) {
      if (item.kind === 'plant') state.placeTowerFromConveyor(item.conveyorIndex, target.cell);
      else state.applyElementFromConveyor(item.conveyorIndex, target.cell);
      if (useTDStore.getState().conveyorQueue.length < state.conveyorQueue.length) setSelectedConveyorIndex(null);
    } else if (item.kind === 'plant') state.placeTower(item.id, target.cell);
    else state.applyElement(item.id, target.cell);
  };
  const cardDrag = useCardDrag({
    blocked: interactionBlocked || lives <= 0 || wonLevel,
    mapKey: mapLayoutKey,
    onStart: clearSelection,
    onDrop: placeItemAt,
  });
  const dragPoint = cardDrag.drag ? clientToWorld(svgRef.current, cardDrag.drag.x, cardDrag.drag.y) : null;
  const dragTarget = cardDrag.drag ? placementTarget(cardDrag.drag.item, dragPoint) : null;
  const canInspect = !interactionBlocked && !isWhackAMoleMode && !cardDrag.drag;

  const handlePlace = (event: React.MouseEvent) => {
    if (shovelActive || cardDrag.drag) return;
    const item: PlacementItem | null = selectedConveyorItem && selectedConveyorIndex != null
      ? { ...selectedConveyorItem, conveyorIndex: selectedConveyorIndex, conveyorItem: selectedConveyorItem }
      : selectedPlant ? { kind: 'plant', id: selectedPlant }
        : selectedElement ? { kind: 'element', id: selectedElement } : null;
    if (item) placeItemAt(item, event.clientX, event.clientY);
  };

  const handleTowerClick = (tower: typeof towers[number], e: React.MouseEvent) => {
    if (interactionBlocked || cardDrag.drag) return;
    if (shovelActive) {
      e.stopPropagation();
      removeTower(tower.id);
      setShovelActive(false);
      return;
    }
    const applyingElement = selectedElement || selectedConveyorItem?.kind === 'element';
    const applyingCover = selectedPlant === 'pumpkinHead'
      || (selectedConveyorItem?.kind === 'plant' && selectedConveyorItem.id === 'pumpkinHead');
    if (tower.type === 'sunlightFlower' && !applyingElement && !applyingCover) {
      e.stopPropagation();
      manualFireTower(tower.id);
      return;
    }
    if (selectedPlant || selectedElement || selectedConveyorItem) return;
    e.stopPropagation();
  };

  const handleEnemyClick = (enemyId: string, event: React.MouseEvent<SVGGElement>) => {
    if (interactionBlocked) return;
    if (!isWhackAMoleMode && !canInspect) return;
    event.stopPropagation();
    if (isWhackAMoleMode) hitEnemyWithHammer(enemyId);
    else setInspection({ id: enemyId });
  };

  const handleExit = async () => {
    const message = mode === 'endless' ? '退出本轮无尽挑战？主动退出不会获得奖励，也不会提交排行榜成绩。' : '退出当前对局？本局进度不会保存。';
    if (!window.confirm(message)) return;
    if (getGameFullscreenElement() === gameShellRef.current) void exitGameFullscreen().catch(() => {});
    try { await onExit?.(); } catch (error) { alert(error instanceof Error ? error.message : '退出失败，请重试。'); }
  };

  const handleSave = async () => {
    if (saveBusyRef.current || !onSaveEndless) return;
    saveBusyRef.current = true;
    setSaveBusy(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      await onSaveEndless();
      setSaveMessage('存档已保存。');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '保存失败，请重试。');
    } finally {
      saveBusyRef.current = false;
      setSaveBusy(false);
    }
  };

  const toggleFullscreen = async () => {
    if (fullscreenBusy || !gameShellRef.current) return;
    setFullscreenBusy(true);
    try {
      if (getGameFullscreenElement() === gameShellRef.current) {
        await exitGameFullscreen();
      } else {
        const result = await enterGameFullscreen(gameShellRef.current);
        if (result === 'unsupported') {
          setFullscreenHelp(isAppleTouchDevice() ? 'apple' : 'unsupported');
          return;
        }
        setFullscreen(true);
        try {
          const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
          await orientation?.lock?.('landscape');
        } catch {
          // Fullscreen can work even when the browser does not allow orientation locking.
        }
      }
    } catch {
      setFullscreenHelp(isAppleTouchDevice() ? 'apple' : 'failed');
    } finally {
      setFullscreenBusy(false);
    }
  };

  const itemLevel = (id: string) => {
    const levels = useTDStore.getState().towerLevelMap ?? {};
    return Math.max(1, Math.floor(levels[id as keyof typeof levels] ?? 1));
  };

  const getSunDisplayPos = (sun: typeof sunPickups[number]) => {
    if (!sun.collecting || sun.collectedAt == null) return sun.pos;
    const start = sun.collectFrom ?? sun.pos;
    const rawProgress = Math.max(0, Math.min(1, (gameTime - sun.collectedAt) / SUN_COLLECT_ANIMATION_SEC));
    const progress = 1 - Math.pow(1 - rawProgress, 3);
    return {
      x: start.x + (SUN_COLLECT_TARGET.x - start.x) * progress,
      y: start.y + (SUN_COLLECT_TARGET.y - start.y) * progress,
    };
  };

  const hammerUpgradeControl = (
    <button
      type="button"
      onClick={upgradeHammer}
      disabled={gold < hammerUpgradeCost}
      className="action-button primary game-hammer-upgrade"
      aria-label={`升级锤子，${hammerUpgradeCost}阳光`}
      title={`升级后伤害 +20，消耗 ${hammerUpgradeCost} 阳光`}
      style={{ opacity: gold < hammerUpgradeCost ? 0.55 : 1 }}
    >
      {isPhone ? <CircleArrowUp size={16} /> : '升级锤子 · '}{hammerUpgradeCost}
    </button>
  );


  return (
    <div ref={gameShellRef} className={`game-shell${isPhone ? ' game-phone' : ''}`}
      onPointerDownCapture={cardDrag.onPointerDownCapture} onClickCapture={cardDrag.onClickCapture}>
      {showSaveDialog && <dialog ref={saveDialogRef} className="game-fullscreen-dialog" aria-labelledby="endless-save-dialog-title"
        onCancel={event => { event.preventDefault(); if (!saveBusy) setShowSaveDialog(false); }}>
        <header><h2 id="endless-save-dialog-title">无尽存档</h2></header>
        <p>已击退 {useTDStore.getState().wavesCleared ?? 0} 波 · 生命 {lives} · 阳光 {gold}</p>
        {saveBusy && <p role="status">正在保存...</p>}
        {saveMessage && <p role="status">{saveMessage}</p>}
        {saveError && <p className="update-announcement-error" role="alert">{saveError}</p>}
        <footer>
          {saveError && <button className="action-button primary" disabled={saveBusy} onClick={() => void handleSave()}><Save size={18} />重试保存</button>}
          {saveMessage && onExitSavedEndless && <button className="action-button" onClick={() => {
            if (getGameFullscreenElement() === gameShellRef.current) void exitGameFullscreen().catch(() => {});
            onExitSavedEndless();
          }}><LogOut size={18} />返回趣味模式</button>}
          <button className="action-button" disabled={saveBusy} onClick={() => { setShowSaveDialog(false); useTDStore.setState({ running: true }); }}><Play size={18} />继续游戏</button>
        </footer>
      </dialog>}
      {!suspended && !orientationBlocked && (showRestrictions || (mode === 'lab' && sunFailure)) && (
        <dialog ref={restrictionDialogRef} className="game-fullscreen-dialog" aria-labelledby="game-restriction-title"
          onCancel={event => event.preventDefault()}>
          <header><h2 id="game-restriction-title">{sunFailure ? '挑战失败' : '本关限制'}</h2></header>
          {sunFailure ? <p>{sunFailure}</p> : (
            <ul>{describeRestrictions(restrictions ?? {}).map(line => <li key={line}>{line}</li>)}</ul>
          )}
          <footer><button type="button" className="action-button primary"
            onClick={() => sunFailure ? onLose?.(sunFailure) : setRestrictionsAcknowledged(true)}>
            {sunFailure ? '返回实验室' : '确认规则'}
          </button></footer>
        </dialog>
      )}
      {fullscreenHelp && (
        <dialog ref={fullscreenDialogRef} className="game-fullscreen-dialog" aria-labelledby="game-fullscreen-title" onCancel={event => { event.preventDefault(); setFullscreenHelp(null); }}>
          <header>
            <h2 id="game-fullscreen-title">{fullscreenHelp === 'apple' ? 'iPhone / iPad 全屏游玩' : '无法开启全屏'}</h2>
            <button type="button" title="关闭" aria-label="关闭全屏提示" onClick={() => setFullscreenHelp(null)}><X size={20} /></button>
          </header>
          {fullscreenHelp === 'apple' ? (
            <>
              <p>此浏览器未能开启网页全屏。可以添加到主屏幕，以无浏览器工具栏的独立窗口游玩。</p>
              <ol>
                <li>在 Safari 中点分享 <Share size={16} aria-label="分享" />。</li>
                <li>选择“添加到主屏幕”；若有“作为 Web App 打开”选项，请开启。</li>
                <li>从主屏幕图标进入游戏，并横屏游玩。</li>
              </ol>
            </>
          ) : (
            <p>{fullscreenHelp === 'unsupported' ? '此浏览器不支持网页全屏，请使用支持全屏的浏览器。' : '浏览器拒绝了全屏请求，请检查浏览器权限后重试。'}</p>
          )}
          <footer><button type="button" className="action-button" onClick={() => setFullscreenHelp(null)}>确定</button></footer>
        </dialog>
      )}
      {orientationBlocked && (
        <div className="game-orientation-gate" role="dialog" aria-modal="true" aria-label="请横屏游玩">
          <div className="game-rotate-icon" aria-hidden="true"><Smartphone size={56} /><RotateCw size={24} /></div>
          <h2>请横屏游玩</h2>
          <p>对局已暂停</p>
          <button type="button" className="action-button" onClick={handleExit}><LogOut size={18} />退出</button>
        </div>
      )}
      <div className="game-content" {...(interactionBlocked ? { inert: '' } : {})} aria-hidden={interactionBlocked || undefined}>
      <header className="glass-panel game-topbar">
        <div className="game-stats">
          <div className="game-stat" aria-label={`阳光 ${gold}`} style={{ display:'inline-flex', alignItems:'center', gap:6 }}>
            <SunIcon size={24} />
            <span>{gold}</span>
          </div>
          <div className="game-stat" aria-label={`生命 ${lives}`}>{isPhone ? <Heart size={16} /> : '生命:'} {lives}</div>
          <div className="game-stat" aria-label={`波次 ${waveNumberDisplay}`}>{isPhone ? <Layers size={16} /> : '波次:'} {isFiniteMode ? `${Math.min(waveNumberDisplay, waves.length)} / ${waves.length}` : `${waveNumberDisplay} / ∞`}</div>
          {difficultyLabel && <div className="game-stat difficulty-stat">{difficultyLabel}</div>}
          {!isPhone && atBaseModeType === 'flexible' && activeMapName && <div className="game-stat">{`地图: ${activeMapName}`}</div>}
          {!isPhone && mode && mode !== 'campaign' && modeLabel && (
            <div className="game-stat" style={{ color:'#f97316' }}>
              模式：{modeLabel}
              {lifeBonusPerWave ? (
                <span style={{ marginLeft:8, color:'#22c55e' }}>每波 +{lifeBonusPerWave} 生命</span>
              ) : null}
            </div>
          )}
        </div>
        <div className="game-combo" hidden={combo < 3} role="group" aria-label={`Combo ${combo}`}>
          <span key={combo} className="game-combo-number" style={{ '--combo-digits': Math.max(4, String(combo).length) } as React.CSSProperties}>{combo}</span>
          <span className="game-combo-label">COMBO</span>
        </div>
          <div className="game-actions">
            {mode === 'endless' && onSaveEndless && <button className="action-button game-control" title="保存无尽进度" aria-label="保存无尽进度"
              disabled={lives <= 0 || saveBusy} onClick={() => {
                useTDStore.setState({ running: false });
                setSaveMessage(null); setSaveError(null); setShowSaveDialog(true);
                void handleSave();
              }}><Save size={18} />{!isPhone && '保存'}</button>}
            <button onClick={togglePause} className="action-button game-control" title={running ? '暂停' : '继续'} aria-label={running ? '暂停' : '继续'}>
              {running ? <Pause size={18} /> : <Play size={18} />}{!isPhone && (running ? '暂停' : '继续')}
            </button>
            <button onClick={handleExit} className="action-button danger game-control" title="退出" aria-label="退出">
              <LogOut size={18} />{!isPhone && '退出'}
            </button>
            {isPhone && !isStandaloneWindow() && (
              <button type="button" className="action-button game-control" disabled={fullscreenBusy} onClick={() => void toggleFullscreen()} title={fullscreen ? '退出全屏' : '全屏'} aria-label={fullscreen ? '退出全屏' : '全屏'}>
                {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
              </button>
            )}
            <label className="action-button game-auto-collect" style={{ display:'inline-flex', alignItems:'center', gap:6, cursor:'pointer' }}>
              <input
                type="checkbox"
                checked={!!autoCollectSun}
                onChange={event => setAutoCollectSun(event.target.checked)}
              />
              {isPhone ? '自动' : '自动收集'}
            </label>
            {isWhackAMoleMode && !isPhone && (
              <>
                <div className="game-stat" title="点击怪物造成锤子伤害">
                  锤子 Lv.{hammerLevel} · 伤害 {hammerDamage}
                </div>
                {hammerUpgradeControl}
              </>
            )}
            {mode !== 'endless' && (
              <button disabled={isWaveActive || waveIndex >= waves.length} onClick={startWave} className="action-button primary game-control" title="开始/下一波" aria-label="开始/下一波" style={{ opacity: isWaveActive || waveIndex >= waves.length ? 0.55 : 1 }}><SkipForward size={18} />{!isPhone && '开始/下一波'}</button>
            )}
          </div>
      </header>

      {tutorialCopy && (
        <div className="tutorial-game-tip">
          <div>
            <strong>{tutorialCopy.title}</strong>
            <span>{tutorialCopy.body}</span>
          </div>
          {onTutorialSkip && (
            <button onClick={onTutorialSkip} className="action-button">
              跳过教程
            </button>
          )}
        </div>
      )}

      <div className="game-body" style={{ display:'flex', flex:'1 1 auto', minHeight:0, flexDirection: isMobile && !isPhone ? 'column' : 'row' }}>
        <aside
          className="game-sidepanel"
          style={{
            width: isPhone ? 128 : isMobile ? '100%' : 240,
            padding: isPhone ? 6 : isMobile ? '12px 16px' : '12px 16px 20px 24px',
            borderRight: isMobile && !isPhone ? 'none' : '1px solid rgba(203,213,225,0.68)',
            borderBottom: isMobile && !isPhone ? '1px solid rgba(203,213,225,0.68)' : 'none',
            overflowY: isMobile && !isPhone ? 'visible' : 'auto',
            flexShrink:0,
          }}
        >
          <div className="game-sidepanel-content" style={{ display:'flex', flexDirection:'column', gap:12 }}>
            {isPhone && !isConveyorMode && (
              <div className="game-card-tabs" role="tablist" aria-label="选择卡片类型">
                <button role="tab" aria-selected={mobileTab === 'plants'} onClick={() => setMobileTab('plants')}>植物</button>
                <button role="tab" aria-selected={mobileTab === 'elements'} onClick={() => setMobileTab('elements')}>元素</button>
              </div>
            )}
            <div>
              {!isPhone && <div style={{ fontSize:12, color:'#6b7280', marginBottom:6 }}>工具</div>}
              <button
                type="button"
                title="铲子"
                aria-label="铲子"
                aria-pressed={shovelActive}
                onClick={() => {
                  setShovelActive(active => !active);
                  setSelectedPlant(null);
                  setSelectedElement(null);
                  setSelectedConveyorIndex(null);
                }}
                style={{
                  width: '100%',
                  display:'flex',
                  alignItems:'center',
                  justifyContent: isMobile ? 'center' : 'space-between',
                  padding: isMobile ? '8px' : '8px 10px',
                  borderRadius:8,
                  border: shovelActive ? '2px solid #111827' : '1px solid #d1d5db',
                  background: shovelActive ? '#fef2f2' : '#ffffff',
                  color:'#111827',
                  cursor:'pointer',
                  boxShadow: shovelActive ? '0 2px 6px rgba(17,24,39,0.15)' : '0 1px 2px rgba(0,0,0,0.05)',
                  minHeight: isMobile ? 44 : undefined,
                }}
              >
                <span style={{ display:'flex', alignItems:'center', justifyContent:'center' }}>
                  <ShovelIcon color={shovelActive ? '#111827' : '#9ca3af'} size={isMobile ? 26 : 28} />
                </span>
                {!isMobile && (
                  <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', lineHeight:1.2 }}>
                    <span>铲子</span>
                    <span style={{ fontSize:12, color:'#6b7280' }}>移除植物</span>
                  </div>
                )}
              </button>
              {shovelActive && !isPhone && (
                <div style={{ fontSize:12, color:'#6b7280', padding:'6px 0 0' }}>
                  当前操作：铲掉一个植物
                </div>
              )}
            </div>
            {isConveyorMode ? (
              <div>
                <div style={{ fontSize:12, color:'#6b7280', marginBottom:6 }}>传送带</div>
                <div
                  className="game-card-grid"
                  style={{
                    display:'flex',
                    flexDirection: isMobile ? 'row' : 'column',
                    flexWrap: isMobile ? 'wrap' : 'nowrap',
                    gap: isMobile ? 6 : 8,
                  }}
                >
                  {conveyorQueue.length === 0 && (
                    <div style={{ fontSize:12, color:'#9ca3af' }}>等待物品进入传送带</div>
                  )}
                  {conveyorQueue.map((item, index) => {
                    const active = selectedConveyorIndex === index;
                    const isPlant = item.kind === 'plant';
                    const plantCfg = isPlant ? getPlantRuntimeConfig(item.id, labOverrides) : null;
                    const elementCfg = !isPlant ? ELEMENT_PLANT_CONFIG[item.id] : null;
                    const name = plantCfg?.name ?? elementCfg?.name ?? item.id;
                    const color = isPlant ? DEFAULT_PLANT_COLOR : elementCfg?.color ?? '#64748b';
                    const remaining = item.kind === 'element' ? Math.max(0, (elementCooldowns?.[item.id] ?? 0) - gameTime) : 0;
                    return (
                      <button
                        key={`${item.kind}-${item.id}-${index}`}
                        title={name}
                        className="game-choice-card"
                        aria-label={name}
                        aria-pressed={active}
                        onPointerDown={event => cardDrag.onPointerDown(event, { ...item, conveyorIndex: index, conveyorItem: item })}
                        onLostPointerCapture={cardDrag.onLostPointerCapture}
                        onDragStart={event => event.preventDefault()}
                        onContextMenu={event => event.preventDefault()}
                        onClick={() => {
                          setSelectedConveyorIndex(active ? null : index);
                          setSelectedPlant(null);
                          setSelectedElement(null);
                          setShovelActive(false);
                        }}
                        style={{
                          display:'flex',
                          alignItems:'center',
                          justifyContent: isMobile ? 'center' : 'space-between',
                          padding: isMobile ? '8px' : '8px 10px',
                          borderRadius:8,
                          border: active ? '2px solid #111827' : '1px solid #d1d5db',
                          background:'#ffffff',
                          color:'#111827',
                          cursor:'pointer',
                          boxShadow: active ? '0 2px 6px rgba(17,24,39,0.15)' : '0 1px 2px rgba(0,0,0,0.05)',
                          flex: isMobile ? '1 0 calc(18% - 4px)' : undefined,
                          minWidth: isMobile ? 44 : undefined,
                          minHeight: isMobile ? 44 : undefined,
                        }}
                      >
                        <span style={{ display:'flex', alignItems:'center', justifyContent:'center' }}>
                          {isPlant ? (
                            <PlantIcon type={item.id} color={active ? '#111827' : color} size={isMobile ? 26 : 28} />
                          ) : (
                            <ElementIcon element={item.id} color={active ? '#111827' : color} size={isMobile ? 26 : 28} />
                          )}
                        </span>
                        {isPhone && <span className="game-card-caption"><span>{name}</span><small>Lv.{itemLevel(isPlant ? item.id : `element:${item.id}`)}{remaining > 0.01 && <span>{Math.ceil(remaining)}s</span>}</small></span>}
                        {!isMobile && (
                          <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', lineHeight:1.2 }}>
                            <span>{name}</span>
                            <span style={{ fontSize:12, color:'#6b7280' }}>{isPlant ? '植物' : '元素'}</span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
                {selectedConveyorItem && !isPhone && (
                  <div style={{ fontSize:12, color:'#6b7280', padding:'8px 0 0' }}>
                    当前操作：放置传送带物品（不消耗阳光；元素单独释放仍有冷却）
                    {selectedConveyorElementRemaining > 0.01 ? `，单放冷却 ${Math.ceil(selectedConveyorElementRemaining)} 秒` : ''}
                  </div>
                )}
              </div>
            ) : (
              <>
            <div hidden={isPhone && mobileTab !== 'plants'}>
              {!isPhone && <div style={{ fontSize:12, color:'#6b7280', marginBottom:6 }}>基础植物</div>}
              <div
                className="game-card-grid"
                style={{
                  display:'flex',
                  flexDirection: isMobile ? 'row' : 'column',
                  flexWrap: isMobile ? 'wrap' : 'nowrap',
                  gap: isMobile ? 6 : 8,
                }}
              >
                {plantChoices.length === 0 && (
                  <div style={{ fontSize:12, color:'#9ca3af' }}>暂无可用植物</div>
                )}
                {plantChoices.map(cfg => {
                  const active = selectedPlant === cfg.id;
                  const cooldownReadyAt = plantCooldowns?.[cfg.id] ?? 0;
                  const remaining = Math.max(0, cooldownReadyAt - gameTime);
                  const onCooldown = remaining > 0.01;
                  return (
                    <button
                      key={cfg.id}
                      title={cfg.name}
                      className="game-choice-card"
                      aria-label={`${cfg.name}，${cfg.cost}阳光`}
                      aria-pressed={active}
                      disabled={onCooldown && !active}
                      onPointerDown={event => { if (!onCooldown) cardDrag.onPointerDown(event, { kind: 'plant', id: cfg.id }); }}
                      onLostPointerCapture={cardDrag.onLostPointerCapture}
                      onDragStart={event => event.preventDefault()}
                      onContextMenu={event => event.preventDefault()}
                      onClick={() => {
                        if (onCooldown && !active) return;
                        setSelectedPlant(active ? null : cfg.id);
                        setSelectedElement(null);
                        setShovelActive(false);
                      }}
                      style={{
                        display:'flex',
                        alignItems:'center',
                        justifyContent: isMobile ? 'center' : 'space-between',
                        padding: isMobile ? '8px' : '8px 10px',
                        borderRadius:8,
                        border: active ? '2px solid #111827' : '1px solid #d1d5db',
                        background:'#ffffff',
                        color:'#111827',
                        cursor: onCooldown ? 'not-allowed' : 'pointer',
                        boxShadow: active ? '0 2px 6px rgba(17,24,39,0.15)' : '0 1px 2px rgba(0,0,0,0.05)',
                        flex: isMobile ? '1 0 calc(18% - 4px)' : undefined,
                        minWidth: isMobile ? 44 : undefined,
                        minHeight: isMobile ? 44 : undefined,
                        position:'relative',
                        overflow:'hidden',
                        opacity: onCooldown ? 0.68 : 1,
                      }}
                    >
                      {onCooldown && (
                        <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', fontSize:12, color:'#ffffff', fontWeight:700, background:'rgba(15,23,42,0.48)', zIndex:1 }}>
                          {Math.ceil(remaining)}s
                        </div>
                      )}
                      {isMobile ? (
                        <>
                          <span style={{ display:'flex', alignItems:'center', justifyContent:'center' }}><PlantIcon type={cfg.id} color={active ? '#111827' : DEFAULT_PLANT_COLOR} size={26} /></span>
                          {isPhone && <span className="game-card-caption"><span>{cfg.name}</span><small>{cfg.cost} <span>{cfg.upgradeable === false ? '特殊' : `Lv.${itemLevel(cfg.id)}`}</span></small></span>}
                        </>
                      ) : (
                        <>
                          <span style={{ display:'flex', alignItems:'center', justifyContent:'center' }}>
                            <PlantIcon type={cfg.id} color={active ? '#111827' : DEFAULT_PLANT_COLOR} size={28} />
                          </span>
                          <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', lineHeight:1.2 }}>
                            <span>{cfg.name}</span>
                            <span style={{ fontSize:12, color:'#6b7280', display:'inline-flex', alignItems:'center', gap:4 }}>
                              <SunIcon size={16} />
                              {cfg.cost}{cfg.placementCooldown ? ` · ${cfg.placementCooldown}s` : ''}
                            </span>
                          </div>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div hidden={isPhone && mobileTab !== 'elements'}>
              {!isPhone && <div style={{ fontSize:12, color:'#6b7280', marginBottom:6 }}>元素增幅</div>}
              <div
                className="game-card-grid"
                style={{
                  display:'flex',
                  flexDirection: isMobile ? 'row' : 'column',
                  flexWrap: isMobile ? 'wrap' : 'nowrap',
                  gap: isMobile ? 6 : 8,
                }}
              >
                {elementChoices.length === 0 && (
                  <div style={{ fontSize:12, color:'#9ca3af' }}>暂无可用元素</div>
                )}
                {elementChoices.map(cfg => {
                  const active = selectedElement === cfg.id;
                  const cooldownReadyAt = elementCooldowns?.[cfg.id] ?? 0;
                  const totalCooldown = ELEMENT_SINGLE_USE_COOLDOWN[cfg.id] ?? 1;
                  const remaining = Math.max(0, cooldownReadyAt - gameTime);
                  const ratio = Math.min(1, remaining / totalCooldown);
                  const onCooldown = remaining > 0.01;
                  const handleSelect = () => {
                    if (active) {
                      setSelectedElement(null);
                      return;
                    }
                    if (onCooldown) return;
                    setSelectedElement(cfg.id);
                    setSelectedPlant(null);
                    setShovelActive(false);
                  };
                  return (
                    <button
                      key={cfg.id}
                      title={cfg.name}
                      className="game-choice-card"
                      aria-label={`${cfg.name}，${cfg.cost}阳光`}
                      aria-pressed={active}
                      onClick={handleSelect}
                      onPointerDown={event => cardDrag.onPointerDown(event, { kind: 'element', id: cfg.id })}
                      onLostPointerCapture={cardDrag.onLostPointerCapture}
                      onDragStart={event => event.preventDefault()}
                      onContextMenu={event => event.preventDefault()}
                      style={{
                        display:'flex',
                        alignItems:'center',
                        justifyContent: isMobile ? 'center' : 'space-between',
                        padding: isMobile ? '8px' : '8px 10px',
                        borderRadius:8,
                        border: active ? `2px solid ${cfg.color}` : '1px solid #d1d5db',
                        background: active ? cfg.color : '#ffffff',
                        color: active ? '#ffffff' : '#111827',
                        cursor: active ? 'pointer' : onCooldown ? 'not-allowed' : 'pointer',
                        boxShadow: active ? `0 2px 6px ${cfg.color}55` : '0 1px 2px rgba(0,0,0,0.05)',
                        position:'relative',
                        overflow:'hidden',
                        opacity: onCooldown ? 0.7 : 1,
                        flex: isMobile ? '1 0 calc(18% - 4px)' : undefined,
                        minWidth: isMobile ? 44 : undefined,
                        minHeight: isMobile ? 44 : undefined,
                      }}
                    >
                      {onCooldown && (
                        <>
                          <div style={{ position:'absolute', left:0, bottom:0, width:'100%', height:`${Math.min(100, Math.max(0, ratio * 100))}%`, background:'rgba(15,23,42,0.35)', transition:'height 0.1s linear' }} />
                          <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', fontSize:12, color:'#f8fafc', textShadow:'0 1px 2px rgba(0,0,0,0.4)' }}>
                            {Math.ceil(remaining)}s
                          </div>
                        </>
                      )}
                      {isMobile ? (
                        <>
                          <span style={{ display:'flex', alignItems:'center', justifyContent:'center' }}><ElementIcon element={cfg.id} color={active ? '#ffffff' : cfg.color} size={26} /></span>
                          {isPhone && <span className="game-card-caption"><span>{cfg.name}</span><small>{cfg.cost} <span>Lv.{itemLevel(`element:${cfg.id}`)}</span></small></span>}
                        </>
                      ) : (
                        <>
                          <span style={{ display:'flex', alignItems:'center', justifyContent:'center' }}>
                            <ElementIcon element={cfg.id} color={active ? '#ffffff' : cfg.color} size={28} />
                          </span>
                          <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', lineHeight:1.2 }}>
                            <span>{cfg.name}</span>
                            <span style={{ fontSize:12, color: active ? '#f9fafb' : '#6b7280', display:'inline-flex', alignItems:'center', gap:4 }}>
                              <SunIcon size={16} />
                              {cfg.cost}
                            </span>
                          </div>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedPlantInfo && !isPhone && (
              <div style={{ fontSize:12, color:'#6b7280', padding:'4px 0' }}>
                当前操作：放置 {selectedPlantInfo.name}（消耗 {selectedPlantInfo.cost} 阳光）
                {selectedPlantRemaining > 0.01 ? `，冷却中 ${Math.ceil(selectedPlantRemaining)} 秒` : selectedPlantInfo.placementCooldown ? `，冷却 ${selectedPlantInfo.placementCooldown} 秒` : ''}
              </div>
            )}
          {!selectedPlantInfo && selectedElementInfo && !isPhone && (
            <div style={{ fontSize:12, color:'#6b7280', padding:'4px 0' }}>
              当前操作：释放 {selectedElementInfo.name}（消耗 {selectedElementInfo.cost} 阳光，单独释放冷却 {selectedElementCooldown} 秒，附加到植物时无冷却）
            </div>
          )}
              </>
            )}
          </div>
          {isPhone && isWhackAMoleMode && (
            <div className="game-hammer-tools">
              <div aria-label={`锤子等级 ${hammerLevel}，伤害 ${hammerDamage}`}><Hammer size={14} /><span>Lv.{hammerLevel} · {hammerDamage}</span></div>
              {hammerUpgradeControl}
            </div>
          )}
          {isPhone && (
            <div className="game-map-zoom-controls" aria-label="地图缩放">
              <button type="button" title="缩小地图" aria-label="缩小地图" disabled={mobileMapView.zoom <= 1} onClick={() => mobileMapView.changeZoom(-0.5)}><ZoomOut size={18} /></button>
              <button type="button" title="重置地图视野" aria-label="重置地图视野" disabled={mobileMapView.zoom <= 1} onClick={mobileMapView.reset}><RotateCcw size={18} /></button>
              <button type="button" title="放大地图" aria-label="放大地图" disabled={mobileMapView.zoom >= 3} onClick={() => mobileMapView.changeZoom(0.5)}><ZoomIn size={18} /></button>
            </div>
          )}
        </aside>

        <div
          ref={mapWrapperRef}
          className="game-map-stage"
          style={{ paddingTop: 6 + bossHealthSpace }}
        >
        <div className="game-health-band" style={{ width: fittedMapWidth > 0 ? fittedMapWidth : '100%', height: bossHealthAreaHeight }}>
          <div className="game-boss-slot">
            {(!isPhone || !inspectedEnemy) && <BossHealthBars
              enemies={enemies}
              compact={isPhone}
              availableHeight={bossHealthAreaHeight}
              style={{ width: '100%', height: bossHealthAreaHeight }}
            />}
          </div>
          {inspectedEnemy && <EnemyInspection key={inspectedEnemy.id} enemy={inspectedEnemy} />}
        </div>
        <svg
          ref={svgRef}
          onClick={handlePlace}
          onContextMenu={event => { event.preventDefault(); clearSelection(); }}
          className="game-map-svg"
          style={{
            width: fittedMapWidth > 0 ? fittedMapWidth : undefined,
            height: fittedMapHeight > 0 ? fittedMapHeight : undefined,
            cursor: isWhackAMoleMode || shovelActive ? 'crosshair' : selectedPlant || selectedConveyorItem?.kind === 'plant' ? 'crosshair' : selectedElement || selectedConveyorItem?.kind === 'element' ? 'cell' : 'default',
          }}
          viewBox={mobileMapView.viewBox}
          preserveAspectRatio="xMidYMid meet"
        >
          <rect width="100%" height="100%" fill="transparent" />
          <defs>
            <pattern id="grid" width={CELL_SIZE} height={CELL_SIZE} patternUnits="userSpaceOnUse">
              <path d={`M ${CELL_SIZE} 0 L 0 0 0 ${CELL_SIZE}`} fill="none" stroke="#e5e7eb" strokeWidth="1" />
            </pattern>
          </defs>
          <g key={`map-layout-${activeMapId ?? 'current'}`} className="map-switch-layer">
            <rect x="0" y="0" width={mapWidth * CELL_SIZE} height={mapHeight * CELL_SIZE} fill="url(#grid)" />

            {paths.map((path, pathIdx) => (
              <g key={pathIdx}>
              <polyline
                points={path.map(p => `${p.x * CELL_SIZE},${p.y * CELL_SIZE}`).join(' ')}
                fill="none"
                stroke="#9ca3af"
                strokeWidth={outerWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.6}
              />
              <polyline
                points={path.map(p => `${p.x * CELL_SIZE},${p.y * CELL_SIZE}`).join(' ')}
                fill="none"
                stroke="#F8FAFC"
                strokeWidth={corridorPx}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={1}
              />
              </g>
            ))}

            <g>
              {plantGrid.map((p, i) => (
                <circle
                  key={i}
                  cx={p.x * CELL_SIZE}
                  cy={p.y * CELL_SIZE}
                  r={3}
                  fill="#d1d5db"
                  opacity={0.4}
                />
              ))}
            </g>
          </g>

          {(() => {
            // 收集所有唯一的终点坐标（去重，使用四舍五入容忍浮点数误差）
            const uniqueEndPoints = new Map<string, Position>();
            paths.forEach((path) => {
              const endPoint = path[path.length - 1];
              // 四舍五入到小数点后1位，容忍坐标偏移误差
              const roundedX = Math.round(endPoint.x * 10) / 10;
              const roundedY = Math.round(endPoint.y * 10) / 10;
              const key = `${roundedX},${roundedY}`;
              if (!uniqueEndPoints.has(key)) {
                uniqueEndPoints.set(key, endPoint);
              }
            });

            // 为每个唯一的终点渲染一个家
            return Array.from(uniqueEndPoints.values()).map((endPoint) => {
              const houseSize = CELL_SIZE * 1.5;
              const houseX = endPoint.x * CELL_SIZE - houseSize / 2;
              const houseY = endPoint.y * CELL_SIZE - houseSize / 2;

              return (
                <g key={`house-${endPoint.x}-${endPoint.y}`}>
                  <rect
                    x={houseX + houseSize * 0.15}
                    y={houseY + houseSize * 0.4}
                    width={houseSize * 0.7}
                    height={houseSize * 0.5}
                    fill="#8b4513"
                    stroke="#654321"
                    strokeWidth="1.5"
                  />
                  <path
                    d={`M ${houseX + houseSize * 0.5} ${houseY + houseSize * 0.1}
                        L ${houseX + houseSize * 0.05} ${houseY + houseSize * 0.45}
                        L ${houseX + houseSize * 0.95} ${houseY + houseSize * 0.45} Z`}
                    fill="#dc2626"
                    stroke="#991b1b"
                    strokeWidth="1.5"
                  />
                  <rect
                    x={houseX + houseSize * 0.4}
                    y={houseY + houseSize * 0.6}
                    width={houseSize * 0.2}
                    height={houseSize * 0.3}
                    fill="#654321"
                    stroke="#4a3319"
                    strokeWidth="1"
                  />
                  <rect
                    x={houseX + houseSize * 0.2}
                    y={houseY + houseSize * 0.5}
                    width={houseSize * 0.15}
                    height={houseSize * 0.15}
                    fill="#87ceeb"
                    stroke="#4682b4"
                    strokeWidth="1"
                  />
                </g>
              );
            });
          })()}
          {windWalls.map(wall => {
            const active = gameTime >= wall.activeAt;
            const halfWidth = wall.width * CELL_SIZE * 0.5;
            const centerX = wall.pos.x * CELL_SIZE;
            const centerY = wall.pos.y * CELL_SIZE;
            const x1 = centerX - wall.normal.x * halfWidth;
            const y1 = centerY - wall.normal.y * halfWidth;
            const x2 = centerX + wall.normal.x * halfWidth;
            const y2 = centerY + wall.normal.y * halfWidth;
            return (
              <g key={wall.id} style={{ pointerEvents: 'none' }}>
                {active && (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#34d399"
                    strokeWidth={10}
                    strokeOpacity={0.16}
                    strokeLinecap="round"
                  />
                )}
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={active ? '#059669' : '#6ee7b7'}
                  strokeWidth={active ? 3.5 : 2.5}
                  strokeOpacity={active ? 0.9 : 0.48}
                  strokeLinecap="round"
                  strokeDasharray={active ? '7 4' : '2 5'}
                />
              </g>
            );
          })}
          {towers.map(t => {
            if (t.type !== 'electricFlower' || !t.lockedTargetId) return null;
            const target = enemies.find(e => e.id === t.lockedTargetId && e.hp > 0);
            if (!target) return null;
            const from = worldToPx(t.pos);
            const to = worldToPx(target.pos);
            const charge = Math.max(0.01, Math.min(1, t.channelDamagePct ?? 0.01));
            if (t.frozenUntil && gameTime < t.frozenUntil) return null;
            return (
              <g key={`channel-${t.id}`} style={{ pointerEvents: 'none' }}>
                <line
                  x1={from.left}
                  y1={from.top}
                  x2={to.left}
                  y2={to.top}
                  stroke="#7c3aed"
                  strokeWidth={1.2 + charge * 1.6}
                  strokeOpacity={0.35 + charge * 0.25}
                  strokeLinecap="round"
                  strokeDasharray="3 5"
                />
                <circle
                  cx={to.left}
                  cy={to.top}
                  r={4 + charge * 3}
                  fill="none"
                  stroke="#7c3aed"
                  strokeWidth={1.2}
                  strokeOpacity={0.45}
                />
              </g>
            );
          })}
          {towers.map(t => {
            const towerFrozen = !!t.frozenUntil && gameTime < t.frozenUntil;
            const pumpkinCover = plantCovers.some(cover => cover.towerId === t.id);
            const elementInfo = t.element ? ELEMENT_PLANT_CONFIG[t.element.type] : null;
            const iconStroke = towerFrozen ? '#2563eb' : t.element ? (elementInfo?.color || t.color || DEFAULT_PLANT_COLOR) : (t.color || '#9ca3af');
            const antiAirField = !!getPlantRuntimeConfig(t.type, labOverrides)?.antiAirField;
            const lifetimeSec = getPlantRuntimeConfig(t.type, labOverrides)?.lifetimeSec;
            const lifetimePercent = t.expiresAt != null && lifetimeSec
              ? Math.max(0, Math.min(1, (t.expiresAt - gameTime) / lifetimeSec))
              : 1;
            const lifetimeOpacity = Math.max(0.25, Math.min(1, 0.25 + lifetimePercent * 0.7)) * (towerFrozen ? 0.58 : 1);
            const { left, top } = worldToPx(t.pos);
            const tileSize = CELL_SIZE * 0.9;
            const iconSize = CELL_SIZE * 0.78;
            return (
              <g
                key={t.id}
                onClick={(e) => handleTowerClick(t, e)}
                data-tower-id={t.id}
                style={{ cursor: shovelActive || t.type === 'sunlightFlower' ? 'pointer' : 'default' }}
              >
                <TowerRange pos={t.pos} range={t.range} mapWidth={mapWidth} mapHeight={mapHeight}
                  fill={antiAirField && !towerFrozen ? 'rgba(22,163,74,0.035)' : 'none'}
                  stroke={antiAirField ? (towerFrozen ? 'rgba(37,99,235,0.25)' : 'rgba(22,163,74,0.38)') : 'rgba(17,24,39,0.15)'}
                />
                <rect
                  x={left - tileSize / 2}
                  y={top - tileSize / 2}
                  width={tileSize}
                  height={tileSize}
                  rx={6}
                  ry={6}
                  fill="rgba(255,255,255,0.45)"
                  stroke={towerFrozen ? 'rgba(37,99,235,0.72)' : 'rgba(148,163,184,0.25)'}
                  strokeWidth={1}
                  opacity={lifetimeOpacity}
                />
                {pumpkinCover && (
                  <g pointerEvents="none">
                    <rect
                      x={left - tileSize * 0.47}
                      y={top - tileSize * 0.4}
                      width={tileSize * 0.94}
                      height={tileSize * 0.8}
                      rx={tileSize * 0.28}
                      ry={tileSize * 0.28}
                      fill="rgba(249,115,22,0.10)"
                      stroke="#ea580c"
                      strokeWidth={2.2}
                    />
                    <path
                      d={`M${left - tileSize * 0.2} ${top - tileSize * 0.35} C${left - tileSize * 0.31} ${top - tileSize * 0.1}, ${left - tileSize * 0.31} ${top + tileSize * 0.1}, ${left - tileSize * 0.2} ${top + tileSize * 0.35} M${left + tileSize * 0.2} ${top - tileSize * 0.35} C${left + tileSize * 0.31} ${top - tileSize * 0.1}, ${left + tileSize * 0.31} ${top + tileSize * 0.1}, ${left + tileSize * 0.2} ${top + tileSize * 0.35} M${left} ${top - tileSize * 0.4} V${top - tileSize * 0.53} L${left + tileSize * 0.12} ${top - tileSize * 0.56}`}
                      fill="none"
                      stroke="#c2410c"
                      strokeWidth={1.35}
                      strokeLinecap="round"
                    />
                  </g>
                )}
                <g transform={`translate(${left - iconSize / 2} ${top - iconSize / 2})`} opacity={lifetimeOpacity}
                  style={{ filter: t.element?.type === 'light' ? `drop-shadow(0 0 5px ${t.element.color})` : 'none' }}>
                  <PlantIcon type={t.type} color={iconStroke} size={iconSize} />
                </g>
                {towerFrozen && (
                  <path
                    d={`M${left - tileSize * 0.32} ${top} H${left + tileSize * 0.32} M${left} ${top - tileSize * 0.32} V${top + tileSize * 0.32}`}
                    stroke="rgba(147,197,253,0.9)"
                    strokeWidth={1.5}
                    strokeLinecap="round"
                    pointerEvents="none"
                  />
                )}
                <text
                  x={left}
                  y={top + CELL_SIZE * 0.74}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={10}
                  fontWeight={700}
                  fill="#6b7280"
                  paintOrder="stroke"
                  stroke="rgba(255,255,255,0.86)"
                  strokeWidth={2}
                  pointerEvents="none"
                >
                  {`lv.${t.level ?? 1}`}
                </text>
              </g>
            );
          })}
 
          {singleUseCasts.map(cast => {
            const cfg = ELEMENT_PLANT_CONFIG[cast.element];
            const remaining = Math.max(0, cast.triggerTime - gameTime);
            const progress = Math.min(1, Math.max(0, 1 - remaining / 2));
            const size = CELL_SIZE * (0.7 + 0.3 * progress);
            const { left, top } = worldToPx(cast.pos);
            return (
              <g key={cast.id} transform={`translate(${left - size / 2} ${top - size / 2})`} pointerEvents="none">
                <ElementIcon element={cast.element} color={cfg.color} size={size} style={{ display:'block' }} />
                <text
                  x={size / 2}
                  y={size / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={10}
                  fontWeight={700}
                  fill="#0f172a"
                >
                  {remaining > 0.1 ? remaining.toFixed(1) : '0'}
                </text>
              </g>
            );
          })}
 
          {enemies.filter(enemy => enemy.windPressure).map(enemy => {
            const pressure = enemy.windPressure!;
            const { left, top } = worldToPx(pressure.pos);
            return (
              <circle
                key={`${enemy.id}-wind-pressure`}
                cx={left}
                cy={top}
                r={pressure.radius * CELL_SIZE}
                fill="rgba(20, 184, 166, 0.08)"
                stroke="rgba(13, 148, 136, 0.52)"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                pointerEvents="none"
              />
            );
          })}

          {enemies.map(e => {
            const armorHp = Math.max(0, e.armorHp ?? 0);
            const maxArmorHp = Math.max(0, e.maxArmorHp ?? 0);
            const totalMaxHp = Math.max(1, e.maxHp + maxArmorHp);
            const hpPercent = Math.max(0, (Math.max(0, e.hp) + armorHp) / totalMaxHp);
            const armorPercent = maxArmorHp > 0 ? armorHp / maxArmorHp : 0;
            const alpha = Math.max(0.25, Math.min(1, 0.25 + hpPercent * 0.7));
            const grayValue = Math.round(31 + (1 - hpPercent) * 180);
            const defaultEnemyColor = `rgba(${grayValue}, ${grayValue}, ${grayValue}, ${alpha})`;
            const themeColor = getMonsterThemeColor(e.shape);
            const themedEnemyColor = themeColor === '#2563eb'
              ? `rgba(37,99,235,${alpha})`
              : themeColor === '#16a34a'
                ? `rgba(22,163,74,${alpha})`
                : defaultEnemyColor;
            let enemyColor = armorHp > 0 || e.shape === 'goldFence' ? `rgba(217,119,6,${alpha})` : themedEnemyColor;
            if (e.burnUntil && typeof e.burnUntil === 'number' && gameTime < e.burnUntil) {
              enemyColor = `rgba(220,38,38,${alpha})`; // 红色
            } else if (e.armorBreakUntil && typeof e.armorBreakUntil === 'number' && gameTime < e.armorBreakUntil) {
              enemyColor = `rgba(245,158,11,${alpha})`; // 破甲金色
            } else if ((e.freezeUntil && gameTime < e.freezeUntil) || (e.immobilizedUntil && gameTime < e.immobilizedUntil)) {
              enemyColor = `rgba(30,58,138,${alpha})`;
            } else if (e.slowUntil && typeof e.slowUntil === 'number' && gameTime < e.slowUntil) {
              enemyColor = `rgba(37,99,235,${alpha})`;
            }
            if (e.elementHitTint && gameTime < e.elementHitTint.until) enemyColor = e.elementHitTint.color;
            // Boss appearance is deliberately independent from level-scaled HP.
            // Otherwise high-level bosses create an invalidly large SVG and disappear.
            const shapeSize = e.isBoss ? 48 : ENEMY_SHAPE_SIZE;
            const strokeWidth = 2.2;
            const angryWriterStunned = e.shape === 'angryWriter' && !!e.newspaperStunUntil && gameTime < e.newspaperStunUntil;
            const angryWriterEnraged = e.shape === 'angryWriter' && !!e.newspaperEnraged && !angryWriterStunned;
            const jackWarning = e.shape === 'jackInTheBox' && e.explosionAt != null;
            if (jackWarning) enemyColor = '#dc2626';
            const shapeNode = (() => {
              switch (e.shape) {
                case 'tank':
                  return <MonsterIcon type="tank" color={enemyColor} size={shapeSize} />;
                case 'goldFence':
                  return <MonsterIcon type="goldFence" color={enemyColor} size={shapeSize} />;
                case 'jackInTheBox':
                  return <MonsterIcon type="jackInTheBox" color={enemyColor} size={shapeSize} />;
                case 'triangle':
                case 'healer':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <polygon points="12 3 3 21 21 21" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} strokeLinejoin="round" />
                    </svg>
                  );
                case 'square':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <rect x="4" y="4" width="16" height="16" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} rx={3} ry={3} />
                    </svg>
                  );
                case 'armored':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <rect x="3.5" y="4.5" width="17" height="16" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} rx={3} ry={3} />
                      <path d="M7 8 H17 M7 12 H17 M7 16 H17" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.72} strokeLinecap="round" strokeOpacity={Math.max(0.28, armorPercent)} />
                      <path d="M12 4.5 V20.5" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.55} strokeLinecap="round" strokeOpacity={Math.max(0.28, armorPercent)} />
                    </svg>
                  );
                case 'windShield':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <circle cx="11" cy="12" r="7" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} />
                      <path d="M15.5 4.4 C20.2 6 21.3 10.2 19.3 14.8 C18.1 17.6 16.3 19 14.8 19.7" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.82} strokeLinecap="round" strokeOpacity={Math.max(0.28, armorPercent)} />
                    </svg>
                  );
                case 'windEye':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="8.6" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} />
                      <circle cx="12" cy="12" r="2.4" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.75} />
                      <path d="M4.4 12 C7.2 8.5 16.8 8.5 19.6 12 C16.8 15.5 7.2 15.5 4.4 12 Z" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.62} strokeLinejoin="round" />
                    </svg>
                  );
                case 'balloonSoldier':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <ellipse cx="12" cy="8.8" rx="6.5" ry="6.7" fill="rgba(14,165,233,0.16)" stroke={enemyColor} strokeWidth={strokeWidth} />
                      <path d="M7.7 13.6 L10.1 18.7 M16.3 13.6 L13.9 18.7 M10.1 18.7 H13.9" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.65} strokeLinecap="round" strokeLinejoin="round" />
                      <rect x="9.5" y="18.5" width="5" height="2.6" rx="0.6" fill="rgba(71,85,105,0.14)" stroke={enemyColor} strokeWidth={strokeWidth * 0.7} />
                    </svg>
                  );
                case 'armorRepairer':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <path d="M12 3.5 L19.5 6.5 V11.8 C19.5 16.2 16.5 19.2 12 20.5 C7.5 19.2 4.5 16.2 4.5 11.8 V6.5 Z" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} strokeLinejoin="round" />
                      <path d="M8 10 H16 M8 13 H16 M10 7.5 H14" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.68} strokeLinecap="round" />
                      <path d="M15.5 14.5 L18.5 17.5" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.8} strokeLinecap="round" />
                    </svg>
                  );
                case 'evilSniper':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <polygon points="12 2 22 12 12 22 2 12" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} strokeLinejoin="round" />
                      <line x1="12" y1="2" x2="12" y2="22" stroke={enemyColor} strokeWidth={strokeWidth * 0.6} />
                      <line x1="2" y1="12" x2="22" y2="12" stroke={enemyColor} strokeWidth={strokeWidth * 0.6} />
                    </svg>
                  );
                case 'rager':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="9" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} />
                      <circle cx="12" cy="12" r="4" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.8} />
                    </svg>
                  );
                case 'igniter':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="9" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} />
                      <path d="M12 5 C15.2 8.1 16.6 11.1 15.6 14.3 C14.9 16.5 13.3 18 12 18 C10.7 18 9.1 16.5 8.4 14.3 C7.4 11.1 8.8 8.1 12 5 Z" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.72} strokeLinejoin="round" />
                    </svg>
                  );
                case 'summoner':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <rect x="4" y="4" width="16" height="16" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} rx={2} ry={2} />
                      <circle cx="12" cy="12" r="7" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.8} />
                    </svg>
                  );
                case 'iceShell':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="9" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} />
                      <path d="M6 12 C8.2 8 15.8 8 18 12 C15.8 16 8.2 16 6 12 Z" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.75} strokeLinejoin="round" />
                      <path d="M12 3.5 V7 M12 17 V20.5 M3.5 12 H7 M17 12 H20.5" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.6} strokeLinecap="round" />
                    </svg>
                  );
                case 'freezer':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="9" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} />
                      <path d="M12 5 V19 M5.9 8.5 L18.1 15.5 M5.9 15.5 L18.1 8.5" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.72} strokeLinecap="round" />
                    </svg>
                  );
                case 'taunter':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="9" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} />
                      <path d="M12 6.5 V13.5" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} strokeLinecap="round" />
                      <circle cx="12" cy="17" r="1.1" fill={enemyColor} />
                    </svg>
                  );
                case 'purifier':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="9" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} />
                      <circle cx="12" cy="12" r="5.5" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.7} />
                      <path d="M12 7.5 V16.5 M7.5 12 H16.5" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.82} strokeLinecap="round" />
                    </svg>
                  );
                case 'angryWriter':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <circle
                        cx="12"
                        cy="12"
                        r="9"
                        fill={angryWriterEnraged ? '#ef4444' : 'none'}
                        fillOpacity={angryWriterEnraged ? 0.34 : 0}
                        stroke={enemyColor}
                        strokeWidth={strokeWidth}
                      />
                      {!e.newspaperEnraged && (
                        <polygon points="12 6 6.2 17.5 17.8 17.5" fill="none" stroke={enemyColor} strokeWidth={strokeWidth * 0.72} strokeLinejoin="round" />
                      )}
                      {angryWriterStunned && (
                        <text x="18.2" y="7.4" textAnchor="middle" dominantBaseline="middle" fontSize="7" fontWeight="900" fill="#111827">
                          ?
                        </text>
                      )}
                    </svg>
                  );
                case 'bunker':
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <polygon points="12 3 14.6 8.7 20.8 9.4 16.2 13.6 17.4 19.7 12 16.6 6.6 19.7 7.8 13.6 3.2 9.4 9.4 8.7" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} strokeLinejoin="round" />
                    </svg>
                  );
                default:
                  return (
                    <svg width={shapeSize} height={shapeSize} viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="9" fill="none" stroke={enemyColor} strokeWidth={strokeWidth} />
                    </svg>
                  );
              }
            })();
            const { left, top } = worldToPx(e.pos);
            return (
              <g
                key={e.id}
                data-enemy-id={e.id}
                pointerEvents={isWhackAMoleMode || (canInspect && !e.isBoss) ? 'all' : 'none'}
                onClick={event => handleEnemyClick(e.id, event)}
                style={{ cursor: isWhackAMoleMode ? 'crosshair' : canInspect && !e.isBoss ? 'pointer' : 'default' }}
              >
                {jackWarning && (
                  <circle className="jack-explosion-warning" cx={left} cy={top} r={2 * CELL_SIZE}
                    fill="rgba(239,68,68,0.08)" stroke="#dc2626" strokeWidth={1.5}
                    style={{ animationPlayState: !running || gameTime < (e.freezeUntil ?? 0) ? 'paused' : 'running' }}
                    strokeDasharray="4 4" pointerEvents="none" />
                )}
                {(isWhackAMoleMode || (canInspect && !e.isBoss)) && (
                  <circle cx={left} cy={top} r={shapeSize * 0.7} fill="transparent" />
                )}
                {e.specialType === 'charityAmbassador' && (
                  <circle
                    className="charity-ambassador-aura"
                    cx={left}
                    cy={top}
                    r={shapeSize * 0.72}
                    fill="rgba(239,68,68,0.12)"
                    stroke="rgba(239,68,68,0.82)"
                  />
                )}
                <g transform={`translate(${left - shapeSize / 2} ${top - shapeSize / 2})`}>
                  {jackWarning && <text x={shapeSize / 2} y={-5} textAnchor="middle" fontSize={14} fontWeight={700} fill="#dc2626">!</text>}
                  {shapeNode}
                </g>
                <text
                  x={left}
                  y={top + shapeSize / 2 + 10}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={10}
                  fontWeight={700}
                  fill="#6b7280"
                  paintOrder="stroke"
                  stroke="rgba(255,255,255,0.86)"
                  strokeWidth={2}
                >
                  {`lv.${e.level ?? 1}`}
                </text>
              </g>
            );
          })}
 
          {projectiles.map(p => {
            if (p.expandingWave) return null;
            const borderColor = p.color || DEFAULT_BULLET_COLOR;
            const textColor = borderColor;
            const sourceTower = towers.find(t => t.id === p.sourceTowerId);
            const isLightBullet = p.elementType === 'light' || sourceTower?.element?.type === 'light';
            const { left, top } = worldToPx(p.pos);
            const width = 30;
            const height = 18;
            return (
              <g key={p.id} pointerEvents="none">
                <rect
                  x={left - width / 2}
                  y={top - height / 2}
                  width={width}
                  height={height}
                  rx={6}
                  ry={6}
                  fill="rgba(255,255,255,0.9)"
                  stroke={borderColor}
                  strokeWidth={1}
                />
                <text
                  x={left}
                  y={top}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={11}
                  fontWeight={800}
                  fill={textColor}
                  style={{ filter: isLightBullet ? `drop-shadow(0 0 4px ${p.color})` : 'none' }}
                >
                  {Math.round(p.damage)}
                </text>
              </g>
            );
          })}

          {cardDrag.drag && dragTarget && (
            <g className="game-placement-preview" pointerEvents="none" data-valid={dragTarget.valid}>
              <rect x={(dragTarget.cell.x - 0.5) * CELL_SIZE} y={(dragTarget.cell.y - 0.5) * CELL_SIZE}
                width={CELL_SIZE} height={CELL_SIZE} rx={3}
                fill={dragTarget.valid ? 'rgba(5,150,105,0.15)' : 'rgba(220,38,38,0.15)'}
                stroke={dragTarget.valid ? '#059669' : '#dc2626'} strokeWidth={2} />
            </g>
          )}
          {sunPickups.map(sun => {
            const pos = getSunDisplayPos(sun);
            const { left, top } = worldToPx(pos);
            const size = CELL_SIZE * 0.95;
            const collectProgress = sun.collecting && sun.collectedAt != null
              ? Math.max(0, Math.min(1, (gameTime - sun.collectedAt) / SUN_COLLECT_ANIMATION_SEC))
              : 0;
            const opacity = sun.collecting ? Math.max(0, 1 - collectProgress) : 1;
            const scale = sun.collecting ? 1 + collectProgress * 0.18 : 1;
            return (
              <g
                key={sun.id}
                transform={`translate(${left} ${top}) scale(${scale}) translate(${-size / 2} ${-size / 2})`}
                opacity={opacity}
                onClick={(event) => {
                  event.stopPropagation();
                  if (!interactionBlocked) collectSun(sun.id);
                }}
                style={{ cursor: sun.collecting ? 'default' : 'pointer', pointerEvents: sun.collecting ? 'none' : 'auto' }}
              >
                <title>{`阳光 +${sun.value}`}</title>
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={size * 0.58}
                  fill="transparent"
                  pointerEvents="all"
                />
                <SunIcon size={size} />
              </g>
            );
          })}
 
          {damagePopups.map(p => {
            const { left, top } = worldToPx(p.pos);
            const width = 30;
            const height = 20;
            return (
              <g key={p.id} pointerEvents="none">
                <rect
                  x={left - width / 2}
                  y={top - height * 0.6}
                  width={width}
                  height={height}
                  rx={6}
                  ry={6}
                  fill="rgba(255,255,255,0.92)"
                  stroke={p.color}
                  strokeWidth={1}
                />
                <text
                  x={left}
                  y={top - height * 0.1}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={12}
                  fontWeight={800}
                  fill={p.color}
                >
                  {p.damage}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      </div>

      {wonLevel && (
        <div style={{ padding:'12px 18px', color:'#059669', flexShrink:0, fontWeight:700 }}>全部波次完成！🎉</div>
      )}
      </div>
      {cardDrag.drag && (
        <div className="game-card-drag" aria-hidden="true"
          data-valid={dragTarget?.valid ?? false} style={{ left: cardDrag.drag.x, top: cardDrag.drag.y }}>
          {cardDrag.drag.item.kind === 'plant'
            ? <PlantIcon type={cardDrag.drag.item.id} size={32} color="#374151" />
            : <ElementIcon element={cardDrag.drag.item.id} size={32} color={ELEMENT_PLANT_CONFIG[cardDrag.drag.item.id].color} />}
        </div>
      )}
    </div>
  );
}
