import { cardHtml, skullHtml, chipStack, escapeHtml, money, AVATARS, $ } from './parts.js';
import { handOf, shortName, shortResult } from './coach-panel.js';

const seatNodes = new Map();
let shownHand = -1;
let shownBoard = [];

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
  if (count === 1) return [height * 0.5];
  if (count === 2) return [height * 0.63, 50];
  return [height - 54, height / 2, 50];
}

function placeInColumns(order, { width, height }, board) {
  const [left, top, right] = SIDES[order.length - 1] ?? [0, 0, 0];
  const edge = 38;
  const clear = (y) => (y > board.top - 12 && y < board.bottom + 13 ? board.bottom + 15 : y);
  const belowBanner = (y) => (y > board.top - 12 && y < board.bottom + 46 ? board.bottom + 54 : y);
  const side = (count, x, betX, anchor) => columnRows(count, height).slice(0, count).map((y) => ({ x, y, anchor, bet: [betX, y > height - 60 ? height - 112 : clear(y - 6)], gain: [betX, y > height - 60 ? height - 112 : belowBanner(y - 6)] }));
  const mineTop = height - 92;
  const spots = [{ x: width / 2, y: height - 46, bet: [width / 2, mineTop - 13] },
    ...side(left, edge, 78, 'from-left'),
    ...(top ? [{ x: width / 2, y: 4, hang: true, anchor: 'from-left', bet: [width / 2 + 40, 34] }] : []),
    ...side(right, width - edge, width - 78, 'from-right').reverse()];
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
  const card = Math.max(30, Math.min(52, Math.floor((size.width - 176) / 5), Math.floor((size.height - 265) / 1.42)));
  const boardTop = Math.max(103, Math.round(size.height * 0.36 - card * 0.71));
  if (compact) {
    stage.style.setProperty('--cw', `${card}px`);
    stage.style.setProperty('--board-top', `${boardTop}px`);
  } else stage.style.removeProperty('--cw');
  stage.style.setProperty('--mine', `${compact ? Math.max(42, Math.min(56, Math.floor((size.width - 236) / 2))) : Math.max(56, Math.min(74, Math.round(size.height * 0.12)))}px`);
  return compact ? placeInColumns(order, size, { top: boardTop, bottom: boardTop + card * 1.42 }) : placeOnEllipse(order, size);
}

function endTag(view, p, mine) {
  const hand = handOf(view, p);
  if (hand && (mine || p.shown)) return [shortName(hand.name), view.result?.gains[p.id] ? 'gold' : ''];
  if (p.shown) return ['Cho xem', ''];
  if (p.folded) return ['Bỏ bài', 'mute'];
  if (!p.inHand) return ['', ''];
  if (view.result?.gains[p.id]) return ['Thắng', 'gold'];
  return [p.mucked ? 'Úp bài' : 'Đang úp', 'mute'];
}

function troubleOf(p) {
  if (p.leaving) return 'Đã rời';
  if (p.away) return 'Tạm vắng';
  return p.online ? '' : 'Mất mạng';
}

function seatHtml(view, p, i, handlers) {
  const mine = i === view.mySeat;
  const ended = view.street === 'showdown';
  const hand = ended && view.result?.gains[p.id] ? handOf(view, p) : null;
  const best = hand && new Set(hand.best);
  const visible = p.inHand && (!p.folded || (p.cards && (mine || p.shown)));
  const cards = visible ? (p.cards ?? new Array(p.cardCount).fill(null)).map((c) => cardHtml(c, best?.has(c) ? 'best' : '')).join('') : '';
  const trouble = troubleOf(p);
  const [tag, tagTone] = ended && !trouble ? endTag(view, p, mine) : ['', ''];
  const paid = !ended && p.inHand && p.paid ? `Đã bỏ ${money(p.paid)}` : '';
  const badge = trouble || (ended ? '' : p.lastAction);
  const tone = /Bỏ|vắng|rời|mạng/.test(badge) ? 'mute' : /Tố|Cược|Tất/.test(badge) ? 'hot' : '';
  const out = p.chips === 0 && !p.inHand;
  return `
    <div class="hand">${cards}</div>
    <div class="who"><span class="ring"></span><span class="face">${AVATARS[p.avatar % AVATARS.length]}</span></div>
    <div class="plate"><div class="title"><b>${mine ? 'Bạn' : escapeHtml(p.name)}</b>${skullHtml(p.rebuys)}</div><span>${out ? 'Hết chip' : p.allIn && p.chips === 0 ? 'Tất tay' : money(p.chips)}</span>
      ${paid ? `<em class="paid ${paid.length > 12 ? 'tight' : ''}">${paid}</em>` : ''}
      ${tag ? `<em class="${tagTone} ${tag.length > 12 ? 'tight' : ''}">${escapeHtml(tag)}</em>` : ''}
      ${view.button === i && view.handNo ? '<i class="dealer" title="Nút chia bài">D</i>' : ''}
      ${ended && p.ready && !p.bot ? '<i class="ready" title="Đã sẵn sàng ván mới">✓</i>' : ''}</div>
    ${badge ? `<div class="badge ${tone}">${escapeHtml(badge)}</div>` : ''}
    ${p.emote ? `<span class="emote">${p.emote}</span>` : ''}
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
  const opening = Math.max(0, view.board.length - (newHand ? 0 : shownBoard.length));
  if (opening || newHand) $('stage').style.setProperty('--settle', `${opening ? 0.45 + opening * 0.35 : 0.1}s`);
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
      newHand && 'deal', place.hang && 'hang', view.street === 'showdown' && 'ended', p.emote && 'talking', view.street === 'showdown' && p.shown && p.cards && 'shown'].filter(Boolean).join(' ');
    node.seat.style.left = `${place.x}px`;
    node.seat.style.top = `${place.y}px`;
    node.seat.style.zIndex = Math.round((place.y / $('stage').clientHeight) * 100);
    const gain = view.street === 'showdown' ? view.result?.gains[p.id] : 0;
    const betHtml = gain ? `<b class="gain">+${money(gain)}</b>` : p.bet ? `${chipStack(p.bet, view.bigBlind)}<b>${money(p.bet)}</b>` : '';
    if (betHtml !== node.betHtml) {
      node.bet.innerHTML = betHtml;
      node.betHtml = betHtml;
    }
    node.bet.className = `bet ${place.anchor ?? ''}`;
    [node.bet.style.left, node.bet.style.top] = (gain && place.gain ? place.gain : place.bet).map((n) => `${n}px`);
  }
  renderBoard(view, newHand);
  $('pot').innerHTML = view.pot ? `${chipStack(view.pot, view.bigBlind)}<span>Hũ <b>${money(view.pot)}</b></span>` : '';
  $('banner').innerHTML = bannerText(view);
  $('banner').classList.toggle('on', Boolean($('banner').innerHTML));
  shownHand = view.handNo;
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
}
