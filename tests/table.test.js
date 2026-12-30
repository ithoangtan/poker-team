import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/engine/game.js';
import { Table, cleanSettings } from '../js/net/table.js';

function world(names) {
  const w = { now: 1e6, online: new Set(names) };
  w.table = new Table({ ownerId: names[0], settings: { startChips: 500, bigBlind: 50, growEvery: 3, turnSeconds: 45 }, now: () => w.now, isOnline: (id) => w.online.has(id) });
  names.forEach((n, i) => assert.ok(w.table.join(n, { name: n, avatar: i })));
  w.step = () => {
    const wake = w.table.nextWake();
    if (wake === null) return false;
    w.now = Math.max(w.now + 5, wake);
    w.table.tick();
    w.table.state = JSON.parse(JSON.stringify(w.table.state));
    return true;
  };
  return w;
}
const playAll = (w) => {
  for (let n = 0; n < 30; n++) for (const id of w.online) {
    const v = w.table.viewOf(id);
    w.table.handle(id, { t: 'ready' });
    if (v.legal) w.table.handle(id, { t: 'act', turn: v.turnNo, action: v.legal.canCheck ? { type: 'check' } : { type: 'call' } });
  }
  w.table.armTurn();
};

test('chủ bàn tắt trang: ván chạy tiếp tới vô địch, quyền chủ bàn chuyển đi', () => {
  const w = world(['an', 'binh', 'chi']);
  assert.ok(w.table.handle('an', { t: 'start' }));
  let steps = 0;
  while (!w.table.game.champion) {
    assert.ok(++steps < 5000);
    if (w.table.game.handNo === 1) w.online.delete('an');
    playAll(w);
    assert.ok(w.table.game.champion || w.step(), 'phải luôn có hẹn giờ chạy tiếp');
  }
  const { ownerId } = w.table.state;
  assert.ok(['binh', 'chi'].includes(ownerId));
  assert.ok(w.table.handle(ownerId, { t: 'restart' }));
});

test('chỉ chủ bàn được bắt đầu, thêm máy, mời ra', () => {
  const w = world(['an', 'binh']);
  for (const t of ['start', 'bot', 'restart']) assert.equal(w.table.handle('binh', { t }), false);
  assert.equal(w.table.handle('binh', { t: 'kick', id: 'an' }), false);
  assert.equal(w.table.handle('la', { t: 'start' }), false);
  assert.ok(w.table.handle('an', { t: 'kick', id: 'binh' }));
});

test('không ai online thì dừng, có người lại thì chạy tiếp', () => {
  const w = world(['an', 'binh']);
  w.table.handle('an', { t: 'start' });
  w.step(); w.step();
  const hand = w.table.game.handNo;
  w.online.clear();
  assert.equal(w.table.nextWake(), null);
  w.online.add('binh');
  assert.notEqual(w.table.nextWake(), null);
  assert.equal(w.table.game.handNo, hand);
});

test('cài đặt lạ bị ép về mức hợp lệ', () => {
  assert.deepEqual(cleanSettings({ startChips: -5, bigBlind: 'x', turnSeconds: 1e9, growEvery: null }), { bigBlind: 20, startChips: 100, growEvery: 0, turnSeconds: 600, pauseSeconds: 7 });
});

test('máy chủ bàn ngủ 2 phút rồi mở lại: không ai bị bỏ bài oan', async () => {
  const { Host } = await import('../js/net/host.js');
  let now = 1e6;
  let view = null;
  const host = new Host({ myId: 'an', settings: { turnSeconds: 45 }, now: () => now, onView: (v) => { view = v; } });
  host.sitDown({ name: 'An', avatar: 0 });
  host.hear('binh', { t: 'join', name: 'Bình', avatar: 1 });
  host.local({ t: 'start' });
  for (let i = 0; i < 8; i++) { now += 250; host.hear('binh', { t: 'ping' }); host.tick(); }
  assert.equal(view.street, 'preflop');
  const turn = view.turnNo;
  now += 120000;
  host.tick();
  assert.equal(view.turnNo, turn);
  assert.ok(view.seats.filter(Boolean).every((p) => p.online && !p.folded));
  const again = new Host({ myId: 'an', saved: JSON.parse(JSON.stringify(host.table.state)), now: () => now + 3e6, onView: (v) => { view = v; } });
  again.tick();
  assert.equal(view.turnNo, turn);
  assert.ok(view.timeLeft > 40000);
});

const freshHand = (names) => {
  const w = world(names);
  w.table.handle(names[0], { t: 'start' });
  w.step(); w.step();
  return w;
};
const callDown = (w) => {
  while (w.table.game.street !== 'showdown') {
    const g = w.table.game;
    const { id } = g.seats[g.toAct];
    const v = w.table.viewOf(id);
    assert.ok(w.table.handle(id, { t: 'act', turn: v.turnNo, action: v.legal.canCheck ? { type: 'check' } : { type: 'call' } }));
  }
};
const seenBy = (w, viewer, target) => w.table.viewOf(viewer).seats.find((p) => p?.id === target).cards;

test('lật bài: người thắng mở sẵn, người thua tự chọn cho xem hay úp, không lộ tên tay bài', () => {
  const w = freshHand(['an', 'binh', 'chi']);
  callDown(w);
  const winners = Object.keys(w.table.game.result.gains);
  const losers = ['an', 'binh', 'chi'].filter((id) => !winners.includes(id));
  for (const id of winners) assert.equal(seenBy(w, 'nguoi-xem', id).length, 2);
  for (const id of losers) {
    assert.equal(seenBy(w, 'nguoi-xem', id), null);
    assert.equal(w.table.viewOf('nguoi-xem').result.hands[id], undefined);
    assert.equal(seenBy(w, id, id).length, 2);
  }
  if (losers.length === 2) {
    assert.ok(w.table.handle(losers[0], { t: 'show' }));
    assert.equal(seenBy(w, losers[1], losers[0]).length, 2);
    assert.ok(w.table.handle(losers[1], { t: 'muck' }));
    assert.equal(seenBy(w, losers[0], losers[1]), null);
  }
});

test('mọi người bỏ bài: người thắng cũng được chọn cho xem', () => {
  const w = freshHand(['an', 'binh']);
  const g = w.table.game;
  const folder = g.seats[g.toAct].id;
  const winner = folder === 'an' ? 'binh' : 'an';
  assert.equal(w.table.handle(winner, { t: 'show' }), false);
  w.table.handle(folder, { t: 'act', turn: g.turnNo, action: { type: 'fold' } });
  assert.equal(seenBy(w, folder, winner), null);
  assert.ok(w.table.handle(winner, { t: 'show' }));
  assert.equal(seenBy(w, folder, winner).length, 2);
  assert.ok(w.table.handle(folder, { t: 'show' }));
});

test('đủ người bấm Ván mới mới chia; người mất mạng không giữ chân bàn; chủ bàn chia luôn được', () => {
  const w = freshHand(['an', 'binh', 'chi']);
  callDown(w);
  const hand = w.table.game.handNo;
  const later = () => { w.now += 90000; w.table.tick(); w.now += 2000; w.table.tick(); };
  later();
  assert.equal(w.table.game.handNo, hand);
  assert.deepEqual(w.table.viewOf('an').waitingFor, ['an', 'binh', 'chi'].sort((a, b) => G.seatOf(w.table.game, a) - G.seatOf(w.table.game, b)));
  w.table.handle('an', { t: 'ready' });
  w.table.handle('binh', { t: 'ready' });
  later();
  assert.equal(w.table.game.handNo, hand);
  w.online.delete('chi');
  later();
  assert.equal(w.table.game.handNo, hand + 1);
  w.online.add('chi');
  callDown(w);
  assert.equal(w.table.handle('binh', { t: 'deal' }), false);
  assert.ok(w.table.handle('an', { t: 'deal' }));
  later();
  assert.equal(w.table.game.handNo, hand + 2);
});

test('lịch sử: số chip bỏ ra và lời lỗ khớp, không lộ bài người đã úp', () => {
  const w = freshHand(['an', 'binh', 'chi']);
  const g = w.table.game;
  const start = Object.fromEntries(g.seats.filter(Boolean).map((p) => [p.id, p.chips + p.totalBet]));
  assert.deepEqual(w.table.viewOf('an').seats.filter(Boolean).map((p) => p.paid).sort((a, b) => a - b), [0, 25, 50]);
  callDown(w);
  const [entry] = G.historyFor(g, 'an');
  assert.equal(entry.players.reduce((n, p) => n + p.gain - p.paid, 0), 0);
  for (const p of entry.players) assert.equal(start[p.id] - p.paid + p.gain, g.seats[G.seatOf(g, p.id)].chips);
  assert.equal(entry.pot, entry.players.reduce((n, p) => n + p.paid, 0));
  assert.equal(entry.actions.reduce((n, a) => n + a[3], 0), entry.pot);
  const winners = Object.keys(g.result.gains);
  const loser = ['an', 'binh', 'chi'].find((id) => !winners.includes(id));
  const seen = (viewer) => G.historyFor(g, viewer)[0].players.find((p) => p.id === loser);
  if (loser) {
    assert.equal(seen('nguoi-xem').cards, undefined);
    assert.equal(seen('nguoi-xem').hand, undefined);
    assert.equal(seen(loser).cards.length, 2);
    w.table.handle(loser, { t: 'show' });
    assert.equal(seen('nguoi-xem').cards.length, 2);
  }
  w.table.handle('an', { t: 'deal' });
  w.step(); w.step();
  assert.equal(g.handNo ? w.table.game.handNo : 0, 2);
  const kept = G.historyFor(w.table.game, 'nguoi-xem');
  assert.equal(kept.length, 1);
  if (loser) assert.equal(kept[0].players.find((p) => p.id === loser).cards.length, 2);
});

test('mỗi lần nhận lại chip thêm một đầu lâu, ai cũng thấy, trận mới thì về 0', () => {
  const w = world(['an', 'binh']);
  const g = w.table.game;
  const skulls = (viewer) => w.table.viewOf(viewer).seats.find((p) => p?.id === 'binh').rebuys;
  assert.equal(w.table.handle('binh', { t: 'rebuy' }), false);
  for (const n of [1, 2]) {
    g.seats[G.seatOf(g, 'binh')].chips = 0;
    assert.ok(w.table.handle('binh', { t: 'rebuy' }));
    assert.equal(skulls('an'), n);
    assert.equal(skulls('nguoi-xem'), n);
  }
  G.restartMatch(g);
  assert.equal(skulls('an'), 0);
});
