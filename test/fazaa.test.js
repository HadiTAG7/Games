'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { FazaaGame } = require('../src/games/fazaa');
const { hostView, playerView } = require('../src/games/fazaa-views');
const { NightBoard } = require('../src/night');

function session(t, n = 3, options = {}) {
  let time = 1000;
  const game = new FazaaGame({ now: () => time, random: () => 0.42, ...options });
  const ids = Array.from({ length: n }, (_, i) => 'p' + i);
  ids.forEach((id) => game.addPlayer(id));
  const online = (active) => game.onConnectionsChanged(new Set(active));
  online(ids);
  const room = { game, nameOf: (id) => id, playerList: () => ids.map((id) => ({ id, name: id, connected: game.online.has(id) })) };
  const advance = (ms) => { time += ms; };
  t.after(() => game.dispose());
  return { game, ids, room, online, advance };
}

function tap(game, owner, button) {
  const payload = { button, revision: game.round.stations.get(owner).revision, step: game.step };
  return () => game.playerAction(owner, 'press', payload);
}

function complete(game) {
  while (game.phase === 'playing') {
    const { owner, control } = game.round.stations.values().next().value.order;
    tap(game, owner, control.id)();
  }
}

test('only connected phones count at start; calls and controls stay private for 3–40 phones', (t) => {
  for (const n of [3, 4, 8, 9, 40]) {
    const { game, room, online, ids } = session(t, n);
    online(ids.slice(0, 2));
    assert.throws(() => game.start());
    online(ids);
    game.start();
    const all = [...game.round.stations.values()];
    const deck = all.flatMap((s) => s.buttons);
    assert.equal(new Set(deck.map((b) => b.label)).size, 3 * n);
    assert.equal(new Set(all.map((s) => s.order.control.id)).size, n);
    const host = JSON.stringify(hostView(room));
    for (const id of ids) {
      const s = game.round.stations.get(id);
      assert.notEqual(s.order.owner, id);
      assert.ok(game.round.stations.get(s.order.owner).buttons.includes(s.order.control));
      const mine = playerView(room, id);
      assert.equal(mine.me.call, s.order.control.call);
      assert.equal(mine.me.buttons.length, 3);
      assert.deepEqual(Object.keys(mine.me.buttons[0]).sort(), ['art', 'id', 'label']);
      assert.ok(!host.includes(s.order.control.call));
      assert.ok(!host.includes(s.revision));
      assert.ok(!JSON.stringify(mine).includes(game.round.stations.get(s.order.owner).revision));
    }
    complete(game);
    assert.equal(game.round.result, 'ready');
  }
});

test('the TV learns what is ready, in order, only once it is done', (t) => {
  const { game, room, ids } = session(t, 3);
  game.start();
  assert.deepEqual(hostView(room).round.done, []);
  const { owner, control } = game.round.stations.get(ids[0]).order;
  tap(game, owner, control.id)();
  const [item] = hostView(room).round.done;
  assert.equal(item.label, control.label);
  assert.ok(require('node:fs').existsSync(`public/fazaa/${item.art}.webp`), item.label);
  assert.equal(playerView(room, ids[0]).round.done, undefined);
  complete(game);
  assert.equal(hostView(room).round.done.length, hostView(room).round.goal);
});

test('independent taps both count, replaced orders move, invalid controls and replay never score', (t) => {
  const { game } = session(t, 4);
  game.start();
  const [a, b] = [...game.round.stations.values()];
  const first = a.order;
  const pressFirst = tap(game, first.owner, first.control.id);
  const pressSecond = tap(game, b.order.owner, b.order.control.id);
  assert.throws(tap(game, first.owner, b.order.control.id));
  pressFirst();
  assert.notEqual(a.order.owner, first.owner);
  pressFirst();
  pressSecond();
  assert.equal(game.round.completed, 2);
  assert.equal(game.round.errors, 0);
  const occupied = new Set([...game.round.stations.values()].map((s) => s.order.control.id));
  const [owner, station] = [...game.round.stations].find(([, s]) => s.buttons.some((c) => !occupied.has(c.id)));
  const wrong = station.buttons.find((c) => !occupied.has(c.id));
  const late = tap(game, owner, wrong.id);
  late();
  late();
  assert.equal(game.round.errors, 1);
  assert.equal(game.round.completed, 2);
  while (game.phase === 'playing') tap(game, owner, wrong.id)();
  assert.equal(game.round.result, 'errors');
  assert.deepEqual(game.nightPoints(), {});
});

test('the server deadline applies even if the timer callback has not run', (t) => {
  for (const action of ['press', 'pause', 'disconnect']) {
    const { game, advance, online } = session(t);
    game.start();
    const order = game.round.stations.values().next().value.order;
    const press = tap(game, order.owner, order.control.id);
    advance(60_000);
    if (action === 'press') press();
    if (action === 'pause') game.hostAction('pause', { step: game.step });
    if (action === 'disconnect') online([]);
    assert.equal(game.phase, 'roundOver');
    assert.equal(game.round.result, 'time');
    assert.equal(game.round.completed, 0);
  }
});

test('the scheduled deadline completes and broadcasts an idle round once', (t) => {
  // Advance the injected clock to the configured deadline and run the queued callback.
  let pending;
  let delay;
  const hook = { unref() { return this; } };
  t.mock.method(global, 'setTimeout', (fn, ms) => { pending = fn; delay = ms; return hook; });
  let notified = 0;
  const { game, advance } = session(t, 3, { onTimeout: () => notified++ });
  game.start();
  assert.equal(delay, 60_000);
  advance(delay);
  pending();
  pending();
  assert.equal(notified, 1);
  assert.equal(game.round.result, 'time');
});

test('disconnect, host pause and reconnect preserve the balance and invalidate old actions', (t) => {
  const { game, ids, online, advance, room } = session(t, 4);
  game.start();
  const old = game.round.stations.values().next().value.order;
  const stale = tap(game, old.owner, old.control.id);
  advance(12_000);
  online(ids.slice(0, 3));
  stale();
  assert.equal(game.round.completed, 0);
  assert.equal(game.round.endsAt, 61_000);
  const pauseStep = game.step;
  game.hostAction('pause', { step: pauseStep });
  assert.equal(game.round.remaining, 48_000);
  online(ids.slice(0, 2));
  assert.equal(hostView(room).round.waiting, true);
  advance(600_000);
  online(ids);
  assert.equal(game.round.endsAt, null);
  assert.equal(hostView(room).round.waiting, false);
  game.hostAction('resume', { step: pauseStep });
  assert.equal(game.round.endsAt, null);
  game.hostAction('resume', { step: game.step });
  assert.equal(game.round.endsAt, 661_000);
});

test('substitutes restore a short-handed team and late spectators receive no points', (t) => {
  const { game, ids, online, room } = session(t);
  game.start();
  game.addPlayer('sub');
  game.addPlayer('spectator');
  online([...ids, 'sub', 'spectator']);
  assert.deepEqual(playerView(room, 'spectator').me.buttons, []);
  game.removePlayer(ids[0]);
  assert.equal(playerView(room, 'sub').me.buttons.length, 3);
  assert.deepEqual(playerView(room, 'spectator').me.buttons, []);
  complete(game);
  assert.deepEqual(game.nightPoints(), { [ids[1]]: 1, [ids[2]]: 1, sub: 1 });
});

test('all three rounds settle cooperatively once, then reset safely', (t) => {
  const { game, ids } = session(t);
  const board = new NightBoard();
  game.start();
  for (let i = 1; i <= 3; i++) {
    assert.equal(game.roundNumber, i);
    complete(game);
    const stale = game.step;
    game.next(stale);
    game.next(stale);
  }
  assert.equal(game.phase, 'final');
  assert.equal(game.wins, 3);
  assert.ok(board.settle(game));
  assert.ok(!board.settle(game));
  assert.equal(board.rows.get(ids[0]).points, 3);
  const previousStep = game.step;
  game.restart();
  game.start();
  assert.ok(game.step > previousStep);
  game.finish();
  assert.deepEqual(game.nightPoints(), {});
  assert.equal(game.timer, null);
});
