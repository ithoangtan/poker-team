import { scoreHand, describeScore, rankOf, suitOf, RANKS, SUITS, categoryOf, bestFive } from './cards.js';

export function estimateEquity(mine, board, opponents, trials = 400, random = Math.random) {
  const used = new Set([...mine, ...board]);
  const rest = [];
  for (let c = 0; c < 52; c++) if (!used.has(c)) rest.push(c);
  const missing = 5 - board.length;
  const need = missing + opponents * 2;
  let total = 0;
  for (let t = 0; t < trials; t++) {
    for (let i = 0; i < need; i++) {
      const j = i + Math.floor(random() * (rest.length - i));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    const full = [...board, ...rest.slice(0, missing)];
    const myScore = scoreHand([...mine, ...full]);
    let ties = 1;
    let lost = false;
    for (let o = 0; o < opponents && !lost; o++) {
      const at = missing + o * 2;
      const theirs = scoreHand([rest[at], rest[at + 1], ...full]);
      if (theirs > myScore) lost = true;
      else if (theirs === myScore) ties++;
    }
    if (!lost) total += 1 / ties;
  }
  return total / trials;
}

export function findDraws(mine, board) {
  if (board.length < 3 || board.length > 4) return [];
  const all = [...mine, ...board];
  const now = categoryOf(scoreHand(all));
  const draws = [];
  for (let s = 0; s < 4; s++) {
    const inSuit = all.filter((c) => suitOf(c) === s).length;
    if (inSuit === 4 && now < 5 && mine.some((c) => suitOf(c) === s)) draws.push(`thêm 1 lá ${SUITS[s]} là ra Thùng`);
  }
  if (now < 4) {
    const boardRanks = new Set(board.map(rankOf));
    const helpful = [];
    for (let r = 0; r < 13; r++) {
      const suit = [0, 1, 2, 3].find((s) => !all.includes(r * 4 + s));
      if (suit === undefined) continue;
      const withCard = bestFive([...all, r * 4 + suit]);
      if (categoryOf(withCard.score) === 4 && withCard.cards.some((c) => mine.includes(c) && !boardRanks.has(rankOf(c)))) {
        helpful.push(RANKS[r]);
      }
    }
    if (helpful.length) draws.push(`thêm 1 lá ${helpful.join(' hoặc ')} là ra Sảnh`);
  }
  return draws;
}

export function describeHolding(mine, board) {
  const [a, b] = [...mine].sort((x, y) => rankOf(y) - rankOf(x));
  if (!board.length) {
    if (rankOf(a) === rankOf(b)) return `Đôi ${RANKS[rankOf(a)]} ngay từ đầu`;
    const suited = suitOf(a) === suitOf(b);
    return `${RANKS[rankOf(a)]} và ${RANKS[rankOf(b)]}, ${suited ? 'cùng chất' : 'khác chất'}`;
  }
  return describeScore(scoreHand([...mine, ...board]));
}

export function advise({ equity, players, toCall, pot, canRaise }) {
  const strength = equity * players;
  const needed = toCall ? toCall / (pot + toCall) : 0;
  if (!toCall) {
    if (strength >= 1.45 && canRaise) return { move: 'raise', needed };
    return { move: 'check', needed };
  }
  if (equity < needed || (strength < 0.85 && needed > 0.12)) return { move: 'fold', needed };
  if (strength >= 1.7 && canRaise) return { move: 'raise', needed };
  return { move: 'call', needed };
}

export const suggestedRaise = (legal, pot, bigBlind) => {
  const currentBet = legal.minTo;
  const target = Math.max(currentBet, Math.round((pot * 0.6 + legal.toCall) / (bigBlind / 2)) * (bigBlind / 2));
  return Math.min(legal.maxTo, target);
};

export function chooseBotAction(g, seat, legal, pot, random = Math.random) {
  const p = g.seats[seat];
  const players = g.seats.filter((q) => q?.inHand && !q.folded).length;
  const equity = estimateEquity(p.cards, g.board, players - 1, 160, random);
  const mood = random();
  const { move } = advise({ equity: equity + (mood - 0.5) * 0.14, players, toCall: legal.toCall, pot, canRaise: legal.canRaise });
  const bluff = legal.canRaise && legal.canCheck && random() < 0.07;
  if (move === 'raise' || bluff) {
    if (random() < 0.3 && !bluff) return legal.canCheck ? { type: 'check' } : { type: 'call' };
    return { type: 'raise', to: suggestedRaise(legal, pot, g.bigBlind) };
  }
  if (move === 'fold' && legal.canCheck) return { type: 'check' };
  return { type: move };
}
