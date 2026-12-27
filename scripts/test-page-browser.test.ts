import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';

const modulePath = process.env.TD_TEST_PLAYWRIGHT;
const baseUrl = process.env.TD_TEST_URL ?? 'http://localhost:5176';
const options = { skip: !modulePath };
let browser: any;
before(async () => {
  if (!modulePath) return;
  const { chromium } = await import(pathToFileURL(modulePath).href);
  browser = await chromium.launch({ headless: true, executablePath: process.env.TD_TEST_CHROMIUM });
  await mkdir('node_modules/.test-page-screenshots', { recursive: true });
});
after(async () => { await browser?.close(); });

for (const [width, height] of [[1440, 900], [844, 390]]) {
  test('hidden test route preserves chapter UI, unlocks AT, uses supplied levels and never calls account APIs at ' + width, options, async () => {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < 1000, isMobile: width < 1000 });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const calls: string[] = [];
    const errors: string[] = [];
    await page.addInitScript(() => {
      localStorage.setItem('td_token', 'existing-account-token');
      localStorage.setItem('td_username', 'existing-player');
    });
    page.on('pageerror', (error: Error) => errors.push(error.message));
    await page.route('**/api/**', (route: any) => { calls.push(route.request().url()); return route.abort(); });
    await page.route('**/src/App.tsx*', async (route: any) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: await response.text() + '\nwindow.__testPageStore=useTDStore;' });
    });
    try {
      await page.goto(baseUrl + '/test');
      const dialog = page.getByRole('dialog', { name: '等级设置', exact: true });
      await dialog.waitFor();
      await dialog.getByLabel('植物等级', { exact: true }).fill('0');
      assert.equal(await dialog.getByRole('button', { name: '确定', exact: true }).isDisabled(), true);
      await dialog.getByLabel('植物等级', { exact: true }).fill('37');
      await dialog.getByLabel('元素等级', { exact: true }).fill('12');
      await dialog.getByRole('button', { name: '确定', exact: true }).click();
      await page.getByRole('heading', { name: '章节选择', exact: true }).waitFor();
      assert.equal(await page.getByText('植物 Lv.37 · 元素 Lv.12', { exact: true }).count(), 1);
      await page.getByRole('button', { name: /疾风凌云/ }).click();
      await page.locator('.level-select-page').waitFor();
      const card = page.locator('.phigros-level-card').filter({ has: page.locator('.phigros-level-number', { hasText: '2-7' }) }).first();
      await card.locator('.diff-at').click();
      assert.equal(await card.locator('.diff-at').isDisabled(), false);
      await page.screenshot({ path: 'node_modules/.test-page-screenshots/select-' + width + '.png', fullPage: true });
      await card.getByRole('button', { name: 'START AT', exact: true }).click();
      await page.locator('.game-map-svg').waitFor();
      await page.locator('.level-start-transition').waitFor({ state: 'hidden' });
      const state = await page.evaluate(() => {
        const store = (window as any).__testPageStore;
        const state = store.getState();
        store.setState({ running: false });
        return { levels: state.towerLevelMap, plants: state.availablePlants, elements: state.availableElements };
      });
      assert.equal(state.levels.bubbleTree, 37);
      assert.equal(state.levels['element:gold'], 12);
      assert.equal(state.elements.length, 6);
      assert.ok(state.plants.includes('bubbleTree'));
      await page.screenshot({ path: 'node_modules/.test-page-screenshots/playing-' + width + '.png' });
      await page.evaluate(() => {
        const store = (window as any).__testPageStore;
        store.setState({ waveIndex: store.getState().waves.length, isWaveActive: false, enemies: [], lives: 20 });
      });
      await page.getByText('本地试玩完成，不保存进度或发放奖励。', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem('td_token')), 'existing-account-token');
      assert.deepEqual(calls, []);
      assert.deepEqual(errors, []);
      await page.reload();
      await page.getByRole('dialog', { name: '等级设置', exact: true }).waitFor();
    } finally { await context.close(); }
  });
}

test('production build serves the password-free test route with custom levels and no account calls', options, async () => {
  const root = path.resolve('node_modules/.endless-test-tools/build');
  const server = createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
      const file = path.resolve(root, pathname === '/test' || pathname === '/' ? 'index.html' : '.' + pathname);
      if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
      const mime: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
      res.setHeader('Content-Type', mime[path.extname(file)] ?? 'application/octet-stream');
      res.end(await readFile(file));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await context.newPage(); page.setDefaultTimeout(15000);
  const calls: string[] = [];
  const errors: string[] = [];
  await page.addInitScript(() => localStorage.setItem('td_token', 'unchanged-real-token'));
  await page.route('**/api/**', (route: any) => { calls.push(route.request().url()); return route.abort(); });
  page.on('pageerror', (error: Error) => errors.push(error.message));
  page.on('dialog', (dialog: any) => dialog.accept());
  try {
    await page.goto('http://127.0.0.1:' + address.port + '/test');
    await page.getByLabel('植物等级', { exact: true }).fill('23');
    await page.getByLabel('元素等级', { exact: true }).fill('7');
    await page.getByRole('button', { name: '确定', exact: true }).click();
    await page.getByRole('heading', { name: '章节选择', exact: true }).waitFor();
    await page.getByRole('button', { name: /疾风凌云/ }).click();
    const card = page.locator('.phigros-level-card').filter({ has: page.locator('.phigros-level-number', { hasText: '2-7' }) }).first();
    await card.locator('.diff-at').click();
    await card.getByRole('button', { name: 'START AT', exact: true }).click();
    await page.locator('.game-map-svg').waitFor();
    await page.locator('.level-start-transition').waitFor({ state: 'hidden' });
    const plant = page.getByRole('button', { name: '瓶子草，80阳光', exact: true });
    await plant.getByText('Lv.23', { exact: true }).waitFor();
    await page.getByRole('button', { name: '退出', exact: true }).click();
    await page.locator('.level-select-page').waitFor();
    assert.equal(await page.getByText('植物 Lv.23 · 元素 Lv.7', { exact: true }).count(), 1);
    assert.deepEqual(calls, []);
    assert.deepEqual(errors, []);
    assert.equal(await page.evaluate(() => localStorage.getItem('td_token')), 'unchanged-real-token');
  } finally {
    await context.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
