import { $, cardHtml, escapeHtml, money, skullHtml } from './parts.js';
import { shortName } from './coach-panel.js';

const ROUNDS = ['Vòng 1', 'Flop', 'Turn', 'River'];
let source = null;
let askedAt = 0;
let shownHand = '';
let list = null;

const signed = (n) => (n > 0 ? `+${money(n)}` : n < 0 ? `−${money(-n)}` : '0');
const labelOf = (n) => (n > 0 ? 'lời' : n < 0 ? 'lỗ' : 'hoà');
const toneOf = (n) => (n > 0 ? 'up' : n < 0 ? 'down' : '');

function actionText([, , label, amount]) {
  if (label === 'Bỏ bài') return 'bỏ bài';
  if (label === 'Xem') return 'xem';
  if (/^(Tố lên|Cược)/.test(label)) return `${label.replace(/\d+$/, (n) => money(n)).toLowerCase()}`;
  return `${label.toLowerCase()} ${money(amount)}`;
}

function roundsHtml(entry, nameOf) {
  return ROUNDS.map((title, i) => {
    const moves = entry.actions.filter(([street]) => street === i);
    if (!moves.length) return '';
    return `<p><b>${title}:</b> ${moves.map((m) => `${nameOf(m[1])} ${actionText(m)}`).join(', ')}.</p>`;
  }).join('');
}

function handHtml(entry, myId, open) {
  const nameOf = (id) => (id === myId ? 'Bạn' : escapeHtml(entry.players.find((p) => p.id === id)?.name ?? '?'));
  const winners = entry.players.filter((p) => p.gain > 0);
  const best = winners.find((p) => p.hand)?.hand;
  const how = !entry.compared ? 'mọi người khác bỏ bài' : best ? shortName(best) : '';
  const rows = [...entry.players].sort((a, b) => (b.gain - b.paid) - (a.gain - a.paid)).map((p) => {
    const net = p.gain - p.paid;
    const state = p.folded ? 'bỏ bài' : p.cards && p.hand ? shortName(p.hand) : p.cards ? '' : 'úp bài';
    return `<li class="${p.id === myId ? 'mine' : ''}">
      <span class="h-name"><b>${nameOf(p.id)}</b><small>${escapeHtml(state)}</small></span>
      <span class="mini">${p.cards ? p.cards.map((c) => cardHtml(c)).join('') : ''}</span>
      <span class="h-paid"><small>đã bỏ</small>${money(p.paid)}</span>
      <span class="h-net ${toneOf(net)}"><small>${labelOf(net)}</small>${signed(net)}</span></li>`;
  }).join('');
  return `<article class="h-hand">
    <header><b>Ván ${entry.no}</b><span>${winners.map((p) => nameOf(p.id)).join(', ')} thắng${how ? ` · ${escapeHtml(how)}` : ''}</span><span class="h-pot">Hũ ${money(entry.pot)}</span></header>
    ${entry.board.length ? `<div class="mini">${entry.board.map((c) => cardHtml(c)).join('')}</div>` : ''}
    <ul>${rows}</ul>
    <details ${open ? 'open' : ''} data-hand="${entry.match}-${entry.no}"><summary>Diễn biến từng vòng</summary>${roundsHtml(entry, nameOf)}</details>
  </article>`;
}

function totalsHtml(view, entries) {
  const played = entries.filter((e) => e.match === view.matchNo);
  if (!played.length) return '';
  const myId = view.seats[view.mySeat]?.id;
  const totals = new Map();
  for (const entry of played) {
    for (const p of entry.players) {
      const sum = totals.get(p.id) ?? { name: p.name, paid: 0, net: 0, wins: 0, hands: 0 };
      sum.paid += p.paid;
      sum.net += p.gain - p.paid;
      sum.wins += p.gain > p.paid ? 1 : 0;
      sum.hands++;
      totals.set(p.id, sum);
    }
  }
  const rows = [...totals].sort((a, b) => b[1].net - a[1].net).map(([id, t]) => `<li class="${id === myId ? 'mine' : ''}">
    <span class="h-name"><b>${id === myId ? 'Bạn' : escapeHtml(t.name)} ${skullHtml(view.seats.find((p) => p?.id === id)?.rebuys)}</b><small>thắng ${t.wins}/${t.hands} ván</small></span>
    <span class="h-paid"><small>đã bỏ</small>${money(t.paid)}</span>
    <span class="h-net ${toneOf(t.net)}"><small>${labelOf(t.net)}</small>${signed(t.net)}</span></li>`).join('');
  const since = played[0].no > 1 ? `từ ván ${played[0].no}` : `${played.length} ván`;
  return `<article class="h-hand h-total"><header><b>Cả trận này</b><span>${since}</span></header><ul>${rows}</ul></article>`;
}

function draw() {
  const view = source.view();
  if (!view) return;
  const opened = new Set([...document.querySelectorAll('#historyBody details[open]')].map((d) => d.dataset.hand));
  const at = $('history').scrollTop;
  const myId = view.seats[view.mySeat]?.id;
  let match = view.matchNo;
  const hands = [...(list ?? [])].reverse().map((entry) => {
    const divider = entry.match !== match ? `<h3>Trận ${entry.match}</h3>` : '';
    match = entry.match;
    return divider + handHtml(entry, myId, opened.has(`${entry.match}-${entry.no}`));
  }).join('');
  $('historyBody').innerHTML = `<header><h2>Lịch sử ván</h2><button class="btn small" id="historyClose">Đóng</button></header>
    ${!list ? '<p class="hint">Đang tải lịch sử từ chủ bàn…</p>' : !list.length ? '<p class="hint">Chưa xong ván nào. Xong ván đầu tiên là có ở đây.</p>' : ''}
    ${list?.length ? totalsHtml(view, list) + hands : ''}`;
  $('historyClose').onclick = () => $('history').close();
  $('history').scrollTop = at;
}

export function receiveHistory(entries) {
  list = entries;
  if ($('history').open) draw();
}

const stampOf = (view) => [view.matchNo, view.handNo, view.street === 'showdown', view.seats.map((p) => (p?.shown ? 1 : 0)).join('')].join('|');

function ask() {
  askedAt = Date.now();
  shownHand = stampOf(source.view());
  source.ask();
}

export function openHistory(from) {
  source = from;
  if (!source.view()) return;
  list = null;
  $('history').onclick = (event) => { if (event.target === $('history')) $('history').close(); };
  draw();
  $('history').showModal();
  $('history').scrollTop = 0;
  ask();
}

export function refreshHistory() {
  if (!$('history').open) return;
  const view = source.view();
  if (!view) { $('history').close(); return; }
  if (stampOf(view) !== shownHand || (!list && Date.now() - askedAt > 2000)) ask();
}
