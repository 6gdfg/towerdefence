import type { Rank } from './scoring';

const marks = {
  A: 'M14 86 44 14h11l31 72H74L49.7 26 25 86Zm27-17 4-10h21l4 10Z',
  B: 'M15 14h11v28h29c8 0 13-3 13-10s-5-8-13-8H31l4-10h23c15 0 21 6 21 17 0 8-3 14-9 17 8 2 12 8 12 17 0 14-8 21-24 21H15Zm11 39v22h31c9 0 14-3 14-11 0-7-5-11-14-11Z',
  C: 'M29 14v61h53v11H29c-8 0-12-5-12-12V27c0-7 4-12 12-13Zm6 0h47v11H31Z',
  F: 'M17 14h11v72H17Zm17 0h47v11H30Zm-6 30h46v11H28Z',
  S: 'M33 14v30h37c8 0 13 5 13 13v17c0 8-5 12-13 12H19V75h49c3 0 4-1 4-4V59c0-3-1-4-4-4H33c-9 0-14-5-14-13V28c0-8 5-13 14-14Zm5 0h45v11H34Z',
  V: 'M12 14h12l21 56-5 12Zm60 0h12L54 86H42Z',
} as const;

const rankLabels = { phi: '金色 Phi', blueV: '蓝色 V', V: '白色 V' } as const;

export default function RankIcon({ rank }: { rank: Rank }) {
  const label = rank === 'phi' || rank === 'blueV' || rank === 'V' ? rankLabels[rank] : `评级 ${rank}`;
  return <span className={`result-rank result-rank-${rank}`} role="img" aria-label={label}>
    <svg viewBox="0 0 100 100" aria-hidden="true">
      {rank === 'phi' ? <>
        <path className="result-phi-outline" d="M50 3 99 50 50 97 1 50Z" />
        <path className="result-rank-mark" d="M25 18h12L26 56h18V28c0-9 5-14 14-14h13c9 0 14 5 14 14v27c0 8-5 13-13 13H55l4-11h12c3 0 3-1 3-4V29c0-3-1-4-4-4H59c-3 0-4 1-4 4v59H44V67H25c-7 0-11-6-9-13Z" />
      </> : <path className="result-rank-mark" d={marks[rank === 'blueV' ? 'V' : rank]} />}
    </svg>
  </span>;
}
