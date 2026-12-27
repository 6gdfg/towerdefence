import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import TDGame from './td/TDGame';
import LoadingScreen from './td/LoadingScreen';
import AboutModal from './td/AboutModal';
import AuthBar from './td/AuthBar';
import AuthPage from './td/AuthPage';
import RankingPage from './td/RankingPage';
import BookPage from './td/BookPage';
import ChestRewardModal from './td/ChestRewardModal';
import BalanceLabPage, { type BalanceLabConfig } from './td/BalanceLabPage';
import ChapterSelectPage from './td/ChapterSelectPage';
import CardSelectPage from './td/CardSelectPage';
import type { ChallengeId } from './td/ChallengeSelectPage';
import FunModePage from './td/FunModePage';
import HubPage from './td/HubPage';
import LevelSelectPage from './td/LevelSelectPage';
import ResultModal from './td/ResultModal';
import LevelStartTransition, { type LevelIntroPhase } from './td/LevelStartTransition';
import type { IntroMetadata } from './td/LevelIntro';
import { getIntroMonsters } from './td/introLayout';
import { INTRO_TIPS } from './td/introTips';
import { startCampaignModeRun, finishCampaignTaskRun } from './td/cloudApi';
import { getTaskWeekKey, type BattleDamageReport } from '../shared/taskDamage';
import ChallengeConfigModal from './td/ChallengeConfigModal';
import UpdateAnnouncementModal from './td/UpdateAnnouncementModal';
import SubmissionRewardModal from './td/SubmissionRewardModal';
import EndlessChampionModal from './td/EndlessChampionModal';
import EndlessSaveModal from './td/EndlessSaveModal';
import { restoreEndlessGame } from './td/endlessSession';
import { createEndlessSnapshot, type EndlessCloudSave } from '../shared/endlessSave';
import { useTDStore } from './td/store';
import { applyLocalLevelDrafts, getLevelSpecForDifficulty, hasLevelDifficultyDraft, INTRODUCTION_LEVEL, LEVELS, MONSTER_BASE_STATS } from './td/levels';
import { MAPS, getPlantGrid, SPIRAL_MAP_ID } from './td/maps';
import { fetchCloudProgress, getToken, clearAuth, markTutorialSeen, shouldShowTutorial } from './td/authProgress';
import { clearCloudProgressCache, getUnlocked, setUnlocked as setUnlockedPersist, setStarCleared, hydrateCloudProgressCache, getUnlockedItems } from './td/progress';
import { BASE_PLANTS_CONFIG, ELEMENT_PLANT_CONFIG } from './td/plants';
import { AtModeConfig, ElementType, PlantType, ShapeType, TowerLevelMap, type AtRestrictions, type CardLoadout } from './td/types';
import { DEFAULT_WHACK_A_MOLE_PLANTS, getAtBaseModeType, getRestrictions, getConveyorItemLevel, getRestrictedCardLevels, getRestrictedCardPool } from './td/atMode';
import { abandonEndlessModeRun, acknowledgeReleaseAnnouncement, claimEndlessModeReward, craftLegendaryChest, deleteCloudAccount, getNextUnreadNotification, hasReadReleaseAnnouncement, markNotificationRead, openAllReadyChests, openChestReward, skipChestUnlock, startChestUnlock, startEndlessModeRun, upgradeCloudTower, getEndlessCloudSave, resumeEndlessModeRun, saveEndlessModeRun } from './td/cloudApi';
import { ELEMENT_TYPES, PLANT_TYPES } from './td/appConfig';
import { buildInitialEndlessWaves, buildInitialFunWaves, createEndlessModeWave, createFunModeWave, ENDLESS_MODE_FIRST_WAVE_DELAY, ENDLESS_MODE_LIVES, ENDLESS_MODE_MAX_ELEMENTS, ENDLESS_MODE_MAX_PLANTS, ENDLESS_MODE_SPECIAL_ENEMY_CHANCE, ENDLESS_MODE_START_GOLD, FUN_MODE_LABELS, type FunModeType } from './td/funModes';
import type { ChestReward, HubData, WinReward } from './td/appTypes';
import { buildElementBookData, buildPlantBookData } from './td/bookData';
import { getErrorMessage } from './td/errors';
import { resolveChestTypeName } from './td/labels';
import { DEFAULT_UNLOCKED_ITEMS } from '../shared/unlocks';
import { CURRENT_RELEASE } from '../shared/releaseNotes';
import { ENDLESS_CHAMPION_COINS, ENDLESS_CHAMPION_EXPERIENCE } from '../shared/ranking';
import { getChapterForLevelIndex, getChapterLevelLabel } from './td/chapters';
import { getLevelDifficultyRatings, type DifficultyCode } from './td/levelRatings';
import { formatLevelRating } from '../shared/balanceLabDraft';
import { getPlayableDifficulty } from './td/levelUnlockLogic';
import TasksPage from './tasks/TasksPage';
import GardenPage from './garden/GardenPage';
import ShopPage from './shop/ShopPage';
import AdminPage from './td/AdminPage';
import PlaytestLevelModal, { type PlaytestLevels } from './td/PlaytestLevelModal';
type Stage = 'auth' | 'tutorial' | 'hub' | 'chapters' | 'select' | 'cardSelect' | 'playing' | 'won' | 'lost' | 'book' | 'ranking' | 'fun' | 'lab';
type NonBookStage = Exclude<Stage, 'book' | 'ranking'>;
type PageTransitionState = 'idle' | 'leaving' | 'entering';
const DIFFICULTY_BY_STAR = { 1: 'EZ', 2: 'HD', 3: 'IN' } as const;
const STAR_BY_DIFFICULTY: Record<DifficultyCode, 1 | 2 | 3> = { EZ: 1, HD: 2, IN: 3, AT: 3 };

type PendingCardSelect = {
  title: string;
  plantOptions: PlantType[];
  elementOptions: ElementType[];
  maxPlants: number;
  maxElements: number;
  towerLevels: TowerLevelMap;
  returnStage: Stage;
  allowEmptyPlants?: boolean;
  onConfirm: (plants: PlantType[], elements: ElementType[]) => void | Promise<void>;
};

type PendingLevelStart = {
  id: number;
  levelIndex: number;
  difficulty: DifficultyCode;
  challenges: ChallengeId[];
  cards?: CardLoadout;
  metadata: IntroMetadata;
  monsters: ShapeType[];
};

type AtUnlockNotice = {
  levelName: string;
};

type ActiveChallengeRun = {
  selected: ChallengeId[];
  startLives: number;
};

type PendingCampaignClear = {
  runId: string;
  levelIndex: number;
  currentDifficulty: DifficultyCode;
  currentStar: 1 | 2 | 3;
  endLives: number;
  endSun: number;
  wavesCleared: number;
  token: string | null;
  damageReport: BattleDamageReport;
};

type SubmissionApprovalNotice = {
  type: 'level_submission_approved';
  id: string;
  levelName: string;
  difficulty: string;
} | {
  type: 'endless_weekly_champion';
  id: string;
  weekStart: string;
  bestWaves: number;
  coins: number;
  experience: number;
} | {
  type: 'reward_summary';
  id: string;
  count: number;
  coins: number;
  experience: number;
};

function getWhackAMolePlants(config: AtModeConfig): PlantType[] {
  const configured = config.whackAMole?.plants ?? DEFAULT_WHACK_A_MOLE_PLANTS;
  const plants = Array.from(new Set(configured.filter(plant => Object.prototype.hasOwnProperty.call(BASE_PLANTS_CONFIG, plant))));
  return plants.length > 0 ? plants : [...DEFAULT_WHACK_A_MOLE_PLANTS];
}

function hasChallenge(challenges: ChallengeId[], id: ChallengeId) {
  return challenges.includes(id);
}

function getBattleDamageReport(): BattleDamageReport {
  const state = useTDStore.getState();
  const week = getTaskWeekKey();
  return { plantDamage: state.damageWeekKey === week ? { ...state.plantDamage } : {}, damageWeekKey: week, gameTime: state.gameTime };
}

function getRestrictionCardOptions(config: AtModeConfig | null | undefined, owned: CardLoadout, towerLevels: TowerLevelMap, elementless = false, restrictions?: AtRestrictions, rating?: number) {
  const rules = getRestrictions({ restrictions, atModeConfig: config });
  if (rules?.maxPlantCards == null && rules?.maxElementCards == null) return null;
  const { plants: plantOptions, elements: elementOptions } = getRestrictedCardPool(rules, owned, elementless, config);
  let levels = towerLevels;
  if (getAtBaseModeType(config) === 'conveyor' && rating != null) {
    levels = { ...towerLevels };
    for (const plant of plantOptions) levels[plant] = getConveyorItemLevel(rating, owned.plants.includes(plant), levels[plant]);
    for (const element of elementOptions) {
      const key = `element:${element}` as const;
      levels[key] = getConveyorItemLevel(rating, owned.elements.includes(element), levels[key]);
    }
  } else if (getAtBaseModeType(config) === 'whackAMole') {
    levels = { ...towerLevels };
    for (const plant of plantOptions) if (!owned.plants.includes(plant)) levels[plant] = 1;
  }
  return {
    plantOptions, elementOptions,
    maxPlants: rules.maxPlantCards ?? plantOptions.length,
    maxElements: rules.maxElementCards ?? elementOptions.length,
    towerLevels: getRestrictedCardLevels(levels, rules, owned),
    allowEmptyPlants: true,
  };
}

function playtestHub(levels: PlaytestLevels): HubData {
  const items = [...PLANT_TYPES, ...ELEMENT_TYPES.map(element => `element:${element}`)];
  return { coins: 0, diamonds: 0, experience: 0, shards: {}, plantShards: {}, elementShards: {}, chests: [],
    unlockedItems: items, towerLevels: Object.fromEntries(items.map(item => [item, item.startsWith('element:') ? levels.elements : levels.plants])) };
}

function App({ playtestLevels, onExitTest }: { playtestLevels?: PlaytestLevels; onExitTest?: () => void } = {}) {
  const [isLoading, setIsLoading] = useState(!playtestLevels);
  const [, setLocalDraftRevision] = useState(0);
  useEffect(() => {
    if (!import.meta.hot) return;
    const updateDrafts = (data: { drafts: Parameters<typeof applyLocalLevelDrafts>[0] }) => {
      applyLocalLevelDrafts(data.drafts);
      setLocalDraftRevision(value => value + 1);
    };
    import.meta.hot.on('td:balance-drafts-updated', updateDrafts);
    return () => import.meta.hot?.off('td:balance-drafts-updated', updateDrafts);
  }, []);
  const [pageTransition, setPageTransition] = useState<PageTransitionState>('idle');
  const [animationFinished, setAnimationFinished] = useState(Boolean(playtestLevels));
  const [dataFinished, setDataFinished] = useState(Boolean(playtestLevels));
  const loadLevel = useTDStore(s => s.loadLevel);
  const wavesCleared = useTDStore(s => s.wavesCleared ?? 0);
  const [stage, setStage] = useState<Stage>(() => {
    if (playtestLevels) return 'chapters';
    if (typeof window !== 'undefined') {
      if (window.location.pathname === '/book') {
        return getToken() ? 'book' : 'auth';
      }
      if (window.location.pathname === '/ranking') {
        return getToken() ? 'ranking' : 'auth';
      }
    }
    return getToken() ? (shouldShowTutorial() ? 'tutorial' : 'hub') : 'auth';
  });
  const lastNonBookStageRef = useRef<NonBookStage>(
    (() => {
      const initial = typeof window !== 'undefined' && (window.location.pathname === '/book' || window.location.pathname === '/ranking')
        ? (getToken() ? (shouldShowTutorial() ? 'tutorial' : 'hub') : 'auth')
        : stage;
      return (initial === 'book' || initial === 'ranking') ? (getToken() ? (shouldShowTutorial() ? 'tutorial' : 'hub') : 'auth') : initial;
    })()
  );
  const transitionTimersRef = useRef<number[]>([]);
  const clearTransitionTimers = useCallback(() => {
    transitionTimersRef.current.forEach(timer => window.clearTimeout(timer));
    transitionTimersRef.current = [];
  }, []);
  const navigateWithTransition = useCallback((targetStage: Stage) => {
    clearTransitionTimers();
    setPageTransition('leaving');
    const leaveTimer = window.setTimeout(() => {
      setStage(targetStage);
      setPageTransition('entering');
      const enterTimer = window.setTimeout(() => {
        setPageTransition('idle');
        transitionTimersRef.current = [];
      }, 260);
      transitionTimersRef.current = [enterTimer];
    }, 160);
    transitionTimersRef.current = [leaveTimer];
  }, [clearTransitionTimers]);

  useEffect(() => () => clearTransitionTimers(), [clearTransitionTimers]);

  const goToBook = useCallback(() => {
    if (!playtestLevels && typeof window !== 'undefined' && window.location.pathname !== '/book') {
      window.history.pushState({}, '', '/book');
    }
    navigateWithTransition('book');
  }, [navigateWithTransition, playtestLevels]);

  const goToRanking = useCallback(() => {
    if (typeof window !== 'undefined' && window.location.pathname !== '/ranking') {
      window.history.pushState({}, '', '/ranking');
    }
    navigateWithTransition('ranking');
  }, [navigateWithTransition]);

  const exitBook = useCallback(() => {
    if (!playtestLevels && typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    const fallback = lastNonBookStageRef.current ?? (getToken() ? (shouldShowTutorial() ? 'tutorial' : 'hub') : 'auth');
    navigateWithTransition(fallback);
  }, [navigateWithTransition, playtestLevels]);

  useEffect(() => {
    if (stage !== 'book' && stage !== 'ranking') {
      lastNonBookStageRef.current = stage;
    }
  }, [stage]);

  useEffect(() => {
    const handlePopState = () => {
      if (typeof window === 'undefined') return;
      if (levelStartBusyRef.current) {
        levelStartBusyRef.current = false;
        setPendingLevelStart(null);
        useTDStore.setState({ running: false });
        clearTransitionTimers();
        setPageTransition('idle');
        setStage('select');
        return;
      }
      if (window.location.pathname === '/book') {
        setStage('book');
      } else if (window.location.pathname === '/ranking') {
        setStage('ranking');
      } else {
        const fallback = lastNonBookStageRef.current ?? (getToken() ? (shouldShowTutorial() ? 'tutorial' : 'hub') : 'auth');
        setStage(fallback);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);
  const [levelIndex, setLevelIndex] = useState<number | null>(null);
  const [unlocked, setUnlockedState] = useState<number>(() => getUnlocked());
  const [showAbout, setShowAbout] = useState(false);
  const [activeFunMode, setActiveFunMode] = useState<FunModeType | null>(null);
  const [endlessRunId, setEndlessRunId] = useState<string | null>(null);
  const endlessRevisionRef = useRef(0);
  const endlessEntryBusyRef = useRef(false);
  const stageRef = useRef(stage);
  stageRef.current = stage;
  const [pendingEndlessSave, setPendingEndlessSave] = useState<{ save: EndlessCloudSave; onNew: () => void } | null>(null);
  const [endlessEntryBusy, setEndlessEntryBusy] = useState(false);
  const [endlessSaveError, setEndlessSaveError] = useState<string | null>(null);
  const [endlessRewardPending, setEndlessRewardPending] = useState(false);
  const [endlessRewardBusy, setEndlessRewardBusy] = useState(false);
  const endlessRewardBusyRef = useRef(false);
  const pendingCampaignClearRef = useRef<PendingCampaignClear | null>(null);
  const campaignRewardBusyRef = useRef(false);
  const [campaignRewardPending, setCampaignRewardPending] = useState(false);
  const [campaignRewardBusy, setCampaignRewardBusy] = useState(false);
  const [activeLabConfig, setActiveLabConfig] = useState<BalanceLabConfig | null>(null);
  const [pendingCardSelect, setPendingCardSelect] = useState<PendingCardSelect | null>(null);
  const [pendingLevelStart, setPendingLevelStart] = useState<PendingLevelStart | null>(null);
  const [levelIntroPhase, setLevelIntroPhase] = useState<LevelIntroPhase>('covering');
  const levelStartBusyRef = useRef(false);
  const campaignRunRef = useRef<{ runId: string; token: string | null } | null>(null);
  const [levelStartReady, setLevelStartReady] = useState(false);
  const levelStartIdRef = useRef(0);
  const [challengeConfigLevelIndex, setChallengeConfigLevelIndex] = useState<number | null>(null);
  const [activeChallengeRun, setActiveChallengeRun] = useState<ActiveChallengeRun | null>(null);
  const [atUnlockNotice, setAtUnlockNotice] = useState<AtUnlockNotice | null>(null);
  const [selectedChapterId, setSelectedChapterId] = useState(1);

  const [starSel, setStarSel] = useState<Record<number, DifficultyCode>>({});
  const [challengeSel, setChallengeSel] = useState<Record<number, ChallengeId[]>>({});
  const [currentStar, setCurrentStar] = useState<1|2|3>(1);
  const [currentDifficulty, setCurrentDifficulty] = useState<DifficultyCode>('EZ');

  useEffect(() => {
    if (stage !== 'select') {
      setChallengeConfigLevelIndex(null);
    }
  }, [stage]);

  const [hub, setHub] = useState<HubData | null>(() => playtestLevels ? playtestHub(playtestLevels) : null);
  const [localPlaytest, setLocalPlaytest] = useState(Boolean(playtestLevels));
  const localPlaytestRef = useRef(Boolean(playtestLevels));
  const [hubLoadError, setHubLoadError] = useState<string | null>(null);
  const [showUpdateAnnouncement, setShowUpdateAnnouncement] = useState(false);
  const [confirmingUpdateAnnouncement, setConfirmingUpdateAnnouncement] = useState(false);
  const [updateAnnouncementError, setUpdateAnnouncementError] = useState<string | null>(null);
  const [submissionApprovalNotice, setSubmissionApprovalNotice] = useState<SubmissionApprovalNotice | null>(null);
  const [confirmingSubmissionApproval, setConfirmingSubmissionApproval] = useState(false);
  const [submissionApprovalError, setSubmissionApprovalError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<number>(Date.now());
  const [winReward, setWinReward] = useState<WinReward | null>(null);
  const unlockedItemsSet = useMemo(() => {
    const items = hub?.unlockedItems ?? getUnlockedItems();
    return new Set(items);
  }, [hub]);
  const plantBookData = useMemo(
    () => buildPlantBookData(unlockedItemsSet, hub?.towerLevels),
    [hub?.towerLevels, unlockedItemsSet],
  );

  const elementBookData = useMemo(
    () => buildElementBookData(unlockedItemsSet, hub?.towerLevels),
    [hub?.towerLevels, unlockedItemsSet],
  );

  const monsterEntries = useMemo(() => Object.entries(MONSTER_BASE_STATS) as [keyof typeof MONSTER_BASE_STATS, typeof MONSTER_BASE_STATS[keyof typeof MONSTER_BASE_STATS]][], []);
  const funMap = useMemo(() => MAPS.find(m => m.id === SPIRAL_MAP_ID), []);
  const introductionLoadedRef = useRef(false);
  useEffect(() => { const t = setInterval(()=>setNowTick(Date.now()), 1000); return ()=>clearInterval(t); }, []);
  const loadHub = useCallback(async () => {
    const token = getToken();
    try {
      if (localPlaytestRef.current) return;
      if (!token) {
        return;
      }
      const d = await fetchCloudProgress();
      if (localPlaytestRef.current || getToken() !== token) return;
      hydrateCloudProgressCache(d);
      const unlockedItems = Array.isArray(d.unlockedItems) && d.unlockedItems.length > 0 ? d.unlockedItems : [...DEFAULT_UNLOCKED_ITEMS];
      setHub({
        coins: d.coins ?? 0,
        diamonds: d.diamonds ?? 0,
        experience: d.experience ?? 0,
        shards: d.shards ?? {},
        plantShards: d.plantShards ?? {},
        elementShards: d.elementShards ?? {},
        towerLevels: d.towerLevels ?? {},
        chests: d.chests ?? [],
        unlockedItems,
      });
      setHubLoadError(null);
      // 同步云端的 unlocked 状态
      if (typeof d.unlocked === 'number' && d.unlocked >= 1) {
        setUnlockedState(d.unlocked);
      } else {
        // 新用户确保至少解锁第一关
        setUnlockedState(1);
      }
    } catch (e) {
      if (localPlaytestRef.current || getToken() !== token) return;
      console.error('Failed to load hub data', e);
      setHubLoadError(getErrorMessage(e, '云端存档加载失败，请检查网络后重试。'));
    } finally {
      if (getToken() === token) setDataFinished(true);
    }
  }, []);

  // 初始化缓存
  useEffect(() => {
    if (animationFinished && dataFinished) {
      setIsLoading(false);
    }
  }, [animationFinished, dataFinished]);

  useEffect(() => {
    const init = async () => {
      await loadHub();
    };
    init();
  }, [loadHub]);

  useEffect(() => {
    if (stage === 'book' && !hub) {
      loadHub();
    }
  }, [stage, hub]);

  useEffect(() => {
    if (localPlaytestRef.current || !dataFinished || !getToken()) {
      setShowUpdateAnnouncement(false);
      return;
    }

    let cancelled = false;
    void hasReadReleaseAnnouncement(CURRENT_RELEASE.version).then(seen => {
      if (!cancelled && !localPlaytestRef.current && seen === false) {
        setUpdateAnnouncementError(null);
        setShowUpdateAnnouncement(true);
      }
    });
    return () => { cancelled = true; };
  }, [dataFinished]);

  const loadSubmissionApprovalNotice = useCallback(async () => {
    try {
      if (localPlaytestRef.current) return;
      const token = getToken();
      const notification = await getNextUnreadNotification();
      if (localPlaytestRef.current || getToken() !== token) return;
      if (!notification) {
        setSubmissionApprovalNotice(null);
        return;
      }
      setSubmissionApprovalError(null);
      if (notification.type === 'level_submission_approved') {
        const levelName = typeof notification.payload.levelName === 'string' ? notification.payload.levelName : '未命名关卡';
        const difficulty = typeof notification.payload.difficulty === 'string' ? notification.payload.difficulty : '';
        setSubmissionApprovalNotice({ type: notification.type, id: notification.id, levelName, difficulty });
      } else if (notification.type === 'endless_weekly_champion') {
        setSubmissionApprovalNotice({
          type: notification.type, id: notification.id, weekStart: String(notification.payload.weekStart ?? ''),
          bestWaves: Number(notification.payload.bestWaves ?? 0),
          coins: Number(notification.payload.coins ?? ENDLESS_CHAMPION_COINS),
          experience: Number(notification.payload.experience ?? ENDLESS_CHAMPION_EXPERIENCE),
        });
      } else if (notification.type === 'reward_summary') {
        setSubmissionApprovalNotice({ type: 'reward_summary', id: notification.id, count: Number(notification.payload.count ?? 0),
          coins: Number(notification.payload.coins ?? 0), experience: Number(notification.payload.experience ?? 0) });
      } else {
        setSubmissionApprovalNotice(null);
      }
    } catch (error) {
      console.error('Failed to load submission approval notification', error);
    }
  }, []);

  useEffect(() => {
    if (!dataFinished || !getToken()) {
      setSubmissionApprovalNotice(null);
      return;
    }
    void loadSubmissionApprovalNotice();
  }, [dataFinished, loadSubmissionApprovalNotice]);

  const confirmUpdateAnnouncement = useCallback(async () => {
    setConfirmingUpdateAnnouncement(true);
    setUpdateAnnouncementError(null);
    try {
      const saved = await acknowledgeReleaseAnnouncement(CURRENT_RELEASE.version);
      if (!saved) throw new Error('更新公告状态保存失败，请检查网络后重试。');
      setShowUpdateAnnouncement(false);
    } catch (error) {
      setUpdateAnnouncementError(getErrorMessage(error, '更新公告状态保存失败，请重试。'));
    } finally {
      setConfirmingUpdateAnnouncement(false);
    }
  }, []);

  const confirmSubmissionApproval = useCallback(async () => {
    if (!submissionApprovalNotice) return;
    setConfirmingSubmissionApproval(true);
    setSubmissionApprovalError(null);
    try {
      const marked = await markNotificationRead(submissionApprovalNotice.id);
      if (!marked) throw new Error('奖励通知确认失败，请稍后重试。');
      setSubmissionApprovalNotice(null);
      await loadSubmissionApprovalNotice();
    } catch (error) {
      setSubmissionApprovalError(getErrorMessage(error, '奖励通知确认失败，请稍后重试。'));
    } finally {
      setConfirmingSubmissionApproval(false);
    }
  }, [loadSubmissionApprovalNotice, submissionApprovalNotice]);

  const [chestReward, setChestReward] = useState<ChestReward | null>(null);
  const [openingChestId, setOpeningChestId] = useState<string | null>(null);

  async function startUnlock(chestId: string) {
    await startChestUnlock(chestId);
    await loadHub();
  }
  async function openChest(chestId: string) {
    if (openingChestId) return;
    setOpeningChestId(chestId);
    try {
      const data = await openChestReward(chestId);
      if (data) {
        setChestReward({
          shards: data.shards || {},
          plantShards: data.plantShards || {},
          elementShards: data.elementShards || {},
          coins: data.coins || 0,
          plantSeeds: data.plantSeeds || 0,
          chestSeeds: data.chestSeeds || 0,
          chestType: data.chestType || 'common',
          chestTypes: data.chestTypes,
          openedCount: data.openedCount,
          newUnlocks: data.newUnlocks || [],
        });
      }
    } catch (err) {
      console.error('openChest failed', err);
    } finally {
      await loadHub();
      setOpeningChestId(null);
    }
  }
  async function openAllChests() {
    if (openingChestId) return;
    setOpeningChestId('all');
    try {
      const data = await openAllReadyChests();
      if (data) {
        setChestReward({
          shards: data.shards || {},
          plantShards: data.plantShards || {},
          elementShards: data.elementShards || {},
          coins: data.coins || 0,
          plantSeeds: data.plantSeeds || 0,
          chestSeeds: data.chestSeeds || 0,
          chestType: data.chestType || 'multiple',
          chestTypes: data.chestTypes,
          openedCount: data.openedCount,
          newUnlocks: data.newUnlocks || [],
        });
      }
    } catch (err) {
      console.error('openAllChests failed', err);
    } finally {
      await loadHub();
      setOpeningChestId(null);
    }
  }
  async function skipChest(chestId: string, currency: 'diamonds' | 'coins' = 'diamonds') {
    try {
      await skipChestUnlock(chestId, currency);
      await loadHub();
    } catch (err) {
      alert('跳过失败：' + getErrorMessage(err, currency === 'coins' ? '金币不足或网络错误' : '钻石不足或网络错误'));
    }
  }
  async function craftLegendary() {
    try {
      await craftLegendaryChest();
      await loadHub();
    } catch (err) {
      alert('合成失败：' + getErrorMessage(err, '宝箱数量不足或网络错误'));
    }
  }
  async function upgradeTower(towerType: string) {
    await upgradeCloudTower(towerType);
    await loadHub();
  }

  const deleteAccount = useCallback(async () => {
    if (!window.confirm('注销后，关卡、植物、资产、宝箱、花园和任务数据都会永久删除。确定继续吗？')) return;
    if (!window.confirm('最后确认：此操作无法撤销，确定永久注销账号吗？')) return;

    try {
      const deleted = await deleteCloudAccount();
      if (!deleted) throw new Error('账号注销失败，请稍后重试。');
      clearAuth();
      clearCloudProgressCache();
      setHub(null);
      setHubLoadError(null);
      setSubmissionApprovalNotice(null);
      setSubmissionApprovalError(null);
      navigateWithTransition('auth');
      alert('账号已注销，全部数据已删除。');
    } catch (error) {
      alert(getErrorMessage(error, '账号注销失败，请稍后重试。'));
    }
  }, [navigateWithTransition]);

  const startIntroductionLevel = useCallback(() => {
    const M = MAPS.find(m => m.id === INTRODUCTION_LEVEL.mapId);
    if (!M) {
      console.warn('Introduction map not found', INTRODUCTION_LEVEL.mapId);
      return;
    }
    const plantGrid = getPlantGrid(M);
    const allowedPlants = DEFAULT_UNLOCKED_ITEMS
      .filter(item => Object.prototype.hasOwnProperty.call(BASE_PLANTS_CONFIG, item))
      .map(item => item as PlantType);

    setActiveFunMode(null);
    setWinReward(null);
    setActiveChallengeRun(null);
    setCurrentStar(1);
    setCurrentDifficulty('EZ');
    setLevelIndex(null);
    loadLevel(
      { startGold: INTRODUCTION_LEVEL.startGold, lives: INTRODUCTION_LEVEL.lives, waves: INTRODUCTION_LEVEL.waves },
      { path: M.path, size: M.size, roadWidthCells: M.roadWidthCells, plantGrid },
      {
        autoStartFirstWave: INTRODUCTION_LEVEL.autoStartFirstWave,
        firstWaveDelaySec: INTRODUCTION_LEVEL.firstWaveDelaySec,
        allowedPlants,
        allowedElements: [],
        mode: 'campaign',
      },
    );
  }, [loadLevel]);

  useEffect(() => {
    if (stage !== 'tutorial') {
      introductionLoadedRef.current = false;
      return;
    }
    if (introductionLoadedRef.current) return;
    startIntroductionLevel();
    introductionLoadedRef.current = true;
  }, [stage, startIntroductionLevel]);



  const beginLevelWithChallenges = (idx: number, difficulty: DifficultyCode, challenges: ChallengeId[], cards?: CardLoadout) => {
    pendingCampaignClearRef.current = null;
    setCampaignRewardPending(false);
    setActiveFunMode(null);
    setActiveLabConfig(null);
    setPendingCardSelect(null);
    setWinReward(null);
    setActiveChallengeRun(null);
    const L = LEVELS[idx];
    if (!L) return;
    if (!hasLevelDifficultyDraft(L, difficulty)) return;
    const chosenStar = STAR_BY_DIFFICULTY[difficulty];
    const selectedLevel = getLevelSpecForDifficulty(L, difficulty);
    const M = MAPS.find(m => m.id === selectedLevel.mapId);
    if (!M) { console.warn('Map not found for level', selectedLevel.mapId); return; }
    const plantGrid = getPlantGrid(M); // 获取可种植格子点
    const unlockedItems = localPlaytest ? (hub?.unlockedItems ?? []) : getUnlockedItems();
    const allowedPlantsRaw = unlockedItems.filter((item): item is PlantType => Object.prototype.hasOwnProperty.call(BASE_PLANTS_CONFIG, item));
    let allowedPlants = Array.from(new Set(allowedPlantsRaw.length > 0 ? allowedPlantsRaw : [...DEFAULT_UNLOCKED_ITEMS])) as PlantType[];
    let allowedElements = Array.from(new Set(unlockedItems
      .filter(item => item.startsWith('element:'))
      .map(item => item.split(':')[1])
      .filter((el): el is ElementType => Object.prototype.hasOwnProperty.call(ELEMENT_PLANT_CONFIG, el)))) as ElementType[];
    let startGold = selectedLevel.startGold;
    let autoStartFirstWave = selectedLevel.autoStartFirstWave;
    let firstWaveDelaySec = selectedLevel.firstWaveDelaySec;
    const waves = selectedLevel.waves;
    let killRewardOverride: number | null = null;
    const towerLevels: TowerLevelMap = hub?.towerLevels ? { ...hub.towerLevels } : {};
    const atModeConfig: AtModeConfig | null = difficulty === 'AT' ? (selectedLevel.atModeConfig ?? { type: 'normal' }) : null;
    const restrictions = getRestrictions(selectedLevel);
    const atBaseModeType = getAtBaseModeType(atModeConfig);
    const elementlessChallenge = hasChallenge(challenges, 'elementless');
    const twilightForestChallenge = hasChallenge(challenges, 'twilightForest');
    const challengeStartLives = hasChallenge(challenges, 'halfHealth')
      ? Math.max(1, Math.ceil(selectedLevel.lives / 2))
      : selectedLevel.lives;

    const finalizeLevelStart = () => {
      loadLevel(
        { startGold, lives: challengeStartLives, waves },
        { path: M.path, size: M.size, roadWidthCells: M.roadWidthCells, plantGrid },
        {
          autoStartFirstWave,
          firstWaveDelaySec,
          towerLevels,
          allowedPlants,
          allowedElements,
          selectedCards: cards,
          disableElements: elementlessChallenge,
          mode: difficulty === 'AT' ? 'at' : 'campaign',
          atModeConfig,
          restrictions,
          specialEnemyConfig: selectedLevel.specialEnemyConfig,
          maxLives: selectedLevel.lives,
          killRewardOverride,
          disableSkySun: twilightForestChallenge,
        }
      );

      setCurrentStar(chosenStar);
      setCurrentDifficulty(difficulty);
      setLevelIndex(idx);
      setActiveChallengeRun({ selected: challenges, startLives: challengeStartLives });
      clearTransitionTimers();
      setPageTransition('idle');
      setStage('playing');
    };

    if (atModeConfig && atBaseModeType === 'conveyor') {
      const pool = atModeConfig.conveyor?.pool ?? [];
      const poolPlants = pool.filter((item): item is { kind: 'plant'; id: PlantType } => item.kind === 'plant').map(item => item.id);
      const poolElements = pool.filter((item): item is { kind: 'element'; id: ElementType } => item.kind === 'element').map(item => item.id);
      if (pool.length > 0) {
        allowedPlants = Array.from(new Set(poolPlants));
        allowedElements = Array.from(new Set(poolElements));
      }
      const unlockedSet = new Set(unlockedItems);
      const rating = getLevelDifficultyRatings(L.id, idx + 1)[difficulty];
      allowedPlants.forEach(plant => {
        if (BASE_PLANTS_CONFIG[plant]?.upgradeable === false) return;
        towerLevels[plant] = getConveyorItemLevel(rating, unlockedSet.has(plant), towerLevels[plant]);
      });
      allowedElements.forEach(element => {
        const key = `element:${element}` as const;
        towerLevels[key] = getConveyorItemLevel(rating, unlockedSet.has(key), towerLevels[key]);
      });
    } else if (atModeConfig && atBaseModeType === 'lastStand') {
      const bannedPlants = new Set<PlantType>([...(atModeConfig.lastStand?.bannedPlants ?? []), 'sunflower']);
      allowedPlants = allowedPlants.filter(plant => !bannedPlants.has(plant));
      startGold = atModeConfig.lastStand?.startGold ?? startGold;
      autoStartFirstWave = false;
      firstWaveDelaySec = selectedLevel.firstWaveDelaySec;
      killRewardOverride = Math.max(0, Math.floor(atModeConfig.lastStand?.killReward ?? 0));
    } else if (atModeConfig && atBaseModeType === 'whackAMole') {
      const unlockedPlants = new Set(allowedPlantsRaw);
      allowedPlants = getWhackAMolePlants(atModeConfig);
      allowedPlants.forEach(plant => {
        if (BASE_PLANTS_CONFIG[plant]?.upgradeable === false) return;
        towerLevels[plant] = unlockedPlants.has(plant)
          ? Math.max(1, Math.floor(towerLevels[plant] || 1))
          : 1;
      });
    }

    finalizeLevelStart();
  };

  const startLevel = (idx: number, difficultyOverride?: DifficultyCode | 1 | 2 | 3) => {
    if (levelStartBusyRef.current) return;
    const L = LEVELS[idx];
    if (!L) return;
    const requestedDifficulty = typeof difficultyOverride === 'number'
      ? DIFFICULTY_BY_STAR[difficultyOverride]
      : difficultyOverride ?? starSel[idx] ?? 'EZ';
    const difficulty = getPlayableDifficulty(LEVELS, idx, requestedDifficulty, localPlaytest);
    if (!hasLevelDifficultyDraft(L, difficulty)) return;
    const selectedLevel = getLevelSpecForDifficulty(L, difficulty);
    if (!MAPS.some(map => map.id === selectedLevel.mapId)) return;
    const rating = getLevelDifficultyRatings(L.id, idx + 1)[difficulty];
    if (typeof rating !== 'number') return;
    const challenges = [...(challengeSel[idx] ?? [])];
    const playIntro = (cards?: CardLoadout) => {
      clearTransitionTimers();
      setPageTransition('idle');
      setChallengeConfigLevelIndex(null);
      levelStartBusyRef.current = true;
      setLevelStartReady(false);
      setLevelIntroPhase('covering');
      setPendingLevelStart({
        id: ++levelStartIdRef.current, levelIndex: idx, difficulty, challenges, cards,
        metadata: {
          title: selectedLevel.name, subtitle: getChapterLevelLabel(idx),
          contributor: selectedLevel.contributor?.trim() || 'admin', difficulty, rating,
          tip: INTRO_TIPS[Math.floor(Math.random() * INTRO_TIPS.length)],
        },
        monsters: getIntroMonsters(selectedLevel.waves),
      });
    };
    const items = new Set(localPlaytest ? hub?.unlockedItems ?? DEFAULT_UNLOCKED_ITEMS : getUnlockedItems());
    const cardOptions = getRestrictionCardOptions(
      difficulty === 'AT' ? selectedLevel.atModeConfig : null,
      { plants: PLANT_TYPES.filter(plant => items.has(plant)), elements: ELEMENT_TYPES.filter(element => items.has(`element:${element}`)) },
      hub?.towerLevels ?? {},
      hasChallenge(challenges, 'elementless'),
      getRestrictions(selectedLevel),
      rating,
    );
    if (cardOptions) {
      setPendingCardSelect({ ...cardOptions, title: `${selectedLevel.name} ${difficulty} · 选卡`, returnStage: stage,
        onConfirm: (plants, elements) => playIntro({ plants, elements }) });
      navigateWithTransition('cardSelect');
      return;
    }
    playIntro();
  };

  const confirmPendingLevelStart = async () => {
    if (!pendingLevelStart) return;
    const pending = pendingLevelStart;
    const token = getToken();
    try {
      campaignRunRef.current = null;
      if (!localPlaytest) {
        const started = await startCampaignModeRun(LEVELS[pending.levelIndex].id, pending.difficulty, pending.challenges, pending.cards);
        if (getToken() !== token || levelStartIdRef.current !== pending.id || !levelStartBusyRef.current) return;
        campaignRunRef.current = { runId: started.runId, token };
      }
      beginLevelWithChallenges(pending.levelIndex, pending.difficulty, pending.challenges, pending.cards);
      setLevelStartReady(true);
    } catch (error) {
      if (getToken() !== token || levelStartIdRef.current !== pending.id) return;
      completeLevelStart();
      alert(getErrorMessage(error, '开局校验失败，请重试。'));
    }
  };

  const completeLevelStart = () => {
    levelStartBusyRef.current = false;
    setPendingLevelStart(null);
  };

  const toggleLevelChallenge = (idx: number, challenge: ChallengeId) => {
    setChallengeSel(prev => {
      const current = prev[idx] ?? [];
      const next = current.includes(challenge)
        ? current.filter(item => item !== challenge)
        : [...current, challenge];
      return { ...prev, [idx]: next };
    });
  };

  const toNextLevel = () => {
    if (levelIndex==null) return;
    const next = levelIndex + 1;
    if (next < LEVELS.length) {
      setSelectedChapterId(getChapterForLevelIndex(next).id);
      startLevel(next);
    } else {
      // 全部通关，回到章节选择
      navigateWithTransition('chapters');
      setLevelIndex(null);
    }
  };

  const restartLevel = () => {
    if (levelIndex==null) return;
    startLevel(levelIndex, currentDifficulty);
  };

  const startFunMode = useCallback((mode: FunModeType) => {
    if (endlessRewardBusyRef.current) return;
    setActiveLabConfig(null);
    setActiveChallengeRun(null);
    const finalizeStart = () => {
      setActiveFunMode(mode);
      setWinReward(null);
      setCurrentStar(1);
      setCurrentDifficulty('EZ');
      setLevelIndex(null);
      navigateWithTransition('playing');
    };

    if (mode === 'endless') {
      const configureNewRun = (replaceSave?: EndlessCloudSave) => {
        const maps = MAPS.filter(map => map.id !== SPIRAL_MAP_ID);
        const endlessMap = maps[Math.floor(Math.random() * maps.length)];
        if (!endlessMap) {
          alert('没有可用于无尽模式的地图');
          return;
        }

        const unlockedItems = localPlaytest ? hub?.unlockedItems ?? [] : getUnlockedItems();
        const plantOptions = Array.from(new Set(
          unlockedItems.filter((item): item is PlantType => Object.prototype.hasOwnProperty.call(BASE_PLANTS_CONFIG, item)),
        ));
        const elementOptions = Array.from(new Set(
          unlockedItems
            .filter(item => item.startsWith('element:'))
            .map(item => item.slice('element:'.length))
            .filter((element): element is ElementType => Object.prototype.hasOwnProperty.call(ELEMENT_PLANT_CONFIG, element)),
        ));
        const towerLevels = hub?.towerLevels ? { ...hub.towerLevels } : {};

        setPendingCardSelect({
          title: '无尽模式 · 选择卡组',
          plantOptions,
          elementOptions,
          maxPlants: ENDLESS_MODE_MAX_PLANTS,
          maxElements: ENDLESS_MODE_MAX_ELEMENTS,
          towerLevels,
          returnStage: 'fun',
          onConfirm: async (plants, elements) => {
            const run = await startEndlessModeRun(replaceSave, localPlaytest);
            setEndlessRunId(run.runId);
            endlessRevisionRef.current = run.revision ?? 0;
            setEndlessRewardPending(false);
            setPendingCardSelect(null);
            loadLevel(
              { startGold: ENDLESS_MODE_START_GOLD, lives: ENDLESS_MODE_LIVES, waves: buildInitialEndlessWaves() },
              { path: endlessMap.path, size: endlessMap.size, roadWidthCells: endlessMap.roadWidthCells, plantGrid: getPlantGrid(endlessMap) },
              {
                autoStartFirstWave: true,
                firstWaveDelaySec: ENDLESS_MODE_FIRST_WAVE_DELAY,
                towerLevels,
                allowedPlants: plants,
                allowedElements: elements,
                mode: 'endless',
                specialEnemyConfig: { enabled: true, type: 'charityAmbassador', chance: ENDLESS_MODE_SPECIAL_ENEMY_CHANCE },
                endlessWaveFactory: createEndlessModeWave,
              },
            );
            finalizeStart();
          },
        });
        navigateWithTransition('cardSelect');
      };
      if (endlessEntryBusyRef.current) return;
      const token = getToken();
      const entryStage = stageRef.current;
      endlessEntryBusyRef.current = true;
      setEndlessEntryBusy(true);
      setEndlessSaveError(null);
      void getEndlessCloudSave(localPlaytest).then(save => {
        if (getToken() !== token || stageRef.current !== entryStage) return;
        if (save) setPendingEndlessSave({ save, onNew: () => configureNewRun(save) });
        else configureNewRun();
      }).catch(error => {
        if (getToken() === token && stageRef.current === entryStage) alert(getErrorMessage(error, '读取无尽存档失败，请重试。'));
      }).finally(() => {
        endlessEntryBusyRef.current = false;
        setEndlessEntryBusy(false);
      });
      return;
    }

    if (!funMap) {
      alert('Fun mode map missing, cannot start');
      return;
    }

    const plantGrid = getPlantGrid(funMap);
    let allowedPlants: PlantType[] = [];
    let allowedElements: ElementType[] = [];
    let towerLevels: TowerLevelMap = {};
    const startGold = 6000;

    if (mode === 'test') {
      allowedPlants = [...PLANT_TYPES];
      allowedElements = [...ELEMENT_TYPES];
      const configuredLevels: TowerLevelMap = {};
      for (const plant of PLANT_TYPES) {
        if (BASE_PLANTS_CONFIG[plant]?.upgradeable === false) continue;
        const label = BASE_PLANTS_CONFIG[plant]?.name ?? plant;
        const defaultLv = hub?.towerLevels?.[plant] ?? 5;
        const input = window.prompt(`Set ${label} level (>=1)`, String(defaultLv));
        if (input === null) return;
        const parsed = Number(input);
        const level = Number.isFinite(parsed) ? Math.max(1, Math.min(99, Math.floor(parsed))) : defaultLv;
        configuredLevels[plant] = level;
      }
      for (const element of ELEMENT_TYPES) {
        const label = ELEMENT_PLANT_CONFIG[element]?.name ?? element;
        const key = `element:${element}` as const;
        const defaultLv = hub?.towerLevels?.[key] ?? 3;
        const input = window.prompt(`Set ${label} level (>=1)`, String(defaultLv));
        if (input === null) return;
        const parsed = Number(input);
        const level = Number.isFinite(parsed) ? Math.max(1, Math.min(99, Math.floor(parsed))) : defaultLv;
        configuredLevels[key] = level;
      }
      towerLevels = configuredLevels;
    }

    const initialWaves = buildInitialFunWaves();
    loadLevel(
      { startGold, lives: 100, waves: initialWaves },
      { path: funMap.path, size: funMap.size, roadWidthCells: funMap.roadWidthCells, plantGrid },
      {
        autoStartFirstWave: false,
        towerLevels,
        allowedPlants,
        allowedElements,
        mode: 'endlessTest',
        lifeBonusPerWave: 50,
        endlessWaveFactory: (waveNumber: number) => createFunModeWave(waveNumber),
      },
    );

    finalizeStart();
  }, [funMap, hub, loadLevel, localPlaytest, navigateWithTransition, setCurrentStar, setLevelIndex, setWinReward]);

  const startLabTest = useCallback((config: BalanceLabConfig) => {
    const labMap = MAPS.find(m => m.id === config.mapId);
    if (!labMap) {
      alert('Lab map missing, cannot start');
      return;
    }
    const plantGrid = getPlantGrid(labMap);
    setActiveFunMode(null);
    setActiveLabConfig(config);
    setWinReward(null);
    setActiveChallengeRun(null);
    setCurrentStar(1);
    setCurrentDifficulty(config.targetDifficulty);
    setLevelIndex(null);
    setPendingCardSelect(null);

    const atModeConfig = config.targetDifficulty === 'AT' ? (config.atModeConfig ?? { type: 'normal' }) : null;
    const restrictions = getRestrictions(config);
    const atBaseModeType = getAtBaseModeType(atModeConfig);
    let allowedPlants: PlantType[] = [...PLANT_TYPES];
    let allowedElements: ElementType[] = [...ELEMENT_TYPES];
    let startGold = config.startGold;
    let autoStartFirstWave = config.autoStartFirstWave;
    let firstWaveDelaySec = config.firstWaveDelaySec;
    let killRewardOverride: number | null = null;
    const towerLevels: TowerLevelMap = { ...config.towerLevels };

    const finalizeLabStart = (selectedCards?: CardLoadout) => {
      loadLevel(
        { startGold, lives: config.lives, waves: config.waves },
        { path: labMap.path, size: labMap.size, roadWidthCells: labMap.roadWidthCells, plantGrid },
        {
          autoStartFirstWave,
          firstWaveDelaySec,
          towerLevels,
          allowedPlants,
          allowedElements,
          selectedCards,
          mode: 'lab',
          atModeConfig,
          restrictions,
          specialEnemyConfig: config.specialEnemyConfig,
          maxLives: config.lives,
          killRewardOverride,
        },
      );
      navigateWithTransition('playing');
    };

    if (atModeConfig && atBaseModeType === 'conveyor') {
      const pool = atModeConfig.conveyor?.pool ?? [];
      if (pool.length > 0) {
        allowedPlants = Array.from(new Set(pool.filter((item): item is { kind: 'plant'; id: PlantType } => item.kind === 'plant').map(item => item.id)));
        allowedElements = Array.from(new Set(pool.filter((item): item is { kind: 'element'; id: ElementType } => item.kind === 'element').map(item => item.id)));
      }
      allowedPlants.forEach(plant => {
        if (BASE_PLANTS_CONFIG[plant]?.upgradeable === false) return;
        towerLevels[plant] = Math.max(1, Math.floor(towerLevels[plant] || 1));
      });
      allowedElements.forEach(element => {
        const key = `element:${element}` as const;
        towerLevels[key] = Math.max(1, Math.floor(towerLevels[key] || 1));
      });
    } else if (atModeConfig && atBaseModeType === 'lastStand') {
      const bannedPlants = new Set<PlantType>([...(atModeConfig.lastStand?.bannedPlants ?? []), 'sunflower']);
      allowedPlants = allowedPlants.filter(plant => !bannedPlants.has(plant));
      startGold = atModeConfig.lastStand?.startGold ?? startGold;
      autoStartFirstWave = false;
      firstWaveDelaySec = config.firstWaveDelaySec;
      killRewardOverride = Math.max(0, Math.floor(atModeConfig.lastStand?.killReward ?? 0));
    } else if (atModeConfig && atBaseModeType === 'whackAMole') {
      allowedPlants = getWhackAMolePlants(atModeConfig);
      allowedPlants.forEach(plant => {
        if (BASE_PLANTS_CONFIG[plant]?.upgradeable === false) return;
        towerLevels[plant] = Math.max(1, Math.floor(towerLevels[plant] || 1));
      });
    }

    const cardOptions = getRestrictionCardOptions(atModeConfig, { plants: allowedPlants, elements: allowedElements }, towerLevels, false, restrictions);
    if (cardOptions) {
      setPendingCardSelect({ ...cardOptions, title: `${config.levelName} ${config.targetDifficulty} · 测试选卡`, returnStage: 'lab',
        onConfirm: (plants, elements) => {
          setPendingCardSelect(null);
          finalizeLabStart({ plants, elements });
        } });
      navigateWithTransition('cardSelect');
      return;
    }
    finalizeLabStart();
  }, [loadLevel, navigateWithTransition]);

  const funModeLabel = activeFunMode ? FUN_MODE_LABELS[activeFunMode] : '';
  const currentDifficultyLabel = useMemo(() => {
    if (levelIndex == null) return null;
    const level = LEVELS[levelIndex];
    const rating = getLevelDifficultyRatings(level.id, levelIndex + 1)[currentDifficulty];
    return `${currentDifficulty} Lv.${formatLevelRating(rating)}`;
  }, [currentDifficulty, levelIndex]);

  const challengeConfigPreview = useMemo(() => {
    if (challengeConfigLevelIndex == null) return null;
    const level = LEVELS[challengeConfigLevelIndex];
    if (!level) return null;
    const requestedDifficulty = starSel[challengeConfigLevelIndex] ?? 'EZ';
    const difficulty = getPlayableDifficulty(LEVELS, challengeConfigLevelIndex, requestedDifficulty, localPlaytest);
    if (!hasLevelDifficultyDraft(level, difficulty)) return null;
    const selectedLevel = getLevelSpecForDifficulty(level, difficulty);
    const ratings = getLevelDifficultyRatings(level.id, challengeConfigLevelIndex + 1);
    return {
      levelIndex: challengeConfigLevelIndex,
      levelName: selectedLevel.name,
      difficultyLabel: `${difficulty} Lv.${formatLevelRating(ratings[difficulty], false)}`,
      selected: challengeSel[challengeConfigLevelIndex] ?? [],
    };
  }, [challengeConfigLevelIndex, challengeSel, starSel, localPlaytest]);

  const settleCampaignReward = useCallback(async () => {
    const pending = pendingCampaignClearRef.current;
    if (!pending || campaignRewardBusyRef.current) return;
    const taskOnly = pending.endLives === 0;
    campaignRewardBusyRef.current = true;
    setCampaignRewardBusy(true);
    setCampaignRewardPending(true);
    try {
      const { levelIndex, currentDifficulty, currentStar } = pending;
      const L = LEVELS[levelIndex];
      if (taskOnly) {
        const result = await finishCampaignTaskRun(pending.runId, pending.damageReport);
        if (!result?.ok) throw new Error('服务器未确认伤害统计，请重试。');
        if (getToken() !== pending.token || pendingCampaignClearRef.current !== pending) return;
        setCampaignRewardPending(false);
        pendingCampaignClearRef.current = null;
        return;
      }
      const result = await setStarCleared(L.id, currentStar, {
        difficulty: currentDifficulty,
        runId: pending.runId,
        endLives: pending.endLives,
        endSun: pending.endSun,
        wavesCleared: pending.wavesCleared,
        damageReport: pending.damageReport,
      });
      if (getToken() !== pending.token || pendingCampaignClearRef.current !== pending) return;
      if (!result?.ok) throw new Error('服务器未确认通关记录，请重试结算。');
      setWinReward({ coins: 0, message: '通关记录已保存。' });
      const ratings = getLevelDifficultyRatings(L.id, levelIndex + 1);
      const hasAtDifficulty = Boolean(hasLevelDifficultyDraft(L, 'AT') && typeof ratings.AT === 'number');
      if (hasAtDifficulty && result?.newFullHealthClear) {
        setAtUnlockNotice({ levelName: L.name });
      }
      const serverUnlocks = Array.isArray(result?.newUnlocks) ? (result.newUnlocks as string[]) : [];
      const totalUnlocks = Array.from(new Set(serverUnlocks));
      if (totalUnlocks.length > 0) {
        setHub(prev => {
          const base = prev ?? { coins: 0, diamonds: 0, shards: {}, plantShards: {}, elementShards: {}, towerLevels: {}, chests: [], unlockedItems: [...DEFAULT_UNLOCKED_ITEMS] };
          const merged = new Set(base.unlockedItems ?? DEFAULT_UNLOCKED_ITEMS);
          totalUnlocks.forEach((item: string) => merged.add(item));
          return { ...base, unlockedItems: Array.from(merged) };
        });
      }
      if (result.rewardCoins > 0 || (result.rewardExperience ?? 0) > 0 || (result.diamondReward ?? 0) > 0 || (result.chestTypes?.length ?? 0) > 0 || result.chestType) {
        const chestTypes = Array.isArray(result.chestTypes)
          ? result.chestTypes
          : result.chestType
            ? [result.chestType]
            : [];
        const chestTypeName = chestTypes.length > 0
          ? chestTypes.map(type => resolveChestTypeName(type)).join('、')
          : '';
        const diamondText = result.diamondReward ? `，钻石 +${result.diamondReward}` : '';
        const chestText = chestTypeName ? `，${chestTypeName}宝箱` : '';
        const rewardMsg = result.atFirstClear
          ? `AT首通奖励：金币 +${result.rewardCoins}${chestText}${diamondText}`
          : result.newRecord
            ? `通关奖励：金币 +${result.rewardCoins}${chestText}${diamondText}`
            : chestTypeName
              ? `重复通关：金币 +${result.rewardCoins}，掉落${chestTypeName}宝箱${diamondText}`
              : `重复通关：金币 +${result.rewardCoins}，宝箱未掉落${diamondText}`;
        const finalRewardMsg = result.chestInventoryFull
          ? `${rewardMsg}（宝箱库存已满，超出部分未发放）`
          : rewardMsg;
        setWinReward({
          coins: result.rewardCoins,
          experience: result.rewardExperience,
          chestType: result.chestType ?? null,
          chestTypes,
          chestAwarded: Boolean(result.chestAwarded),
          newRecord: Boolean(result.newRecord),
          diamonds: result.diamondReward ?? 0,
          message: finalRewardMsg,
        });
      }
      const prevUnlocked = getUnlocked();
      const nextUnlock = Math.min(LEVELS.length, levelIndex + 2);
      // 只有当玩家通关的关卡是当前解锁的最高关卡时，才解锁下一关
      if (levelIndex + 1 === prevUnlocked) {
        setUnlockedPersist(nextUnlock);
        setUnlockedState(nextUnlock);
        const unlockedChapter = Math.ceil(nextUnlock / 10);
        if (unlockedChapter > selectedChapterId) {
          setSelectedChapterId(unlockedChapter);
        }
      }
      setCampaignRewardPending(false);
      pendingCampaignClearRef.current = null;
      setActiveChallengeRun(null);
      void loadHub().then(() => setUnlockedState(getUnlocked()));
    } catch (error) {
      if (getToken() !== pending.token || pendingCampaignClearRef.current !== pending) return;
      if (!taskOnly) setWinReward({ coins: 0, message: `结算失败：${getErrorMessage(error, '请检查网络后重试。')}` });
      console.error('Failed to settle campaign clear', error);
    } finally {
      campaignRewardBusyRef.current = false;
      setCampaignRewardBusy(false);
    }
  }, [loadHub, selectedChapterId]);

  const handleGameWin = useCallback(() => {
    useTDStore.setState({ running: false });
    navigateWithTransition('won');
    if (localPlaytest) {
      setWinReward({ coins: 0, message: '本地试玩完成，不保存进度或发放奖励。' });
      setActiveChallengeRun(null);
      return;
    }
    if (levelIndex == null) {
      setActiveChallengeRun(null);
      return;
    }
    const run = campaignRunRef.current;
    if (!run || run.token !== getToken()) {
      setWinReward({ coins: 0, message: '缺少有效对局记录，无法领取奖励。请重新开始关卡。' });
      return;
    }
    const { lives: endLives, gold: endSun, wavesCleared } = useTDStore.getState();
    pendingCampaignClearRef.current = {
      runId: run.runId, levelIndex, currentDifficulty, currentStar, endLives,
      endSun, wavesCleared: wavesCleared ?? 0,
      token: getToken(),
      damageReport: getBattleDamageReport(),
    };
    setWinReward({ coins: 0, message: '正在保存通关记录并结算奖励...' });
    void settleCampaignReward();
  }, [activeChallengeRun, currentDifficulty, currentStar, levelIndex, localPlaytest, navigateWithTransition, settleCampaignReward]);

  const continueEndlessSave = async () => {
    if (!pendingEndlessSave || endlessEntryBusyRef.current) return;
    const token = getToken();
    endlessEntryBusyRef.current = true;
    setEndlessEntryBusy(true);
    setEndlessSaveError(null);
    try {
      const save = await resumeEndlessModeRun(pendingEndlessSave.save, localPlaytest);
      if (getToken() !== token) return;
      restoreEndlessGame(save.snapshot);
      setEndlessRunId(save.runId);
      endlessRevisionRef.current = save.revision;
      setEndlessRewardPending(false);
      setPendingEndlessSave(null);
      setActiveFunMode('endless');
      setActiveLabConfig(null);
      setActiveChallengeRun(null);
      setWinReward(null);
      setCurrentStar(1);
      setCurrentDifficulty('EZ');
      setLevelIndex(null);
      navigateWithTransition('playing');
    } catch (error) {
      if (getToken() === token) setEndlessSaveError(getErrorMessage(error, '读取无尽存档失败，请重试。'));
    } finally {
      endlessEntryBusyRef.current = false;
      setEndlessEntryBusy(false);
    }
  };

  const saveEndlessGame = async () => {
    if (!endlessRunId || activeFunMode !== 'endless' || endlessRewardBusyRef.current) throw new Error('当前对局无法保存。');
    const token = getToken();
    useTDStore.setState({ running: false });
    const result = await saveEndlessModeRun(endlessRunId, endlessRevisionRef.current, createEndlessSnapshot(useTDStore.getState()), localPlaytest);
    if (getToken() !== token) throw new Error('登录账号已变化，请重新进入游戏。');
    endlessRevisionRef.current = result.revision;
  };

  const exitSavedEndlessGame = () => {
    useTDStore.setState({ running: false });
    setEndlessRunId(null);
    setActiveFunMode(null);
    setWinReward(null);
    navigateWithTransition('fun');
  };

  const settleEndlessReward = useCallback(async () => {
    if (endlessRewardBusyRef.current) return;
    endlessRewardBusyRef.current = true;
    setEndlessRewardBusy(true);
    setEndlessRewardPending(true);
    const cleared = useTDStore.getState().wavesCleared ?? 0;
    const token = getToken();
    try {
      if (!endlessRunId) throw new Error('缺少无尽游戏记录');
      const result = await claimEndlessModeReward(endlessRunId, cleared, localPlaytest, getBattleDamageReport());
      if (!result?.ok) throw new Error('奖励服务暂不可用');
      if (getToken() !== token) return;
      const fullText = result.chestInventoryFull ? '；宝箱库存已满，超出部分未发放' : '';
      setWinReward({
        coins: result.rewardCoins,
        chestTypes: result.chestTypes,
        experience: result.rewardExperience ?? 0,
        message: `击退 ${result.wavesCleared} 波${fullText}`,
      });
      setEndlessRewardPending(false);
      void loadHub();
    } catch (error) {
      if (getToken() !== token) return;
      setWinReward({
        coins: 0,
        message: error instanceof Error ? `击退 ${cleared} 波；结算失败：${error.message}` : `击退 ${cleared} 波；结算失败，请重试。`,
      });
      console.error('Failed to claim endless mode reward', error);
    } finally {
      endlessRewardBusyRef.current = false;
      setEndlessRewardBusy(false);
    }
  }, [endlessRunId, loadHub, localPlaytest]);

  const handleGameLose = useCallback((reason?: string) => {
    useTDStore.setState({ running: false });
    if (reason) setWinReward({ coins: 0, message: reason });
    setActiveChallengeRun(null);
    navigateWithTransition('lost');
    if (activeFunMode === 'endless') void settleEndlessReward();
    else if (!localPlaytest && !activeFunMode && levelIndex != null && campaignRunRef.current?.token === getToken()) {
      const state = useTDStore.getState();
      if (state.lives === 0 && campaignRunRef.current) {
        pendingCampaignClearRef.current = { runId: campaignRunRef.current.runId, levelIndex, currentDifficulty, currentStar,
          endLives: 0, endSun: state.gold, wavesCleared: state.wavesCleared ?? 0, token: getToken(), damageReport: getBattleDamageReport() };
        void settleCampaignReward();
      }
    }
  }, [activeFunMode, localPlaytest, levelIndex, currentDifficulty, currentStar, navigateWithTransition, settleEndlessReward, settleCampaignReward]);

  const handleAuth = useCallback(() => {
    setIsLoading(true);
    setAnimationFinished(false);
    setDataFinished(false);
    setHub(null);
    setHubLoadError(null);
    setSubmissionApprovalNotice(null);
    setSubmissionApprovalError(null);
    loadHub().then(() => {
      navigateWithTransition(shouldShowTutorial() ? 'tutorial' : 'hub');
    });
  }, [loadHub, navigateWithTransition]);

  const enterLocalPlaytest = (destination: 'chapters' | 'fun' = 'chapters') => {
    if (!import.meta.env.DEV) return;
    localPlaytestRef.current = true;
    setLocalPlaytest(true);
    setHub(playtestHub({ plants: 10, elements: 10 }));
    setHubLoadError(null);
    setShowUpdateAnnouncement(false);
    setSubmissionApprovalNotice(null);
    setActiveFunMode(null);
    setActiveLabConfig(null);
    navigateWithTransition(destination);
  };

  const exitLocalPlaytest = () => {
    if (onExitTest) { useTDStore.setState({ running: false }); onExitTest(); return; }
    localPlaytestRef.current = false;
    setLocalPlaytest(false);
    useTDStore.setState({ running: false });
    setHub(null);
    setLevelIndex(null);
    setWinReward(null);
    setActiveChallengeRun(null);
    setActiveLabConfig(null);
    setStarSel({});
    setChallengeSel({});
    navigateWithTransition('auth');
  };

  const handleTutorialComplete = useCallback(() => {
    markTutorialSeen();
    navigateWithTransition('hub');
  }, [navigateWithTransition]);

  if (isLoading) {
    return <LoadingScreen onAnimationComplete={() => setAnimationFinished(true)} />;
  }

  return (
    <div className="app-shell">
      <div key={stage}
        className={`stage-container stage-container-${pageTransition}${pendingLevelStart && levelIntroPhase === 'revealing' ? ' level-game-reveal' : ''}`}
        {...(pendingLevelStart ? { inert: '' } : {})}
        aria-hidden={Boolean(pendingLevelStart) || undefined}
        style={{ visibility: pendingLevelStart && stage === 'playing' && levelIntroPhase !== 'revealing' ? 'hidden' : undefined }}
      >
        {stage === 'auth' && (
          <AuthPage
            onAuthed={handleAuth}
            onEnterPlaytest={() => enterLocalPlaytest()}
            onEnterEndlessPlaytest={() => enterLocalPlaytest('fun')}
            onEnterLab={() => {
              setActiveFunMode(null);
              setActiveLabConfig(null);
              navigateWithTransition('lab');
            }}
          />
        )}

        {stage !== 'auth' && (
          <>
            {/* 简易登录/注册栏 - 游戏进行时不显示 */}
            {stage !== 'playing' && stage !== 'tutorial' && (
              <AuthBar
                onExitPlaytest={localPlaytest ? exitLocalPlaytest : undefined}
                playtestLevels={playtestLevels}
                wallet={hub ?? undefined}
                onShowAbout={() => setShowAbout(true)}
                onNavigateBook={stage === 'book' || stage === 'ranking' ? undefined : goToBook}
                onNavigateRanking={localPlaytest || stage === 'ranking' || stage === 'book' ? undefined : goToRanking}
                onNavigateTasks={stage === 'hub' ? () => {
                  window.history.pushState({}, '', '/tasks');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                } : undefined}
                onNavigateGarden={stage === 'hub' ? () => {
                  window.history.pushState({}, '', '/garden');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                } : undefined}
                onNavigateShop={stage === 'hub' ? () => {
                  window.history.pushState({}, '', '/shop');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                } : undefined}
              />
            )}
            {stage === 'tutorial' && (
              <TDGame
                tutorialMode
                onTutorialSkip={handleTutorialComplete}
                onWin={handleTutorialComplete}
                onLose={startIntroductionLevel}
                onExit={handleTutorialComplete}
              />
            )}
            {stage === 'hub' && (
              <HubPage
                hub={hub}
                loadError={hubLoadError}
                nowTick={nowTick}
                openingChestId={openingChestId}
                onLogout={() => {
                  clearAuth();
                  clearCloudProgressCache();
                  setHub(null);
                  setHubLoadError(null);
                  setSubmissionApprovalNotice(null);
                  setSubmissionApprovalError(null);
                  navigateWithTransition('auth');
                }}
                onDeleteAccount={deleteAccount}
                onRefresh={loadHub}
                onUpgradeTower={upgradeTower}
                onStartUnlock={startUnlock}
                onOpenChest={openChest}
                onOpenAllChests={openAllChests}
                onSkipChest={skipChest}
                onCraftLegendary={craftLegendary}
                onStartGame={() => { setActiveFunMode(null); navigateWithTransition('chapters'); }}
                onOpenFunMode={() => navigateWithTransition('fun')}
              />
            )}

            {stage === 'fun' && (
              <FunModePage
                onBack={() => { setActiveFunMode(null); if (localPlaytest) exitLocalPlaytest(); else navigateWithTransition('hub'); }}
                onStartMode={startFunMode}
                onOpenLab={() => navigateWithTransition('lab')}
              />
            )}
            {stage === 'fun' && endlessEntryBusy && !pendingEndlessSave && <p role="status">正在读取无尽存档...</p>}
            {pendingEndlessSave && <EndlessSaveModal save={pendingEndlessSave.save} busy={endlessEntryBusy} error={endlessSaveError}
              onResume={() => void continueEndlessSave()}
              onNew={() => {
                const startNew = pendingEndlessSave.onNew;
                setPendingEndlessSave(null);
                startNew();
              }}
              onCancel={() => setPendingEndlessSave(null)} />}

            {stage === 'lab' && (
              <BalanceLabPage
                onBack={() => { setActiveLabConfig(null); navigateWithTransition(localPlaytest ? 'chapters' : getToken() ? 'fun' : 'auth'); }}
                onStartTest={startLabTest}
              />
            )}

            {stage === 'chapters' && (
              <ChapterSelectPage
                unlocked={localPlaytest ? LEVELS.length : unlocked}
                onBack={localPlaytest ? exitLocalPlaytest : () => navigateWithTransition('hub')}
                onSelectChapter={(chapterId) => {
                  setSelectedChapterId(chapterId);
                  navigateWithTransition('select');
                }}
              />
            )}

            {stage === 'select' && (
              <LevelSelectPage
                localPlaytest={localPlaytest}
                unlocked={localPlaytest ? LEVELS.length : unlocked}
                starSel={starSel}
                challengeSel={challengeSel}
                unlockedItemsSet={unlockedItemsSet}
                chapterId={selectedChapterId}
                onBack={() => navigateWithTransition('chapters')}
                onSelectDifficulty={(levelIdx, difficulty) => setStarSel(prev => ({ ...prev, [levelIdx]: difficulty }))}
                onOpenChallengeConfig={(levelIdx) => setChallengeConfigLevelIndex(levelIdx)}
                onStartLevel={startLevel}
              />
            )}

            {stage === 'cardSelect' && pendingCardSelect && (
              <CardSelectPage
                title={pendingCardSelect.title}
                plantOptions={pendingCardSelect.plantOptions}
                elementOptions={pendingCardSelect.elementOptions}
                maxPlants={pendingCardSelect.maxPlants}
                maxElements={pendingCardSelect.maxElements}
                towerLevels={pendingCardSelect.towerLevels}
                allowEmptyPlants={pendingCardSelect.allowEmptyPlants}
                onBack={() => {
                  const returnStage = pendingCardSelect.returnStage;
                  setPendingCardSelect(null);
                  navigateWithTransition(returnStage);
                }}
                onConfirm={pendingCardSelect.onConfirm}
              />
            )}

            {stage === 'book' && (
              <BookPage
                onBack={exitBook}
                plantBookData={plantBookData}
                elementBookData={elementBookData}
                monsterEntries={monsterEntries}
              />
            )}

            {stage === 'ranking' && (
              <RankingPage onBack={() => {
                if (typeof window !== 'undefined' && window.location.pathname !== '/') {
                  window.history.pushState({}, '', '/');
                }
                navigateWithTransition('hub');
              }} />
            )}

            {stage === 'playing' && (
              <TDGame
                suspended={Boolean(pendingLevelStart)}
                onSaveEndless={activeFunMode === 'endless' && !activeLabConfig ? saveEndlessGame : undefined}
                onExitSavedEndless={activeFunMode === 'endless' && !activeLabConfig ? exitSavedEndlessGame : undefined}
                difficultyLabel={activeLabConfig ? `${activeLabConfig.targetDifficulty} Lv.${formatLevelRating(activeLabConfig.difficultyRatings[activeLabConfig.targetDifficulty])}` : currentDifficultyLabel}
                onWin={activeLabConfig ? () => navigateWithTransition('lab') : handleGameWin}
                onLose={activeLabConfig ? () => navigateWithTransition('lab') : handleGameLose}
                onExit={async () => {
                  if (activeFunMode === 'endless' && !activeLabConfig) {
                    if (endlessRewardBusyRef.current) return;
                    useTDStore.setState({ running: false });
                    if (endlessRunId) {
                      const abandoned = await abandonEndlessModeRun(endlessRunId, localPlaytest);
                      if (!abandoned?.ok) throw new Error('无法放弃对局，请检查网络后重试。');
                    }
                    setEndlessRunId(null);
                    setEndlessRewardPending(false);
                    setWinReward(null);
                    setActiveFunMode(null);
                    navigateWithTransition('fun');
                    return;
                  }
                  setWinReward(null);
                  setActiveChallengeRun(null);
                  setLevelIndex(null);
                  navigateWithTransition(activeLabConfig ? 'lab' : activeFunMode ? 'fun' : 'select');
                }}
              />
            )}

          {(stage === 'won' || stage === 'lost') && (
            <ResultModal
              result={stage}
              activeFunMode={activeFunMode}
              funModeLabel={funModeLabel}
              levelIndex={levelIndex}
              currentStar={currentStar}
              wavesCleared={wavesCleared}
              winReward={winReward}
              rewardPending={activeFunMode === 'endless' ? endlessRewardPending : stage === 'won' && campaignRewardPending}
              rewardBusy={activeFunMode === 'endless' ? endlessRewardBusy : stage === 'won' && campaignRewardBusy}
              onRetryReward={activeFunMode === 'endless' ? settleEndlessReward : settleCampaignReward}
              onChallengeHigherStar={() => {
                if (levelIndex != null) {
                  const nextStar = Math.min(3, currentStar + 1) as 1|2|3;
                  setStarSel(prev => ({ ...prev, [levelIndex]: DIFFICULTY_BY_STAR[nextStar] }));
                  setWinReward(null);
                  startLevel(levelIndex, nextStar);
                }
              }}
              onNextLevel={() => { setWinReward(null); toNextLevel(); }}
              onRestartLevel={() => { setWinReward(null); restartLevel(); }}
              onBackToSelect={() => { setWinReward(null); navigateWithTransition('select'); setLevelIndex(null); }}
              onBackToHub={localPlaytest ? exitLocalPlaytest : () => { setWinReward(null); setActiveFunMode(null); navigateWithTransition('hub'); setLevelIndex(null); }}
              onRestartFunMode={() => { if (activeFunMode) { setWinReward(null); startFunMode(activeFunMode); } }}
              onBackToFunMode={() => { setWinReward(null); navigateWithTransition('fun'); }}
            />
          )}

          {chestReward && (
            <ChestRewardModal reward={chestReward} onClose={() => setChestReward(null)} />
          )}

        </>
      )}
      </div>

      {pendingLevelStart && (
        <LevelStartTransition
          key={pendingLevelStart.id}
          metadata={pendingLevelStart.metadata}
          monsters={pendingLevelStart.monsters}
          onCovered={confirmPendingLevelStart}
          ready={levelStartReady}
          onPhaseChange={setLevelIntroPhase}
          onComplete={completeLevelStart}
        />
      )}

      {challengeConfigPreview && (
        <ChallengeConfigModal
          levelName={challengeConfigPreview.levelName}
          difficultyLabel={challengeConfigPreview.difficultyLabel}
          selected={challengeConfigPreview.selected}
          onToggle={(challenge) => toggleLevelChallenge(challengeConfigPreview.levelIndex, challenge)}
          onClose={() => setChallengeConfigLevelIndex(null)}
        />
      )}

      {atUnlockNotice && (
        <div className="modal-backdrop" style={{ zIndex: 1200 }}>
          <div className="glass-panel modal-panel">
            <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 8 }}>
              恭喜！你已解锁本关的AT难度！
            </div>
            <p style={{ color: '#475569', lineHeight: 1.55, marginBottom: 16 }}>
              AT难度解锁条件为：IN难度满血通关。
            </p>
            <button onClick={() => setAtUnlockNotice(null)} className="action-button primary" style={{ width: '100%' }}>
              知道了
            </button>
          </div>
        </div>
      )}

      {showAbout && <AboutModal onClose={() => setShowAbout(false)} />}
      {showUpdateAnnouncement && stage !== 'auth' && (
        <UpdateAnnouncementModal
          confirming={confirmingUpdateAnnouncement}
          error={updateAnnouncementError}
          onConfirm={confirmUpdateAnnouncement}
        />
      )}
      {submissionApprovalNotice?.type === 'level_submission_approved' && !showUpdateAnnouncement && stage !== 'auth' && (
        <SubmissionRewardModal
          levelName={submissionApprovalNotice.levelName}
          difficulty={submissionApprovalNotice.difficulty}
          confirming={confirmingSubmissionApproval}
          error={submissionApprovalError}
          onConfirm={confirmSubmissionApproval}
        />
      )}
      {submissionApprovalNotice?.type === 'endless_weekly_champion' && !showUpdateAnnouncement && stage !== 'auth' && (
        <EndlessChampionModal
          weekStart={submissionApprovalNotice.weekStart}
          bestWaves={submissionApprovalNotice.bestWaves}
          coins={submissionApprovalNotice.coins}
          experience={submissionApprovalNotice.experience}
          confirming={confirmingSubmissionApproval}
          error={submissionApprovalError}
          onConfirm={confirmSubmissionApproval}
        />
      )}
      {submissionApprovalNotice?.type === 'reward_summary' && !showUpdateAnnouncement && stage !== 'auth' && (
        <div className="modal-backdrop" style={{ zIndex: 1240 }}>
          <section className="glass-panel modal-panel update-announcement-modal" role="dialog" aria-modal="true" aria-label="奖励通知汇总">
            <h2>奖励通知</h2>
            <p>你有 {submissionApprovalNotice.count} 条较早的奖励通知，奖励已发放到账。</p>
            <p>共 {submissionApprovalNotice.coins} 金币 + {submissionApprovalNotice.experience} 经验。</p>
            {submissionApprovalError && <p className="update-announcement-error">{submissionApprovalError}</p>}
            <button className="action-button primary" disabled={confirmingSubmissionApproval} onClick={confirmSubmissionApproval}>
              {confirmingSubmissionApproval ? '确认中...' : '确定'}
            </button>
          </section>
        </div>
      )}
    </div>
  );
}

function RootApp() {
  const readPath = () => typeof window === 'undefined' ? '/' : window.location.pathname.replace(/\/+$/, '') || '/';
  const [pathname, setPathname] = useState(readPath);
  const [testLevels, setTestLevels] = useState<PlaytestLevels | null>(null);
  const leaveTest = () => {
    setTestLevels(null);
    window.history.pushState({}, '', '/');
    setPathname('/');
  };
  useEffect(() => { if (pathname !== '/test') setTestLevels(null); }, [pathname]);

  useEffect(() => {
    const handlePopState = () => setPathname(readPath());
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  if (pathname === '/test') return testLevels
    ? <App key="test" playtestLevels={testLevels} onExitTest={leaveTest} />
    : <PlaytestLevelModal onConfirm={setTestLevels} onBack={leaveTest} />;

  if (pathname === '/tasks') {
    return (
      <TasksPage
        onBack={() => {
          window.history.pushState({}, '', '/');
          setPathname('/');
        }}
      />
    );
  }

  if (pathname === '/garden') {
    return (
      <GardenPage
        onBack={() => {
          window.history.pushState({}, '', '/');
          setPathname('/');
        }}
      />
    );
  }

  if (pathname === '/shop') {
    return (
      <ShopPage
        onBack={() => {
          window.history.pushState({}, '', '/');
          setPathname('/');
        }}
      />
    );
  }

  if (pathname === '/admin') {
    return (
      <AdminPage
        onExit={() => {
          window.history.pushState({}, '', '/');
          setPathname('/');
        }}
      />
    );
  }

  return <App key="account" />;
}

export default RootApp;
