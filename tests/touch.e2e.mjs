import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.log('HẾT GIỜ'); process.exit(1); }, 95000).unref();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
const open = async (address, name) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(address);
  await page.fill('#nameInput', name);
  return page;
};
const taps = async () => {
  const page = await open(url, 'Chạm');
  await page.tap('#soloBtn');
  const done = {};
  while (!done.raise || !done.foldAsk) {
    await page.waitForSelector('#callBtn:enabled, #nextBtn', { timeout: 60000 });
    if (await page.locator('#nextBtn').count()) { await wait(500); await page.tap('#nextBtn').catch(() => {}); await wait(900); continue; }
    await wait(450);
    const free = /Xem/.test(await page.textContent('#callBtn'));
    if (!done.raise && await page.locator('#raiseBtn').count()) {
      await page.tap('#raiseBtn');
      await page.tap('#more');
      const label = await page.textContent('#raiseBtn b');
      await page.tap('#raiseBtn');
      await wait(300);
      done.raise = `${label} -> ${await page.locator('.seat.me .badge').textContent()}`;
    } else if (free && !done.foldAsk) {
      await page.tap('#foldBtn');
      done.foldAsk = await page.textContent('#askText');
      await page.tap('#askNo');
      await page.tap('#callBtn');
    } else await page.tap('#callBtn');
    await wait(500);
  }
  console.log('chạm tay:', JSON.stringify(done));
};
const outage = async () => {
  const host = await open(url, 'Chủ');
  await host.selectOption('#setTurn', '90').catch(async () => { await host.tap('.settings summary'); await host.selectOption('#setTurn', '90'); });
  await host.tap('#createBtn');
  await host.waitForFunction(() => location.hash.length === 9);
  const guest = await open(host.url(), 'Khách');
  await guest.tap('#joinBtn');
  await host.waitForFunction(() => document.querySelectorAll('.seat').length === 2, null, { timeout: 40000 });
  await host.tap('#startBtn');
  await guest.waitForFunction(() => /Ván 1/.test(document.getElementById('blindInfo').textContent), null, { timeout: 15000 });
  const cards = () => guest.locator('.seat.me .card').evaluateAll((n) => n.map((c) => c.dataset.card).join());
  const before = await cards();
  await guest.context().setOffline(true);
  await wait(13500);
  const notice = await guest.textContent('#notice');
  await guest.context().setOffline(false);
  const from = Date.now();
  await guest.waitForFunction(() => document.getElementById('notice').hidden, null, { timeout: 30000 });
  console.log('mất mạng 13 giây:', JSON.stringify({ báo: notice, nốiLại_ms: Date.now() - from, bàiGiữNguyên: before === await cards() }));
};
await Promise.all([taps(), outage()]);
console.log('lỗi:', errors.length, errors.slice(0, 3).join(' | '));
process.exit(0);
