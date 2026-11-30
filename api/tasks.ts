import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensurePlayer, ensureTables, getSql } from './_db.js';
import { getAuthPlayerId } from './_auth.js';
import { ApiError, getErrorMessage } from './_errors.js';

type Reward = { coins: number; coinsMax?: number; experience: number; diamonds: number };
type TaskState = { complete: boolean; claimed: boolean };
type TaskProgress = {
  dailyKey: string;
  signIn: TaskState;
  levelClear: TaskState;
  chestOpen: TaskState;
};

export type PlayerTaskEvent = 'levelClear' | 'chestOpen';

function getBeijingDay() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function freshDaily() {
  return {
    signIn: { complete: true, claimed: false },
    levelClear: { complete: false, claimed: false },
    chestOpen: { complete: false, claimed: false },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readBoolean(value: unknown) {
  return value === true || value === 'true' || value === 1;
}

function readState(value: unknown, complete = false): TaskState {
  const raw = isRecord(value) ? value : {};
  return { complete: complete || readBoolean(raw.complete), claimed: readBoolean(raw.claimed) };
}

function normalizeProgress(value: unknown): TaskProgress {
  const dailyKey = getBeijingDay();
  if (!isRecord(value) || value.dailyKey !== dailyKey) return { dailyKey, ...freshDaily() };
  return {
    dailyKey,
    signIn: readState(value.signIn, true),
    levelClear: readState(value.levelClear),
    chestOpen: readState(value.chestOpen),
  };
}

function taskPayload(progress: TaskProgress) {
  return {
    daily: [
      { id: 'dailySignIn', title: '每日签到', progress: progress.signIn.claimed ? 1 : 0, target: 1, complete: true, claimed: progress.signIn.claimed, claimLabel: '签到', reward: { coins: 1000, coinsMax: 2000, experience: 0, diamonds: 0 } },
      { id: 'levelClear', title: '任意通关一个关卡', progress: progress.levelClear.complete ? 1 : 0, target: 1, complete: progress.levelClear.complete, claimed: progress.levelClear.claimed, reward: { coins: 500, experience: 0, diamonds: 0 } },
      { id: 'chestOpen', title: '打开一个宝箱', progress: progress.chestOpen.complete ? 1 : 0, target: 1, complete: progress.chestOpen.complete, claimed: progress.chestOpen.claimed, reward: { coins: 500, experience: 0, diamonds: 0 } },
    ],
    weekly: [],
  };
}

function getRequiredPlayerId(req: VercelRequest, res: VercelResponse) {
  const playerId = getAuthPlayerId(req);
  if (!playerId) {
    res.status(401).json({ error: 'unauthorized' });
    return null;
  }
  return playerId;
}

async function readProgress(playerId: string) {
  const sql = getSql();
  const rows = await sql`SELECT progress FROM player_task_progress WHERE player_id=${playerId}`;
  const stored = rows[0]?.progress;
  const raw = typeof stored === 'string'
    ? (() => { try { return JSON.parse(stored); } catch { return null; } })()
    : stored;
  return normalizeProgress(raw);
}

async function getWallet(playerId: string) {
  const sql = getSql();
  const rows = await sql`SELECT coins, diamonds, experience FROM player_wallet WHERE player_id=${playerId}`;
  return { coins: Number(rows[0]?.coins ?? 0), diamonds: Number(rows[0]?.diamonds ?? 0), experience: Number(rows[0]?.experience ?? 0) };
}

async function mutateTasks(playerId: string, change: (progress: TaskProgress) => Reward | null) {
  const sql = getSql();
  await sql`INSERT INTO player_task_progress(player_id,progress) VALUES (${playerId},'{}'::jsonb) ON CONFLICT(player_id) DO NOTHING`;
  // Optimistic comparison prevents losing another task event. The wallet lock
  // and conditional writes put the claim flag and its reward in one transaction.
  for (let attempt=0; attempt<5; attempt++) {
    const rows = await sql`SELECT progress FROM player_task_progress WHERE player_id=${playerId}`;
    const original = rows[0]?.progress ?? {};
    const progress = normalizeProgress(typeof original === 'string' ? JSON.parse(original) : original);
    const reward = change(progress);
    const results = await sql.transaction(tx => [
      tx`SELECT player_id FROM player_wallet WHERE player_id=${playerId} FOR UPDATE`,
      tx.query(`WITH saved AS (
          UPDATE player_task_progress SET progress=$3::jsonb,updated_at=NOW()
          WHERE player_id=$1::text AND progress=$2::jsonb RETURNING player_id
        ), credited AS (
          UPDATE player_wallet SET coins=coins+$4::bigint,experience=experience+$5::bigint,diamonds=diamonds+$6::numeric,updated_at=NOW()
          FROM saved WHERE player_wallet.player_id=saved.player_id
          RETURNING player_wallet.player_id
        ) SELECT player_id FROM credited`,
      [playerId, typeof original === 'string' ? original : JSON.stringify(original), JSON.stringify(progress),
        reward?.coins ?? 0, reward?.experience ?? 0, reward?.diamonds ?? 0]),
    ]) as unknown[][];
    if (results[1].length) return { ...taskPayload(progress), ...(reward ? { claimedReward: reward } : {}) };
  }
  throw new ApiError(409, '任务状态已变化，请重试。');
}

export async function recordPlayerTaskEvent(playerId: string, event: PlayerTaskEvent) {
  await mutateTasks(playerId, progress => {
    (event === 'levelClear' ? progress.levelClear : progress.chestOpen).complete = true;
    return null;
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    await ensureTables();
    const playerId = getRequiredPlayerId(req, res);
    if (!playerId) return;
    await ensurePlayer(playerId);

    if (req.method === 'GET') {
      const [progress, wallet] = await Promise.all([readProgress(playerId), getWallet(playerId)]);
      return res.json({ ...taskPayload(progress), wallet });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'method' });

    const action = req.body?.action;
    if (action === 'claim') {
      const taskId = req.body?.taskId;
      const payload = await mutateTasks(playerId, progress => {
        let reward: Reward | null = null;
        if (taskId === 'dailySignIn' && !progress.signIn.claimed) {
          progress.signIn.claimed = true;
          reward = { coins: Math.floor(Math.random() * 1001) + 1000, experience: 0, diamonds: 0 };
        } else if (taskId === 'levelClear' && progress.levelClear.complete && !progress.levelClear.claimed) {
          progress.levelClear.claimed = true;
          reward = { coins: 500, experience: 0, diamonds: 0 };
        } else if (taskId === 'chestOpen' && progress.chestOpen.complete && !progress.chestOpen.claimed) {
          progress.chestOpen.claimed = true;
          reward = { coins: 500, experience: 0, diamonds: 0 };
        }
        if (!reward) throw new ApiError(400, 'task unavailable');
        return reward;
      });
      return res.json({ ...payload, wallet: await getWallet(playerId) });
    }

    return res.status(400).json({ error: 'bad action' });
  } catch (error: unknown) {
    if (!(error instanceof ApiError)) console.error(error);
    return res.status(error instanceof ApiError ? error.status : 500).json({ error: getErrorMessage(error) });
  }
}
