export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const SUITS = ['♠', '♥', '♦', '♣'];
export const HAND_NAMES = ['Mậu thầu', 'Đôi', 'Hai đôi', 'Sám cô', 'Sảnh', 'Thùng', 'Cù lũ', 'Tứ quý', 'Thùng phá sảnh'];

export const rankOf = (card) => card >> 2;
export const suitOf = (card) => card & 3;
export const makeCard = (rank, suit) => rank * 4 + suit;
export const cardText = (card) => RANKS[rankOf(card)] + SUITS[suitOf(card)];

export function parseCards(text) {
  const suits = { s: 0, h: 1, d: 2, c: 3 };
  return text.split(' ').map((t) => makeCard(RANKS.indexOf(t.slice(0, -1)), suits[t.slice(-1)]));
}

export function secureRandomInt(limit) {
  const ceiling = Math.floor(0x100000000 / limit) * limit;
  const buffer = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(buffer); while (buffer[0] >= ceiling);
  return buffer[0] % limit;
}

export function shuffledDeck(randomInt = secureRandomInt) {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function straightHigh(mask) {
  for (let high = 12; high >= 4; high--) {
    const window = 0b11111 << (high - 4);
    if ((mask & window) === window) return high;
  }
  const wheel = (1 << 12) | 0b1111;
  return (mask & wheel) === wheel ? 3 : -1;
}

function encode(category, kickers) {
  let score = category;
  for (let i = 0; i < 5; i++) score = score * 13 + (kickers[i] ?? 0);
  return score;
}

export const categoryOf = (score) => Math.floor(score / 13 ** 5);

export function scoreHand(cards) {
  const counts = new Array(13).fill(0);
  const suitMasks = [0, 0, 0, 0];
  const suitCounts = [0, 0, 0, 0];
  let mask = 0;
  for (const card of cards) {
    const r = card >> 2;
    const s = card & 3;
    counts[r]++;
    suitCounts[s]++;
    suitMasks[s] |= 1 << r;
    mask |= 1 << r;
  }
  const flushSuit = suitCounts.findIndex((n) => n >= 5);
  if (flushSuit >= 0) {
    const high = straightHigh(suitMasks[flushSuit]);
    if (high >= 0) return encode(8, [high]);
  }
  const quads = [];
  const trips = [];
  const pairs = [];
  const present = [];
  for (let r = 12; r >= 0; r--) {
    if (!counts[r]) continue;
    present.push(r);
    if (counts[r] === 4) quads.push(r);
    else if (counts[r] === 3) trips.push(r);
    else if (counts[r] === 2) pairs.push(r);
  }
  const others = (used, n) => present.filter((r) => !used.includes(r)).slice(0, n);
  if (quads.length) return encode(7, [quads[0], ...others([quads[0]], 1)]);
  if (trips.length && (trips.length > 1 || pairs.length)) {
    return encode(6, [trips[0], Math.max(trips[1] ?? -1, pairs[0] ?? -1)]);
  }
  if (flushSuit >= 0) {
    return encode(5, present.filter((r) => suitMasks[flushSuit] & (1 << r)).slice(0, 5));
  }
  const high = straightHigh(mask);
  if (high >= 0) return encode(4, [high]);
  if (trips.length) return encode(3, [trips[0], ...others([trips[0]], 2)]);
  if (pairs.length > 1) return encode(2, [pairs[0], pairs[1], ...others(pairs.slice(0, 2), 1)]);
  if (pairs.length) return encode(1, [pairs[0], ...others([pairs[0]], 3)]);
  return encode(0, present.slice(0, 5));
}

export function bestFive(cards) {
  if (cards.length <= 5) return { score: scoreHand(cards), cards: [...cards] };
  let best = null;
  const pick = (start, chosen) => {
    if (chosen.length === 5) {
      const score = scoreHand(chosen);
      if (!best || score > best.score) best = { score, cards: chosen };
      return;
    }
    for (let i = start; i <= cards.length - (5 - chosen.length); i++) pick(i + 1, [...chosen, cards[i]]);
  };
  pick(0, []);
  return best;
}

export function describeScore(score) {
  const category = categoryOf(score);
  const digits = [];
  let rest = score % 13 ** 5;
  for (let i = 4; i >= 0; i--) {
    digits.push(Math.floor(rest / 13 ** i));
    rest %= 13 ** i;
  }
  const [a, b] = digits.map((d) => RANKS[d]);
  switch (category) {
    case 8: return digits[0] === 12 ? 'Thùng phá sảnh lớn' : `Thùng phá sảnh tới ${a}`;
    case 7: return `Tứ quý ${a}`;
    case 6: return `Cù lũ ${a} và ${b}`;
    case 5: return `Thùng cao nhất ${a}`;
    case 4: return `Sảnh tới ${a}`;
    case 3: return `Sám cô ${a}`;
    case 2: return `Hai đôi ${a} và ${b}`;
    case 1: return `Đôi ${a}`;
    default: return `Mậu thầu, lá cao ${a}`;
  }
}
