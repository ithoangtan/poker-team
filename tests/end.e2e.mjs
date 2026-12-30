import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.log('HẾT GIỜ'); process.exit(1); }, 95000).unref();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
const names = ['Minh', 'Lan', 'Huy'];
const pages = [];
for (const [i, name] of names.entries()) {
  const page = await (await browser.newContext({ viewport: i ? { width: 390, height: 664 } : { width: 1280, height: 800 } })).newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(i ? pages[0].url() : url);
  await page.fill('#nameInput', name);
  await page.click(i ? '#joinBtn' : '#createBtn');
  if (!i) await page.waitForFunction(() => location.hash.length === 9);
  pages.push(page);
}
const [host] = pages;
await host.waitForFunction(() => document.querySelectorAll('.seat').length === 3, null, { timeout: 40000 });
await host.click('#startBtn');
const hand = (page) => page.textContent('#blindInfo').then((t) => Number(t.match(/Ván (\d+)/)?.[1]));
const seat = (page, name) => page.locator('.seat', { has: page.locator(`.plate b:text-is("${name}")`) });
const openCards = (page, name) => seat(page, name).locator('.card[data-card]').count();
const checkDown = async () => {
  for (;;) {
    for (const page of pages) {
      if (await page.locator('#nextBtn').count()) return;
      if (await page.locator('#callBtn:enabled').count()) { await wait(400); await page.click('#callBtn', { timeout: 500 }).catch(() => {}); }
    }
    await wait(120);
  }
};
await checkDown();
await Promise.all(pages.map((p) => p.waitForSelector('#nextBtn')));
await wait(700);
const losers = [];
for (const [i, page] of pages.entries()) if (await page.locator('#showBtn').count()) losers.push(i);
const report = { ngườiĐượcChọn: losers.map((i) => names[i]) };
if (losers.length) {
  const [i] = losers;
  const other = pages[(i + 1) % 3];
  report.trướcKhiLật = await openCards(other, names[i]);
  await pages[i].click('#showBtn');
  await wait(1200);
  report.sauKhiLật = await openCards(other, names[i]);
}
if (losers.length > 1) {
  const j = losers[1];
  await pages[j].click('#muckBtn');
  await wait(1200);
  report.úpBàiThìNgườiKhácThấy = [await openCards(pages[(j + 1) % 3], names[j]), await seat(pages[(j + 1) % 3], names[j]).locator('em').textContent()];
}
await Promise.all(pages.map((p, i) => p.screenshot({ path: `tests/shots/end-${i}.png` })));
await host.click('#nextBtn');
await wait(6000);
report.mộtNgườiBấm = { ván: await hand(host), chữ: await host.textContent('.status') };
await host.screenshot({ path: 'tests/shots/end-cho.png' });
await pages[1].click('#nextBtn');
await pages[2].click('#nextBtn');
await host.waitForFunction(() => /Ván 2/.test(document.getElementById('blindInfo').textContent), null, { timeout: 8000 });
report.đủNgườiBấm = await hand(host);
await Promise.all(pages.map((p) => p.waitForFunction(() => /Ván 2/.test(document.getElementById('blindInfo').textContent), null, { timeout: 12000 })));
await checkDown();
await wait(900);
await host.click('#nextBtn');
await host.waitForSelector('#dealBtn');
await wait(500);
await host.click('#dealBtn');
await host.waitForFunction(() => /Ván 3/.test(document.getElementById('blindInfo').textContent), null, { timeout: 8000 });
report.chủBànChiaLuôn = await hand(host);
report.lịchSử = [];
for (const [i, page] of pages.entries()) {
  await page.click('#historyBtn');
  await page.waitForSelector('.h-hand:not(.h-total)', { timeout: 9000 });
  await page.locator('.h-hand:not(.h-total) summary').first().click();
  await wait(400);
  report.lịchSử.push(await page.evaluate(() => ({ sốVán: document.querySelectorAll('.h-hand:not(.h-total)').length, trận: [...document.querySelectorAll('.h-total li')].map((l) => l.innerText.replace(/\n+/g, ' ')), tràn: document.getElementById('history').scrollWidth - document.getElementById('history').clientWidth })));
  await page.screenshot({ path: `tests/shots/lich-su-${i}.png` });
  await page.click('#historyClose');
}
console.log(JSON.stringify({ ...report, lỗi: errors }));
process.exit(0);
