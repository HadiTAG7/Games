'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { RoomManager, GAMES } = require('../src/rooms');
const { RULES, VOTE_MS } = require('../src/game-pick');
const { GameError } = require('../src/errors');
const { truthCategories } = require('../src/games/truth');
const { whoCategories } = require('../src/games/who');
const { top10Categories } = require('../src/games/top10');
const truth = truthCategories(require('../data/truth.json').questions);
const who = whoCategories(require('../data/who.json').questions);

function setup(t, count = 3) {
  const room = new RoomManager({
    categories: require('../data/questions.json').categories,
    truthCategories: truth,
    scaleCategories: require('../data/scale.json').categories,
    whoCategories: who,
    random: () => 0.999,
  }).create();
  const players = Array.from({ length: count }, (_, index) => {
    const player = room.join({ name: 'لاعب ' + index });
    room.connect(player.id, 'socket-' + index);
    return player;
  });
  t.after(() => room.dispose());
  return { room, players, pick: room.gamePick };
}

test('offers three distinct loaded games for connected players and applies the quick filter', (t) => {
  const { room, players, pick } = setup(t);
  assert.deepEqual(Object.keys(GAMES).filter((game) => !RULES[game]), []);
  room.disconnect(players[2].id, 'socket-2');
  pick.open(true);
  const poll = pick.view();
  assert.equal(poll.options.length, 3);
  assert.equal(new Set(poll.options.map((o) => o.id)).size, 3);
  assert.ok(poll.options.every(({ id }) => RULES[id].min <= 2 && RULES[id].quick));
  assert.ok(poll.options.every(({ id }) => room.games().some((g) => g.id === id)));
  pick.cancel(poll.id);
  room.disconnect(players[1].id, 'socket-1');
  assert.throws(() => pick.open(), GameError);
});

test('one player has one private vote across tabs and reconnects, explicit leave removes it', (t) => {
  const { room, players: [a, b], pick } = setup(t);
  pick.open();
  const { id, options } = pick.view();
  assert.throws(() => pick.open(), GameError);
  assert.throws(() => pick.vote(id, a.id, 'unknown'), GameError);
  pick.vote(id, a.id, options[0].id);
  room.disconnect(a.id, 'socket-0');
  assert.equal(pick.view().total, 1);
  room.join({ playerId: a.id, resumeToken: a.resumeToken });
  room.connect(a.id, 'phone');
  room.connect(a.id, 'tab');
  assert.equal(room.playerView(a.id).gamePick.myVote, options[0].id);
  assert.equal(room.playerView(b.id).gamePick.myVote, null);
  assert.equal(room.hostView().gamePick.myVote, undefined);
  assert.throws(() => pick.vote(id, a.id, options[1].id), GameError);
  assert.deepEqual(room.hostView().gamePick.options.map((o) => o.count), [1, 0, 0]);
  room.kick(a.id);
  assert.equal(pick.view().total, 0);
  pick.cancel(id);
  pick.open();
  assert.throws(() => pick.vote(id, b.id, options[0].id), GameError);
  assert.throws(() => pick.cancel(id), GameError);
});

test('server deadline launches the winner in place, even if the host disconnects', (t) => {
  const { room, players: [a, b], pick } = setup(t);
  room.game.phase = 'final';
  room.night.rows.set(a.id, { points: 3, wins: 1 });
  room.settleNight();
  const callbacks = [];
  const realTimer = global.setTimeout;
  const fake = t.mock.method(global, 'setTimeout', (fn, delay, ...args) => {
    callbacks.push({ fn, delay });
    return realTimer(() => {}, 1).unref();
  });
  let changes = 0;
  room.onChange = () => changes++;
  pick.open(true);
  fake.mock.restore();
  const { id, options, endsAt } = pick.view();
  const choice = options[0].id;
  pick.vote(id, a.id, choice);
  assert.equal(callbacks[0].delay, VOTE_MS);
  assert.equal(VOTE_MS, 20_000);
  const clock = t.mock.method(Date, 'now', () => endsAt);
  assert.throws(() => pick.vote(id, b.id, choice), GameError);
  callbacks[0].fn();
  clock.mock.restore();
  assert.equal(changes, 1);
  assert.equal(room.gameType, choice);
  assert.ok(!['final', 'lobby'].includes(room.game.phase));
  assert.equal(room.playerView(a.id).code, room.code);
  assert.deepEqual(room.night.rows.get(a.id), { points: 3, wins: 1 });
  assert.equal(room.players.get(a.id).resumeToken, a.resumeToken);
  assert.equal(pick.view(), null);
  assert.equal(room.hostView().lastGamePick.winner, choice);
  assert.equal(room.hostView().lastGamePick.options[0].count, 1);
  assert.throws(() => pick.open(), GameError);
  callbacks[0].fn();
  assert.equal(changes, 1);
});

test('a tied vote requires a host choice among leaders, including a zero-vote tie', (t) => {
  const { pick, players: [a, b] } = setup(t);
  pick.open();
  let { id, options } = pick.view();
  pick.finish();
  assert.deepEqual(pick.view().leaders, options.map((o) => o.id));
  pick.cancel(id);
  pick.open();
  ({ id, options } = pick.view());
  pick.vote(id, a.id, options[0].id);
  pick.vote(id, b.id, options[1].id);
  pick.finish();
  assert.equal(pick.view().phase, 'tie');
  assert.throws(() => pick.resolve(id, options[2].id), GameError);
  pick.resolve(id, options[1].id);
  assert.equal(pick.lastResult.winner, options[1].id);
  assert.throws(() => pick.resolve(id, options[0].id), GameError);
});

test('a disconnected roster blocks a winner safely and supports a retry after reconnect', (t) => {
  const { pick, room, players } = setup(t);
  const original = room.game;
  pick.open();
  const { id, options } = pick.view();
  const choice = options[0].id;
  pick.vote(id, players[0].id, choice);
  for (let i = 1; i < players.length; i++) room.disconnect(players[i].id, 'socket-' + i);
  pick.finish();
  assert.equal(pick.view().phase, 'blocked');
  assert.equal(pick.view().total, 1);
  assert.equal(room.game, original);
  assert.throws(() => pick.resolve(id, options[1].id), GameError);
  for (const p of players) room.connect(p.id, 'restored');
  pick.resolve(id, choice);
  assert.equal(pick.view(), null);
  assert.equal(room.gameType, choice);
});

test('a failed start disposes the candidate without replacing the previous game', (t) => {
  const { room, pick } = setup(t);
  const original = room.game;
  pick.open();
  const { options, id } = pick.view();
  pick.finish();
  let disposed = false;
  t.mock.method(room, 'createGame', () => ({
    start() { throw new GameError('محتوى غير متاح'); },
    dispose() { disposed = true; },
  }));
  pick.resolve(id, options[0].id);
  assert.equal(disposed, true);
  assert.equal(room.game, original);
  assert.equal(pick.view().error, 'محتوى غير متاح');
  pick.cancel(id);
  assert.equal(pick.view(), null);
});

test('each nomination can start with exactly its required number of connected phones', (t) => {
  const content = {
    categories: require('../data/questions.json').categories,
    timeCategories: require('../data/time-challenge.json').categories,
    seenCategories: require('../data/seen-jeem.json').categories,
    letters: require('../data/letters.json').letters,
    outsiderCategories: require('../data/outsider.json').categories,
    feudQuestions: require('../data/feud.json').questions,
    whoCategories: who,
    truthCategories: truth,
    top10Categories: top10Categories(require('../data/top10.json').lists),
    fakerCategories: require('../data/faker.json').categories,
    mysteryCategories: require('../data/mystery.json').categories,
    scaleCategories: require('../data/scale.json').categories,
  };
  const manager = new RoomManager(content);
  for (const [id, { min, quick }] of Object.entries(RULES)) {
    const room = manager.create();
    t.after(() => room.dispose());
    const offline = room.join({ name: 'غايب' });
    for (let i = 0; i < min; i++) {
      const player = room.join({ name: 'لاعب ' + i });
      room.connect(player.id, 'socket-' + i);
    }
    room.startPickedGame(id, room.connectedIds(), quick);
    assert.equal(room.gameType, id);
    assert.ok(!['lobby', 'final'].includes(room.hostView().phase), id);
    assert.equal(room.playerView(offline.id).code, room.code, id);
    assert.equal(room.players.size, min + 1, id);
  }
});
