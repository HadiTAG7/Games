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

test('a dragged piece takes its place, the others shift, and the votes start over', () => {
  const { game, ids } = roomWith(3);
  game.start();
  const [a, b, c, d] = game.round.order;
  game.playerAction(ids[0], 'agree', { step: game.step, agree: true });
  game.playerAction(ids[0], 'place', { step: game.step, id: a, index: 2 });
  assert.deepEqual(game.round.order, [b, c, a, d]);
  assert.equal(game.round.agreed.size, 0);
  game.hostAction('place', { step: game.step, id: d, index: 0 });
  assert.deepEqual(game.round.order, [d, b, c, a]);
  const { step } = game;
  game.hostAction('place', { step, id: d, index: 0 });
  assert.equal(game.step, step, 'dropping it where it was changes nothing');
  for (const index of [-1, 4, 1.5, '1', undefined]) assert.throws(() => game.hostAction('place', { step, id: a, index }));
  assert.throws(() => game.hostAction('place', { step, id: 'nope', index: 1 }));
  assert.deepEqual(game.round.order, [d, b, c, a]);
});

test('the pots have their drawings, and a set of names never borrows them', () => {
  const { game } = roomWith(3);
  game.start();
  assert.ok(game.round.pieces.every((p) => p.image.startsWith('/dallal-pieces/pot-')));
  game.restart();
  game.setBanks([{ sets: [['الرياض', 'جدة', 'الدمام', 'أبها']] }]);
  game.start();
  assert.ok(game.round.pieces.every((p) => !p.image));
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

test('team race uses the same five puzzles with independent orders, permissions and progress', () => {
  const room = roomWith(9);
  const { game } = room;
  game.updateSettings({ mode: 'race', teamCount: 3 });
  game.setBanks([{ sets: [['شاي', 'قهوة', 'حليب', 'ماء']] }]);
  game.start();
  const { teams, puzzles } = game.race;
  assert.deepEqual(teams.map(t => t.members.length), [3, 3, 3]);
  assert.equal(new Set(puzzles.map(p => p.solution.join())).size, 5);
  const action = (t, id, name, fields = {}) => game.playerAction(id, name, { step: t.revision, ...fields });
  const solve = (t) => {
    const r = t.board;
    for (const [i, id] of r.solution.entries()) {
      while (r.order.indexOf(id) > i) action(t, t.members[0], 'move', { id, direction: -1 });
    }
    for (const id of t.members) action(t, id, 'agree', { agree: true });
    action(t, t.members[0], 'submit');
  };
  assert.equal(views.hostView(room).round, null);
  for (const t of teams) assert.equal(t.board.clues, puzzles[0].clues);
  const [a, b] = teams;
  const phone = views.playerView(room, a.members[0]);
  assert.equal(phone.round.solution, undefined);
  assert.deepEqual(phone.round.order.map(p => p.name).sort(), ['قهوة', 'شاي', 'حليب', 'ماء'].sort());
  assert.throws(() => action(b, a.members[0], 'move', { id: b.board.order[0], direction: 1 }));
  for (let i = 0; i < 4; i++) {
    for (const t of [a, b]) {
      assert.deepEqual(t.board.order, puzzles[i].order);
      assert.deepEqual(t.board.clues, puzzles[i].clues);
      solve(t);
    }
  }
  solve(b);
  assert.equal(views.hostView(room).race.winner, b.name);
  assert.equal(game.phase, 'final');
  assert.deepEqual(game.nightPoints(), Object.fromEntries(b.members.map(id => [id, 3])));
  assert.throws(() => solve(a));
  game.restart();
  assert.equal(game.race, null);
  assert.equal(game.phase, 'lobby');
});

test('wrong submission freezes the entire team for exactly thirty seconds including after reconnect', () => {
  const room = roomWith(4);
  const { game } = room;
  let now = 1000;
  game.now = () => now;
  game.updateSettings({ mode: 'race', teamCount: 3 });
  assert.throws(() => game.start());
  game.updateSettings({ teamCount: 2 });
  game.start();
  const [a, b] = game.race.teams;
  const id = a.members[0];
  const act = (action, fields = {}) => game.playerAction(id, action, { step: a.revision, ...fields });
  const original = [...a.board.order];
  for (const member of a.members) game.playerAction(member, 'agree', { agree: true, step: a.revision });
  act('submit');
  const until = a.lockedUntil;
  assert.equal(until, now + 30_000);
  game.onConnectionsChanged(new Set(room.ids.filter(p => p !== id)));
  game.onConnectionsChanged(new Set(room.ids));
  now = until - 1;
  for (const member of a.members) {
    const phone = views.playerView(room, member);
    assert.equal(phone.me.lockedUntil, until);
    assert.equal(phone.round, null);
    assert.deepEqual(phone.me.clues, []);
  }
  assert.throws(() => act('move', { id: original[0], direction: 1 }));
  assert.throws(() => act('agree', { agree: true }));
  assert.throws(() => act('submit'));
  assert.throws(() => game.hostAction('move', { step: game.step, id: original[0], direction: 1 }));
  game.playerAction(b.members[0], 'move', { step: b.revision, id: b.board.order[0], direction: 1 });
  assert.deepEqual(a.board.order, original);
  assert.equal(a.solved, 0);
  now = until;
  const restored = views.playerView(room, id);
  assert.equal(restored.me.lockedUntil, null);
  assert.ok(restored.me.clues.length);
  assert.deepEqual(restored.round.order.map(p => p.id), original);
  act('move', { id: original[0], direction: 1 });
  assert.equal(a.board.agreed.size, 0);
  game.finish();
  assert.deepEqual(game.nightPoints(), {});
  game.dispose();
});

test('large Dallal races offer one team per two connected players up to room capacity', () => {
  const { MAX_PLAYERS } = require('../src/rooms');
  const room = roomWith(MAX_PLAYERS);
  const { game, ids } = room;
  const options = () => views.hostView(room).teamCountOptions;
  const limit = Math.floor(MAX_PLAYERS / 2);
  assert.deepEqual(options(), Array.from({ length: limit - 1 }, (_, i) => i + 2));
  for (const teamCount of [1, 2.5, limit + 1]) assert.throws(() => game.updateSettings({ teamCount }));
  game.updateSettings({ mode: 'race', teamCount: limit });
  game.onConnectionsChanged(new Set(ids.slice(0, 11)));
  assert.deepEqual(options(), [2, 3, 4, 5, limit]);
  assert.throws(() => game.start());
  game.onConnectionsChanged(new Set(ids));
  game.start();
  const teams = game.race.teams;
  assert.equal(new Set(teams.flatMap(t => t.members)).size, MAX_PLAYERS);
  assert.equal(new Set(teams.map(t => t.name)).size, limit);
  for (const team of teams) {
    assert.equal(team.members.length, 2);
    assert.equal(views.playerView(room, team.members[0]).me.team, team.name);
    assert.deepEqual(team.board.clues, teams[0].board.clues);
  }
  game.restart();
  game.onConnectionsChanged(new Set(ids.slice(0, 11)));
  game.updateSettings({ teamCount: 5 });
  game.start();
  assert.deepEqual(game.race.teams.map(t => t.members.length), [3, 2, 2, 2, 2]);
  game.dispose();
});

test('mixed bank validates all written puzzles and every pictured piece', async () => {
  const path = require('node:path');
  const fs = require('node:fs');
  const sharp = require('sharp');
  const written = require('../data/dallal-challenges.json');
  const sets = require('../data/dallal-sets.json');
  assert.equal(Object.keys(written).length, 5);
  for (const category of Object.values(written)) {
    assert.equal(category.length, 10);
    for (const q of category) {
      assert.ok(q.prompt);
      assert.equal(new Set(q.clues).size, 2);
      assert.equal(new Set(q.answers).size, 4);
    }
  }
  assert.equal(sets.length, 30);
  const imagePaths = sets.flatMap(set => {
    assert.equal(new Set(set.pieces.map(p => p.name)).size, 4);
    return set.pieces.map(p => p.image);
  });
  assert.equal(new Set(imagePaths).size, 120);
  for (const image of imagePaths) {
    const file = path.join(__dirname, '../public', image);
    assert.ok(fs.existsSync(file));
    const { width, height, format } = await sharp(file).metadata();
    assert.deepEqual([width, height, format], [224, 224, 'webp']);
  }
});

test('mixed races deal five shared categories, keep cards private and freeze wrong answers', () => {
  const room = roomWith(4);
  const { game } = room;
  let now = 1000;
  game.now = () => now;
  game.updateSettings({ mode: 'race', setSource: 'challenges' });
  game.start();
  const [a, b] = game.race.teams;
  const categories = new Set(game.race.puzzles.map(q => q.title));
  assert.equal(categories.size, 5);
  for (const name of ['رياضيات', 'أنماط', 'صور']) assert.ok(categories.has(name));
  const play = (team, action, fields, member = team.members[0]) => game.playerAction(member, action, { step: team.revision, ...fields });
  const confirm = team => team.members.forEach(member => play(team, 'agree', { agree: true }, member));
  assert.throws(() => play(a, 'agree', { agree: true }));
  assert.throws(() => play(a, 'move', { id: 'red', direction: 1 }));
  assert.throws(() => play(a, 'pick', { id: 'invalid' }));
  play(a, 'pick', { id: a.board.order.find(id => id !== a.board.solution[0]) });
  assert.equal(b.board.selected, null);
  confirm(a);
  play(a, 'submit');
  assert.equal(a.lockedUntil, now + 30000);
  const locked = views.playerView(room, a.members[0]);
  assert.equal(locked.round, null);
  assert.equal(locked.me.clueImages, undefined);
  assert.deepEqual(locked.me.clues, []);
  assert.throws(() => play(a, 'pick', { id: a.board.solution[0] }));
  for (let n = 0; n < 5; n++) {
    const r = b.board;
    for (const id of b.members) {
      const phone = views.playerView(room, id);
      assert.equal(phone.round.solution, undefined);
      assert.equal(phone.me.clues.length, 1);
      assert.equal(phone.round.prompt, r.prompt);
      assert.equal(phone.round.selected, null);
      assert.deepEqual(phone.me.clueImages, r.hands.get(id)[0].images ?? []);
    }
    if (r.title === 'صور') {
      const [first, second] = b.members.map(id => views.playerView(room, id).me.clueImages.map(p => p.name));
      const wanted = r.pieces.filter(p => r.prompt.includes('الغايبة') ? !first.includes(p.name) && !second.includes(p.name)
        : r.prompt.includes('وحدها') ? first.includes(p.name) && !second.includes(p.name) : first.includes(p.name) && second.includes(p.name));
      assert.deepEqual(wanted.map(p => p.id), r.solution);
    }
    play(b, 'pick', { id: r.order.find(id => id !== r.solution[0]) });
    confirm(b);
    play(b, 'pick', { id: r.solution[0] });
    assert.equal(r.agreed.size, 0);
    confirm(b);
    play(b, 'submit');
    if (!n) {
      now += 30000;
      assert.equal(views.playerView(room, a.members[0]).round.prompt, r.prompt);
      assert.equal(a.solved, 0);
      play(a, 'pick', { id: a.board.solution[0] });
    }
  }
  assert.equal(views.hostView(room).race.winner, b.name);
});

test('coop reveals the answer after consent and still accepts picture and personal banks', () => {
  const room = roomWith(2);
  const { game } = room;
  game.updateSettings({ setSource: 'challenges' });
  game.start();
  const host = views.hostView(room);
  assert.ok(host.round.prompt);
  assert.equal(host.round.solution, undefined);
  assert.equal(host.round.clues, undefined);
  game.hostAction('pick', { step: game.step, id: game.round.solution[0] });
  assert.throws(() => game.hostAction('submit', { step: game.step }));
  agreeAll(game);
  game.hostAction('submit', { step: game.step });
  const result = views.hostView(room).round;
  assert.equal(result.won, true);
  assert.equal(result.solution[0].id, result.selected);
  game.restart();
  game.updateSettings({ setSource: 'pictures', rounds: 5 });
  game.start();
  const titles = new Set();
  while (game.phase !== 'final') {
    titles.add(game.round.title);
    assert.ok(views.playerView(room, room.ids[0]).round.order.every(p => p.image));
    assert.throws(() => game.hostAction('pick', { id: 'red', step: game.step }));
    agreeAll(game);
    game.hostAction('submit', { step: game.step });
    game.next();
  }
  assert.equal(titles.size, 5);
  game.restart();
  game.updateSettings({ setSource: 'challenges' });
  game.setBanks([{ sets: [['A', 'B', 'C', 'D']] }]);
  game.start();
  assert.equal(game.round.prompt, undefined);
  assert.deepEqual(game.round.pieces.map(p => p.name), ['A', 'B', 'C', 'D']);
});
