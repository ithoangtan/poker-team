import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(execSync('npm root -g').toString().trim() + '/');
const { chromium } = require('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const mode = process.argv[3] ?? 'match';
const people = Number(process.argv[4] ?? 4);
const limit = Date.now() + Number(process.argv[5] ?? 170) * 1000;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
const players = [];
const names = ['Minh', 'Lan', 'Huy', 'Mai', 'Đức', 'Vy', 'Sơn', 'Trà'];
for (let i = 0; i < people; i++) {
  const context = await browser.newContext({ viewport: i ? { width: 390, height: 780 } : { width: 1280, height: 800 }, hasTouch: i > 0 });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${names[i]}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/WebSocket/.test(m.text()) && errors.push(`${names[i]}: ${m.text()}`));
  players.push(page);
}
const [host, ...guests] = players;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await host.goto(url);
await host.fill('#nameInput', names[0]);
await host.click('.settings summary');
await host.selectOption('#setLength', '500,50,5');
await host.selectOption('#setTurn', '25');
await host.click('#createBtn');
await host.waitForFunction(() => location.hash.length === 9);
const link = host.url();
const joined = Date.now();
await Promise.all(guests.map(async (page, i) => {
  await page.goto(link);
  await page.fill('#nameInput', names[i + 1]);
  await page.click('#joinBtn');
}));
await host.waitForFunction((n) => document.querySelectorAll('.seat').length === n, people, { timeout: 40000 });
console.log(`[${mode}] ${people} người vào bàn sau ${Date.now() - joined} ms`);
await host.screenshot({ path: `tests/shots/${mode}-waiting.png` });
await host.click('#startBtn');
let reloads = 0;
let leaks = 0;
const hands = new Set();
const boards = { compared: 0, different: 0 };
let champion = false;
const actor = async (page, i) => {
  while (!champion && Date.now() < limit) {
    try {
      const r = await page.evaluate(({ allIn }) => {
        const shown = !!document.querySelector('.banner.on');
        const leak = !shown && [...document.querySelectorAll('.seat:not(.me):not(.shown) .hand .card')].some((c) => !c.classList.contains('back'));
        const hand = document.getElementById('blindInfo').textContent.match(/Ván (\d+)/)?.[1];
        document.getElementById('nextBtn')?.click();
        const call = document.getElementById('callBtn');
        let acted = false;
        if (call && !call.disabled) {
          const all = [...document.querySelectorAll('[data-to]')].at(-1);
          if (all && Math.random() < allIn) { all.click(); document.getElementById('raiseBtn').click(); } else call.click();
          acted = true;
        }
        return { leak, hand, acted, board: [...document.querySelectorAll('#board [data-card]')].map((c) => c.dataset.card).join(), champ: /vô địch/.test(document.getElementById('banner').textContent) };
      }, { allIn: ['match', 'skull'].includes(mode) ? 0.4 : 0.02 });
      if (r.leak) leaks++;
      if (r.hand) hands.add(Number(r.hand));
      if (r.champ) champion = true;
    } catch (e) { if (!/navigation|destroyed/.test(e.message)) errors.push(e.message.slice(0, 200)); }
    await wait(350 + i * 20);
  }
};
const extras = async () => {
  if (mode !== 'reload') return;
  while (!hands.has(2) && Date.now() < limit) await wait(200);
  await wait(2500);
  host.on('dialog', (d) => d.accept());
  const before = await host.locator('.seat.me .card[data-card]').evaluateAll((n) => n.map((c) => c.dataset.card).join());
  const hand = await host.textContent('#blindInfo');
  await host.reload();
  await host.waitForSelector('.seat.me');
  const after = await host.locator('.seat.me .card[data-card]').evaluateAll((n) => n.map((c) => c.dataset.card).join());
  console.log('[reload] chủ bàn tải lại:', hand, before, '->', await host.textContent('#blindInfo'), after);
  reloads++;
  while (!hands.has(3) && Date.now() < limit) await wait(200);
  await guests[0].reload();
  const reloadedAt = Date.now();
  await guests[0].waitForSelector('.seat.me', { timeout: 15000 }).catch(async () => {
    await guests[0].screenshot({ path: 'tests/shots/reload-stuck.png' });
    errors.push(`khách tải lại không vào được: ${await guests[0].evaluate(() => JSON.stringify([location.hash, sessionStorage.getItem('poker.joined'), document.getElementById('lobby').hidden, document.getElementById('notice').textContent, document.getElementById('actions').innerText]))}`);
  });
  console.log('[reload] khách vào lại sau', Date.now() - reloadedAt, 'ms');
  reloads++;
  console.log('[reload] khách tải lại, có lại chỗ ngồi:', await guests[0].locator('.seat').count(), 'người trên bàn');
};
await Promise.all([...players.map(actor), extras()]);
await wait(5000);
const final = await Promise.all(players.map((p) => p.evaluate(() => ({ banner: document.getElementById('banner').innerText.split('\n')[0], chips: [...document.querySelectorAll('.plate span')].map((s) => s.textContent).sort().join(' '), board: [...document.querySelectorAll('#board [data-card]')].map((c) => c.dataset.card).join() }))));
await Promise.all(players.map((p, i) => p.screenshot({ path: `tests/shots/${mode}-final-${i}.png` })));
console.log(`[${mode}]`, JSON.stringify({ vôĐịch: champion, sốVán: Math.max(...hands), lộBài: leaks, reloads, lỗi: errors.slice(0, 5) }));
final.forEach((f, i) => console.log(`[${mode}] ${names[i]}:`, JSON.stringify(f)));
if (champion && mode === 'skull') {
  const broke = [];
  for (const [i, p] of players.entries()) if (await p.locator('#rebuyBtn').count()) broke.push(i);
  await players[broke[0]].click('#rebuyBtn');
  await wait(3500);
  for (const [i, p] of players.entries()) console.log(`[skull] ${names[broke[0]]} nhận lại chip, ${names[i]} thấy:`, await p.locator('.plate .title').allInnerTexts());
  await Promise.all(players.map((p, i) => p.screenshot({ path: `tests/shots/skull-${i}.png` })));
}
if (champion && mode === 'match') {
  await host.click('#againBtn');
  await guests[0].waitForFunction(() => /Ván 1 /.test(document.getElementById('blindInfo').textContent), null, { timeout: 15000 });
  console.log('[match] mở trận mới: khách thấy', await guests[0].textContent('#blindInfo'));
}
await Promise.race([browser.close(), wait(4000)]);
process.exit(0);
