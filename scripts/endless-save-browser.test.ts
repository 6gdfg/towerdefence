import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createEndlessSnapshot, type EndlessCloudSave } from '../shared/endlessSave';
import { PLANT_ITEM_IDS, ELEMENT_ITEM_IDS } from '../shared/unlocks';
import { useTDStore } from '../src/td/store';
import { buildInitialEndlessWaves } from '../src/td/funModes';
import { MAPS, getPlantGrid } from '../src/td/maps';

const modulePath = process.env.TD_TEST_PLAYWRIGHT;
const options = { skip: !modulePath };
const baseUrl = process.env.TD_TEST_URL ?? 'http://localhost:5176';
let browser: any;
before(async () => {
  if (!modulePath) return;
  const { chromium } = await import(pathToFileURL(modulePath).href);
  browser = await chromium.launch({ headless: true, executablePath: process.env.TD_TEST_CHROMIUM });
  await mkdir('node_modules/.endless-test-tools/screenshots', { recursive: true });
});
after(async () => { await browser?.close(); });

function seedSave(): EndlessCloudSave {
  const map = MAPS.find(map => map.id === 1)!;
  useTDStore.getState().loadLevel({ startGold: 500, lives: 15, waves: buildInitialEndlessWaves() },
    { path: map.path, size: map.size, roadWidthCells: map.roadWidthCells, plantGrid: getPlantGrid(map) }, {
      mode: 'endless', autoStartFirstWave: true, firstWaveDelaySec: 10, allowedPlants: ['bottleGrass'], allowedElements: [],
    });
  return { runId: 'endless_00000000-0000-4000-8000-000000000008', revision: 1,
    savedAt: '2026-12-22T02:00:00.000Z', snapshot: createEndlessSnapshot(useTDStore.getState()) };
}

async function openApp(width: number, height: number, seeded: EndlessCloudSave | null = null) {
  const phone = width < 1000;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: phone, isMobile: phone,
    reducedMotion: 'reduce', ...(phone ? { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1' } : {}) });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  let save = seeded;
  let revision = seeded?.revision ?? 0;
  let runId = seeded?.runId ?? '';
  let failSave = false;
  const actions: any[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error: Error) => errors.push(error.message));
  page.on('dialog', (dialog: any) => dialog.accept());
  await page.addInitScript(() => {
    localStorage.setItem('td_token', 'endless-test-token');
    localStorage.setItem('td_player_id', 'endless-test-player');
    localStorage.setItem('td_username', 'endless-test');
  });
  await page.route('**/src/App.tsx*', async (route: any) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) + '\nwindow.__endlessAppStore = useTDStore;' });
  });
  await page.route('**/api/**', async (route: any) => {
    const request = route.request();
    const action = request.method() === 'POST' ? request.postDataJSON() : null;
    if (action) actions.push(action);
    let status = 200;
    let data: any = { unlocked: 48, coins: 9999, diamonds: 5, experience: 20, chests: [], stars: { L1: 3 },
      fullHealthClears: {}, atClears: {}, unlockedItems: [...PLANT_ITEM_IDS, ...ELEMENT_ITEM_IDS],
      towerLevels: Object.fromEntries([...PLANT_ITEM_IDS, ...ELEMENT_ITEM_IDS].map(id => [id, 10])) };
    if (new URL(request.url()).pathname === '/api/announcement') data = { seen: true };
    else if (action?.action === 'getNextNotification') data = { notification: null };
    else if (action?.action === 'getEndlessSave') data = { ok: true, save };
    else if (action?.action === 'startEndlessRun') {
      runId = 'endless_00000000-0000-4000-8000-000000000001'; revision = 0; save = null;
      data = { ok: true, runId, revision };
    } else if (action?.action === 'saveEndlessRun') {
      if (failSave) { status = 503; data = { error: '存档服务暂不可用' }; }
      else {
        revision++;
        save = { runId, revision, savedAt: '2026-12-22T03:00:00.000Z', snapshot: action.snapshot };
        data = { ok: true, revision, savedAt: save.savedAt };
      }
    } else if (action?.action === 'resumeEndlessRun') {
      revision++; save = { ...save!, revision }; data = { ok: true, save };
    } else if (action?.action === 'claimEndlessReward') {
      save = null; data = { ok: true, wavesCleared: action.wavesCleared, rewardCoins: action.wavesCleared * 100, chestTypes: [] };
    } else if (action?.action === 'abandonEndlessRun') { save = null; data = { ok: true }; }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '趣味模式', exact: true }).click();
  return { context, page, errors, actions, getSave: () => save, failSave: (fail: boolean) => { failSave = fail; } };
}

for (const [width, height] of [[1440, 900], [844, 390]]) {
  test(`cloud save, reload, paused resume and automatic end cleanup at ${width}x${height}`, options, async () => {
    const app = await openApp(width, height);
    const { context, page, actions, errors } = app;
    try {
      await page.getByRole('button', { name: '选择卡组', exact: true }).click();
      await page.getByRole('button', { name: '开始', exact: true }).click();
      await page.locator('.game-map-svg').waitFor();
      await page.evaluate(() => {
        const store = (window as any).__endlessAppStore;
        store.setState({ running: false, gold: 1777, lives: 12 });
        store.getState().placeTower('bottleGrass', store.getState().plantGrid[0]);
      });
      app.failSave(true);
      await page.getByRole('button', { name: '保存无尽进度', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: '无尽存档', exact: true });
      await dialog.waitFor();
      await page.screenshot({ path: `node_modules/.endless-test-tools/screenshots/save-${width}.png` });
      await dialog.getByRole('alert').filter({ hasText: '存档服务暂不可用' }).waitFor();
      assert.equal(app.getSave(), null);
      assert.equal(await page.locator('.game-map-svg').count(), 1);
      assert.equal(await dialog.getByRole('button', { name: '返回趣味模式', exact: true }).count(), 0);
      app.failSave(false);
      await dialog.getByRole('button', { name: '重试保存', exact: true }).click();
      await dialog.getByRole('status').filter({ hasText: '存档已保存。' }).waitFor();
      assert.equal(app.getSave()?.snapshot.state.gold, 1697);
      assert.equal(app.getSave()?.snapshot.state.towers.length, 1);
      assert.equal(await dialog.getByRole('button', { name: '保存', exact: true }).count(), 0);
      assert.equal(await dialog.getByRole('button', { name: '重试保存', exact: true }).count(), 0);
      assert.equal(await dialog.getByRole('button', { name: '保存并退出', exact: true }).count(), 0);
      assert.equal(await dialog.getByRole('button').count(), 2);
      const savesBeforeExit = actions.filter(action => action.action === 'saveEndlessRun').length;
      await page.screenshot({ path: `node_modules/.endless-test-tools/screenshots/saved-${width}.png` });
      await dialog.getByRole('button', { name: '返回趣味模式', exact: true }).click();
      await page.getByRole('button', { name: '选择卡组', exact: true }).waitFor();
      assert.equal(actions.filter(action => action.action === 'saveEndlessRun').length, savesBeforeExit);
      assert.equal(actions.some(action => action.action === 'abandonEndlessRun'), false);
      const saved = app.getSave()!;
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: '趣味模式', exact: true }).click();
      await page.getByRole('button', { name: '选择卡组', exact: true }).click();
      const prompt = page.getByRole('dialog', { name: '发现无尽存档', exact: true });
      await prompt.waitFor();
      assert.ok(await prompt.getByText('保存时间：', { exact: false }).count());
      const rect = await prompt.boundingBox();
      assert.ok(rect && rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= width + 1 && rect.y + rect.height <= height + 1);
      await page.screenshot({ path: `node_modules/.endless-test-tools/screenshots/prompt-${width}.png` });
      await prompt.getByRole('button', { name: '继续挑战', exact: true }).click();
      await page.locator('.game-map-svg').waitFor();
      await page.locator('.stage-container-idle .game-shell').waitFor();
      const resumed = await page.evaluate(() => {
        const state = (window as any).__endlessAppStore.getState();
        return { gameTime: state.gameTime, gold: state.gold, lives: state.lives, mapId: state.activeMapId,
          running: state.running, towers: state.towers, levels: state.towerLevelMap };
      });
      assert.equal(resumed.gameTime, saved.snapshot.state.gameTime);
      assert.equal(resumed.gold, saved.snapshot.state.gold);
      assert.equal(resumed.lives, 12);
      assert.equal(resumed.mapId, saved.snapshot.mapId);
      assert.equal(resumed.running, false);
      assert.deepEqual(resumed.towers, saved.snapshot.state.towers);
      assert.deepEqual(resumed.levels, saved.snapshot.state.towerLevelMap);
      await page.screenshot({ path: `node_modules/.endless-test-tools/screenshots/resumed-${width}.png` });
      await page.evaluate(() => (window as any).__endlessAppStore.setState({ lives: 0 }));
      await page.waitForFunction(() => !localStorage.getItem('td_endless_pending:endless-test-player'));
      await page.getByText('击退 0 波', { exact: false }).waitFor();
      assert.equal(app.getSave(), null);
      assert.equal(actions.filter(action => action.action === 'claimEndlessReward').length, 1);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
}

test('choosing a new run preserves the save until cards are confirmed and sends its revision', options, async () => {
  const original = seedSave();
  const app = await openApp(1280, 800, original);
  try {
    await app.page.getByRole('button', { name: '选择卡组', exact: true }).click();
    await app.page.getByRole('button', { name: '开始新局', exact: true }).click();
    await app.page.getByRole('button', { name: '开始', exact: true }).waitFor();
    assert.deepEqual(app.getSave(), original);
    await app.page.getByRole('button', { name: '返回', exact: true }).click();
    await app.page.getByRole('button', { name: '选择卡组', exact: true }).click();
    await app.page.getByRole('button', { name: '开始新局', exact: true }).click();
    await app.page.getByRole('button', { name: '开始', exact: true }).click();
    await app.page.locator('.game-map-svg').waitFor();
    const started = app.actions.find(action => action.action === 'startEndlessRun');
    assert.equal(started.replaceRunId, original.runId);
    assert.equal(started.replaceRevision, original.revision);
    assert.equal(app.getSave(), null);
    assert.deepEqual(app.errors, []);
  } finally { await app.context.close(); }
});

test('local playtest saves to the real local database without auth or mocked APIs and resumes after reload', options, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors: string[] = [];
  const remoteCalls: string[] = [];
  page.on('pageerror', (error: Error) => errors.push(error.message));
  page.on('request', (request: any) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) remoteCalls.push(request.url());
  });
  await page.route('**/src/App.tsx*', async (route: any) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) + '\nwindow.__localEndlessStore = useTDStore;' });
  });
  let runId: string | undefined;
  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '本地测试无尽存档', exact: true }).click();
    await page.getByRole('button', { name: '选择卡组', exact: true }).click();
    await page.getByRole('button', { name: '开始', exact: true }).click();
    await page.locator('.stage-container-idle .game-map-svg').waitFor();
    await page.evaluate(() => {
      const store = (window as any).__localEndlessStore;
      store.setState({ running: false });
      store.getState().placeTower('bottleGrass', store.getState().plantGrid[0]);
    });
    await page.getByRole('button', { name: '保存无尽进度', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '无尽存档', exact: true });
    await dialog.getByRole('status').filter({ hasText: '存档已保存。' }).waitFor();
    const readSave = async () => (await context.request.post(baseUrl + '/__td_playtest/endless', {
      headers: { 'X-TD-Local-Playtest': '1' }, data: { action: 'getEndlessSave' },
    })).json();
    const saved = (await readSave()).save;
    runId = saved.runId;
    assert.equal(saved.snapshot.state.gold, 420);
    assert.equal(saved.snapshot.state.towers[0].level, 10);
    assert.equal(saved.snapshot.state.availablePlants.length, 10);
    await page.screenshot({ path: 'node_modules/.endless-test-tools/screenshots/local-save.png' });
    await dialog.getByRole('button', { name: '返回趣味模式', exact: true }).click();
    await page.getByRole('button', { name: '选择卡组', exact: true }).waitFor();
    const beforeReload = (await readSave()).save;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '本地测试无尽存档', exact: true }).click();
    await page.getByRole('button', { name: '选择卡组', exact: true }).click();
    await page.getByRole('dialog', { name: '发现无尽存档', exact: true }).waitFor();
    await page.getByRole('button', { name: '继续挑战', exact: true }).click();
    await page.locator('.stage-container-idle .game-map-svg').waitFor();
    const restored = await page.evaluate(() => {
      const state = (window as any).__localEndlessStore.getState();
      return { time: state.gameTime, gold: state.gold, running: state.running, towers: state.towers };
    });
    assert.equal(restored.time, beforeReload.snapshot.state.gameTime);
    assert.equal(restored.gold, 420);
    assert.equal(restored.running, false);
    assert.deepEqual(restored.towers, beforeReload.snapshot.state.towers);
    await page.getByRole('button', { name: '保存无尽进度', exact: true }).click();
    await page.getByRole('dialog', { name: '无尽存档', exact: true }).getByRole('status').waitFor();
    assert.equal((await readSave()).save.runId, runId);
    assert.deepEqual(remoteCalls, []);
    assert.deepEqual(errors, []);
  } finally {
    if (runId) await context.request.post(baseUrl + '/__td_playtest/endless', {
      headers: { 'X-TD-Local-Playtest': '1' }, data: { action: 'abandonEndlessRun', runId },
    });
    await context.close();
  }
});
