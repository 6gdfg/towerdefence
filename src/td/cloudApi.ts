import { getToken, getUsername } from './authProgress';
import { readApiJson, requestApiJson } from './apiClient';
import type { EndlessCloudSave, EndlessSnapshot } from '../../shared/endlessSave';
import type { BattleDamageReport } from '../../shared/taskDamage';

export type ChestOpenResult = {
  shards: Record<string, number>;
  plantShards: Record<string, number>;
  elementShards: Record<string, number>;
  coins: number;
  chestType: string;
  chestTypes?: Record<string, number>;
  openedCount?: number;
  plantSeeds?: number;
  chestSeeds?: number;
  newUnlocks?: string[];
};

async function postCloudAction<T>(url: string, body: Record<string, unknown>): Promise<T | null> {
  const token = getToken();
  if (!token) return null;

  return requestApiJson<T>(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  }, '云端操作失败');
}

export function startChestUnlock(chestId: string) {
  return postCloudAction<{ ok: boolean; readyAt?: string }>('/api/chest', { action: 'startUnlock', chestId });
}

export function openChestReward(chestId: string) {
  return postCloudAction<ChestOpenResult>('/api/chest', { action: 'open', chestId });
}

export function openAllReadyChests() {
  return postCloudAction<ChestOpenResult>('/api/chest', { action: 'openAll' });
}

export function skipChestUnlock(chestId: string, currency: 'diamonds' | 'coins' = 'diamonds') {
  return postCloudAction<{ ok: boolean; cost?: number; currency?: 'diamonds' | 'coins'; readyAt?: string }>('/api/chest', { action: 'skip', chestId, currency });
}

export function craftLegendaryChest() {
  return postCloudAction<{ ok: boolean; chestId: string; chestType: string }>('/api/chest', { action: 'craftLegendary' });
}

export type EndlessModeRewardResult = {
  ok: boolean;
  wavesCleared: number;
  rewardCoins: number;
  rewardExperience?: number;
  chestTypes: string[];
  chestInventoryFull?: boolean;
};

async function postEndlessAction<T>(body: Record<string, unknown>, localPlaytest = false): Promise<T | null> {
  if (localPlaytest && import.meta.env.DEV) {
    return requestApiJson<T>('/__td_playtest/endless', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TD-Local-Playtest': '1' }, body: JSON.stringify(body),
    }, '本地存档操作失败');
  }
  return postCloudAction<T>('/api/progress', body);
}

function pendingEndlessRewardKey(localPlaytest = false) {
  if (localPlaytest && import.meta.env.DEV) return 'td_endless_pending:local-playtest';
  return `td_endless_pending:${localStorage.getItem('td_player_id') || getUsername()}`;
}

export async function claimEndlessModeReward(runId: string, wavesCleared: number, localPlaytest = false, damageReport?: BattleDamageReport) {
  const key = pendingEndlessRewardKey(localPlaytest);
  const pending = JSON.stringify({ runId, wavesCleared, ...(damageReport ? { damageReport } : {}) });
  try { localStorage.setItem(key, pending); } catch { /* Storage may be disabled. */ }
  let result: EndlessModeRewardResult | null;
  try {
    result = await postEndlessAction<EndlessModeRewardResult>({ action: 'claimEndlessReward', runId, wavesCleared,
      ...(damageReport ? { damageReport } : {}) }, localPlaytest);
  } catch (cause) {
    if ((cause as { status?: number })?.status === 409) {
      try { if (localStorage.getItem(key) === pending) localStorage.removeItem(key); } catch { /* Storage may be disabled. */ }
    }
    throw cause;
  }
  if (result?.ok) {
    try {
      if (localStorage.getItem(key) === pending) localStorage.removeItem(key);
    } catch { /* The server already saved the reward. */ }
  }
  return result;
}

async function retryPendingEndlessReward(localPlaytest = false) {
  let pending: { runId?: unknown; wavesCleared?: unknown; damageReport?: BattleDamageReport } | null = null;
  try { pending = JSON.parse(localStorage.getItem(pendingEndlessRewardKey(localPlaytest)) || 'null'); } catch { /* Ignore invalid local cache. */ }
  if (typeof pending?.runId === 'string' && Number.isInteger(pending.wavesCleared)) {
    try {
      const settled = await claimEndlessModeReward(pending.runId, Number(pending.wavesCleared), localPlaytest, pending.damageReport);
      if (!settled?.ok) throw new Error('上一局奖励尚未结算，请稍后重试');
    } catch (cause) {
      if ((cause as { status?: number })?.status !== 409) throw cause;
    }
  }
}

export async function getEndlessCloudSave(localPlaytest = false) {
  await retryPendingEndlessReward(localPlaytest);
  const result = await postEndlessAction<{ ok: boolean; save: EndlessCloudSave | null }>({ action: 'getEndlessSave' }, localPlaytest);
  if (!result?.ok) throw new Error('无法读取无尽存档，请检查登录状态和网络。');
  return result.save;
}

export async function saveEndlessModeRun(runId: string, revision: number, snapshot: EndlessSnapshot, localPlaytest = false) {
  const result = await postEndlessAction<{ ok: boolean; revision: number; savedAt: string }>({
    action: 'saveEndlessRun', runId, revision, snapshot,
  }, localPlaytest);
  if (!result?.ok) throw new Error('存档未保存，请检查登录状态和网络。');
  return result;
}

export async function resumeEndlessModeRun(save: Pick<EndlessCloudSave, 'runId' | 'revision'>, localPlaytest = false) {
  const result = await postEndlessAction<{ ok: boolean; save: EndlessCloudSave }>({
    action: 'resumeEndlessRun', runId: save.runId, revision: save.revision,
  }, localPlaytest);
  if (!result?.ok) throw new Error('无法继续无尽挑战，请稍后重试。');
  return result.save;
}

export async function startEndlessModeRun(replaceSave?: Pick<EndlessCloudSave, 'runId' | 'revision'>, localPlaytest = false) {
  await retryPendingEndlessReward(localPlaytest);
  const result = await postEndlessAction<{ ok: boolean; runId: string; revision?: number }>({
    action: 'startEndlessRun', ...(replaceSave ? { replaceRunId: replaceSave.runId, replaceRevision: replaceSave.revision } : {}),
  }, localPlaytest);
  if (!result?.ok) throw new Error('无法开始无尽模式，请检查登录状态和网络');
  return result;
}

export function abandonEndlessModeRun(runId: string, localPlaytest = false) {
  return postEndlessAction<{ ok: boolean }>({ action: 'abandonEndlessRun', runId }, localPlaytest);
}

export function finishCampaignTaskRun(runId: string, damageReport: BattleDamageReport) {
  return postCloudAction<{ ok: boolean }>('/api/progress', { action: 'finishCampaignRun', runId, endLives: 0, damageReport });
}

export async function startCampaignModeRun(levelId: string, difficulty: string, challenges: string[], cards?: { plants: string[]; elements: string[] }) {
  const result = await postCloudAction<{ ok: boolean; runId: string }>('/api/progress', {
    action: 'startCampaignRun', levelId, difficulty, challenges, cards,
  });
  if (!result?.ok || typeof result.runId !== 'string') throw new Error('无法建立对局，请检查登录状态和网络。');
  return result;
}

export function upgradeCloudTower(towerType: string) {
  return postCloudAction<{ ok: boolean; towerType: string; level: number }>('/api/upgrade', { action: 'upgrade', towerType });
}

export async function deleteCloudAccount() {
  const result = await postCloudAction<{ ok: boolean }>('/api/progress', { action: 'deleteAccount', confirm: true });
  return result?.ok === true;
}

export type PlayerNotification = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
};

export async function getNextUnreadNotification(): Promise<PlayerNotification | null> {
  const data = await postCloudAction<{ notification?: PlayerNotification | null }>('/api/progress', { action: 'getNextNotification' });
  return data?.notification ?? null;
}

export async function markNotificationRead(notificationId: string) {
  const result = await postCloudAction<{ ok: boolean; marked?: boolean }>('/api/progress', {
    action: 'markNotificationRead',
    notificationId,
  });
  return result?.ok === true;
}


export async function hasReadReleaseAnnouncement(version: string) {
  const token = getToken();
  if (!token) return null;
  const response = await fetch(`/api/announcement?version=${encodeURIComponent(version)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) return null;
  const data = await readApiJson<{ seen?: boolean }>(response, 'Failed to load announcement');
  return data?.seen === true;
}

export async function acknowledgeReleaseAnnouncement(version: string) {
  const result = await postCloudAction<{ ok: boolean }>('/api/announcement', { version });
  return result?.ok === true;
}
