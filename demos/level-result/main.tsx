import { StrictMode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Maximize, Minimize, Play, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { BalanceLabLevelDraft } from '../../shared/balanceLabDraft';
import { BALANCE_LAB_LEVEL_DRAFTS } from '../../src/td/balanceDraft.generated';
import { getChapterLevelLabel } from '../../src/td/chapters';
import { fitIntroScale } from '../../src/td/introLayout';
import { enterGameFullscreen, exitGameFullscreen, getGameFullscreenElement } from '../../src/td/gameFullscreen';
import { RESULT_HEIGHT, RESULT_WIDTH } from './layout';
import GamePreview from './GamePreview';
import LevelArtwork from './LevelArtwork';
import ResultScene from './ResultScene';
import { countConfiguredEnemies, createPresetResult, type ChestCounts, type Preset, type ResultData } from './scoring';
import '../../src/styles/game-font.css';
import './demo.css';

type Settings = {
  key: string;
  preset: Preset;
  seconds: number;
  experience: number;
  gold: number;
  chests: ChestCounts;
  rate: number;
};
type Phase = 'result' | 'playing' | 'select';
const drafts = BALANCE_LAB_LEVEL_DRAFTS;
const keyOf = (draft: BalanceLabLevelDraft) => `${draft.sourceLevelId}:${draft.difficulty}`;
const initialDraft = drafts.find(draft => keyOf(draft) === 'L13:AT') ?? drafts[0];
const initialSettings: Settings = {
  key: keyOf(initialDraft), preset: 'brokenCombo', seconds: 247, experience: 20,
  gold: 6500, chests: { epic: 2, legendary: 1 }, rate: 16,
};
const PRESETS: { id: Preset; label: string }[] = [
  { id: 'phi', label: '全部击杀 · 金色 Phi' },
  { id: 'blueV', label: '漏怪后回满血 · 蓝色 V' },
  { id: 'lateMiss', label: '尾段漏怪 · 高分通关' },
  { id: 'brokenCombo', label: '两次断连 · 普通通关' },
  { id: 'failed', label: '中途失败' },
];
const CHEST_FIELDS = [
  { key: 'common', name: '普通宝箱' }, { key: 'rare', name: '稀有宝箱' },
  { key: 'epic', name: '史诗宝箱' }, { key: 'legendary', name: '传奇宝箱' },
] as const;

function getDraft(key: string) {
  return drafts.find(draft => keyOf(draft) === key) ?? initialDraft;
}

function snapshotFor(settings: Settings) {
  const draft = getDraft(settings.key);
  return createPresetResult(countConfiguredEnemies(draft.waves), settings.preset, draft.lives, settings.seconds);
}

function withPreviewRewards(result: ResultData, settings: Settings): ResultData {
  return result.won ? { ...result, gold: settings.gold, experience: settings.experience, chests: settings.chests } : result;
}

function NumberField({ label, value, min = 0, max, onChange }: {
  label: string; value: number; min?: number; max?: number; onChange: (value: number) => void;
}) {
  return <label>{label}<input type="number" min={min} max={max} step="1" value={value}
    onChange={event => onChange(Math.max(min, Math.min(max ?? Infinity, Math.floor(event.target.valueAsNumber || min))))} /></label>;
}

function ResultDemo() {
  const [settings, setSettings] = useState(initialSettings);
  const [editor, setEditor] = useState(initialSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>('result');
  const [result, setResult] = useState(() => withPreviewRewards(snapshotFor(initialSettings), initialSettings));
  const [animationKey, setAnimationKey] = useState(0);
  const [scale, setScale] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  const viewportRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const draft = getDraft(settings.key);

  useLayoutEffect(() => {
    const element = viewportRef.current!;
    const resize = () => {
      const { width, height } = element.getBoundingClientRect();
      setScale(fitIntroScale(width, height));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (settingsOpen && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  }, [settingsOpen]);

  useEffect(() => {
    const onFullscreen = () => setFullscreen(!!getGameFullscreenElement());
    document.addEventListener('fullscreenchange', onFullscreen);
    document.addEventListener('webkitfullscreenchange', onFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('webkitfullscreenchange', onFullscreen);
    };
  }, []);

  const showResult = useCallback((next: ResultData) => {
    setResult(next);
    setAnimationKey(value => value + 1);
    setPhase('result');
  }, []);

  const preview = (next = settings) => {
    setSettings(next);
    setSettingsOpen(false);
    showResult(withPreviewRewards(snapshotFor(next), next));
  };

  const toggleFullscreen = async () => {
    setFullscreenError('');
    try {
      if (getGameFullscreenElement()) await exitGameFullscreen();
      else await enterGameFullscreen(document.documentElement);
    } catch {
      setFullscreenError('此浏览器未开启网页全屏，可以添加到主屏幕后横屏预览。');
    }
  };

  return <main className="result-demo-app" data-phase={phase}>
    {phase === 'result' && <div className="result-backdrop" aria-hidden="true"><LevelArtwork draft={draft} /></div>}
    <div className="result-demo-viewport" ref={viewportRef}>
      <div className="result-demo-canvas" style={{ width: RESULT_WIDTH, height: RESULT_HEIGHT,
        transform: `translate(-50%, -50%) scale(${scale})` }}>
        {phase === 'result' && <ResultScene key={animationKey} draft={draft} result={result}
          onRetry={() => setPhase('playing')} onContinue={() => setPhase('select')} />}
        {phase === 'playing' && <GamePreview draft={draft} preset={settings.preset} rate={settings.rate} suspended={settingsOpen}
          onFinish={run => showResult(withPreviewRewards(run, settings))} onExit={() => setPhase('select')} />}
        {phase === 'select' && <section className="result-demo-selection" aria-label="Demo 关卡选择">
          <header><h1>关卡</h1><span>结算预览</span></header>
          <div className="result-select-list">
            {drafts.map(item => <button type="button" key={keyOf(item)}
              onClick={() => preview({ ...settings, key: keyOf(item) })}>
              <strong>{getChapterLevelLabel(item.levelNumber - 1)}</strong>
              <span>{item.difficulty} Lv.{item.rating.toFixed(1)}</span>
              <small>{countConfiguredEnemies(item.waves)} 怪物</small><Play size={19} />
            </button>)}
          </div>
        </section>}
      </div>
    </div>

    <div className="result-demo-tools">
      {phase === 'result' && <button type="button" title="重播结算动画" aria-label="重播结算动画"
        onClick={() => setAnimationKey(value => value + 1)}><RotateCcw size={19} /></button>}
      <button type="button" title="预览设置" aria-label="预览设置"
        onClick={() => { setEditor(settings); setSettingsOpen(true); }}><SlidersHorizontal size={19} /></button>
      <button type="button" title={fullscreen ? '退出全屏' : '全屏'} aria-label={fullscreen ? '退出全屏' : '全屏'} onClick={toggleFullscreen}>
        {fullscreen ? <Minimize size={19} /> : <Maximize size={19} />}
      </button>
    </div>
    {fullscreenError && <button className="result-fullscreen-message" onClick={() => setFullscreenError('')}>{fullscreenError}</button>}

    {settingsOpen && <dialog className="result-demo-settings" ref={dialogRef} aria-labelledby="result-settings-title"
      onCancel={event => { event.preventDefault(); setSettingsOpen(false); }}>
      <form onSubmit={event => { event.preventDefault(); preview(editor); }}>
        <header><h2 id="result-settings-title">结算预览设置</h2>
          <button type="button" title="关闭" aria-label="关闭设置" onClick={() => setSettingsOpen(false)}><X size={20} /></button>
        </header>
        <label>关卡<select value={editor.key} onChange={event => setEditor({ ...editor, key: event.target.value })}>
          {drafts.map(item => <option key={keyOf(item)} value={keyOf(item)}>
            {getChapterLevelLabel(item.levelNumber - 1)} · {item.difficulty} Lv.{item.rating.toFixed(1)}
          </option>)}
        </select></label>
        <label>战绩<select value={editor.preset} onChange={event => setEditor({ ...editor, preset: event.target.value as Preset })}>
          {PRESETS.map(preset => <option key={preset.id} value={preset.id}>{preset.label}</option>)}
        </select></label>
        <div className="result-settings-grid">
          <NumberField label="时长（秒）" value={editor.seconds} min={1} onChange={seconds => setEditor({ ...editor, seconds })} />
          <NumberField label="经验" value={editor.experience} onChange={experience => setEditor({ ...editor, experience })} />
          <NumberField label="金币" value={editor.gold} onChange={gold => setEditor({ ...editor, gold })} />
          <NumberField label="演示速度（怪物 / 秒）" value={editor.rate} min={1} max={40} onChange={rate => setEditor({ ...editor, rate })} />
          {CHEST_FIELDS.map(({ key, name }) => <NumberField key={key} label={name} value={editor.chests[key] ?? 0} max={20}
            onChange={count => setEditor({ ...editor, chests: { ...editor.chests, [key]: count } })} />)}
        </div>
        <footer><button type="submit"><Play size={17} />预览结算</button></footer>
      </form>
    </dialog>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><ResultDemo /></StrictMode>);
