import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import { localEndlessPlugin } from './localEndlessPlugin';
import { createEndlessSnapshot } from '../shared/endlessSave';
import { buildInitialEndlessWaves } from '../src/td/funModes';
import { MAPS, getPlantGrid } from '../src/td/maps';
import { useTDStore } from '../src/td/store';

test('local endless middleware persists a real SQL save across server restarts and rejects non-test actions', async () => {
  const dataDir = await mkdtemp(path.resolve('node_modules/.local-endless-test-'));
  const startServer = async () => {
    const server = await createServer({ configFile: false, root: process.cwd(), appType: 'custom',
      cacheDir: 'node_modules/.vite-local-endless-tests', plugins: [localEndlessPlugin(dataDir)],
      server: { host: '127.0.0.1', port: 0 }, optimizeDeps: { noDiscovery: true, include: [] } });
    await server.listen();
    const address = server.httpServer!.address();
    assert.ok(address && typeof address !== 'string');
    const url = `http://127.0.0.1:${address.port}/__td_playtest/endless`;
    return { server, url };
  };
  const post = async (url: string, body: Record<string, unknown>) => {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TD-Local-Playtest': '1' }, body: JSON.stringify(body) });
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data));
    return data;
  };
  let active = await startServer();
  try {
    assert.equal((await fetch(active.url, { method: 'POST', body: '{}' })).status, 403);
    assert.equal((await fetch(active.url, { method: 'POST', headers: { 'X-TD-Local-Playtest': '1', Origin: 'https://invalid.example' }, body: '{}' })).status, 403);
    assert.equal((await fetch(active.url, { method: 'POST', headers: { 'X-TD-Local-Playtest': '1' }, body: JSON.stringify({ action: 'deleteAccount' }) })).status, 400);
    const started = await post(active.url, { action: 'startEndlessRun' });
    const map = MAPS.find(map => map.id === 1)!;
    useTDStore.getState().loadLevel({ startGold: 500, lives: 15, waves: buildInitialEndlessWaves() },
      { path: map.path, size: map.size, roadWidthCells: map.roadWidthCells, plantGrid: getPlantGrid(map) }, {
        mode: 'endless', allowedPlants: ['bottleGrass'], allowedElements: [], autoStartFirstWave: true, firstWaveDelaySec: 10,
      });
    const snapshot = createEndlessSnapshot(useTDStore.getState());
    const saved = await post(active.url, { action: 'saveEndlessRun', runId: started.runId, revision: 0, snapshot });
    assert.equal(saved.revision, 1);
    await active.server.close();
    active = await startServer();
    const loaded = await post(active.url, { action: 'getEndlessSave' });
    assert.equal(loaded.save.runId, started.runId);
    assert.equal(loaded.save.revision, 1);
    assert.deepEqual(loaded.save.snapshot, snapshot);
    assert.equal(loaded.save.compatible, true);
    const resumed = await post(active.url, { action: 'resumeEndlessRun', runId: started.runId, revision: 1 });
    assert.equal(resumed.save.revision, 2);
    await post(active.url, { action: 'abandonEndlessRun', runId: started.runId });
    assert.equal((await post(active.url, { action: 'getEndlessSave' })).save, null);
  } finally { await active.server.close(); }
});
