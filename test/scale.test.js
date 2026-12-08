'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { RoomManager } = require('../src/rooms');
const { scoreGuess } = require('../src/games/scale');
const scaleData = require('../data/scale.json');

function makeRoom(names = ['أحمد', 'سارة', 'خالد']) {
  const mgr = new RoomManager({ scaleCategories: scaleData.categories, random: () => 0.4 });
  const room = mgr.create();
  room.setGameType('scale');
  const players = names.map((name, i) => {
    const p = room.join({ name });
    room.connect(p.id, `sock-${i}`);
    return p;
  });
  return { room, players };
}

test('data/scale.json has 150 valid spectrum pairs across 5 categories', () => {
  assert.equal(scaleData.categories.length, 5);
  let total = 0;
  for (const cat of scaleData.categories) {
    assert.ok(cat.id && cat.name);
    assert.ok(cat.pairs.length >= 20);
    for (const pair of cat.pairs) {
      assert.ok(typeof pair.left === 'string' && pair.left.trim().length > 0);
      assert.ok(typeof pair.right === 'string' && pair.right.trim().length > 0);
      assert.notEqual(pair.left, pair.right);
      total += 1;
    }
  }
  assert.equal(total, 150);
});

test('scoreGuess awards 4 / 3 / 2 / 0 points based on distance to target', () => {
  assert.equal(scoreGuess(50, 50), 4);
  assert.equal(scoreGuess(54, 50), 4);
  assert.equal(scoreGuess(45, 50), 3);
  assert.equal(scoreGuess(60, 50), 3);
  assert.equal(scoreGuess(34, 50), 2);
  assert.equal(scoreGuess(66, 50), 2);
  assert.equal(scoreGuess(67, 50), 0);
  assert.equal(scoreGuess(10, 50), 0);
});

test('anti-spoiler: target is hidden from TV and guessers until reveal, visible only to Psychic', () => {
  const { room, players } = makeRoom();
  room.game.updateSettings({ rounds: 4, timer: 0 });
  room.game.start();
  assert.equal(room.game.phase, 'clue');

  const psychicId = room.game.round.psychicId;
  const guessers = players.filter((p) => p.id !== psychicId);

  assert.equal(room.hostView().round.target, null, 'TV must NOT see target during clue');
  assert.equal(room.playerView(guessers[0].id).round.target, null, 'Guessers must NOT see target');
  assert.equal(typeof room.playerView(psychicId).round.target, 'number', 'Psychic sees target');

  // Non-psychic cannot submit clue
  assert.throws(() => room.scaleClue(guessers[0].id, 'البيك'));

  // Psychic submits clue -> phase advances to guess
  room.scaleClue(psychicId, 'البيك');
  assert.equal(room.game.phase, 'guess');
  assert.equal(room.hostView().round.clue, 'البيك');
  assert.equal(room.hostView().round.target, null, 'TV still hides target during guess');
  assert.equal(room.playerView(guessers[0].id).round.target, null, 'Guessers still hide target');

  // Guessers lock in: one hits bullseye (4 pts), one hits inner (3 pts) -> auto-reveals!
  const target = room.game.round.target;
  room.scaleGuess(guessers[0].id, target);
  assert.equal(room.game.phase, 'guess');
  room.scaleGuess(guessers[1].id, target + 8);
  assert.equal(room.game.phase, 'reveal');

  const hv = room.hostView();
  assert.equal(hv.round.target, target);
  assert.equal(room.game.scores.get(guessers[0].id), 4);
  assert.equal(room.game.scores.get(guessers[1].id), 3);
  // Psychic earns Math.round((4 + 3) / 2) = 4
  assert.equal(room.game.scores.get(psychicId), 4);
  assert.deepEqual(hv.round.result.bullseyes, [guessers[0].id]);
});

test('skipSpectrum draws a new spectrum and resets to clue phase without changing roundNumber', () => {
  const { room } = makeRoom();
  room.game.updateSettings({ rounds: 4, timer: 0 });
  room.game.start();
  const psychicId = room.game.round.psychicId;
  const firstLeft = room.game.round.spectrum.left;
  room.scaleClue(psychicId, 'تجربة');
  assert.equal(room.game.phase, 'guess');
  room.game.skipSpectrum(room.game.step);
  assert.equal(room.game.phase, 'clue');
  assert.equal(room.game.roundNumber, 1);
  assert.equal(room.game.round.clue, null);
  assert.notEqual(room.game.round.spectrum.left, firstLeft);
});

test('disconnect auto-reveals guesses and completing all rounds reaches final with nightPoints', () => {
  const { room, players } = makeRoom(['أحمد', 'سارة', 'خالد']);
  room.game.updateSettings({ rounds: 4, timer: 0 });
  room.game.start();

  for (let i = 0; i < 4; i += 1) {
    const psychicId = room.game.round.psychicId;
    const guessers = players.filter((p) => p.id !== psychicId);
    room.scaleClue(psychicId, `تلميح ${i}`);
    if (i === 0) {
      room.scaleGuess(guessers[0].id, room.game.round.target);
      room.disconnect(guessers[1].id, `sock-${players.indexOf(guessers[1])}`);
      assert.equal(room.game.phase, 'reveal');
      room.connect(guessers[1].id, `sock-${players.indexOf(guessers[1])}`);
    } else {
      for (const g of guessers) room.scaleGuess(g.id, room.game.round.target);
      assert.equal(room.game.phase, 'reveal');
    }
    room.game.next(room.game.step);
  }

  assert.equal(room.game.phase, 'final');
  const night = room.game.nightPoints();
  assert.ok(Object.keys(night).length > 0);
  room.game.restart();
  assert.equal(room.game.phase, 'lobby');
});
