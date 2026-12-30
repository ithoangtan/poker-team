import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(execSync('npm root -g').toString().trim() + '/');
const { chromium } = require('playwright');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const shoot = async () => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await page.goto('http://127.0.0.1:4174/');
  await page.fill('#nameInput', 'Minh');
  await page.click('[data-avatar="0"]');
  await page.click('#soloBtn');
  const end = Date.now() + 45000;
  while (Date.now() < end) {
    await wait(150);
    const now = await page.evaluate(() => ({
      turn: !!document.querySelector('#callBtn:enabled'), raise: !!document.getElementById('raiseBtn'),
      pays: /Theo/.test(document.getElementById('callBtn')?.textContent ?? ''), board: document.querySelectorAll('#board .flip').length,
      hold: document.querySelector('.hold b')?.textContent ?? '', move: document.querySelector('.advice b')?.textContent ?? '',
    }));
    if (!now.turn) continue;
    if (now.board === 3 && now.raise && now.pays && /Đôi|đôi|Sám/.test(now.hold) && /Theo/.test(now.move)) {
      await wait(1500);
      const box = await page.evaluate(() => Object.fromEntries(Object.entries({ board: '#board', pot: '#pot', hand: '.seat.me .hand', plate: '.seat.me .plate', coach: '#coach', act: '.main-row', raiseBtn: '#raiseBtn' }).map(([k, s]) => {
        const r = document.querySelector(s).getBoundingClientRect();
        return [k, [r.left, r.top, r.right, r.bottom].map((n, i) => +(n / (i % 2 ? 700 : 390) * 100).toFixed(1))];
      })));
      return { image: await page.screenshot({ type: 'jpeg', quality: 82 }), box, now };
    }
    await page.click('#callBtn', { timeout: 800 }).catch(() => {});
  }
  return null;
};
const results = (await Promise.all([1, 2, 3, 4, 5, 6].map(shoot))).filter(Boolean);
if (!results.length) { console.log('chưa bắt được cảnh phù hợp'); process.exit(1); }
const { writeFileSync } = await import('node:fs');
results.forEach((r, i) => { writeFileSync(`tests/shots/guide-${i}.jpg`, r.image); console.log(i, JSON.stringify(r.box), JSON.stringify(r.now)); });
process.exit(0);
