'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DallalGame, POTS, THREE_CLUES, FOUR_CLUES, describeClue } = require('../src/games/dallal');
const views = require('../src/games/dallal-views');

const numbers = [0, 1, 2, 3];
const permutations = [];
for (const a of numbers) for (const b of numbers) for (const c of numbers) for (const d of numbers) {
  if (new Set([a, b, c, d]).size === 4) permutations.push([a, b, c, d]);
}

function matches(order, [relation, a, b]) {
  const gap = order.indexOf(b) - order.indexOf(a);
  switch (relation) {
    case 'before': return gap > 0;
    case 'next': return gap === 1;
    case 'adjacent': return Math.abs(gap) === 1;
    case 'gap': return Math.abs(gap) === 2;
    case 'apart': return Math.abs(gap) > 1;
    default: throw Error('Unknown relation');
  }
}

function roomWith(count) {
  const game = new DallalGame({ random: () => 0.31 });
  const ids = Array.from({ length: count }, (_, i) => `p${i}`);
  ids.forEach(id => game.addPlayer(id));
  game.onConnectionsChanged(new Set(ids));
  return { game, ids, nameOf: id => id, playerList: () => ids.map(id => ({ id, name: id, connected: game.connected.has(id) })) };
}

function arrangeSolution(game, playerId) {
  const r = game.round;
  for (const [i, id] of r.solution.entries()) {
    while (r.order.indexOf(id) > i) game.playerAction(playerId, 'move', { step: game.step, id, direction: -1 });
  }
}

function agreeAll(game) {
  game.round.active.forEach(id => game.playerAction(id, 'agree', { step: game.step, agree: true }));
}

test('each hand is necessary for a unique solution across all four-pot templates', () => {
  for (const template of [...THREE_CLUES, ...FOUR_CLUES]) {
    const candidates = clues => permutations.filter(p => clues.every(c => matches(p, c)));
    assert.deepEqual(candidates(template), [numbers]);
    for (const clue of template) assert.ok(candidates(template.filter(c => c !== clue)).length > 1);
  }
});

test('host, player and late-joining screens only receive the clues intended for them', () => {
  for (const count of [2, 3, 4, 8, 40]) {
    const room = roomWith(count);
    const { game, ids } = room;
    game.start();
    const host = views.hostView(room);
    assert.equal(host.round.solution, undefined);
    assert.equal(host.round.clues, undefined);
    assert.equal(new Set(host.round.order.map(p => p.id)).size, POTS.length);
    assert.equal(new Set(host.round.order.map(p => p.symbol)).size, POTS.length);
    const clues = game.round.clues.map(describeClue);
    for (const text of clues) assert.ok(!JSON.stringify(host).includes(text));
    const dealt = new Set();
    for (const id of ids) {
      const phone = views.playerView(room, id);
      assert.ok(phone.me.clues.length > 0 && phone.me.clues.length < clues.length);
      phone.me.clues.forEach(c => dealt.add(c));
      for (const c of clues.filter(c => !phone.me.clues.includes(c))) assert.ok(!JSON.stringify(phone).includes(c));
    }
    assert.deepEqual(dealt, new Set(clues));
    game.addPlayer('late');
    assert.deepEqual(views.playerView(room, 'late').me.clues, []);
    game.onConnectionsChanged(new Set([...ids, 'late']));
    assert.ok(views.playerView(room, 'late').me.clues.length);
  }
});

test('only one matching revision can be submitted with unanimous consent', () => {
  const { game, ids } = roomWith(3);
  game.start();
  assert.throws(() => game.hostAction('submit', { step: game.step }));
  assert.throws(() => game.playerAction('outside', 'agree', { step: game.step, agree: true }));
  const old = game.step;
  agreeAll(game);
  game.playerAction(ids[0], 'agree', { step: game.step, agree: false });
  assert.equal(game.canSubmit(), false);
  game.hostAction('move', { id: game.round.order[0], direction: 1, step: old });
  assert.equal(game.round.agreed.size, 0);
  assert.throws(() => game.playerAction(ids[0], 'agree', { step: old, agree: true }));
  assert.throws(() => game.hostAction('move', { id: game.round.order[0], direction: -1, step: game.step }));
  arrangeSolution(game, ids[0]);
  agreeAll(game);
  const revision = game.step;
  game.playerAction(ids[1], 'submit', { step: revision });
  assert.equal(game.phase, 'reveal');
  assert.equal(game.solved, 1);
  assert.deepEqual(game.nightPoints(), { p0: 3, p1: 3, p2: 3 });
  assert.throws(() => game.hostAction('submit', { step: revision }));
  assert.equal(game.completed, 1);
});

test('disconnect, kick and reconnect redeal all necessary clues and invalidate approvals', () => {
  const { game, ids } = roomWith(4);
  game.start();
  agreeAll(game);
  const original = [...game.round.order];
  const old = game.step;
  game.onConnectionsChanged(new Set(ids));
  assert.equal(game.step, old);
  game.onConnectionsChanged(new Set(ids.slice(0, 2)));
  assert.equal(game.canSubmit(), false);
  assert.equal(new Set([...game.round.hands.values()].flat()).size, 4);
  assert.throws(() => game.playerAction(ids[2], 'agree', { step: game.step, agree: true }));
  game.removePlayer(ids[1]);
  assert.deepEqual(game.round.hands.get(ids[0]), []);
  assert.throws(() => game.playerAction(ids[0], 'agree', { step: game.step, agree: true }));
  game.onConnectionsChanged(new Set());
  game.onConnectionsChanged(new Set([ids[0], ids[2]]));
  assert.equal(new Set([...game.round.hands.values()].flat()).size, 4);
  assert.deepEqual(game.round.order, original);
  agreeAll(game);
  game.hostAction('submit', { step: game.step });
  assert.equal(game.round.won, false);
  assert.deepEqual(game.nightPoints(), {});
});

test('replay, final score, round count and non-repeating solutions', () => {
  const { game, ids } = roomWith(2);
  game.onConnectionsChanged(new Set(ids.slice(0, 1)));
  assert.throws(() => game.start());
  game.onConnectionsChanged(new Set(ids));
  game.updateSettings({ rounds: 3 });
  const history = [];
  for (let replay = 0; replay < 9; replay++) {
    game.start();
    for (let i = 0; i < 3; i++) {
      assert.equal(game.roundNumber, i + 1);
      history.push(game.round.solution.join(','));
      arrangeSolution(game, ids[0]);
      agreeAll(game);
      game.hostAction('submit', { step: game.step });
      const last = game.step;
      game.next(last);
      game.next(last);
    }
    assert.equal(game.phase, 'final');
    assert.equal(game.solved, 3);
    game.restart();
    assert.equal(game.phase, 'lobby');
    assert.equal(game.solved, 0);
  }
  assert.equal(new Set(history.slice(0, 24)).size, 24);
  assert.notEqual(history[23], history[24]);
});

test('room entry, second tabs, resume, reveal, night points and replay use the public room interfaces', () => {
  const { RoomManager } = require('../src/rooms');
  const room = new RoomManager({ categories: [] }).create();
  try {
    room.setGameType('dallal');
    const players = ['سارة', 'فهد', 'نورة'].map((name, i) => {
      const player = room.join({ name });
      room.connect(player.id, `phone-${i}`);
      return player;
    });
    const [a, b, c] = players;
    const game = room.gameOf('dallal');
    game.updateSettings({ rounds: 1 });
    game.start();
    const first = room.playerView(a.id);
    const bClue = room.playerView(b.id).me.clues[0];
    assert.ok(!JSON.stringify(first).includes(bClue));
    assert.ok(!JSON.stringify(room.hostView()).includes(bClue));
    room.connect(b.id, 'second-tab');
    room.disconnect(b.id, 'phone-1');
    assert.equal(room.hostView().step, first.step);
    room.disconnect(b.id, 'second-tab');
    assert.ok(room.hostView().step > first.step);
    assert.deepEqual(room.playerView(b.id).me.clues, []);
    const again = room.join({ playerId: b.id, resumeToken: b.resumeToken });
    room.connect(again.id, 'resumed');
    assert.deepEqual(room.playerView(b.id).me.clues, [bClue]);
    arrangeSolution(game, c.id);
    agreeAll(game);
    game.hostAction('submit', { step: room.hostView().step }, room);
    assert.equal(room.playerView(a.id).round.solution.length, 4);
    game.next(room.hostView().step);
    assert.equal(room.settleNight(), true);
    assert.equal(room.settleNight(), false);
    assert.equal(room.hostView().night.standings.filter(p => p.points === 3).length, 3);
    game.restart();
    game.start();
    assert.equal(room.hostView().round.number, 1);
  } finally {
    room.dispose();
  }
});
