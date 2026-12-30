import { cardHtml, chipStack, escapeHtml, money, AVATARS, $, sound } from './parts.js';
import { shortResult } from './coach-panel.js';

const seatNodes = new Map();
let shownHand = -1;
let shownBoard = [];
let previous = null;

export function drawMotif() {
  const star = Array.from({ length: 28 }, (_, i) => {
    const angle = (i * Math.PI) / 14;
    const radius = i % 2 ? 11 : 30;
    return `${(Math.sin(angle) * radius).toFixed(1)},${(-Math.cos(angle) * radius).toFixed(1)}`;
  }).join(' ');
  const ring = (r, dash, w = 0.8) => `<circle r="${r}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-dasharray="${dash}"/>`;
  $('motif').innerHTML = `<polygon points="${star}" fill="currentColor"/>${ring(36, '0')}${ring(42, '2 3', 5)}${ring(48, '0')}${ring(58, '7 4', 3)}${ring(66, '0')}${ring(76, '1 4', 6)}${ring(84, '0', 1.4)}`;
}

const SIDES = { 1: [0, 1, 0], 2: [1, 0, 1], 3: [1, 1, 1], 4: [2, 0, 2], 5: [2, 1, 2], 6: [3, 0, 3], 7: [3, 1, 3] };

function columnRows(count, height) {
  if (count === 1) return [height * 0.4];
  if (count === 2) return [height * 0.66, height * 0.27];
  return [height - 52, (height - 2) / 2, 50];
}

function placeInColumns(order, { width, height }) {
  const me = { x: width / 2, y: height - 46, bet: [width / 2, height - 104] };
  const [left, top, right] = SIDES[order.length - 1] ?? [0, 0, 0];
  const edge = 37;
  const side = (rows, x, inward) => rows.map((y) => ({ x, y, bet: [x + inward * 46, y - 6] }));
  const spots = [me,
    ...side(columnRows(left, height).slice(0, left), edge, 1),
    ...(top ? [{ x: width / 2, y: 46, bet: [width / 2 + 50, 40] }] : []),
    ...side(columnRows(right, height).slice(0, right), width - edge, -1).reverse()];
  return new Map(order.map((seat, i) => [seat, spots[i]]));
}

function placeOnEllipse(order, { width, height }) {
  const portrait = width < height * 1.15;
  const [rx, ry, cy] = portrait ? [38, 34, 48] : [41, 35, 47];
  const at = (x, y) => [(x * width) / 100, (y * height) / 100];
  return new Map(order.map((seat, i) => {
    let angle = Math.PI / 2 + (i * 2 * Math.PI) / order.length;
    angle += Math.sin(2 * (angle - Math.PI / 2)) * (portrait ? 0.14 : -0.16);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const x = 50 + rx * cos;
    const y = cy + ry * sin;
    const shift = Math.abs(cos) < 0.35 && sin < 0 ? 10 : 0;
    const drop = portrait && Math.abs(sin) < 0.35 ? 9 : 0;
    const [px, py] = at(x, y);
    return [seat, { x: px, y: py, bet: at(50 + (x - 50) * 0.56 + shift, 47 + (y - 47) * (sin > 0.8 ? 0.5 : 0.56) + drop) }];
  }));
}

function placeSeats(view) {
  const taken = view.seats.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
  const start = Math.max(0, taken.indexOf(view.mySeat));
  const order = [...taken.slice(start), ...taken.slice(0, start)];
  const stage = $('stage');
  const size = { width: stage.clientWidth, height: stage.clientHeight };
  const compact = size.width < 700;
  stage.classList.toggle('compact', compact);
  if (compact) stage.style.setProperty('--cw', `${Math.max(30, Math.min(50, Math.floor((size.width - 172) / 5)))}px`);
  else stage.style.removeProperty('--cw');
  stage.style.setProperty('--mine', `${Math.max(42, Math.min(56, Math.floor((size.width - 236) / 2)))}px`);
  return compact ? placeInColumns(order, size) : placeOnEllipse(order, size);
}

function seatHtml(view, p, i, handlers) {
  const mine = i === view.mySeat;
  const winner = view.result?.gains[p.id];
  const hand = view.street === 'showdown' ? view.result?.hands[p.id] : null;
  const best = hand && winner ? new Set(hand.best) : null;
  const cards = p.inHand && !p.folded
    ? (p.cards ?? new Array(p.cardCount).fill(null)).map((c) => cardHtml(c, best ? (best.has(c) ? 'best' : 'dim') : '')).join('') : '';
  const badge = p.leaving ? 'Đã rời' : p.away ? 'Tạm vắng' : !p.online ? 'Mất mạng' : hand ? hand.name : winner && !hand ? 'Thắng' : p.lastAction;
  const tone = /Bỏ|vắng|rời|mạng/.test(badge) ? 'mute' : /Tố|Cược|Tất/.test(badge) ? 'hot' : hand && winner ? 'gold' : '';
  const out = p.chips === 0 && !p.inHand;
  return `
    <div class="hand">${cards}</div>
    <div class="who">
      <span class="ring"></span><span class="face">${AVATARS[p.avatar % AVATARS.length]}</span>
      ${view.button === i && view.handNo ? '<span class="dealer" title="Nút chia bài">D</span>' : ''}
      ${p.emote ? `<span class="emote">${p.emote}</span>` : ''}
    </div>
    <div class="plate"><b>${mine ? 'Bạn' : escapeHtml(p.name)}</b><span>${out ? 'Hết chip' : p.allIn && p.chips === 0 ? 'Tất tay' : money(p.chips)}</span></div>
    ${badge ? `<div class="badge ${tone}">${escapeHtml(badge)}</div>` : ''}
    ${winner ? `<div class="gain">+${money(winner)}</div>` : ''}
    ${handlers.canKick(p) ? `<button class="kick" data-kick="${escapeHtml(p.id)}" aria-label="Mời ${escapeHtml(p.name)} ra khỏi bàn">×</button>` : ''}`;
}

export function renderTable(view, handlers) {
  const places = placeSeats(view);
  for (const [seat, node] of seatNodes) {
    if (!places.has(seat)) {
      node.seat.remove();
      node.bet.remove();
      seatNodes.delete(seat);
    }
  }
  const newHand = shownHand !== view.handNo;
  for (const [seat, place] of places) {
    const p = view.seats[seat];
    let node = seatNodes.get(seat);
    if (!node) {
      node = { seat: document.createElement('div'), bet: document.createElement('div'), html: '', betHtml: '' };
      $('seats').append(node.bet, node.seat);
      seatNodes.set(seat, node);
    }
    const html = seatHtml(view, p, seat, handlers);
    if (html !== node.html) {
      node.seat.innerHTML = html;
      node.html = html;
    }
    node.seat.className = ['seat', seat === view.mySeat && 'me', view.toAct === seat && 'turn', p.folded && 'folded',
      (!p.online || p.away || (!p.inHand && view.handNo > 0)) && 'idle', view.result?.gains[p.id] && 'winner',
      newHand && 'deal', p.emote && 'talking', view.street === 'showdown' && view.result?.hands[p.id] && 'shown'].filter(Boolean).join(' ');
    node.seat.style.left = `${place.x}px`;
    node.seat.style.top = `${place.y}px`;
    node.seat.style.zIndex = Math.round((place.y / $('stage').clientHeight) * 100);
    const betHtml = p.bet ? `${chipStack(p.bet, view.bigBlind)}<b>${money(p.bet)}</b>` : '';
    if (betHtml !== node.betHtml) {
      node.bet.innerHTML = betHtml;
      node.betHtml = betHtml;
      if (betHtml && previous) sound.play('chip');
    }
    node.bet.className = 'bet';
    [node.bet.style.left, node.bet.style.top] = place.bet.map((n) => `${n}px`);
  }
  renderBoard(view, newHand);
  $('pot').innerHTML = view.pot ? `${chipStack(view.pot, view.bigBlind)}<span>Hũ <b>${money(view.pot)}</b></span>` : '';
  $('banner').innerHTML = bannerText(view);
  $('banner').classList.toggle('on', Boolean($('banner').innerHTML));
  shownHand = view.handNo;
  previous = view;
}

function bannerText(view) {
  if (view.champion) {
    const champ = view.seats.find((p) => p?.id === view.champion);
    return `🏆 <b>${view.seats[view.mySeat]?.id === view.champion ? 'Bạn' : escapeHtml(champ?.name ?? '')}</b> vô địch trận này!<small>${shortResult(view)}</small>`;
  }
  return view.street === 'showdown' && view.result ? shortResult(view) : '';
}

function renderBoard(view, newHand) {
  const board = $('board');
  if (newHand || view.board.length < shownBoard.length) {
    board.innerHTML = '';
    shownBoard = [];
  }
  view.board.slice(shownBoard.length).forEach((card, i) => {
    board.insertAdjacentHTML('beforeend', `<span class="flip" style="--d:${i * 0.35}s"><span class="inner">${cardHtml(card)}${cardHtml(null)}</span></span>`);
    if (previous) setTimeout(() => sound.play('card'), i * 350);
  });
  shownBoard = [...view.board];
  const winners = view.result?.pots[0]?.winners ?? [];
  const best = view.result?.shown ? new Set(view.result.hands[winners[0]].best) : null;
  board.querySelectorAll('.card[data-card]').forEach((node) => {
    node.classList.toggle('best', Boolean(best?.has(Number(node.dataset.card))));
    node.classList.toggle('dim', Boolean(best && !best.has(Number(node.dataset.card))));
  });
}

export function updateTurnClock(view, millisLeft) {
  const node = seatNodes.get(view.toAct);
  if (!node) return;
  const ratio = Math.max(0, Math.min(1, millisLeft / (view.turnSeconds * 1000)));
  node.seat.style.setProperty('--left', `${ratio * 360}deg`);
  node.seat.classList.toggle('hurry', millisLeft < 10000);
}

export function resetTable() {
  for (const node of seatNodes.values()) { node.seat.remove(); node.bet.remove(); }
  seatNodes.clear();
  $('board').innerHTML = '';
  shownBoard = [];
  shownHand = -1;
  previous = null;
}
