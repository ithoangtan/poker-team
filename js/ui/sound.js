const noiseOf = (context) => {
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
};

function brush({ context, out, noise }, at, { from, to, length, level, q = 1.2 }) {
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  source.buffer = noise;
  filter.type = 'bandpass';
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + length * 0.25);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(gain).connect(out);
  source.start(at, Math.random() * 0.5, length + 0.02);
}

function ring({ context, out }, at, { pitch, length, level, type = 'sine', slide = pitch }) {
  const wave = context.createOscillator();
  const gain = context.createGain();
  wave.type = type;
  wave.frequency.setValueAtTime(pitch, at);
  wave.frequency.exponentialRampToValueAtTime(slide, at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  wave.connect(gain).connect(out);
  wave.start(at);
  wave.stop(at + length + 0.02);
}

const bell = (kit, at, pitch, level = 0.42, length = 0.6) => {
  ring(kit, at, { pitch, length, level });
  ring(kit, at, { pitch: pitch * 2.01, length: length * 0.6, level: level * 0.35 });
};
const clink = (kit, at, pitch = 2900, level = 0.3) => {
  ring(kit, at, { pitch, length: 0.09, level: level * 1.8, type: 'triangle' });
  ring(kit, at, { pitch: pitch * 1.52, length: 0.06, level });
  brush(kit, at, { from: 5200, to: 3400, length: 0.035, level: level * 3 });
};
const slide = (kit, at, level = 1.9) => brush(kit, at, { from: 1500, to: 4200, length: 0.13, level });
const snap = (kit, at) => {
  brush(kit, at, { from: 3600, to: 1300, length: 0.09, level: 2.6 });
  ring(kit, at + 0.02, { pitch: 380, slide: 210, length: 0.07, level: 0.6 });
};
const knock = (kit, at) => {
  ring(kit, at, { pitch: 430, slide: 210, length: 0.09, level: 0.8 });
  brush(kit, at, { from: 900, to: 400, length: 0.04, level: 1.4 });
};

export const RECIPES = {
  deal: (kit, at) => { for (let i = 0; i < 6; i++) slide(kit, at + i * 0.085); },
  flip: snap,
  chips: (kit, at) => { for (let i = 0; i < 3; i++) clink(kit, at + i * 0.055, 2700 + i * 260); },
  raise: (kit, at) => { for (let i = 0; i < 6; i++) clink(kit, at + i * 0.045, 2500 + i * 190, 0.34); },
  allin: (kit, at) => {
    for (let i = 0; i < 10; i++) clink(kit, at + i * 0.04, 2300 + (i % 4) * 280, 0.34);
    ring(kit, at, { pitch: 150, slide: 420, length: 0.5, level: 0.35, type: 'triangle' });
  },
  check: (kit, at) => { knock(kit, at); knock(kit, at + 0.13); },
  fold: (kit, at) => brush(kit, at, { from: 2600, to: 700, length: 0.22, level: 2.6 }),
  turn: (kit, at) => { bell(kit, at, 784); bell(kit, at + 0.14, 1175, 0.45, 0.8); },
  hurry: (kit, at) => ring(kit, at, { pitch: 1320, length: 0.1, level: 0.6, type: 'square' }),
  win: (kit, at) => [523, 659, 784, 1047].forEach((pitch, i) => bell(kit, at + i * 0.11, pitch, 0.4, i === 3 ? 1.1 : 0.45)),
  champion: (kit, at) => {
    [523, 523, 523, 698, 880, 784, 1047].forEach((pitch, i) => bell(kit, at + [0, 0.13, 0.26, 0.4, 0.62, 0.84, 1.02][i], pitch, 0.38, i === 6 ? 1.6 : 0.4));
    for (let i = 0; i < 12; i++) clink(kit, at + 1.1 + i * 0.05, 2500 + (i % 5) * 230, 0.2);
  },
  lose: (kit, at) => { ring(kit, at, { pitch: 392, slide: 330, length: 0.28, level: 0.4, type: 'triangle' }); ring(kit, at + 0.24, { pitch: 294, slide: 220, length: 0.5, level: 0.4, type: 'triangle' }); },
  pot: (kit, at) => { for (let i = 0; i < 8; i++) clink(kit, at + i * 0.06, 3100 - i * 120, 0.24); },
  pop: (kit, at) => ring(kit, at, { pitch: 420, slide: 980, length: 0.16, level: 0.9 }),
  join: (kit, at) => { bell(kit, at, 587, 0.3, 0.3); bell(kit, at + 0.1, 880, 0.3, 0.45); },
};

export function makeKit(context) {
  const master = context.createGain();
  const limiter = context.createDynamicsCompressor();
  master.gain.value = 1.1;
  limiter.threshold.value = -10;
  limiter.ratio.value = 8;
  const finish = context.createGain();
  finish.gain.value = 0.8;
  master.connect(limiter).connect(finish).connect(context.destination);
  return { context, out: master, noise: noiseOf(context) };
}

let kit = null;
const remembered = () => { try { return localStorage.getItem('poker.sound') !== 'off'; } catch { return true; } };

export const sound = {
  on: remembered(),
  unlock() {
    if (!this.on) return;
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Context) return;
    if (!kit || kit.context.state === 'closed') kit = makeKit(new Context());
    if (kit.context.state !== 'running') kit.context.resume().catch(() => {});
  },
  toggle() {
    this.on = !this.on;
    localStorage.setItem('poker.sound', this.on ? 'on' : 'off');
    if (!this.on) return;
    this.unlock();
    this.play('turn');
  },
  play(name, delay = 0) {
    if (!this.on || !kit) return;
    const { context } = kit;
    const start = () => RECIPES[name](kit, context.currentTime + 0.02 + delay);
    if (context.state === 'running') start();
    else context.resume().then(() => { if (context.state === 'running') start(); }).catch(() => {});
  },
};

export function soundsBetween(before, view) {
  if (!before || !view) return [];
  const list = [];
  const add = (name, delay = 0) => list.push([name, delay]);
  const mine = view.seats[view.mySeat];
  const newHand = view.handNo > before.handNo;
  const opened = newHand ? view.board.length : view.board.length - before.board.length;
  const finished = view.street === 'showdown' && (before.street !== 'showdown' || newHand);
  if (newHand) add('deal');
  else if (before.toAct >= 0 && view.turnNo !== before.turnNo) {
    const was = before.seats[before.toAct];
    const now = view.seats[before.toAct];
    if (was && now?.id === was.id) {
      if (now.folded && !was.folded) add('fold');
      else if (now.allIn || (now.lastAction === 'Tất tay' && was.lastAction !== 'Tất tay')) add('allin');
      else if (/^(Tố|Cược)/.test(now.lastAction) && now.lastAction !== was.lastAction) add('raise');
      else if (now.chips < was.chips || (finished && before.currentBet > was.bet)) add('chips');
      else add('check');
    }
  }
  for (let i = 0; i < opened; i++) add('flip', 0.15 + i * 0.35);
  if (finished) {
    const after = 0.5 + Math.max(0, opened) * 0.35;
    if (view.champion) add('champion', after);
    else if (mine && view.result?.gains[mine.id]) add('win', after);
    else if (mine?.inHand && !mine.folded) add('lose', after);
    else add('pot', after);
  }
  if (view.legal && view.turnNo !== before.turnNo) add('turn', newHand ? 0.6 : 0.3 + Math.max(0, opened) * 0.35);
  if (!finished && view.seats.some((p, i) => p?.shown && p.id === before.seats[i]?.id && !before.seats[i].shown)) add('flip');
  if (view.seats.some((p, i) => p?.emote && p.emote !== before.seats[i]?.emote)) add('pop');
  if (view.seats.some((p, i) => p && p.id !== before.seats[i]?.id && !p.bot)) add('join');
  return list;
}
