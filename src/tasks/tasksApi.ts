import { getToken } from '../td/authProgress';
import { readApiJson, requestApiJson } from '../td/apiClient';
import type { TaskId } from '../../shared/tasks';

export type TaskReward = { coins: number; coinsMax?: number; experience: number; diamonds: number };

export type PlayerTask = {
  id: TaskId;
  title: string;
  progress: number;
  target: number;
  complete: boolean;
  claimed: boolean;
  claimLabel?: string;
  reward: TaskReward;
};

export type TasksPayload = {
  daily: PlayerTask[];
  weekly: PlayerTask[];
  wallet: { coins: number; diamonds: number; experience: number };
};

async function postTasks<T>(body: unknown, fallback: string) {
  const token = getToken();
  if (!token) throw new Error('请先登录账号');
  return requestApiJson<T>('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  }, fallback);
}

export async function fetchTasks() {
  const token = getToken();
  if (!token) throw new Error('请先登录账号');
  const response = await fetch('/api/tasks', { headers: { Authorization: `Bearer ${token}` } });
  return readApiJson<TasksPayload>(response, '任务加载失败');
}

export function claimTask(taskId: PlayerTask['id']) {
  return postTasks<TasksPayload>({ action: 'claim', taskId }, '任务领取失败');
}
