import type { CSSProperties } from 'react';
import { RotateCcw, ArrowRight } from 'lucide-react';
import { formatLevelRating, type BalanceLabLevelDraft } from '../../shared/balanceLabDraft';
import { getChapterLevelLabel } from '../../src/td/chapters';
import { getIntroMonsters } from '../../src/td/introLayout';
import { MONSTER_LABELS } from '../../src/td/appConfig';
import { MonsterIcon } from '../../src/td/TowerIcons';
import { RESULT_EASING, RESULT_LAYOUT } from './layout';
import { calculateAccuracy, formatChests, formatDuration, formatScore, getRank, type ResultData } from './scoring';
import LevelArtwork from './LevelArtwork';
import RankIcon from './RankIcon';

function ResultMonsters({ draft }: { draft: BalanceLabLevelDraft }) {
  const monsters = getIntroMonsters(draft.waves);
  return <div className="result-monsters" role="list" aria-label="本关怪物">
    {[0, 1, 2].map(row => <div className="result-monster-row" key={row}>
      {monsters.slice(row * 4, row * 4 + 4).map(type => <div className="result-monster" role="listitem" key={type}>
        <MonsterIcon type={type} size={52} color="#f7f7f8" />
        <span>{MONSTER_LABELS[type]}</span>
      </div>)}
    </div>)}
  </div>;
}

export default function ResultScene({ draft, result, onRetry, onContinue }: {
  draft: BalanceLabLevelDraft;
  result: ResultData;
  onRetry: () => void;
  onContinue: () => void;
}) {
  const name = getChapterLevelLabel(draft.levelNumber - 1);
  const rank = getRank(result);
  const chestLabel = formatChests(result.chests);
  return <section className="result-scene" aria-label="关卡结算" data-rank={rank} style={RESULT_EASING as CSSProperties}>
    <div className="result-main-motion">
      <div className="result-cover-shadow" style={RESULT_LAYOUT.illustration}>
        <div className="result-illustration">
          <LevelArtwork draft={draft} />
          <div className="result-cover-dim" />
          <ResultMonsters draft={draft} />
          <div className="result-cover-strip" />
          <div className="result-level-title">
            <h1 title={draft.levelName}>{draft.levelName || name}</h1>
            {draft.levelName !== name && <span>{name}</span>}
          </div>
          <div className="result-level-difficulty">{draft.difficulty} Lv.{formatLevelRating(draft.rating, false)}</div>
        </div>
      </div>

      <div className="result-a-motion">
        <div className="result-score-panel result-parallelogram" style={RESULT_LAYOUT.score}>
          <div className="result-score-content">
            <div className="result-score" data-value={formatScore(result.score)}>{formatScore(result.score)}</div>
          </div>
          <RankIcon rank={rank} />
        </div>
      </div>

      <div className="result-b-motion">
        <div className="result-accuracy-panel result-parallelogram" style={RESULT_LAYOUT.accuracy}>
          <div className="result-combo-stat">
            <strong>{result.score.maxCombo}</strong><span>Max Combo</span>
          </div>
          <div className="result-accuracy-stat">
            <strong>{(calculateAccuracy(result.score) * 100).toFixed(2)}%</strong><span>Accuracy</span>
          </div>
        </div>
      </div>

      <div className="result-c-motion">
        <div className="result-statistics-panel result-parallelogram" style={RESULT_LAYOUT.statistics}>
          <div className="result-statistics-content">
            <div className="result-stat"><strong className={String(result.score.perfect).length > 3 ? 'is-wide' : ''}>{result.score.perfect}</strong><span>Perfect</span></div>
            <div className="result-stat"><strong className={String(result.score.miss).length > 3 ? 'is-wide' : ''}>{result.score.miss}</strong><span>Miss</span></div>
            <div className="result-stat result-duration"><strong>{formatDuration(result.duration)}</strong><span>Duration</span></div>
            <div className="result-stat"><strong className={String(result.experience).length > 2 ? 'is-wide' : ''}>{result.experience}</strong><span>EXP</span></div>
            <div className="result-rewards">
              <div><span>Gold</span><strong>{result.gold}</strong></div>
              <div><span>Chest</span><strong className={chestLabel.length > 5 ? 'is-wide' : ''} title={chestLabel}>{chestLabel}</strong></div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <button className="result-corner result-retry" type="button" title="重玩" aria-label="重玩" onClick={onRetry}>
      <RotateCcw size={44} strokeWidth={1.15} />
    </button>
    <button className="result-corner result-continue" type="button" title="返回关卡" aria-label="返回关卡" onClick={onContinue}>
      <ArrowRight size={46} strokeWidth={1.2} />
    </button>
  </section>;
}
