import { RANKS, SUITS, rankOf, suitOf } from '../engine/cards.js';

export const AVATARS = ['🐯', '🐼', '🦊', '🐸', '🐙', '🦉', '🐳', '🦄', '🤖', '👾', '🎃', '👽', '🦖', '🐲', '🐵'];
export const $ = (id) => document.getElementById(id);
export const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const money = (n) => Number(n).toLocaleString('vi-VN');

export function cardHtml(card, extra = '') {
  if (card === null || card === undefined) return `<span class="card back ${extra}" aria-label="Bài úp"></span>`;
  const suit = suitOf(card);
  const red = suit === 1 || suit === 2 ? 'red' : '';
  return `<span class="card ${red} ${extra}" data-card="${card}" aria-label="${RANKS[rankOf(card)]} ${['bích', 'cơ', 'rô', 'chuồn'][suit]}"><b>${RANKS[rankOf(card)]}</b><i>${SUITS[suit]}</i></span>`;
}

export function chipStack(amount, bigBlind) {
  const height = Math.max(1, Math.min(7, Math.round(Math.log2(amount / bigBlind + 1) * 1.8)));
  return `<span class="stack">${Array.from({ length: height }, (_, i) => `<i style="--n:${i}" class="c${(height - i) % 3}"></i>`).join('')}</span>`;
}

let toastTimer = 0;
export function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2800);
}

export function confirmBox(text, yes = 'Đồng ý', no = 'Ở lại') {
  return new Promise((resolve) => {
    const box = $('ask');
    $('askText').textContent = text;
    $('askYes').textContent = yes;
    $('askNo').textContent = no;
    const finish = (value) => { box.onclose = null; if (box.open) box.close(); resolve(value); };
    $('askYes').onclick = () => finish(true);
    $('askNo').onclick = () => finish(false);
    box.onclose = () => finish(false);
    box.showModal();
  });
}

let audio = null;
export const sound = {
  on: localStorage.getItem('poker.sound') !== 'off',
  toggle() {
    this.on = !this.on;
    localStorage.setItem('poker.sound', this.on ? 'on' : 'off');
  },
  unlock() {
    if (!this.on) return;
    try {
      audio ??= new AudioContext();
      if (audio.state !== 'running') audio.resume();
    } catch { this.on = false; }
  },
  play(kind) {
    if (!this.on) return;
    try {
      audio ??= new AudioContext();
      if (audio.state !== 'running') return void audio.resume();
      const notes = { turn: [660, 880], chip: [1400], card: [320], win: [523, 659, 784, 1047] }[kind];
      notes.forEach((frequency, i) => {
        const at = audio.currentTime + i * 0.09;
        const wave = audio.createOscillator();
        const gain = audio.createGain();
        wave.type = kind === 'card' ? 'triangle' : 'sine';
        wave.frequency.value = frequency;
        gain.gain.setValueAtTime(0.09, at);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
        wave.connect(gain).connect(audio.destination);
        wave.start(at);
        wave.stop(at + 0.18);
      });
    } catch { this.on = false; }
  },
};
