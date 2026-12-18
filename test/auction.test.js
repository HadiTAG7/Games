'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AuctionGame, RULES } = require('../src/games/auction');
const { hostView, playerView } = require('../src/games/auction-views');

function fixture(t, options) {
  const game = new AuctionGame({ random: () => 0, ...options });
  const ids = ['a', 'b', 'c'];
  ids.forEach(id => game.addPlayer(id));
  game.onConnectionsChanged(new Set(ids));
  const room = { game, playerList: () => [...game.players].map(id => ({ id, name: id.toUpperCase() })) };
  const bid = (id, value) => game.playerAction(id, 'bid', { step: game.step, value });
  const predict = (id, value) => game.playerAction(id, 'predict', { step: game.step, value });
  const host = (action, step = game.step) => game.hostAction(action, { step });
  t.after(() => game.dispose());
  return { game, room, bid, predict, host };
}

test('sealed bids, first accepted tie, private predictions, and exactly-once host counts', t => {
  const { game, room, bid, predict, host } = fixture(t);
  game.start();
  assert.throws(() => bid('a', 0));
  assert.throws(() => bid('a', 1.2));
  assert.throws(() => bid('a', '3'));
  bid('b', 2);
  bid('b', 10);
  assert.equal(playerView(room, 'b').round.myBid, 10, 'a bid changes until the bids close');
  bid('b', 2);
  assert.equal(playerView(room, 'b').round.myBid, 2);
  assert.equal(playerView(room, 'a').round.myBid, null);
  assert.equal(hostView(room).round.target, null);
  assert.equal(hostView(room).round.bidder, null);
  assert.ok(!('bids' in hostView(room).round));
  bid('a', 2);
  bid('c', 1);
  assert.equal(hostView(room).round.tied, true);
  assert.equal(hostView(room).round.bidder.id, 'b');
  assert.throws(() => predict('b', true));
  assert.throws(() => predict('c', 'false'));
  predict('a', true);
  predict('c', false);
  assert.equal(playerView(room, 'c').round.myPrediction, false);
  assert.ok(!('predictions' in hostView(room).round));
  host('go');
  assert.throws(() => predict('c', true));
  const step = game.step;
  host('correct', step);
  host('correct', step);
  assert.equal(game.round.count, 1);
  host('undo');
  assert.equal(game.round.count, 0);
  host('correct');
  host('correct');
  assert.equal(game.phase, 'reveal');
  assert.equal(hostView(room).round.success, true);
  assert.deepEqual(Object.fromEntries(game.scores), { a: 100, b: 200, c: 0 });
  assert.equal(playerView(room, 'b').me.gained, 200);
  host('correct', step);
  game.finish();
  assert.equal(playerView(room, 'b').isWinner, true);
  assert.deepEqual(game.nightPoints(), { b: 3, a: 2 });
  game.restart();
  assert.equal(game.phase, 'lobby');
  assert.equal(game.round, null);
  game.start();
  host('close', step);
  assert.equal(game.phase, 'bidding');
  assert.deepEqual(Object.fromEntries(game.scores), { a: 0, b: 0, c: 0 });
});

test('last-millisecond count and expired count follow the server deadline', t => {
  let now = 200;
  const { game, bid, predict, host } = fixture(t, { now: () => now });
  game.start();
  bid('a', 2);
  host('close');
  predict('b', false);
  predict('c', true);
  host('go');
  assert.equal(game.round.endsAt, 30200);
  now = game.round.endsAt - 1;
  host('correct');
  now++;
  host('correct');
  assert.equal(game.round.count, 1);
  assert.equal(game.phase, 'reveal');
  assert.deepEqual(Object.fromEntries(game.scores), { a: -200, b: 100, c: 0 });
});

test('the server settles an unattended challenge and ignores old timer callbacks after replay', t => {
  let callback, delay, notifications = 0;
  t.mock.method(global, 'setTimeout', (fn, ms) => { callback = fn; delay = ms; return 1; });
  const { game, bid, predict, host } = fixture(t, { onTimeout: () => notifications++ });
  game.start();
  bid('b', 4);
  host('close');
  predict('c', false);
  host('go');
  assert.equal(delay, RULES.seconds * 1000);
  callback();
  callback();
  assert.equal(notifications, 1);
  assert.equal(game.scores.get('c'), 100);
  game.finish();
  game.restart();
  game.start();
  bid('c', 1);
  host('close');
  const old = callback;
  host('go');
  old();
  assert.equal(game.phase, 'challenge');
  assert.equal(notifications, 1);
});

test('late join, disconnect, removal, and skipped rounds never award default predictions', t => {
  const { game, room, bid, host } = fixture(t);
  game.updateSettings({ rounds: 3 });
  game.onConnectionsChanged(new Set(['a']));
  assert.throws(() => game.start());
  game.onConnectionsChanged(new Set(['a', 'b']));
  game.start();
  game.onConnectionsChanged(new Set(['a', 'b', 'c']));
  assert.equal(playerView(room, 'c').me.inRound, false);
  assert.throws(() => bid('c', 30));
  bid('a', 5);
  game.onConnectionsChanged(new Set(['a', 'c']));
  assert.equal(game.phase, 'predicting');
  game.onConnectionsChanged(new Set(['a', 'b', 'c']));
  assert.equal(playerView(room, 'a').round.myBid, 5);
  game.removePlayer('a');
  assert.equal(game.phase, 'reveal');
  assert.equal(game.round.success, null);
  const first = game.round.category;
  game.next();
  assert.equal(playerView(room, 'c').me.inRound, true);
  assert.notEqual(first, game.round.category);
  host('void');
  game.next();
  bid('b', 1);
  host('close');
  host('go');
  host('give-up');
  assert.equal(game.round.success, false);
  game.next();
  assert.equal(game.phase, 'final');
  assert.deepEqual(game.nightPoints(), {});
});

test('a changed bid loses its place in a tie, and bids lock once they close', t => {
  const { game, bid } = fixture(t);
  game.start();
  bid('a', 5);
  bid('b', 5);
  bid('a', 4);
  bid('a', 5); // back to 5, but after b
  bid('c', 1);
  assert.equal(game.phase, 'predicting');
  assert.equal(game.round.winner, 'b');
  assert.equal(game.round.tied, true);
  assert.throws(() => bid('a', 9), /غير متاح/);
});

test('«الفار»: the host adds or takes away answers after the challenge, and the points follow', t => {
  const { game, room, bid, predict, host } = fixture(t);
  game.start();
  bid('a', 3);
  bid('b', 1);
  bid('c', 1);
  predict('b', true);
  predict('c', false);
  host('go');
  host('correct');
  host('correct');
  host('give-up');
  assert.equal(game.round.success, false);
  assert.deepEqual(Object.fromEntries(game.scores), { a: -300, b: 0, c: 100 });
  host('review-add');
  assert.equal(game.round.count, 3);
  assert.equal(game.round.success, true, 'the missing answer counted: the challenge is met');
  assert.deepEqual(Object.fromEntries(game.scores), { a: 300, b: 100, c: 0 });
  const view = hostView(room).round;
  assert.equal(view.reviewed, true);
  assert.equal(view.success, true);
  assert.throws(() => host('review-add'), /وصل/, 'no more than the bid');
  host('review-remove');
  host('review-remove');
  host('review-remove');
  assert.equal(game.round.count, 0);
  assert.deepEqual(Object.fromEntries(game.scores), { a: -300, b: 0, c: 100 });
  assert.throws(() => host('review-remove'), /تنحذف/);
  assert.equal(playerView(room, 'a').me.gained, -300);
});

test('«الفار» has nothing to fix in a skipped round', t => {
  const { game, bid, host } = fixture(t);
  game.start();
  bid('a', 2);
  host('void');
  assert.equal(game.phase, 'reveal');
  assert.throws(() => host('review-add'), /بدون نقاط/);
  assert.deepEqual(Object.fromEntries(game.scores), { a: 0, b: 0, c: 0 });
});

test('the site\'s categories are grouped by topic, each in exactly one', () => {
  const { TOPICS } = require('../src/games/auction');
  const all = require('../data/auction-categories.json');
  const listed = TOPICS.flatMap(t => t.items);
  assert.equal(listed.length, all.length);
  assert.deepEqual([...listed].sort(), [...all].sort());
});

test('each round comes from a different bank or topic, so one bank can\'t take over', t => {
  const { TOPICS } = require('../src/games/auction');
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const { game, room } = fixture(t, { random });
  const animals = Array.from({ length: 30 }, (_, i) => 'حيوان ' + i);
  game.setBanks([{ challenges: animals }, { challenges: ['مدينة 1', 'مدينة 2'] }]);
  assert.equal(hostView(room).bankCount, 2);
  const keys = [];
  for (let i = 0; i < 40; i++) {
    keys.push(game.draw());
    game.used.add(keys.at(-1));
  }
  const fromAnimals = keys.filter(c => animals.includes(c)).length;
  assert.ok(fromAnimals <= 12, `a 30-challenge bank is one source of ${TOPICS.length + 2}, not most of the game (got ${fromAnimals} of 40)`);
  const sourceOf = c => (animals.includes(c) ? 'animals' : c.startsWith('مدينة') ? 'cities' : TOPICS.find(tp => tp.items.includes(c)).id);
  for (let i = 1; i < keys.length; i++) assert.notEqual(sourceOf(keys[i]), sourceOf(keys[i - 1]), 'never the same source twice in a row');
});

test('topics can be switched off; a bank alone plays only its own; nothing on can\'t start', t => {
  const { game, room } = fixture(t);
  game.updateSettings({ topics: ['animals', 'nope'] });
  assert.deepEqual(game.settings.topics, ['animals']);
  assert.deepEqual(hostView(room).topics.filter(tp => tp.on).map(tp => tp.id), ['animals']);
  game.updateSettings({ topics: [] });
  game.setBanks([{ challenges: ['أ', 'ب'] }]);
  for (let i = 0; i < 4; i++) {
    const c = game.draw();
    assert.ok(['أ', 'ب'].includes(c));
    game.used.add(c);
  }
  game.setBanks([]);
  assert.throws(() => game.start(), /فئة/);
});
