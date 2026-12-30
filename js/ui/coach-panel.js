import { advise, describeHolding, estimateEquity, findDraws, suggestedRaise } from '../engine/coach.js';
import { bestFive, describeScore } from '../engine/cards.js';
import { escapeHtml, money } from './parts.js';

const STREETS = {
  preflop: ['Vòng 1: mới có 2 lá riêng', 'Bài mạnh thì chơi tiếp, bài yếu thì bỏ sớm cho đỡ tốn chip.'],
  flop: ['Vòng 2: đã mở 3 lá chung', 'Ghép 2 lá của bạn với bài chung xem được gì.'],
  turn: ['Vòng 3: đã mở lá thứ 4', 'Còn đúng 1 lá nữa sẽ mở.'],
  river: ['Vòng cuối: đủ 5 lá chung', 'Bài không đổi nữa. Cược xong là lật bài.'],
};

let cached = { key: '', equity: 0 };
function equityFor(view, me, players) {
  const key = [view.handNo, view.board.join(), players].join('|');
  if (cached.key !== key) cached = { key, equity: estimateEquity(me.cards, view.board, players - 1, 1200) };
  return cached.equity;
}

export function analyse(view) {
  const me = view.seats[view.mySeat];
  if (!me?.cards?.length || !me.inHand || me.folded || !STREETS[view.street]) return null;
  const players = view.seats.filter((p) => p?.inHand && !p.folded).length;
  const equity = equityFor(view, me, players);
  const base = { equity, players, holding: describeHolding(me.cards, view.board), draws: findDraws(me.cards, view.board) };
  if (!view.legal) return base;
  const { toCall, canRaise } = view.legal;
  const advice = advise({ equity, players, toCall, pot: view.pot, canRaise });
  return { ...base, ...advice, raiseTo: suggestedRaise(view.legal, view.pot, view.bigBlind) };
}

function reason(view, a) {
  const win = Math.round(a.equity * 100);
  const need = Math.round(a.needed * 100);
  const { toCall } = view.legal;
  const price = `Bỏ ${money(toCall)} để giành hũ ${money(view.pot)} thì cần thắng từ ${need}%.`;
  if (a.move === 'check') return `Xem không tốn chip, cứ xem thêm bài. Bài bạn thắng khoảng ${win}%.`;
  if (a.move === 'raise') return `Bài đang khá hơn mặt bằng ${a.players} người (thắng khoảng ${win}%). Đặt cao hơn để hũ to lên.`;
  if (a.move === 'fold') return a.equity < a.needed ? `${price} Bạn chỉ khoảng ${win}%, theo là lỗ.` : `${price} Bạn khoảng ${win}%, sát nút mà bài yếu, bỏ cho an toàn.`;
  return `${price} Bạn khoảng ${win}%, theo là đáng.`;
}

const moveName = (view, a) => ({
  fold: 'Bỏ bài', check: 'Xem', call: `Theo ${money(view.legal.toCall)}`,
  raise: a.raiseTo >= view.legal.maxTo ? 'Tất tay' : `${view.currentBet ? 'Tố lên' : 'Cược'} ${money(a.raiseTo)}`,
})[a.move];

export function coachHtml(view, analysis) {
  if (view.street === 'waiting') return '<p><b>Chờ bắt đầu.</b> Mỗi ván bạn nhận 2 lá riêng, ghép với 5 lá chung để ra tay bài 5 lá mạnh nhất.</p>';
  if (view.street === 'showdown') return view.result ? `<p><b>Vì sao?</b> ${explainResult(view)}</p>${paidLine(view)}` : '';
  const [title, note] = STREETS[view.street];
  if (!analysis) return `<p><b>${title}.</b> Bạn không tham gia ván này nữa, xem mọi người chơi tiếp nhé.</p>`;
  const win = Math.round(analysis.equity * 100);
  const facts = `<div class="facts"><span class="hold"><span class="long">Bài của bạn: </span><b>${analysis.holding}</b></span>
    <span class="meter" title="Ước tính khi đối thủ cầm bài ngẫu nhiên"><span style="width:${win}%"></span></span><span class="win">thắng ~${win}%</span></div>`;
  const draws = analysis.draws.length ? `<p class="draw">Đang chờ: ${analysis.draws.join('; ')}.</p>` : '';
  if (!analysis.move) return `${facts}<p><b>${title}.</b> ${note}</p>${draws}`;
  return `${facts}<p class="advice"><b>Gợi ý: ${moveName(view, analysis)}.</b> ${reason(view, analysis)}</p>${draws}`;
}

export const shortName = (name) => name.replace(' và ', ', ').replace('Mậu thầu, lá cao', 'Lá cao').replace('Thùng cao nhất', 'Thùng').replace(/^(Thùng phá sảnh).*/, '$1');

function paidLine(view) {
  const paid = view.seats.filter((p) => p?.inHand && p.paid).sort((a, b) => b.paid - a.paid);
  const text = paid.map((p) => `${p.id === view.seats[view.mySeat]?.id ? 'Bạn' : escapeHtml(p.name)} ${money(p.paid)}`).join(', ');
  return text ? `<p class="draw"><b>Đã bỏ ván này:</b> ${text}.</p>` : '';
}

export function handOf(view, p) {
  if (view.street !== 'showdown' || !p?.cards || p.folded || view.board.length < 5) return null;
  const { score, cards } = bestFive([...p.cards, ...view.board]);
  return { score, best: cards, name: describeScore(score) };
}

export function shortResult(view) {
  return Object.entries(view.result.gains).sort((a, b) => b[1] - a[1]).map(([id, gain]) => {
    const mine = id === view.seats[view.mySeat]?.id;
    const name = mine ? 'Bạn' : escapeHtml(view.seats.find((p) => p?.id === id)?.name ?? 'Người đã rời');
    const hand = view.result.hands[id]?.name;
    return `${name} thắng ${money(gain)}${hand ? ` · ${shortName(hand)}` : ''}`;
  }).join('<br>');
}

export function explainResult(view) {
  const { result } = view;
  const nameOf = (id) => (id === view.seats[view.mySeat]?.id ? 'Bạn' : escapeHtml(view.seats.find((p) => p?.id === id)?.name ?? 'Người đã rời'));
  const main = result.pots.at(0);
  const names = main.winners.map(nameOf).join(' và ');
  if (!result.shown) return `${names} thắng ${money(main.amount)} chip vì mọi người khác đã bỏ bài. Không phải lật bài.`;
  const tie = main.winners.length > 1 ? 'chia đôi' : 'thắng';
  const known = view.seats.filter(Boolean).map((p) => [p.id, handOf(view, p)]).filter(([, hand]) => hand);
  const losers = known.filter(([id]) => !main.winners.includes(id)).sort((a, b) => b[1].score - a[1].score);
  const versus = losers.length ? `, hơn ${losers[0][1].name} của ${nameOf(losers[0][0]).replace(/^Bạn$/, 'bạn')}` : '';
  const same = losers.length && losers[0][1].name === main.hand ? ' nhờ lá lẻ cao hơn' : '';
  const side = result.pots.slice(1).map((p) => ` Hũ phụ ${money(p.amount)} chip về ${p.winners.map(nameOf).join(' và ')}.`).join('');
  return `${names} ${tie} hũ ${money(main.amount)} chip với <b>${main.hand}</b>${versus}${same}.${side}`;
}
