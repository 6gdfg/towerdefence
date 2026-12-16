import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronsRight, Heart, LogOut, Pause, Play, Sun, X } from 'lucide-react';
import type { BalanceLabLevelDraft } from '../../shared/balanceLabDraft';
import { getPlantGrid, MAPS } from '../../src/td/maps';
import { normalizeMapPaths } from '../../src/td/mapPath';
import { MonsterIcon, PlantIcon } from '../../src/td/TowerIcons';
import { MONSTER_LABELS } from '../../src/td/appConfig';
import type { Position } from '../../src/types/game';
import {
  countConfiguredEnemies, createJudgements, createScore, formatScore,
  recordJudgement, type Judgement, type Preset, type ResultData, type ScoreState,
} from './scoring';

function pathPosition(path: Position[], progress: number) {
  const lengths = path.slice(1).map((point, index) => Math.hypot(point.x - path[index].x, point.y - path[index].y));
  let distance = progress * lengths.reduce((sum, length) => sum + length, 0);
  for (let index = 0; index < lengths.length; index++) {
    if (distance <= lengths[index]) {
      const ratio = distance / lengths[index];
      return { x: path[index].x + (path[index + 1].x - path[index].x) * ratio,
        y: path[index].y + (path[index + 1].y - path[index].y) * ratio };
    }
    distance -= lengths[index];
  }
  return path[path.length - 1];
}

type Frame = { score: ScoreState; elapsed: number; nextJudgement: number };

export default function GamePreview({ draft, preset, rate, suspended, onFinish, onExit }: {
  draft: BalanceLabLevelDraft;
  preset: Preset;
  rate: number;
  suspended: boolean;
  onFinish: (result: ResultData) => void;
  onExit: () => void;
}) {
  const total = countConfiguredEnemies(draft.waves);
  const judgements = useMemo(() => createJudgements(total, preset), [total, preset]);
  const [frame, setFrame] = useState<Frame>(() => ({ score: createScore(total), elapsed: 0, nextJudgement: 0 }));
  const [running, setRunning] = useState(true);
  const [automatic, setAutomatic] = useState(true);
  const [collect, setCollect] = useState(true);
  const finishedRef = useRef(false);
  const resolved = frame.score.perfect + frame.score.miss;
  const lives = Math.max(0, draft.lives - frame.score.miss);
  const completed = resolved >= judgements.length || lives === 0;
  const map = MAPS.find(map => map.id === draft.mapId) ?? MAPS[0];
  const paths = useMemo(() => normalizeMapPaths(map.path), [map]);
  const shapes = draft.waves.flatMap(wave => wave.groups.map(group => group.type));
  const plantPositions = getPlantGrid(map).filter((_, index) => index % 23 === 0).slice(0, 18);

  useEffect(() => {
    if (!running || suspended || completed) return;
    const timer = window.setInterval(() => {
      setFrame(current => {
        const next = { ...current, elapsed: current.elapsed + 0.1 };
        if (!automatic) return next;
        const target = Math.max(current.nextJudgement, Math.min(judgements.length, Math.floor(next.elapsed * rate)));
        let score = current.score;
        let nextJudgement = current.nextJudgement;
        while (nextJudgement < target && score.miss < draft.lives) {
          score = recordJudgement(score, judgements[nextJudgement]);
          nextJudgement += 1;
        }
        return { ...next, score, nextJudgement };
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [running, suspended, automatic, completed, judgements, rate, draft.lives]);

  useEffect(() => {
    if (!completed || finishedRef.current) return;
    finishedRef.current = true;
    const won = preset !== 'failed' && lives > 0;
    onFinish({
      score: frame.score, duration: frame.elapsed, won, maxLives: draft.lives,
      endLives: won && preset === 'blueV' ? draft.lives : lives,
      gold: 0, experience: 0, chests: {},
    });
  }, [completed, draft.lives, frame, lives, onFinish, preset]);

  const judge = (judgement: Judgement) => {
    if (!running || suspended || completed) return;
    setFrame(current => ({ ...current, score: recordJudgement(current.score, judgement),
      nextJudgement: current.nextJudgement + 1 }));
  };

  const finishRemaining = () => {
    setFrame(current => {
      let score = current.score;
      let nextJudgement = current.nextJudgement;
      while (nextJudgement < judgements.length && score.miss < draft.lives) {
        score = recordJudgement(score, judgements[nextJudgement]);
        nextJudgement += 1;
      }
      return { ...current, score, nextJudgement };
    });
  };

  return <section className="result-game" aria-label="模拟对局">
    <header className="result-game-hud">
      <div className="result-game-resources">
        <div><Sun size={28} className="sun-icon" /><strong>{draft.startGold + (collect ? frame.score.perfect * 7 : 0)}</strong></div>
        <div><Heart size={20} className="heart-icon" /><strong>{lives}</strong></div>
      </div>
      <div className="result-game-level">
        <span>波次 {Math.min(draft.waves.length, Math.floor(resolved / Math.max(1, total) * draft.waves.length) + 1)} / {draft.waves.length}</span>
        <span>{draft.difficulty} Lv.{draft.rating.toFixed(1)}</span>
      </div>
      <label className="result-game-collect"><input type="checkbox" checked={collect} onChange={event => setCollect(event.target.checked)} />自动收集</label>
      <div className="result-game-combo" aria-label={`Combo ${frame.score.displayCombo}`}>
        {frame.score.displayCombo >= 3 && <><strong>{frame.score.displayCombo}</strong><span>COMBO</span></>}
      </div>
      <div className="result-game-actions">
        <button type="button" title={running ? '暂停' : '继续'} aria-label={running ? '暂停' : '继续'} onClick={() => setRunning(value => !value)}>
          {running ? <Pause size={23} /> : <Play size={23} />}
        </button>
        <button type="button" title="退出" aria-label="退出" onClick={onExit}><LogOut size={23} /></button>
        <output className="result-game-score" aria-label="实时分数">{formatScore(frame.score)}</output>
      </div>
    </header>

    <div className="result-game-map">
      <svg className="result-map-svg" viewBox={`0 0 ${map.size.w * 24} ${map.size.h * 24}`} aria-label={map.name}>
        <defs><pattern id="result-demo-grid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#cbd8d3" strokeWidth="0.7" />
        </pattern></defs>
        <rect width="100%" height="100%" fill="#edf3ef" />
        <rect width="100%" height="100%" fill="url(#result-demo-grid)" />
        {paths.map((path, index) => <polyline key={index} points={path.map(point => `${point.x * 24},${point.y * 24}`).join(' ')}
          fill="none" stroke="#b7c7c1" strokeWidth="44" strokeLinejoin="round" strokeLinecap="round" />)}
        {plantPositions.map((position, index) => <g key={index} transform={`translate(${position.x * 24 - 11},${position.y * 24 - 11})`}>
          <PlantIcon type={(['bottleGrass', 'cactus', 'boomerangLeaf', 'sunflower'] as const)[index % 4]} color="#267255" size={22} />
        </g>)}
        {Array.from({ length: Math.min(14, Math.max(0, total - resolved)) }, (_, index) => {
          const shape = shapes[(resolved + index) % shapes.length] ?? 'circle';
          const point = pathPosition(paths[index % paths.length], (frame.elapsed * 0.037 + index * 0.069) % 0.97);
          return <g key={index} role="button" tabIndex={0} aria-label={`击杀${MONSTER_LABELS[shape]}`}
            transform={`translate(${point.x * 24 - 13},${point.y * 24 - 13})`} className="result-preview-enemy"
            onClick={() => judge('perfect')} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') judge('perfect'); }}>
            <MonsterIcon type={shape} size={26} color="#555967" />
          </g>;
        })}
      </svg>
    </div>
    <footer className="result-game-simulation-controls">
      <label><input type="checkbox" checked={automatic} onChange={event => setAutomatic(event.target.checked)} />自动演示</label>
      <button type="button" onClick={() => judge('perfect')} disabled={!running} title="击杀一个怪物"><Check size={17} />Perfect</button>
      <button type="button" onClick={() => judge('miss')} disabled={!running} title="漏掉一个怪物"><X size={17} />Miss</button>
      <button type="button" onClick={finishRemaining} title="模拟剩余怪物并结算"><ChevronsRight size={17} />结算</button>
    </footer>
  </section>;
}
