import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const url = process.argv[2] ?? 'http://127.0.0.1:4174/';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--autoplay-policy=document-user-activation-required'] });
const context = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
await context.addInitScript(() => {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function link(target, ...rest) {
    if (target === this.context.destination && !(this instanceof AnalyserNode)) {
      const ear = this.context.createAnalyser();
      ear.fftSize = 2048;
      connect.call(this, ear);
      const data = new Float32Array(2048);
      window.ear = { context: this.context, bursts: 0, peak: 0 };
      let quiet = true;
      setInterval(() => {
        ear.getFloatTimeDomainData(data);
        const peak = data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        window.ear.peak = Math.max(window.ear.peak, peak);
        if (peak > 0.05 && quiet) window.ear.bursts++;
        quiet = peak < 0.02;
      }, 25);
    }
    return connect.call(this, target, ...rest);
  };
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(url);
await page.fill('#nameInput', 'Tai');
await page.tap('#soloBtn');
const hear = () => page.evaluate(() => window.ear && { trạngThái: ear.context.state, sốLầnKêu: ear.bursts, đỉnh: +ear.peak.toFixed(2) });
const end = Date.now() + 28000;
while (Date.now() < end) {
  if (await page.locator('#nextBtn').count()) { await page.waitForTimeout(500); await page.tap('#nextBtn', { timeout: 800 }).catch(() => {}); }
  if (await page.locator('#callBtn:enabled').count()) { await page.waitForTimeout(500); await page.tap('#callBtn', { timeout: 800 }).catch(() => {}); }
  await page.waitForTimeout(200);
}
const on = await hear();
await page.tap('#soundBtn');
await page.waitForTimeout(1600);
const from = (await hear()).sốLầnKêu;
for (let i = 0; i < 40; i++) { if (await page.locator('#callBtn:enabled').count()) await page.tap('#callBtn', { timeout: 500 }).catch(() => {}); await page.waitForTimeout(200); }
const muted = (await hear()).sốLầnKêu - from;
await page.tap('#soundBtn');
await page.waitForTimeout(700);
console.log(JSON.stringify({ khiBật: on, kêuKhiTắt: muted, bậtLạiKêuThử: (await hear()).sốLầnKêu - from - muted > 0, lỗi: errors }));
process.exit(0);
