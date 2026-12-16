import { useId } from 'react';
import type { BalanceLabLevelDraft } from '../../shared/balanceLabDraft';
import { getChapterForLevelNumber } from '../../src/td/chapters';
import { MAPS } from '../../src/td/maps';
import { normalizeMapPaths } from '../../src/td/mapPath';

const chapterColors = {
  fire: ['#542d2f', '#422336', '#e58765'],
  wind: ['#497a70', '#323345', '#b7ddb5'],
  gold: ['#66502f', '#333144', '#e1bc77'],
  ice: ['#345569', '#282850', '#b0dded'],
  electric: ['#4d3765', '#242f4d', '#b4a3e8'],
  light: ['#625045', '#383751', '#f4dba0'],
} as const;

export default function LevelArtwork({ draft }: { draft: BalanceLabLevelDraft }) {
  const id = useId();
  const map = MAPS.find(candidate => candidate.id === draft.mapId);
  const { w = 32, h = 20 } = map?.size ?? {};
  const paths = map ? normalizeMapPaths(map.path) : [];
  const [terrain, shadow, detail] = chapterColors[getChapterForLevelNumber(draft.levelNumber).element];

  return <svg className="result-level-art" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <pattern id={`${id}-grid`} width="1" height="1" patternUnits="userSpaceOnUse">
        <path d="M 0 1 V 0 H 1" fill="none" stroke={detail} strokeOpacity="0.22" strokeWidth="0.035" />
      </pattern>
      <linearGradient id={`${id}-terrain`} x1="0" x2="1" y1="0" y2="1" gradientUnits="objectBoundingBox">
        <stop stopColor={terrain} /><stop offset="1" stopColor={shadow} />
      </linearGradient>
    </defs>
    <rect width={w} height={h} fill={`url(#${id}-terrain)`} />
    <rect width={w} height={h} fill={`url(#${id}-grid)`} />
    <g fill="none" strokeLinejoin="round">
      {paths.map((path, index) => {
        const points = path.map(({ x, y }) => `${x},${y}`).join(' ');
        return <g key={index}>
          <polyline points={points} stroke={detail} strokeOpacity="0.32" strokeWidth="1.15" />
          <polyline points={points} stroke={shadow} strokeOpacity="0.85" strokeWidth="0.95" />
          <polyline points={points} stroke={detail} strokeOpacity="0.46" strokeWidth="0.045" strokeDasharray="0.24 0.31" />
          {[path[0], path[path.length - 1]].map(({ x, y }, endpoint) => <rect key={endpoint} x={x - 0.35} y={y - 0.35}
            width="0.7" height="0.7" fill={shadow} stroke={detail} strokeOpacity="0.6" strokeWidth="0.045"
            transform={`rotate(45 ${x} ${y})`} />)}
        </g>;
      })}
    </g>
  </svg>;
}
