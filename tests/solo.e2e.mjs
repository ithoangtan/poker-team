import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(execSync('npm root -g').toString().trim() + '/');
const { chromium } = require('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const sizes = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 780 }, land: { width: 780, height: 360 } };
await Promise.all(Object.entries(sizes).map(async ([label, viewport]) => {
  const page = await (await browser.newContext({ viewport, hasTouch: label !== 'desktop' })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url);
  await page.screenshot({ path: `tests/shots/${label}-lobby.png` });
  await page.fill('#nameInput', 'Minh');
  await page.click('#soloBtn');
  const shot = {};
  const end = Date.now() + 50000;
  while (Date.now() < end && Object.keys(shot).length < 3) {
    const board = await page.locator('#board .flip').count();
    if (await page.locator('#callBtn:enabled').count()) {
      const name = board ? 'turn-board' : 'turn-first';
      if (!shot[name]) { await page.waitForTimeout(900); await page.screenshot({ path: `tests/shots/${label}-${name}.png` }); shot[name] = 1; }
      await page.click('#callBtn', { timeout: 1000 }).catch(() => {});
    }
    if (await page.locator('.banner.on').count() && board === 5 && !shot.end) { await page.waitForTimeout(2600); await page.screenshot({ path: `tests/shots/${label}-end.png` }); shot.end = 1; }
    await page.waitForTimeout(100);
  }
  await page.click('.bar [data-guide]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `tests/shots/${label}-guide.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(label, Object.keys(shot).join(), 'lỗi:', errors.length, errors.slice(0, 3), 'tràn ngang:', overflow);
}));
await browser.close();
