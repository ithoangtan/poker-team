import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/engine/game.js';
import { RECIPES, soundsBetween } from '../js/ui/sound.js';

const names = (list) => list.map(([n]) => n);
test('mỗi việc trên bàn có đúng tiếng', () => {
  const g = G.createGame({ startChips: 1000, bigBlind: 20 });
  for (const id of ['a', 'b', 'c']) G.addPlayer(g, { id, name: id });
  const look = () => structuredClone(G.viewFor(g, 'a'));
  let before = look();
  const step = (change) => { change(); const now = look(); const heard = names(soundsBetween(before, now)); before = now; return heard; };
  assert.ok(step(() => G.startHand(g)).includes('deal'));
  const actor = () => g.seats[g.toAct].id;
  assert.ok(step(() => G.act(g, actor(), { type: 'raise', to: 60 })).includes('raise'));
  assert.ok(step(() => G.act(g, actor(), { type: 'fold' })).includes('fold'));
  const flop = step(() => G.act(g, actor(), { type: 'call' }));
  assert.ok(flop.includes('chips'));
  assert.equal(flop.filter((n) => n === 'flip').length, 3);
  assert.ok(step(() => G.act(g, actor(), { type: 'check' })).includes('check'));
  assert.ok(step(() => G.act(g, actor(), { type: 'raise', to: G.legalActions(g, g.toAct).maxTo })).includes('allin'));
  const end = step(() => G.act(g, actor(), { type: 'call' }));
  assert.equal(end.filter((n) => n === 'flip').length, 2);
  assert.ok(end.some((n) => ['win', 'lose', 'pot', 'champion'].includes(n)));
  assert.deepEqual(step(() => {}), []);
});

test('đủ công thức cho mọi tiếng', () => {
  for (const n of ['deal', 'flip', 'chips', 'raise', 'allin', 'check', 'fold', 'turn', 'hurry', 'win', 'champion', 'lose', 'pot', 'pop', 'join']) assert.equal(typeof RECIPES[n], 'function');
});
