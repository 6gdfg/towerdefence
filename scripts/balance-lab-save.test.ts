import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer, normalizePath, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { balanceLabSavePlugin } from '../vite.config';
import { BALANCE_LAB_LEVEL_DRAFTS } from '../src/td/balanceDraft.generated';
import { applyLocalLevelDrafts, getLevelSpecForDifficulty, LEVELS } from '../src/td/levels';
import { getLevelDifficultyRatings } from '../src/td/levelRatings';
import { LEVEL_UNLOCK_REQUIREMENTS } from '../shared/unlocks';
import { stringifyLevelDraft } from '../shared/balanceLabDraft';
import { PLANT_TYPES, ELEMENT_TYPES } from '../src/td/appConfig';

const modulePath = process.env.TD_TEST_PLAYWRIGHT;
const workspace = resolve('.');
let testRoot: string;
let server: ViteDevServer;
let browser: any;
let url: string;

test('local draft synchronization replaces ratings, rules and unlocks while preserving shared indexes', () => {
  const originals = [...BALANCE_LAB_LEVEL_DRAFTS];
  const originalUnlocks = [...LEVEL_UNLOCK_REQUIREMENTS];
  const levels = LEVELS;
  const unlocks = LEVEL_UNLOCK_REQUIREMENTS;
  const draft = structuredClone(originals.find(draft => draft.sourceLevelId === 'L18' && draft.difficulty === 'EZ')!);
  assert.ok(draft);
  try {
    draft.rating = 12.3;
    draft.startGold = 1234;
    draft.unlockRewards = ['cactus'];
    draft.restrictions = { maxLevel: 4 };
    applyLocalLevelDrafts([draft]);
    assert.equal(LEVELS, levels);
    assert.equal(LEVEL_UNLOCK_REQUIREMENTS, unlocks);
    const level = LEVELS.find(level => level.id === 'L18')!;
    assert.equal(getLevelSpecForDifficulty(level, 'EZ').startGold, 1234);
    assert.deepEqual(getLevelSpecForDifficulty(level, 'EZ').restrictions, { maxLevel: 4 });
    assert.deepEqual(getLevelDifficultyRatings('L18', 18), { EZ: 12.3 });
    assert.deepEqual(getLevelDifficultyRatings('L17', 17), {});
    assert.deepEqual(LEVEL_UNLOCK_REQUIREMENTS, [{ level: 18, difficulty: 'EZ', star: 1, itemId: 'cactus' }]);
    applyLocalLevelDrafts([{ ...draft, restrictions: undefined, unlockRewards: [] }]);
    assert.equal(getLevelSpecForDifficulty(LEVELS.find(level => level.id === 'L18')!, 'EZ').restrictions, undefined);
    assert.deepEqual(LEVEL_UNLOCK_REQUIREMENTS, []);
  } finally {
    applyLocalLevelDrafts(originals);
    LEVEL_UNLOCK_REQUIREMENTS.splice(0, LEVEL_UNLOCK_REQUIREMENTS.length, ...originalUnlocks);
  }
});

before(async () => {
  if (!modulePath) return;
  await mkdir(join(workspace, 'artifacts'), { recursive: true });
  testRoot = await mkdtemp(join(workspace, 'artifacts/.lab-save-test-'));
  await mkdir(join(testRoot, 'src/td'), { recursive: true });
  await mkdir(join(testRoot, 'shared'), { recursive: true });
  const drafts = BALANCE_LAB_LEVEL_DRAFTS.map(draft => stringifyLevelDraft(draft)).join(',\n');
  await writeFile(join(testRoot, 'src/td/balanceDraft.generated.ts'), `export const BALANCE_LAB_LEVEL_DRAFTS = [${drafts}];`);
  await writeFile(join(testRoot, 'shared/unlockDraft.generated.ts'), 'export const GENERATED_LEVEL_UNLOCK_REQUIREMENTS = [];');
  const sourceRoot = normalizePath(workspace);
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="/@fs/${sourceRoot}/src/index.css"></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>`;
  await writeFile(join(testRoot, 'main.tsx'), `
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import App from '/@fs/${sourceRoot}/src/App.tsx';
    import {LEVELS, getLevelSpecForDifficulty} from '/@fs/${sourceRoot}/src/td/levels.ts';
    import {getLevelDifficultyRatings} from '/@fs/${sourceRoot}/src/td/levelRatings.ts';
    import {BALANCE_LAB_LEVEL_DRAFTS} from './src/td/balanceDraft.generated';
    import {GENERATED_LEVEL_UNLOCK_REQUIREMENTS} from './shared/unlockDraft.generated';
    window.__labInitialDraftCount = BALANCE_LAB_LEVEL_DRAFTS.length + GENERATED_LEVEL_UNLOCK_REQUIREMENTS.length;
    window.__labPageMarker = crypto.randomUUID();
    window.__labDraftEvents = 0;
    window.__labReadLevel = () => ({level:getLevelSpecForDifficulty(LEVELS[0], 'EZ'),rating:getLevelDifficultyRatings('L1',1).EZ});
    import.meta.hot.on('td:balance-drafts-updated', () => window.__labDraftEvents++);
    createRoot(document.getElementById('root')).render(<App />);
  `);
  server = await createServer({ configFile: false, root: testRoot, plugins: [react(), balanceLabSavePlugin(), { name: 'lab-save-fixture',
    configureServer(server) {
      server.middlewares.use('/__lab_hmr_fixture', (_req, res) => {
        void server.transformIndexHtml('/__lab_hmr_fixture', html).then(html => { res.setHeader('Content-Type', 'text/html'); res.end(html); });
      });
    },
  }],
    resolve: { alias: { react: join(workspace, 'node_modules/react'), 'react-dom': join(workspace, 'node_modules/react-dom') } },
    cacheDir: join(testRoot, '.vite'), server: { host: '127.0.0.1', port: 0, fs: { allow: [testRoot, workspace] } },
    optimizeDeps: { include: ['react', 'react-dom/client'] },
  });
  await server.listen();
  const address = server.httpServer!.address();
  assert.ok(address && typeof address !== 'string');
  url = `http://127.0.0.1:${address.port}`;
  const { chromium } = await import(pathToFileURL(modulePath).href);
  browser = await chromium.launch({ headless: true, executablePath: process.env.TD_TEST_CHROMIUM, args: ['--disable-features=LocalNetworkAccessChecks'] });
});

after(async () => {
  await browser?.close();
  await server?.close();
  if (testRoot) {
    assert.ok(resolve(testRoot).startsWith(join(workspace, 'artifacts/.lab-save-test-')));
    await rm(testRoot, { recursive: true, force: true });
  }
});

test('saving real draft files applies data without refreshing or resetting the lab', { skip: !modulePath }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors: string[] = [];
  page.on('pageerror', (error: Error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('td_token', 'lab-save-token');
    localStorage.setItem('td_player_id', 'lab-save-player');
    localStorage.setItem('td_username', 'lab-save');
  });
  await page.route('**/api/**', async (route: any) => {
    const request = route.request();
    const action = request.method() === 'POST' ? request.postDataJSON().action : null;
    const body = new URL(request.url()).pathname === '/api/announcement' ? { seen: true }
      : action === 'getNextNotification' ? { notification: null }
      : { unlocked: 48, coins: 1000, diamonds: 5, experience: 0, chests: [], stars: {}, fullHealthClears: {}, atClears: {},
        unlockedItems: [...PLANT_TYPES, ...ELEMENT_TYPES.map(element => `element:${element}`)], towerLevels: {} };
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
  });
  try {
    await page.goto(url + '/__lab_hmr_fixture');
    await page.getByRole('button', { name: '趣味模式', exact: true }).click();
    await page.getByRole('button', { name: '打开实验室', exact: true }).click();
    const marker = await page.evaluate(() => (window as any).__labPageMarker);
    const rating = page.getByLabel('当前定数', { exact: true });
    await rating.fill('12.3');
    await page.getByLabel(/贡献者/).fill('HMR test');
    await page.getByRole('checkbox', { name: '启用限制', exact: true }).check();
    await page.getByRole('combobox', { name: '添加限制条件' }).selectOption('maxLevel');
    await page.getByRole('spinbutton', { name: '植物和元素等级上限' }).fill('4');
    await page.getByRole('button', { name: '保存并应用', exact: true }).click();
    await page.getByText(/已保存并应用 L1:EZ/).waitFor();
    await page.waitForFunction(() => (window as any).__labDraftEvents > 0 && (window as any).__labReadLevel().rating === 12.3);
    assert.equal(await page.evaluate(() => (window as any).__labPageMarker), marker);
    assert.equal(await rating.inputValue(), '12.3');
    assert.equal(await page.getByLabel(/贡献者/).inputValue(), 'HMR test');
    assert.equal(await page.getByRole('spinbutton', { name: '植物和元素等级上限' }).inputValue(), '4');
    const saved = await page.evaluate(() => (window as any).__labReadLevel());
    assert.equal(saved.level.contributor, 'HMR test');
    assert.deepEqual(saved.level.restrictions, { maxLevel: 4 });
    const source = await readFile(join(testRoot, 'src/td/balanceDraft.generated.ts'), 'utf8');
    assert.match(source, /"rating": 12\.3/);
    assert.match(source, /"maxLevel": 4/);
    await page.getByRole('button', { name: '保存并应用', exact: true }).click();
    await page.getByText(/已保存并应用 L1:EZ/).waitFor();
    assert.equal(await page.evaluate(() => (window as any).__labPageMarker), marker);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
