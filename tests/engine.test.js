import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCards, scoreHand, bestFive, describeScore, categoryOf, shuffledDeck } from '../js/engine/cards.js';
import * as G from '../js/engine/game.js';
import { chooseBotAction, estimateEquity, findDraws } from '../js/engine/coach.js';

const s = (t) => scoreHand(parseCards(t));
const rnd = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const total = (g) => g.seats.reduce((n, p) => n + (p ? p.chips + p.totalBet : 0), 0);

function table(chips, opts) {
  const g = G.createGame({ bigBlind: 20, growEvery: 0, ...opts });
  chips.forEach((c, i) => {
    g.seats[i] = null;
    G.addPlayer(g, { id: 'p' + i, name: 'P' + i });
  });
  const ps = g.seats.filter(Boolean);
  g.seats.fill(null);
  ps.sort((a, b) => a.id.localeCompare(b.id)).forEach((p, i) => { p.chips = chips[i]; g.seats[i] = p; });
  return g;
}
const rig = (g, hands, board) => {
  hands.forEach((h, i) => { g.seats[i].cards = parseCards(h); });
  g.deck = parseCards(board).reverse();
};

test('thứ tự các tay bài', () => {
  const order = ['As Kd 9h 7c 3d 2s 5h', '2s 2d 9h 7c 4d Ks Jh', '3s 3d 2h 2c 7d 9s Kh', '2s 2d 2h 9c 7d Ks Jh',
    'As 2d 3h 4c 5d 9s 9h', '2s 3d 4h 5c 6d Ks Kh', '2s 4s 6s 8s 10s Kd Kh', '2s 2d 2h 3c 3d Ks Jh', '2s 2d 2h 2c 3d Ks Jh',
    'As 2s 3s 4s 5s Kd Kh', '10s Js Qs Ks As 2d 2h'].map(s);
  for (let i = 1; i < order.length; i++) assert.ok(order[i] > order[i - 1], `vị trí ${i}`);
  assert.equal(describeScore(order.at(-1)), 'Thùng phá sảnh lớn');
  assert.equal(describeScore(order[4]), 'Sảnh tới 5');
  assert.ok(s('As Ad Kh 7c 3d') > s('Ah Ac Qh 7s 3c'));
  assert.equal(s('As Ks Qd Jd 9h 3c 2c'), s('Ah Kh Qc Jc 9s 4d 3d') );
});

test('chấm 7 lá trực tiếp khớp với thử mọi tổ hợp 5 lá', () => {
  for (let i = 0; i < 20000; i++) {
    const seven = shuffledDeck().slice(0, 7);
    assert.equal(scoreHand(seven), bestFive(seven).score);
  }
});

test('hai người: nút là mù nhỏ và đi trước, sau flop mù lớn đi trước', () => {
  const g = table([1000, 1000]);
  G.startHand(g);
  assert.equal(g.smallBlindSeat, g.button);
  assert.equal(g.toAct, g.button);
  G.act(g, g.seats[g.toAct].id, { type: 'call' });
  assert.equal(g.toAct, g.bigBlindSeat);
  assert.equal(g.street, 'preflop');
  G.act(g, g.seats[g.toAct].id, { type: 'check' });
  assert.equal(g.street, 'flop');
  assert.equal(g.toAct, g.bigBlindSeat);
});

test('hũ phụ chia đúng khi tất tay lệch chip', () => {
  const g = table([100, 300, 1000]);
  G.startHand(g);
  rig(g, ['As Ad', 'Ks Kd', 'Qs Qd'], '2h 7c 9d 3s 4h');
  while (G.isPlaying(g)) {
    const seat = g.toAct;
    const l = G.legalActions(g, seat);
    assert.ok(G.act(g, g.seats[seat].id, l.canRaise ? { type: 'raise', to: l.maxTo } : { type: 'call' }));
  }
  assert.deepEqual(g.seats.slice(0, 3).map((p) => p.chips), [300, 400, 700]);
});

test('hoà thì chia đôi, chip lẻ về người gần nút nhất', () => {
  const g = table([1000, 1000, 1000]);
  G.startHand(g);
  rig(g, ['2s 3d', '2h 3c', '7h 8d'], 'Ks Kd Kh Kc As');
  const act = (a) => assert.ok(G.act(g, g.seats[g.toAct].id, a));
  act({ type: 'raise', to: 45 });
  while (G.isPlaying(g)) act(G.legalActions(g, g.toAct).canCheck ? { type: 'check' } : { type: 'call' });
  assert.deepEqual(g.seats.slice(0, 3).map((p) => p.chips), [1000, 1000, 1000]);
});

test('tất tay thiếu mức tố tối thiểu không cho người đã đi tố lại', () => {
  const g = table([1000, 1000, 130]);
  G.startHand(g);
  const first = g.toAct;
  assert.equal(first, 0);
  assert.ok(G.act(g, 'p0', { type: 'raise', to: 100 }));
  assert.ok(G.act(g, 'p1', { type: 'call' }));
  assert.ok(G.act(g, 'p2', { type: 'raise', to: 130 }));
  const l = G.legalActions(g, 0);
  assert.equal(l.toCall, 30);
  assert.equal(l.canRaise, false);
  assert.equal(G.act(g, 'p0', { type: 'raise', to: 500 }), false);
});

test('nước đi sai bị từ chối', () => {
  const g = table([1000, 1000, 1000]);
  G.startHand(g);
  const other = g.seats[(g.toAct + 1) % 3].id;
  const me = g.seats[g.toAct].id;
  assert.equal(G.act(g, other, { type: 'call' }), false);
  assert.equal(G.act(g, me, { type: 'check' }), false);
  for (const to of [30, 1001, NaN, -5]) assert.equal(G.act(g, me, { type: 'raise', to }), false);
});

test('không lộ bài người khác', () => {
  const g = table([1000, 1000, 1000]);
  G.startHand(g);
  const v = G.viewFor(g, 'p0');
  assert.equal(v.seats[1].cards, null);
  assert.equal(v.seats[0].cards.length, 2);
  assert.equal('deck' in v, false);
  G.act(g, g.seats[g.toAct].id, { type: 'fold' });
  G.act(g, g.seats[g.toAct].id, { type: 'fold' });
  assert.equal(G.viewFor(g, 'p0').seats.slice(1).filter((p) => p?.cards).length, 0);
});

test('3000 trận ngẫu nhiên: chip không mất, không kẹt lượt, luôn có người thắng', () => {
  const random = rnd(7);
  const int = (n) => Math.floor(random() * n);
  for (let m = 0; m < 3000; m++) {
    const n = 2 + int(7);
    const g = table(Array.from({ length: n }, () => 20 + int(1500)), { growEvery: 4 });
    const sum = total(g);
    let hands = 0;
    while (!g.champion) {
      assert.ok(++hands < 3000);
      assert.ok(G.startHand(g, int));
      let moves = 0;
      while (G.isPlaying(g)) {
        assert.ok(++moves < 500);
        assert.equal(total(g), sum);
        const l = G.legalActions(g, g.toAct);
        assert.ok(l, 'người tới lượt phải có nước đi');
        const id = g.seats[g.toAct].id;
        const r = random();
        let a = l.canCheck ? { type: 'check' } : { type: 'call' };
        if (r < 0.15) a = { type: 'fold' };
        else if (r < 0.5 && l.canRaise) a = { type: 'raise', to: r < 0.25 ? l.maxTo : l.minTo + int(l.maxTo - l.minTo + 1) };
        assert.ok(G.act(g, id, a));
        for (const p of g.seats) if (p) assert.ok(p.chips >= 0 && Number.isInteger(p.chips));
      }
      assert.equal(total(g), sum);
      const entry = g.history.at(-1);
      assert.equal(entry.players.reduce((n, p) => n + p.gain - p.paid, 0), 0);
      assert.equal(entry.actions.length > 0 && entry.no, g.handNo);
    }
    assert.ok(g.history.length <= 40);
  }
});

test('người rời bàn giữa ván không làm kẹt', () => {
  const random = rnd(99);
  const int = (n) => Math.floor(random() * n);
  for (let m = 0; m < 3000; m++) {
    const g = table(Array.from({ length: 3 + int(6) }, () => 1000));
    G.startHand(g, int);
    let moves = 0;
    while (G.isPlaying(g)) {
      assert.ok(++moves < 400);
      if (random() < 0.2) {
        const seated = g.seats.filter((p) => p && !p.leaving);
        G.removePlayer(g, seated[int(seated.length)].id);
        continue;
      }
      const l = G.legalActions(g, g.toAct);
      assert.ok(l);
      assert.ok(G.act(g, g.seats[g.toAct].id, l.canRaise && random() < 0.3 ? { type: 'raise', to: l.minTo } : l.canCheck ? { type: 'check' } : { type: 'call' }));
    }
  }
});

test('máy chơi trọn trận', () => {
  const random = rnd(5);
  for (let m = 0; m < 10; m++) {
    const g = table([1000, 1000, 1000, 1000], { growEvery: 6 });
    let hands = 0;
    while (!g.champion) {
      assert.ok(++hands < 500);
      G.startHand(g);
      while (G.isPlaying(g)) {
        const l = G.legalActions(g, g.toAct);
        assert.ok(G.act(g, g.seats[g.toAct].id, chooseBotAction(g, g.toAct, l, G.potTotal(g), random)));
      }
    }
    assert.equal(total(g), 4000);
  }
});

test('gợi ý: tỉ lệ thắng hợp lý và nhận ra bài chờ', () => {
  const aces = estimateEquity(parseCards('As Ad'), [], 1, 4000);
  assert.ok(aces > 0.81 && aces < 0.89, String(aces));
  assert.match(findDraws(parseCards('Ah Kh'), parseCards('2h 7h 9c')).join(), /Thùng/);
  assert.match(findDraws(parseCards('9s 8d'), parseCards('7h 6c 2d')).join(), /5 hoặc 10/);
  assert.equal(categoryOf(s('As Ad Ah Kc Kd')), 6);
});
