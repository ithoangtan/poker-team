import test from 'node:test';
import assert from 'node:assert/strict';
import { RelayHost } from '../js/net/host.js';
import { RelayGuest } from '../js/net/client.js';
import { memoryRelayHub } from '../js/net/relay.js';
import { loadIdentity, roomSecrets, open } from '../js/net/crypto.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check, label, ms = 60000) => {
  const end = Date.now() + ms;
  while (!check()) { if (Date.now() > end) throw new Error(`quá giờ: ${label}`); await sleep(5); }
};
const autoPlay = (v, send) => {
  if (v.waitingFor.includes(v.seats[v.mySeat]?.id)) send({ t: 'ready' });
  if (!v.legal) return;
  const l = v.legal;
  const r = Math.random();
  const action = l.canRaise && r < (v.handNo > 4 ? 0.35 : 0.1) ? { type: 'raise', to: v.handNo > 4 && r < 0.2 ? l.maxTo : l.minTo } : l.canCheck ? { type: 'check' } : { type: 'call' };
  send({ t: 'act', turn: v.turnNo, action });
};

async function setup(n, hub, extra = {}) {
  const speed = 40;
  const start = Date.now();
  const now = () => start + (Date.now() - start) * speed;
  const secrets = await roomSecrets('TESTROOM');
  const state = { saved: null, hostView: null, views: [] };
  const hostIdentity = await loadIdentity(memory());
  const make = (saved) => new RelayHost({
    identity: hostIdentity, publishGap: 0, secrets, relay: hub(), saved: saved?.table, pubs: saved?.pubs, now, settings: { startChips: 500, bigBlind: 20, growEvery: 3, turnSeconds: 45 },
    onView: (v) => { state.hostView = v; }, onSave: (s) => { state.saved = JSON.parse(JSON.stringify(s)); }, ...extra,
  });
  state.host = make(null);
  state.host.sitDown({ name: 'Chủ', avatar: 0 });
  state.clients = await Promise.all(Array.from({ length: n }, async (_, i) => new RelayGuest({
    identity: await loadIdentity(memory()), secrets, relay: hub(), name: `Bạn ${i}`, avatar: i, now, onView: (v) => { state.views[i] = v; },
  })));
  state.reloadHost = () => { state.host.relay.subscribe = () => {}; state.host.receive = async () => {}; state.host.publishViews = async () => {}; state.host.toPlayer = () => {}; state.host = make(state.saved); };
  state.timer = setInterval(() => {
    state.host.tick();
    state.clients.forEach((c) => c.tick());
  }, 5);
  return state;
}

for (const [label, options] of [['mạng êm', {}], ['mạng trễ, mất 15% gói tin', { delay: () => Math.random() * 20, drop: () => Math.random() < 0.15 }]]) {
  test(`4 người chơi trọn trận tới khi có vô địch: ${label}`, async () => {
    const s = await setup(3, memoryRelayHub(options));
    try {
      await until(() => s.hostView?.seats.filter(Boolean).length === 4, 'đủ người');
      s.host.local({ t: 'start' });
      const played = new Set();
      const play = setInterval(() => {
        if (s.hostView.waitingFor.length) s.host.local({ t: 'ready' });
        if (s.hostView.legal && !played.has(s.hostView.turnNo)) { played.add(s.hostView.turnNo); autoPlay(s.hostView, (m) => s.host.local(m)); }
        s.clients.forEach((c, i) => s.views[i] && autoPlay(s.views[i], (m) => c.send(m)));
      }, 15);
      let reloaded = false;
      await until(() => {
        if (!reloaded && s.hostView.handNo >= 2 && s.hostView.street !== 'showdown') { reloaded = true; s.reloadHost(); s.host.tick(); }
        const v = s.hostView;
        for (const view of [v, ...s.views.filter(Boolean)]) {
          if (view.street === 'showdown') continue;
          view.seats.forEach((p, i) => { if (p && i !== view.mySeat) assert.equal(p.cards, null); });
        }
        return v.champion;
      }, 'có vô địch');
      clearInterval(play);
      assert.ok(reloaded);
      const chips = s.hostView.seats.reduce((n, p) => n + (p?.chips ?? 0), 0);
      assert.equal(chips, 2000);
      await until(() => s.views.every((v) => v.champion === s.hostView.champion), 'mọi máy thấy cùng vô địch');
    } finally { clearInterval(s.timer); }
  });
}

test('người mất mạng bị xử lý hết giờ, ván vẫn đi tiếp', async () => {
  const s = await setup(2, memoryRelayHub());
  try {
    await until(() => s.hostView?.seats.filter(Boolean).length === 3, 'đủ người');
    s.host.local({ t: 'start' });
    s.clients[1].tick = () => {};
    s.clients[1].send = async () => {};
    const play = setInterval(() => {
      if (s.hostView.waitingFor.length) s.host.local({ t: 'ready' });
      if (s.hostView.legal) s.host.local({ t: 'act', turn: s.hostView.turnNo, action: s.hostView.legal.canCheck ? { type: 'check' } : { type: 'call' } });
      if (s.views[0]) autoPlay({ ...s.views[0], legal: s.views[0].legal && { ...s.views[0].legal, canRaise: false } }, (m) => s.clients[0].send(m));
    }, 10);
    await until(() => s.hostView.handNo >= 4, 'chơi tới ván 4');
    clearInterval(play);
    const lost = s.hostView.seats.find((p) => p?.name === 'Bạn 1');
    assert.equal(lost.online, false);
    assert.equal(lost.away, true);
  } finally { clearInterval(s.timer); }
});

test('người cùng bàn không giải mã được bài của người khác', async () => {
  const captured = [];
  const hub = memoryRelayHub();
  const spy = () => { const r = hub(); const pub = r.publish; r.publish = (t, x) => { captured.push([t, x]); pub(t, x); }; return r; };
  const s = await setup(2, spy);
  try {
    await until(() => s.hostView?.seats.filter(Boolean).length === 3, 'đủ người');
    s.host.local({ t: 'start' });
    await until(() => s.views[0]?.street === 'preflop', 'chia bài');
    const spyClient = s.clients[1];
    const victim = s.clients[0].identity.id;
    let sealed = 0;
    for (const [topic, text] of captured) {
      if (!topic.endsWith('/all')) continue;
      const outer = await open(spyClient.secrets.key, text);
      for (const p of JSON.parse(outer.body).view.seats) if (p) assert.equal(p.cards, null);
      if (!outer.secret[victim]) continue;
      sealed++;
      assert.equal(await open(spyClient.key, outer.secret[victim]), null);
    }
    assert.ok(sealed > 0);
  } finally { clearInterval(s.timer); }
});

test('bấm Ván mới bị rớt gói tin thì tự gửi lại', async () => {
  let losing = false;
  const s = await setup(1, memoryRelayHub({ drop: () => losing }));
  try {
    await until(() => s.hostView?.seats.filter(Boolean).length === 2, 'đủ người');
    s.host.local({ t: 'start' });
    await until(() => s.views[0]?.handNo === 1 && s.views[0].street === 'preflop', 'chia bài');
    const folding = setInterval(() => { if (s.hostView.legal) s.host.local({ t: 'act', turn: s.hostView.turnNo, action: { type: 'fold' } }); else if (s.views[0].legal) s.clients[0].send({ t: 'act', turn: s.views[0].turnNo, action: { type: 'fold' } }); }, 10);
    await until(() => s.views[0].street === 'showdown', 'hết ván');
    clearInterval(folding);
    losing = true;
    s.clients[0].send({ t: 'ready' });
    await sleep(20);
    losing = false;
    await until(() => s.hostView.seats.find((p) => p?.name === 'Bạn 0').ready, 'chủ bàn nhận được', 5000);
  } finally { clearInterval(s.timer); }
});
