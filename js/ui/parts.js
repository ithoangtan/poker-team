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

export const skullHtml = (count) => (count ? `<i class="skull" title="Đã nhận lại chip ${count} lần" aria-label="Đã nhận lại chip ${count} lần">${count}💀</i>` : '');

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
