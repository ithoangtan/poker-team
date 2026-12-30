import { shuffledDeck, bestFive, describeScore } from './cards.js';

export const MAX_SEATS = 8;
const NEXT_STREET = { preflop: 'flop', flop: 'turn', turn: 'river' };
const BOARD_SIZE = { preflop: 0, flop: 3, turn: 4, river: 5 };

export function createGame({ startChips = 1000, bigBlind = 20, growEvery = 8 } = {}) {
  return {
    startChips,
    baseBigBlind: bigBlind,
    bigBlind,
    growEvery,
    seats: new Array(MAX_SEATS).fill(null),
    button: -1,
    handNo: 0,
    turnNo: 0,
    street: 'waiting',
    board: [],
    deck: [],
    currentBet: 0,
    minRaise: bigBlind,
    toAct: -1,
    smallBlindSeat: -1,
    bigBlindSeat: -1,
    result: null,
    champion: null,
    history: [],
    matchNo: 1,
    actions: [],
  };
}

const HISTORY_LIMIT = 40;
const STREET_ORDER = ['preflop', 'flop', 'turn', 'river'];
const note = (g, p, amount) => (g.actions ??= []).push([STREET_ORDER.indexOf(g.street), p.id, p.lastAction, amount]);

export const isPlaying = (g) => ['preflop', 'flop', 'turn', 'river'].includes(g.street);
export const seatOf = (g, id) => g.seats.findIndex((p) => p?.id === id);
const contenders = (g) => g.seats.filter((p) => p?.inHand && !p.folded);
const canAct = (p) => p?.inHand && !p.folded && p.chips > 0;
export const potTotal = (g) => (isPlaying(g) ? g.seats.reduce((sum, p) => sum + (p?.totalBet ?? 0), 0) : 0);

function nextSeat(g, from, accept) {
  for (let step = 1; step <= MAX_SEATS; step++) {
    const i = (((from + step) % MAX_SEATS) + MAX_SEATS) % MAX_SEATS;
    if (g.seats[i] && accept(g.seats[i])) return i;
  }
  return -1;
}

export function addPlayer(g, { id, name, bot = false, avatar = 0 }) {
  const existing = seatOf(g, id);
  if (existing >= 0) {
    g.seats[existing].leaving = false;
    return existing;
  }
  const spread = [0, 4, 2, 6, 1, 5, 3, 7];
  const seat = spread.find((i) => !g.seats[i]);
  if (seat === undefined) return -1;
  g.seats[seat] = {
    id, name, bot, avatar,
    chips: g.startChips, bet: 0, totalBet: 0, cards: [],
    inHand: false, folded: false, allIn: false, acted: false,
    away: false, leaving: false, lastAction: '', rebuys: 0,
  };
  g.champion = null;
  return seat;
}

export function removePlayer(g, id) {
  const seat = seatOf(g, id);
  if (seat < 0) return;
  const player = g.seats[seat];
  if (isPlaying(g) && player.inHand) {
    player.leaving = true;
    if (!player.folded) foldSeat(g, seat);
    if (isPlaying(g)) return;
  }
  if (g.street === 'showdown') sealHistory(g);
  g.seats[seat] = null;
}

const withChips = (g) => g.seats.filter((p) => p && !p.leaving && p.chips > 0);
export const mustDealAbsent = (g) => {
  const present = withChips(g).filter((p) => !p.away).length;
  return present <= 1 && withChips(g).length >= 2;
};
export const readyPlayers = (g) => withChips(g).filter((p) => !p.away || mustDealAbsent(g));

function post(player, amount) {
  const paid = Math.min(amount, player.chips);
  player.chips -= paid;
  player.bet += paid;
  player.totalBet += paid;
  if (player.chips === 0) player.allIn = true;
  return paid;
}

export function clearLeavers(g) {
  g.seats.forEach((p, i) => { if (p?.leaving) g.seats[i] = null; });
}

export function startHand(g, randomInt) {
  if (isPlaying(g)) return false;
  if (g.street === 'showdown') sealHistory(g);
  clearLeavers(g);
  if (readyPlayers(g).length < 2) return false;
  const dealt = new Set(readyPlayers(g));
  g.handNo++;
  if (g.growEvery) g.bigBlind = g.baseBigBlind * 2 ** Math.min(10, Math.floor((g.handNo - 1) / g.growEvery));
  g.deck = shuffledDeck(randomInt);
  g.board = [];
  g.result = null;
  g.champion = null;
  g.street = 'preflop';
  for (const p of g.seats) {
    if (!p) continue;
    const active = dealt.has(p);
    Object.assign(p, { bet: 0, totalBet: 0, cards: [], inHand: active, folded: false, allIn: false, acted: false, lastAction: '', shown: false, mucked: false, ready: false });
  }
  const active = (p) => p.inHand;
  g.button = nextSeat(g, g.button, active);
  const headsUp = contenders(g).length === 2;
  g.smallBlindSeat = headsUp ? g.button : nextSeat(g, g.button, active);
  g.bigBlindSeat = nextSeat(g, g.smallBlindSeat, active);
  let dealing = g.button;
  for (let n = contenders(g).length * 2; n > 0; n--) {
    dealing = nextSeat(g, dealing, active);
    g.seats[dealing].cards.push(g.deck.pop());
  }
  post(g.seats[g.smallBlindSeat], g.bigBlind / 2);
  post(g.seats[g.bigBlindSeat], g.bigBlind);
  g.seats[g.smallBlindSeat].lastAction = 'Mù nhỏ';
  g.seats[g.bigBlindSeat].lastAction = 'Mù lớn';
  g.actions = [];
  for (const seat of [g.smallBlindSeat, g.bigBlindSeat]) note(g, g.seats[seat], g.seats[seat].bet);
  g.currentBet = g.bigBlind;
  g.minRaise = g.bigBlind;
  g.toAct = g.bigBlindSeat;
  progress(g);
  return true;
}

export function legalActions(g, seat) {
  const p = g.seats[seat];
  if (!isPlaying(g) || g.toAct !== seat || !p) return null;
  const toCall = Math.min(p.chips, Math.max(0, g.currentBet - p.bet));
  const maxTo = p.bet + p.chips;
  const someoneCanAnswer = g.seats.some((q, i) => i !== seat && canAct(q));
  const canRaise = !p.acted && maxTo > g.currentBet && someoneCanAnswer;
  return { toCall, canCheck: toCall === 0, canRaise, minTo: Math.min(maxTo, g.currentBet + g.minRaise), maxTo };
}

function foldSeat(g, seat) {
  const p = g.seats[seat];
  p.folded = true;
  p.lastAction = 'Bỏ bài';
  note(g, p, 0);
  if (contenders(g).length === 1 || seat === g.toAct || roundIsSettled(g)) progress(g);
}

export function act(g, id, action) {
  const seat = seatOf(g, id);
  const legal = seat >= 0 ? legalActions(g, seat) : null;
  if (!legal) return false;
  const p = g.seats[seat];
  const before = p.totalBet;
  if (action.type === 'fold') {
    foldSeat(g, seat);
    return true;
  }
  if (action.type === 'check') {
    if (!legal.canCheck) return false;
    p.lastAction = 'Xem';
  } else if (action.type === 'call') {
    if (legal.canCheck) return false;
    post(p, legal.toCall);
    p.lastAction = p.allIn ? 'Tất tay' : 'Theo';
  } else if (action.type === 'raise') {
    const to = Math.floor(Number(action.to));
    if (!legal.canRaise || !Number.isFinite(to) || to < legal.minTo || to > legal.maxTo) return false;
    const size = to - g.currentBet;
    const opening = g.currentBet === 0;
    post(p, to - p.bet);
    if (size >= g.minRaise) {
      g.minRaise = size;
      for (const q of g.seats) if (q && q !== p) q.acted = false;
    }
    g.currentBet = to;
    p.lastAction = p.allIn ? 'Tất tay' : `${opening ? 'Cược' : 'Tố lên'} ${to}`;
  } else {
    return false;
  }
  p.acted = true;
  note(g, p, p.totalBet - before);
  progress(g);
  return true;
}

const needsToAct = (g, p) => canAct(p) && (!p.acted || p.bet < g.currentBet);

function onlyOneLeftWithNothingToAnswer(g) {
  const able = g.seats.filter(canAct);
  if (able.length > 1) return false;
  if (!able.length) return true;
  const highestOther = Math.max(0, ...contenders(g).filter((p) => p !== able[0]).map((p) => p.bet));
  return able[0].bet >= highestOther;
}

const roundIsSettled = (g) => onlyOneLeftWithNothingToAnswer(g) || !g.seats.some((p) => p && needsToAct(g, p));

function progress(g) {
  g.turnNo++;
  if (contenders(g).length === 1) return finishUncontested(g);
  if (!roundIsSettled(g)) {
    g.toAct = nextSeat(g, g.toAct, (p) => needsToAct(g, p));
    return;
  }
  const runOut = g.seats.filter(canAct).length <= 1;
  if (g.street === 'river' || runOut) {
    while (g.board.length < 5) g.board.push(g.deck.pop());
    return showdown(g);
  }
  g.street = NEXT_STREET[g.street];
  while (g.board.length < BOARD_SIZE[g.street]) g.board.push(g.deck.pop());
  for (const p of g.seats) {
    if (!p) continue;
    p.bet = 0;
    p.acted = false;
    if (canAct(p)) p.lastAction = '';
  }
  g.currentBet = 0;
  g.minRaise = g.bigBlind;
  g.toAct = nextSeat(g, g.button, canAct);
}

function returnUncalledBet(g) {
  const ranked = g.seats.filter((p) => p?.totalBet > 0).sort((a, b) => b.totalBet - a.totalBet);
  const extra = ranked[0].totalBet - (ranked[1]?.totalBet ?? 0);
  if (extra > 0) {
    ranked[0].totalBet -= extra;
    ranked[0].chips += extra;
  }
}

export function buildPots(players) {
  const levels = [...new Set(players.filter((p) => !p.folded).map((p) => p.totalBet))].sort((a, b) => a - b);
  const pots = [];
  let previous = 0;
  levels.forEach((level, index) => {
    const cap = index === levels.length - 1 ? Infinity : level;
    const amount = players.reduce((sum, p) => sum + Math.max(0, Math.min(p.totalBet, cap) - previous), 0);
    const eligible = players.filter((p) => !p.folded && p.totalBet >= level).map((p) => p.id);
    if (amount > 0) pots.push({ amount, eligible });
    previous = level;
  });
  return pots;
}

function finishUncontested(g) {
  returnUncalledBet(g);
  const winner = contenders(g)[0];
  const amount = g.seats.reduce((sum, p) => sum + (p?.totalBet ?? 0), 0);
  winner.chips += amount;
  g.result = { shown: false, pots: [{ amount, winners: [winner.id], hand: '' }], hands: {}, gains: { [winner.id]: amount } };
  endHand(g);
}

function showdown(g) {
  returnUncalledBet(g);
  const players = g.seats.filter((p) => p?.inHand);
  const hands = {};
  for (const p of contenders(g)) {
    const best = bestFive([...p.cards, ...g.board]);
    hands[p.id] = { score: best.score, best: best.cards, name: describeScore(best.score), cards: p.cards };
  }
  const gains = {};
  const pots = buildPots(players).map(({ amount, eligible }) => {
    const top = Math.max(...eligible.map((id) => hands[id].score));
    const order = (id) => (seatOf(g, id) - g.button - 1 + MAX_SEATS) % MAX_SEATS;
    const winners = eligible.filter((id) => hands[id].score === top).sort((a, b) => order(a) - order(b));
    const share = Math.floor(amount / winners.length);
    winners.forEach((id, i) => {
      const won = share + (i < amount % winners.length ? 1 : 0);
      gains[id] = (gains[id] ?? 0) + won;
      g.seats[seatOf(g, id)].chips += won;
    });
    return { amount, winners, hand: hands[winners[0]].name };
  });
  g.result = { shown: true, pots, hands, gains };
  for (const id of pots.flatMap((pot) => pot.winners)) g.seats[seatOf(g, id)].shown = true;
  endHand(g);
}

function recordHand(g) {
  const { gains, hands, shown } = g.result;
  g.history = [...(g.history ?? []), {
    match: g.matchNo ?? 1,
    no: g.handNo,
    board: [...g.board],
    pot: Object.values(gains).reduce((sum, n) => sum + n, 0),
    compared: shown,
    players: g.seats.filter((p) => p?.inHand).map((p) => ({
      id: p.id, name: p.name, paid: p.totalBet, gain: gains[p.id] ?? 0, folded: p.folded, cards: p.cards, hand: hands[p.id]?.name ?? '', open: false,
    })),
    actions: g.actions ?? [],
  }].slice(-HISTORY_LIMIT);
}

export function historyFor(g, id) {
  const last = g.history?.at(-1);
  return (g.history ?? []).map((entry) => ({
    ...entry,
    players: entry.players.map(({ cards, hand, open, ...p }) => {
      const visible = open || p.id === id || (entry === last && g.street === 'showdown' && g.seats[seatOf(g, p.id)]?.shown);
      return visible ? { ...p, cards, hand } : p;
    }),
  }));
}

function sealHistory(g) {
  const last = g.history?.at(-1);
  if (last) for (const p of last.players) p.open ||= Boolean(g.seats[seatOf(g, p.id)]?.shown);
}

function endHand(g) {
  g.street = 'showdown';
  g.toAct = -1;
  recordHand(g);
  for (const p of g.seats) {
    if (!p) continue;
    p.bet = 0;
    p.totalBet = 0;
    p.allIn = false;
  }
  const alive = g.seats.filter((p) => p && p.chips > 0);
  if (alive.length === 1) g.champion = alive[0].id;
}

const canChoose = (g, p) => g.street === 'showdown' && p?.cards.length === 2 && !p.shown;

export function showCards(g, id) {
  const p = g.seats[seatOf(g, id)];
  if (!canChoose(g, p)) return false;
  p.shown = true;
  p.mucked = false;
  return true;
}

export function muckCards(g, id) {
  const p = g.seats[seatOf(g, id)];
  if (!canChoose(g, p) || p.mucked) return false;
  p.mucked = true;
  return true;
}

export function getReady(g, id) {
  const p = g.seats[seatOf(g, id)];
  if (g.street !== 'showdown' || !p || p.ready || p.chips === 0) return false;
  muckCards(g, id);
  p.ready = true;
  return true;
}

export function rebuy(g, id) {
  const p = g.seats[seatOf(g, id)];
  if (!p || p.chips > 0 || (isPlaying(g) && p.inHand)) return false;
  p.chips = g.startChips;
  p.rebuys++;
  p.ready = true;
  p.away = false;
  g.champion = null;
  return true;
}

export function restartMatch(g) {
  if (isPlaying(g)) return false;
  sealHistory(g);
  g.matchNo = (g.matchNo ?? 1) + 1;
  clearLeavers(g);
  for (const p of g.seats) {
    if (p) Object.assign(p, { chips: g.startChips, rebuys: 0, away: false, inHand: false, folded: false, cards: [], lastAction: '', shown: false, mucked: false, ready: false });
  }
  Object.assign(g, { handNo: 0, bigBlind: g.baseBigBlind, street: 'waiting', board: [], result: null, champion: null });
  return true;
}

function publicResult(g) {
  if (!g.result) return null;
  const open = Object.entries(g.result.hands).filter(([id]) => g.seats[seatOf(g, id)]?.shown);
  return { ...g.result, hands: Object.fromEntries(open) };
}

const paidLast = (g, id) => (g.street === 'showdown' ? g.history?.at(-1)?.players.find((p) => p.id === id)?.paid ?? 0 : 0);

export function viewFor(g, id) {
  const mySeat = seatOf(g, id);
  return {
    handNo: g.handNo,
    turnNo: g.turnNo,
    street: g.street,
    board: g.board,
    pot: potTotal(g),
    bigBlind: g.bigBlind,
    nextBlindIn: g.growEvery ? g.growEvery - ((Math.max(1, g.handNo) - 1) % g.growEvery) : 0,
    startChips: g.startChips,
    matchNo: g.matchNo ?? 1,
    currentBet: g.currentBet,
    toAct: g.toAct,
    button: g.button,
    smallBlindSeat: g.smallBlindSeat,
    bigBlindSeat: g.bigBlindSeat,
    result: publicResult(g),
    champion: g.champion,
    mySeat,
    legal: mySeat >= 0 ? legalActions(g, mySeat) : null,
    seats: g.seats.map((p, i) => {
      if (!p) return null;
      const visible = i === mySeat || (g.street === 'showdown' && p.shown);
      const { id: playerId, name, bot, avatar, chips, bet, inHand, folded, allIn, away, leaving, lastAction, rebuys, shown, mucked, ready, totalBet } = p;
      return {
        id: playerId, name, bot, avatar, chips, bet, inHand, folded, allIn, away, leaving, lastAction, rebuys, shown, mucked, ready, paid: isPlaying(g) ? totalBet : paidLast(g, playerId),
        cards: visible ? p.cards : null, cardCount: p.cards.length,
      };
    }),
  };
}
