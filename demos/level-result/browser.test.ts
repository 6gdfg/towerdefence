import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { BALANCE_LAB_LEVEL_DRAFTS } from '../../src/td/balanceDraft.generated';
import { countConfiguredEnemies } from './scoring';

const modulePath = process.env.TD_TEST_PLAYWRIGHT;
const baseUrl = process.env.TD_TEST_URL ?? 'http://localhost:5176';
const options = { skip: !modulePath };
const screenshots = 'node_modules/.result-demo-screenshots';
let browser: any;

before(async () => {
  if (!modulePath) return;
  const { chromium } = await import(pathToFileURL(modulePath).href);
  browser = await chromium.launch({ headless: true, executablePath: process.env.TD_TEST_CHROMIUM });
  await mkdir(screenshots, { recursive: true });
});
after(async () => { await browser?.close(); });

async function openDemo(width = 1440, height = 810) {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors: string[] = [];
  const apiRequests: string[] = [];
  page.on('pageerror', (error: Error) => errors.push(error.message));
  page.on('request', (request: any) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) apiRequests.push(request.url());
  });
  await page.goto(`${baseUrl}/demos/level-result/`, { waitUntil: 'domcontentloaded' });
  await page.locator('.result-scene').waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(3050);
  return { context, page, errors, apiRequests };
}

test('the result fits desktop, tablet and phone at a stable 16:9 and its content stays in the panels', options, async () => {
  const { context, page, errors, apiRequests } = await openDemo();
  try {
    for (const [width, height] of [[1440, 810], [1920, 1080], [1024, 768], [844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const metrics = await page.locator('.result-demo-canvas').evaluate((canvas: HTMLElement) => {
        const rect = canvas.getBoundingClientRect();
        const failures: string[] = [];
        for (const selector of ['.result-score', '.result-rank', '.result-combo-stat', '.result-accuracy-stat', '.result-statistics-content']) {
          const element = document.querySelector<HTMLElement>(selector)!;
          const box = element.getBoundingClientRect();
          const panel = element.closest<HTMLElement>('.result-parallelogram')!.getBoundingClientRect();
          if (box.left < panel.left || box.right > panel.right || box.top < panel.top || box.bottom > panel.bottom) failures.push(selector);
        }
        for (const element of document.querySelectorAll<HTMLElement>('.result-stat strong, .result-rewards strong')) {
          if (element.scrollWidth > element.clientWidth + 1) failures.push(element.textContent ?? 'overflow');
        }
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
          ratio: rect.width / rect.height, failures };
      });
      assert.ok(Math.abs(metrics.ratio - 16 / 9) < 0.001);
      assert.ok(metrics.left >= -1 && metrics.top >= -1 && metrics.right <= width + 1 && metrics.bottom <= height + 1);
      assert.deepEqual(metrics.failures, []);
      await page.screenshot({ path: `${screenshots}/result-${width}-${height}.png` });
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(apiRequests, []);
  } finally { await context.close(); }
});

test('the rendered animation follows the upstream positions, fades and rank scale', options, async () => {
  const { context, page } = await openDemo();
  try {
    await page.getByRole('button', { name: '重播结算动画', exact: true }).click();
    const frames = [];
    for (const time of [850, 1600, 2200, 2650, 2900]) {
      frames.push(await page.locator('.result-scene').evaluate((scene: HTMLElement, time: number) => {
        for (const animation of scene.getAnimations({ subtree: true })) {
          animation.pause();
          animation.currentTime = time;
        }
        const [main, panel, retry, next, rank] = ['.result-main-motion', '.result-a-motion', '.result-retry',
          '.result-continue', '.result-rank svg'].map(selector => new DOMMatrixReadOnly(getComputedStyle(scene.querySelector(selector)!).transform));
        const [rankOpacity, scoreOpacity, statsOpacity] = ['.result-rank', '.result-score', '.result-statistics-content']
          .map(selector => Number(getComputedStyle(scene.querySelector(selector)!).opacity));
        return { mainX: main.m41, panelX: panel.m41, retryX: retry.m41, nextX: next.m41, rankScale: rank.a,
          rankOpacity, scoreOpacity, statsOpacity };
      }, time));
      await page.screenshot({ path: `${screenshots}/animation-${time}.png` });
    }
    const near = (actual: number, expected: number, tolerance = 0.004) => {
      assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
    };
    near(frames[0].mainX, 1440 * (1.15 - 0.85 / 3) ** 10, 1);
    near(frames[0].panelX, 1440 * (1 - 0.85 / 1.15) ** 2, 1);
    near(frames[1].retryX, -144 * (1 - (1.6 - 1.2) / 1.2) ** 7, 1);
    near(frames[1].nextX, 144 * (1 - (1.6 - 1.35) / 1.05) ** 5, 1);
    assert.equal(frames[0].scoreOpacity, 0);
    assert.equal(frames[2].rankOpacity, 0);
    near(frames[2].statsOpacity, (2.2 - 1.91) / 0.34);
    near(frames[3].rankOpacity, (2.65 - 2.4) / 0.3);
    near(frames[3].rankScale, 1 + 0.3 * (1 - ((2.65 - 2.5) / 0.4) ** 3));
    assert.equal(frames[4].rankScale, 1);
  } finally { await context.close(); }
});

test('both special ranks render from settings and continue returns to the level list', options, async () => {
  const { context, page, errors, apiRequests } = await openDemo();
  try {
    await page.getByRole('button', { name: '预览设置', exact: true }).click();
    await page.getByRole('combobox', { name: '战绩', exact: true }).selectOption('phi');
    await page.getByRole('button', { name: '预览结算', exact: true }).click();
    await page.locator('.result-scene[data-rank="phi"]').waitFor();
    assert.equal(await page.locator('.result-score').textContent(), '1000000');
    await page.waitForTimeout(3050);
    await page.screenshot({ path: `${screenshots}/phi.png` });
    await page.getByRole('button', { name: '预览设置', exact: true }).click();
    await page.getByRole('combobox', { name: '战绩', exact: true }).selectOption('blueV');
    await page.getByRole('button', { name: '预览结算', exact: true }).click();
    await page.locator('.result-scene[data-rank="blueV"]').waitFor();
    await page.waitForTimeout(3050);
    await page.screenshot({ path: `${screenshots}/blue-v.png` });
    await page.getByRole('button', { name: '返回关卡', exact: true }).click();
    await page.getByRole('region', { name: 'Demo 关卡选择' }).waitFor();
    assert.deepEqual(errors, []);
    assert.deepEqual(apiRequests, []);
  } finally { await context.close(); }
});

test('the game preview updates score on judgement and pauses its timers', options, async () => {
  const { context, page, errors } = await openDemo();
  try {
    await page.getByRole('button', { name: '重玩', exact: true }).click();
    await page.getByRole('checkbox', { name: '自动演示', exact: true }).uncheck();
    const total = countConfiguredEnemies(BALANCE_LAB_LEVEL_DRAFTS.find(draft => draft.sourceLevelId === 'L13' && draft.difficulty === 'AT')!.waves);
    const initialScore = Number(await page.getByLabel('实时分数').textContent());
    await page.getByRole('button', { name: 'Perfect', exact: true }).click();
    assert.ok(Number(await page.getByLabel('实时分数').textContent()) > initialScore);
    await page.getByRole('button', { name: 'Miss', exact: true }).click();
    const before = Number(await page.getByLabel('实时分数').textContent());
    await page.getByRole('button', { name: 'Perfect', exact: true }).click();
    assert.ok(Math.abs(Number(await page.getByLabel('实时分数').textContent()) - before - 900000 / total) <= 1);
    await page.getByRole('button', { name: '暂停', exact: true }).click();
    const frozen = await page.getByLabel('实时分数').textContent();
    await page.waitForTimeout(300);
    assert.equal(await page.getByLabel('实时分数').textContent(), frozen);
    await page.screenshot({ path: `${screenshots}/game-topbar.png` });
    await page.getByRole('button', { name: '继续', exact: true }).click();
    await page.getByRole('button', { name: '结算', exact: true }).click();
    await page.locator('.result-scene').waitFor();
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
