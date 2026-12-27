import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensurePlayer, ensureTables, getSql } from './_db.js';
import { getAuthPlayerId } from './_auth.js';
import { ApiError, getErrorMessage } from './_errors.js';
import { randomInt } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { BASE_PLANTS_CONFIG } from '../src/td/plants.js';
import { createWeeklyDamageTasks, GARDEN_HARVEST_REWARD, WEEKLY_DAMAGE_REWARD, type DamageTask, type TaskReward } from '../shared/tasks.js';
import { getTaskWeekKey, MAX_REPORTED_DAMAGE, type BattleDamageReport } from '../shared/taskDamage.js';

type Reward = TaskReward;
type TaskState = { complete: boolean; claimed: boolean };
type TaskProgress = {
  dailyKey: string;
  signIn: TaskState;
  levelClear: TaskState;
  chestOpen: TaskState;
  gardenHarvest: { count: number; claimed: boolean };
  weeklyKey: string;
  weeklyDamage: DamageTask[];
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
    gardenHarvest: { count: 0, claimed: false },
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
  const raw = isRecord(value) ? value : {};
  const weeklyKey = getTaskWeekKey();
  const validWeekly = raw.weeklyKey === weeklyKey && Array.isArray(raw.weeklyDamage) && raw.weeklyDamage.length === 2
    && raw.weeklyDamage.every(task => isRecord(task) && typeof task.plant === 'string'
      && Object.prototype.hasOwnProperty.call(BASE_PLANTS_CONFIG, task.plant) && typeof task.target === 'number' && task.target > 0
      && typeof task.progress === 'number' && Number.isFinite(task.progress) && task.progress >= 0 && typeof task.claimed === 'boolean')
    && new Set(raw.weeklyDamage.map(task => (task as DamageTask).plant)).size === 2;
  const weeklyDamage = validWeekly ? (raw.weeklyDamage as DamageTask[]).map(task => ({ ...task })) : createWeeklyDamageTasks(randomInt);
  if (raw.dailyKey !== dailyKey) return { dailyKey, ...freshDaily(), weeklyKey, weeklyDamage };
  const harvest = isRecord(raw.gardenHarvest) ? raw.gardenHarvest : {};
  return {
    dailyKey,
    signIn: readState(raw.signIn, true),
    levelClear: readState(raw.levelClear),
    chestOpen: readState(raw.chestOpen),
    gardenHarvest: { count: Math.max(0, Math.min(3, Number(harvest.count) || 0)), claimed: readBoolean(harvest.claimed) },
    weeklyKey, weeklyDamage,
  };
}

function taskPayload(progress: TaskProgress) {
  return {
    daily: [
      { id: 'dailySignIn', title: '每日签到', progress: progress.signIn.claimed ? 1 : 0, target: 1, complete: true, claimed: progress.signIn.claimed, claimLabel: '签到', reward: { coins: 1000, coinsMax: 2000, experience: 0, diamonds: 0 } },
      { id: 'levelClear', title: '任意通关一个关卡', progress: progress.levelClear.complete ? 1 : 0, target: 1, complete: progress.levelClear.complete, claimed: progress.levelClear.claimed, reward: { coins: 500, experience: 0, diamonds: 0 } },
      { id: 'chestOpen', title: '打开一个宝箱', progress: progress.chestOpen.complete ? 1 : 0, target: 1, complete: progress.chestOpen.complete, claimed: progress.chestOpen.claimed, reward: { coins: 500, experience: 0, diamonds: 0 } },
      { id: 'gardenHarvest', title: '花园收获3个种子', progress: progress.gardenHarvest.count, target: 3,
        complete: progress.gardenHarvest.count >= 3, claimed: progress.gardenHarvest.claimed, reward: GARDEN_HARVEST_REWARD },
    ],
    weekly: progress.weeklyDamage.map((task, index) => ({ id: 'weeklyDamage' + index,
      title: '使用' + BASE_PLANTS_CONFIG[task.plant].name + '造成伤害', progress: Math.floor(task.progress), target: task.target,
      complete: task.progress >= task.target, claimed: task.claimed, reward: WEEKLY_DAMAGE_REWARD })),
    dailyKey: progress.dailyKey, weeklyKey: progress.weeklyKey,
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

async function getWallet(playerId: string) {
  const sql = getSql();
  const rows = await sql`SELECT coins, diamonds, experience FROM player_wallet WHERE player_id=${playerId}`;
  return { coins: Number(rows[0]?.coins ?? 0), diamonds: Number(rows[0]?.diamonds ?? 0), experience: Number(rows[0]?.experience ?? 0) };
}

async function mutateTasks(playerId: string, change: (progress: TaskProgress) => Reward | null,
  battle?: { table: 'campaign_runs' | 'endless_mode_claims'; runId: string }) {
  const sql = getSql();
  await sql`INSERT INTO player_task_progress(player_id,progress) VALUES (${playerId},'{}'::jsonb) ON CONFLICT(player_id) DO NOTHING`;
  // Optimistic comparison prevents losing another task event. The wallet lock
  // and conditional writes put the claim flag and its reward in one transaction.
  for (let attempt=0; attempt<5; attempt++) {
    const rows = await sql`SELECT progress FROM player_task_progress WHERE player_id=${playerId}`;
    const original = rows[0]?.progress ?? {};
    const parsedOriginal = typeof original === 'string' ? JSON.parse(original) : original;
    const progress = normalizeProgress(parsedOriginal);
    if (battle) {
      const rows = await sql.query('SELECT task_recorded FROM ' + battle.table + ' WHERE player_id=$1 AND run_id=$2', [playerId, battle.runId]);
      if (!rows.length || readBoolean(rows[0].task_recorded)) return taskPayload(progress);
    }
    const reward = change(progress);
    if (!battle && !reward && isDeepStrictEqual(progress, parsedOriginal)) return taskPayload(progress);
    const battleGuard = battle ? 'AND EXISTS (SELECT 1 FROM ' + battle.table
      + ' WHERE player_id=$1::text AND run_id=$7::text AND task_recorded=FALSE AND '
      + (battle.table === 'campaign_runs' ? 'completed=TRUE' : "claim_status='complete'") + ')' : '';
    const recordedQuery = battle ? 'UPDATE ' + battle.table + ' SET task_recorded=TRUE, task_report=NULL WHERE player_id=$1::text AND run_id=$7::text'
      + ' AND EXISTS (SELECT 1 FROM saved) RETURNING player_id' : 'SELECT player_id FROM saved';
    const results = await sql.transaction(tx => [
      tx`SELECT player_id FROM player_wallet WHERE player_id=${playerId} FOR UPDATE`,
      tx.query(`WITH saved AS (
          UPDATE player_task_progress SET progress=$3::jsonb,updated_at=NOW()
          WHERE player_id=$1::text AND progress=$2::jsonb ${battleGuard} RETURNING player_id
        ), recorded AS (
          ${recordedQuery}
        ), credited AS (
          UPDATE player_wallet SET coins=coins+$4::bigint,experience=experience+$5::bigint,diamonds=diamonds+$6::numeric,updated_at=NOW()
          FROM saved WHERE player_wallet.player_id=saved.player_id
          RETURNING player_wallet.player_id
        ) SELECT player_id FROM credited`,
      [playerId, typeof original === 'string' ? original : JSON.stringify(original), JSON.stringify(progress),
        reward?.coins ?? 0, reward?.experience ?? 0, reward?.diamonds ?? 0, ...(battle ? [battle.runId] : [])]),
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

export function parseBattleDamageReport(value: unknown): BattleDamageReport | null {
  if (!isRecord(value) || !isRecord(value.plantDamage) || typeof value.damageWeekKey !== 'string'
    || !/^\d{4}-\d{2}-\d{2}$/.test(value.damageWeekKey) || typeof value.gameTime !== 'number'
    || !Number.isFinite(value.gameTime) || value.gameTime < 0 || value.gameTime > 1e9) return null;
  const entries = Object.entries(value.plantDamage);
  if (entries.length > Object.keys(BASE_PLANTS_CONFIG).length || !entries.every(([plant, damage]) =>
    Object.prototype.hasOwnProperty.call(BASE_PLANTS_CONFIG, plant) && typeof damage === 'number' && Number.isFinite(damage) && damage >= 0 && damage <= MAX_REPORTED_DAMAGE)) return null;
  return { plantDamage: value.plantDamage, damageWeekKey: value.damageWeekKey, gameTime: value.gameTime } as BattleDamageReport;
}

export async function recordBattleTaskDamage(playerId: string, runId: string, mode: 'campaign' | 'endless') {
  const sql = getSql();
  const table = mode === 'campaign' ? 'campaign_runs' : 'endless_mode_claims';
  const rows = await sql.query('SELECT task_report, task_recorded FROM ' + table + ' WHERE player_id=$1 AND run_id=$2', [playerId, runId]);
  if (!rows.length) return false;
  if (readBoolean(rows[0].task_recorded)) return true;
  const report = parseBattleDamageReport(rows[0].task_report);
  if (!report) return false;
  await mutateTasks(playerId, progress => {
    if (report.damageWeekKey === progress.weeklyKey) for (const task of progress.weeklyDamage) {
      task.progress = Math.min(task.target, task.progress + (report.plantDamage[task.plant] ?? 0));
    }
    if (mode === 'campaign' && isRecord(rows[0].task_report) && rows[0].task_report.victory === true) progress.levelClear.complete = true;
    return null;
  }, { table, runId });
  return true;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    await ensureTables();
    const playerId = getRequiredPlayerId(req, res);
    if (!playerId) return;
    await ensurePlayer(playerId);
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'GET') {
      const [payload, wallet] = await Promise.all([mutateTasks(playerId, () => null), getWallet(playerId)]);
      return res.json({ ...payload, wallet });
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
        } else if (taskId === 'gardenHarvest' && progress.gardenHarvest.count >= 3 && !progress.gardenHarvest.claimed) {
          progress.gardenHarvest.claimed = true;
          reward = GARDEN_HARVEST_REWARD;
        } else if (taskId === 'weeklyDamage0' || taskId === 'weeklyDamage1') {
          const task = progress.weeklyDamage[taskId === 'weeklyDamage0' ? 0 : 1];
          if (task.progress >= task.target && !task.claimed) { task.claimed = true; reward = WEEKLY_DAMAGE_REWARD; }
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
