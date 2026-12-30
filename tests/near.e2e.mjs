import { createRequire } from 'node:module';
import { execSync, spawn } from 'node:child_process';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const people = Number(process.argv[2] ?? 4);
const port = 4300 + people;
const url = process.argv[3] ?? `http://127.0.0.1:${port}/`;
const server = process.argv[3] ? null : spawn(process.execPath, ['tests/lab/serve.mjs', String(port)], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.log('HẾT GIỜ'); server?.kill(); process.exit(1); }, 105000).unref();
await wait(600);
const errors = [];
const names = ['Minh', 'Lan', 'Huy', 'Mai', 'Đức', 'Vy', 'Sơn', 'Trà'];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const players = await Promise.all(names.slice(0, people).map(async (name, i) => {
  const context = await browser.newContext({ viewport: i ? { width: 390, height: 780 } : { width: 1000, height: 780 }, deviceScaleFactor: 2 });
  await context.addInitScript(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (want) => {
      await real(want);
      const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
      const g = canvas.getContext('2d');
      setInterval(() => {
        g.fillStyle = '#665'; g.fillRect(0, 0, 1280, 720);
        if (window.seen) { g.save(); g.translate(640, 360); g.rotate(0.12); g.filter = 'blur(1px)'; g.drawImage(window.seen, -290, -290, 580, 580); g.restore(); }
      }, 60);
      return canvas.captureStream(15);
    };
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 });
  if (process.env.CAT_MANG) await context.setOffline(true);
  else await page.route(/^https?:/, (r) => (r.request().serviceWorker() ? r.abort() : r.continue()));
  return page;
}));
server?.kill();
await Promise.all(players.map((p) => p.reload()));
console.log('mọi máy đã ngắt mạng, máy chủ web đã tắt, tải lại trang vẫn mở được:', await players[1].title());
const [host, ...guests] = players;
const show = async (from, to) => {
  await from.waitForSelector('#nearQr svg');
  await wait(150);
  const png = (await from.locator('#nearQr').screenshot()).toString('base64');
  await to.evaluate(async (data) => { const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode(); window.seen = image; }, png);
};
const near = async (page, name, button) => {
  await page.fill('#nameInput', name);
  await page.click('#nearBtn');
  await page.click(`.near-buttons >> text=${button}`);
};
await host.click('.settings summary');
await host.selectOption('#setLength', '500,50,5');
await near(host, names[0], 'Mở bàn');
const pair = async (guest) => {
  const from = Date.now();
  await show(host, guest);
  await guest.waitForSelector('text=Đưa mã này cho chủ bàn quét');
  await host.click('text=Bạn kia quét xong');
  await show(guest, host);
  await host.waitForSelector('text=đã vào bàn', { timeout: 20000 }).catch(async (e) => { console.log('chủ bàn thấy:', await host.locator('#nearBody').innerText()); await host.screenshot({ path: 'tests/shots/near-loi.png' }); throw e; });
  await host.evaluate(() => { window.seen = null; });
  return Date.now() - from;
};
for (const [i, guest] of guests.entries()) {
  await near(guest, names[i + 1], 'Vào bàn');
  if (i === 0) await guest.screenshot({ path: 'tests/shots/near-quet.png' });
  const ms = await pair(guest);
  if (i === 0) await host.screenshot({ path: 'tests/shots/near-xong.png' });
  console.log(`${names[i + 1]} vào bàn bằng QR sau ${ms} ms`);
  if (i < guests.length - 1) await host.click('text=Mời người tiếp theo');
  if (i === 0 && guests.length > 1) { await host.waitForSelector('#nearQr svg'); await host.screenshot({ path: 'tests/shots/near-moi.png' }); }
}
await host.click('.near-buttons >> text=Xong');
await host.click('#startBtn');
let champion = false;
let dropped = false;
let leaks = 0;
const limit = Date.now() + 60000;
const play = async (page, i) => {
  while (!champion && Date.now() < limit) {
    const r = await page.evaluate((bold) => {
      document.getElementById('nextBtn')?.click();
        const call = document.getElementById('callBtn');
      const shown = !!document.querySelector('.banner.on');
      if (call && !call.disabled) {
        const all = [...document.querySelectorAll('[data-to]')].at(-1);
        if (all && Math.random() < bold) { all.click(); document.getElementById('raiseBtn').click(); } else call.click();
      }
      return { champ: /vô địch/.test(document.getElementById('banner').textContent), leak: !shown && !!document.querySelector('.seat:not(.me):not(.shown) .hand .card:not(.back)') };
    }, dropped ? 0.5 : 0.02).catch(() => ({}));
    if (r.leak) leaks++;
    if (r.champ) champion = true;
    await wait(300 + i * 20);
  }
};
const drop = async () => {
  const guest = guests[0];
  await wait(5000);
  const before = await guest.locator('.seat.me .plate').innerText();
  await guest.reload();
  await near(guest, names[1], 'Vào bàn');
  await host.click('#shareBtn');
  await pair(guest);
  await host.click('.near-buttons >> text=Xong');
  await guest.waitForSelector('.seat.me');
  console.log('khách tải lại trang rồi quét lại, giữ chỗ:', before.replace(/\n/g, ' '), '->', (await guest.locator('.seat.me .plate').innerText()).replace(/\n/g, ' '), '| số người:', await host.locator('.seat').count());
  dropped = true;
};
await Promise.all([...players.map(play), drop()]);
await wait(2500);
console.log(JSON.stringify({ vôĐịch: champion, lộBài: leaks, lỗi: errors.slice(0, 4) }));
for (const [i, p] of players.entries()) console.log(names[i], JSON.stringify(await p.evaluate(() => [document.getElementById('banner').innerText.split('\n')[0], [...document.querySelectorAll('.plate span')].map((x) => x.textContent).sort().join(' ')])));
await guests[0].click('#historyBtn');
await guests[0].waitForSelector('.h-hand:not(.h-total)', { timeout: 6000 });
console.log('khách xem lịch sử khi không có internet:', await guests[0].locator('.h-hand:not(.h-total)').count(), 'ván');
await guests.at(-1).screenshot({ path: 'tests/shots/near-final.png' });
process.exit(0);
