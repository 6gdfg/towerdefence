import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const modulePath = process.env.TD_TEST_PLAYWRIGHT;
const baseUrl = process.env.TD_TEST_URL ?? 'http://localhost:5176';
const options = { skip: !modulePath };
let browser: any;
before(async () => {
  if (!modulePath) return;
  const { chromium } = await import(pathToFileURL(modulePath).href);
  browser = await chromium.launch({ headless: true, executablePath: process.env.TD_TEST_CHROMIUM });
  await mkdir('node_modules/.task-screenshots', { recursive: true });
});
after(async () => { await browser?.close(); });

for (const [width, height] of [[1280, 800], [844, 390]]) {
  test('task center displays harvest and two weekly damage tasks with claim state at ' + width + 'x' + height, options, async () => {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 1000, hasTouch: width < 1000 });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error: Error) => errors.push(error.message));
    await page.addInitScript(() => { localStorage.setItem('td_token', 'tasks-test-token'); localStorage.setItem('td_username', 'tasks-test'); });
    const payload = { daily: [{ id: 'gardenHarvest', title: '花园收获3个种子', progress: 3, target: 3, complete: true, claimed: false,
      reward: { coins: 500, diamonds: 0, experience: 0 } }], weekly: [
      { id: 'weeklyDamage0', title: '使用双发瓶子草造成伤害', progress: 80000, target: 80000, complete: true, claimed: false,
        reward: { coins: 20000, diamonds: 8, experience: 50 } },
      { id: 'weeklyDamage1', title: '使用魔泡树造成伤害', progress: 12345, target: 100000, complete: false, claimed: false,
        reward: { coins: 20000, diamonds: 8, experience: 50 } },
    ], wallet: { coins: 1000, diamonds: 5, experience: 3 } };
    const calls: any[] = [];
    await page.route('**/api/**', async (route: any) => {
      const request = route.request();
      if (request.method() === 'POST') {
        const body = request.postDataJSON(); calls.push(body);
        const task = [...payload.daily, ...payload.weekly].find(task => task.id === body.taskId)!;
        task.claimed = true; payload.wallet.coins += task.reward.coins;
        payload.wallet.diamonds += task.reward.diamonds; payload.wallet.experience += task.reward.experience;
      }
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(payload) });
    });
    try {
      await page.goto(baseUrl + '/tasks');
      await page.getByRole('heading', { name: '花园收获3个种子', exact: true }).waitFor();
      await page.getByRole('heading', { name: '使用双发瓶子草造成伤害', exact: true }).waitFor();
      await page.getByText('80,000 / 80,000', { exact: true }).waitFor();
      const first = page.locator('.task-card').filter({ has: page.getByRole('heading', { name: '使用双发瓶子草造成伤害', exact: true }) });
      await first.getByRole('button', { name: '领取', exact: true }).click();
      await first.getByRole('button', { name: '已领取', exact: true }).waitFor();
      assert.deepEqual(calls, [{ action: 'claim', taskId: 'weeklyDamage0' }]);
      const sizes = await page.evaluate(() => [...document.querySelectorAll('.task-card h3')].map(node => ({
        client: (node as HTMLElement).clientWidth, scroll: (node as HTMLElement).scrollWidth,
      })));
      assert.ok(sizes.every((size: any) => size.scroll <= size.client + 1));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      await page.evaluate(() => window.scrollTo(0, 0));
      const title = await page.getByRole('heading', { name: '任务中心', exact: true }).boundingBox();
      const nav = await page.locator('.top-nav').boundingBox();
      assert.ok(title && nav && title.y >= nav.y + nav.height);
      await page.screenshot({ path: 'node_modules/.task-screenshots/tasks-' + width + '.png', fullPage: true });
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
}
