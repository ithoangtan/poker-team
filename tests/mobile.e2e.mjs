import { createRequire } from 'node:module';
import { execSync, spawn } from 'node:child_process';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const bots = Number(process.argv[4] ?? 7);
const port = 4400 + bots;
const url = process.argv[2] || `http://127.0.0.1:${port}/`;
const server = process.argv[2] ? null : spawn(process.execPath, ['tests/lab/serve.mjs', String(port)], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await wait(500);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const sizes = { 'may-nho-320': [320, 568], 'android-360': [360, 616], 'iphone-se-375': [375, 548], 'iphone-390': [390, 664], 'iphone-max-430': [430, 760], 'ngang-740': [740, 340], 'ngang-844': [844, 330], 'tablet-768': [768, 954] };
const only = (process.argv[3] || '').split(',').filter(Boolean);
const audit = () => {
  const out = [];
  const box = (n) => n.getBoundingClientRect();
  const name = (n) => (n.id ? `#${n.id}` : `.${String(n.className).split(' ')[0]}`) + ` "${n.textContent.trim().replace(/\s+/g, ' ').slice(0, 18)}"`;
  const visible = (n) => { const r = box(n); const s = getComputedStyle(n); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  if (document.documentElement.scrollWidth > innerWidth) out.push(`tràn ngang ${document.documentElement.scrollWidth - innerWidth}`);
  for (const n of document.querySelectorAll('button, .plate, .badge, .gain, #coach, #board, .seat .hand .card, .bet, #pot, .banner.on')) {
    if (!visible(n) || n.closest('dialog:not([open])')) continue;
    const r = box(n);
    if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) out.push(`ra ngoài màn hình: ${name(n)} ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
    if (n.tagName === 'BUTTON' && !n.matches('.kick') && (r.height < 36 || r.width < 36)) out.push(`nút nhỏ: ${name(n)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (n.tagName === 'BUTTON' && n.scrollWidth > n.clientWidth + 1) out.push(`chữ tràn nút: ${name(n)}`);
  }
  const hit = (a, b) => { const p = box(a), q = box(b); const w = Math.min(p.right, q.right) - Math.max(p.left, q.left); const h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top); return w > 3 && h > 3 ? Math.round(w * h) : 0; };
  const pairs = [['.plate', '.plate'], ['.plate', '.board .card'], ['.plate', '.seat .card'], ['.pot span:last-child', '.plate'], ['.pot span:last-child', '.badge'], ['.pot span:last-child', '.bet b'], ['.bet', '.plate'], ['.bet b', '.board .card'], ['.bet b', '.seat .card'], ['.board .card', '.seat .card'], ['.badge', '.board .card'], ['.badge', '.plate'], ['.gain', '.card'], ['.gain', '.plate'], ['.emote', '.card'], ['.dealer', '.card'], ['.ready', '.card'], ['.banner.on', '.gain'], ['.banner.on', '.seat .card'], ['.badge', '.face'], ['.banner.on', '.board .card'], ['.banner.on', '.plate'], ['.seat', '.bar button'], ['.plate', '#coach'], ['.badge', '#coach']];
  for (const [a, b] of pairs) for (const x of document.querySelectorAll(a)) for (const y of document.querySelectorAll(b)) {
    if (x === y || !visible(x) || !visible(y) || (a === b && x.compareDocumentPosition(y) & 2)) continue;
    if (x.closest('.seat') && x.closest('.seat') === y.closest('.seat') && !(document.querySelector('.banner.on') && /face|badge|plate/.test(a) && b.includes('card'))) continue;
    const size = hit(x, y);
    if (size > 40) out.push(`đè: ${a} "${x.textContent.trim().slice(0, 12)}" lên ${b} "${y.textContent.trim().slice(0, 12)}" ${size}px²`);
  }
  return out;
};
const total = {};
await Promise.all(Object.entries(sizes).filter(([l]) => !only.length || only.includes(l)).map(async ([label, [width, height]]) => {
  const found = new Map();
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => found.set(`LỖI ${e.message}`, 1));
  const check = async (where) => { for (const x of await page.evaluate(audit)) found.set(`[${where}] ${x.replace(/\d+px²|\d[\d.]*(?=")/g, '')}`, (found.get(`[${where}] ${x.replace(/\d+px²|\d[\d.]*(?=")/g, '')}`) ?? 0) + 1); };
  await page.goto(url);
  await check('sảnh');
  await page.fill('#nameInput', 'Nguyễn Hoàng T');
  await page.click('#nearBtn');
  await check('mời');
  await page.click('.near-buttons >> text=Mở bàn');
  await page.waitForSelector('#nearQr svg, #nearError', { timeout: 9000 });
  await wait(300);
  await check('mời');
  await page.click('#nearClose');
  for (let i = 0; i < bots; i++) await page.click('#botBtn');
  await check('chờ');
  await page.screenshot({ path: `tests/shots/m${bots}-${label}-cho.png` });
  await page.click('#startBtn');
  const end = Date.now() + 42000;
  let heights = new Set();
  const shot = {};
  while (Date.now() < end) {
    const s = await page.evaluate(() => ({ turn: !!document.querySelector('#callBtn:enabled'), end: !!document.querySelector('.banner.on'), board: document.querySelectorAll('#board .flip').length, stage: Math.round(document.getElementById('stage').getBoundingClientRect().height) }));
    heights.add(s.stage);
    const key = s.end ? 'het' : s.turn ? (s.board ? 'luot' : 'luot1') : 'doi';
    if (s.turn || s.end) await wait(s.end ? 2400 : 700);
    await check(key);
    if (!shot[key]) { shot[key] = 1; await page.screenshot({ path: `tests/shots/m${bots}-${label}-${key}.png` }); }
    if (s.end) {
      await page.click('#showBtn', { timeout: 300 }).catch(() => {});
      await wait(600);
      await check('chọn');
      if (!shot.chon) { shot.chon = 1; await page.screenshot({ path: `tests/shots/m${bots}-${label}-chon.png` }); }
      if (!shot.su) { shot.su = 1; await page.click('#historyBtn'); await wait(400); await check('lịch sử'); await page.screenshot({ path: `tests/shots/m${bots}-${label}-su.png` }); await page.click('#historyClose'); }
      await page.click('#nextBtn', { timeout: 300 }).catch(() => {});
    }
    if (s.turn) await page.click('#callBtn', { timeout: 600 }).catch(() => {});
    await wait(250);
  }
  total[label] = [...found].sort((a, b) => b[1] - a[1]);
  total[label].heights = [...heights];
  await context.close();
}));
for (const [label, list] of Object.entries(total)) { console.log(`== ${label}: bàn cao ${list.heights.join('/')}`); list.slice(0, 9).forEach(([x, n]) => console.log(`  ${n}x ${x}`)); }
server?.kill();
process.exit(0);
