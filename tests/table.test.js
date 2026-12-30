import test from 'node:test';
import assert from 'node:assert/strict';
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
