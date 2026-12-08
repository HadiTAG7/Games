'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { RoomManager } = require('../src/rooms');
const {
  SLEUTH_POINTS,
  CAUGHT_BONUS,
  MYSTERY_ESCAPE_POINTS,
  MYSTERY_CLEAN_BONUS,
} = require('../src/games/mystery');
const mysteryData = require('../data/mystery.json');

function makeRoom(names = ['أحمد', 'سارة', 'خالد', 'نورة'], random = () => 0) {
  const manager = new RoomManager({ mysteryCategories: mysteryData.categories, random });
  const room = manager.create();
  room.setGameType('mystery');
  const players = names.map((name, i) => {
    const p = room.join({ name });
    room.connect(p.id, `sock-${i}`);
    return p;
  });
  return { room, players };
}

test('data/mystery.json has 5 well-formed categories and 150 distinct main/odd pairs', () => {
  assert.equal(mysteryData.categories.length, 5);
  let total = 0;
  const seenMain = new Set();
  for (const cat of mysteryData.categories) {
    assert.ok(cat.id && cat.name);
    assert.ok(Array.isArray(cat.pairs) && cat.pairs.length >= 20, `${cat.id} has enough pairs`);
    for (const pair of cat.pairs) {
      total += 1;
      assert.ok(pair.main.trim().length > 3);
      assert.ok(pair.odd.trim().length > 3);
      assert.notEqual(pair.main.trim(), pair.odd.trim(), 'main and odd questions must differ');
      assert.ok(!seenMain.has(pair.main.trim()), `duplicate main question: ${pair.main}`);
      seenMain.add(pair.main.trim());
    }
  }
  assert.equal(total, 150);
});

test('needs at least 3 players and 1 category to start', () => {
  const { room } = makeRoom(['أحمد', 'سارة']);
  assert.throws(() => room.game.start(), /3 لاعبين/);

  const { room: room3 } = makeRoom(['أحمد', 'سارة', 'خالد']);
  room3.game.updateSettings({ categories: [] });
  assert.throws(() => room3.game.start(), /فئة/);
});

test('strict anti-spoiler: odd player does NOT know they are odd while answering, TV sees nothing secret', () => {
  const { room, players } = makeRoom();
  room.game.updateSettings({ rounds: 3, answerSeconds: 0 });
  room.game.start();

  assert.equal(room.game.phase, 'answer');
  const mysteryId = room.game.round.mysteryId;
  const { main, odd } = room.game.round.pair;

  // TV sees zero spoilers
  const hv = room.hostView();
  assert.equal(hv.round.mainQuestion, null);
  assert.equal(hv.round.oddQuestion, null);
  assert.equal(hv.round.mystery, null);
  assert.equal(hv.round.answers, null);

  // Phones see ONLY their own question, and isMystery is null for everyone!
  for (const p of players) {
    const pv = room.playerView(p.id);
    assert.equal(pv.me.isMystery, null);
    assert.equal(pv.round.mainQuestion, null);
    assert.equal(pv.round.oddQuestion, null);
    assert.equal(pv.round.mystery, null);
    if (p.id === mysteryId) assert.equal(pv.me.question, odd);
    else assert.equal(pv.me.question, main);
  }
});

test('auto-advances to discuss once all connected players answer, then reveals main question and answers only', () => {
  const { room, players } = makeRoom();
  room.game.updateSettings({ rounds: 3, answerSeconds: 0 });
  room.game.start();

  // First player can edit their answer before everyone finishes
  room.mysteryAnswer(players[0].id, 'القطوة');
  room.mysteryAnswer(players[0].id, 'الصرصور');
  assert.equal(room.game.phase, 'answer');
  assert.equal(room.playerView(players[0].id).me.answer, 'الصرصور');

  room.mysteryAnswer(players[1].id, 'القطوة');
  room.mysteryAnswer(players[2].id, 'الباندا');
  assert.equal(room.game.phase, 'answer');

  // Last player answers -> auto-transitions to discuss!
  room.mysteryAnswer(players[3].id, 'الصقر');
  assert.equal(room.game.phase, 'discuss');

  const hv = room.hostView();
  assert.equal(hv.round.mainQuestion, room.game.round.pair.main);
  assert.equal(hv.round.oddQuestion, null);
  assert.equal(hv.round.mystery, null);
  assert.equal(hv.round.answers.length, 4);

  // Odd player still doesn't leak via public fields, only realizes via me.question !== round.mainQuestion
  const oddPv = room.playerView(room.game.round.mysteryId);
  assert.equal(oddPv.me.isMystery, null);
  assert.notEqual(oddPv.me.question, oddPv.round.mainQuestion);
});

test('catching the mystery player awards sleuth + caught bonus and reveals the secret odd question', () => {
  const { room, players } = makeRoom();
  room.game.updateSettings({ rounds: 3, answerSeconds: 0 });
  room.game.start();

  for (const p of players) room.mysteryAnswer(p.id, `جواب ${p.name}`);
  assert.equal(room.game.phase, 'discuss');

  room.game.openVote(room.game.step);
  assert.equal(room.game.phase, 'vote');

  const mysteryId = room.game.round.mysteryId;
  const innocents = players.filter((p) => p.id !== mysteryId);

  // Cannot vote for self
  assert.throws(() => room.mysteryVote(mysteryId, mysteryId), /لاعب ثاني/);

  // All 3 innocents vote for mysteryId; mystery votes for innocents[0]
  for (const inn of innocents) room.mysteryVote(inn.id, mysteryId);
  assert.equal(room.game.phase, 'vote');
  room.mysteryVote(mysteryId, innocents[0].id);

  // Auto-resolved to reveal!
  assert.equal(room.game.phase, 'reveal');
  const hv = room.hostView();
  assert.equal(hv.round.result.caught, true);
  assert.equal(hv.round.mystery.id, mysteryId);
  assert.equal(hv.round.oddQuestion, room.game.round.pair.odd);

  for (const inn of innocents) {
    assert.equal(room.game.scores.get(inn.id), SLEUTH_POINTS + CAUGHT_BONUS);
  }
  assert.equal(room.game.scores.get(mysteryId), 0);
  assert.equal(room.playerView(mysteryId).me.isMystery, true);
});

test('clean escape (0 votes on mystery player) awards escape + clean bonus', () => {
  const { room, players } = makeRoom();
  room.game.updateSettings({ rounds: 3, answerSeconds: 0 });
  room.game.start();

  for (const p of players) room.mysteryAnswer(p.id, 'جواب');
  room.game.openVote(room.game.step);

  const mysteryId = room.game.round.mysteryId;
  const innocents = players.filter((p) => p.id !== mysteryId);

  // Everyone votes for innocents[0] (and innocents[0] votes for innocents[1]) -> 0 votes on mystery!
  room.mysteryVote(innocents[0].id, innocents[1].id);
  room.mysteryVote(innocents[1].id, innocents[0].id);
  room.mysteryVote(innocents[2].id, innocents[0].id);
  room.mysteryVote(mysteryId, innocents[0].id);

  assert.equal(room.game.phase, 'reveal');
  const hv = room.hostView();
  assert.equal(hv.round.result.caught, false);
  assert.equal(hv.round.result.cleanEscape, true);
  assert.equal(room.game.scores.get(mysteryId), MYSTERY_ESCAPE_POINTS + MYSTERY_CLEAN_BONUS);
});

test('tie vote lets the mystery player escape while still rewarding individual sleuths', () => {
  const { room, players } = makeRoom();
  room.game.updateSettings({ rounds: 3, answerSeconds: 0 });
  room.game.start();

  for (const p of players) room.mysteryAnswer(p.id, 'جواب');
  room.game.openVote(room.game.step);

  const mysteryId = room.game.round.mysteryId;
  const innocents = players.filter((p) => p.id !== mysteryId);

  // 2 votes on mysteryId, 2 votes on innocents[0] -> tie!
  room.mysteryVote(innocents[0].id, mysteryId);
  room.mysteryVote(innocents[1].id, mysteryId);
  room.mysteryVote(innocents[2].id, innocents[0].id);
  room.mysteryVote(mysteryId, innocents[0].id);

  assert.equal(room.game.phase, 'reveal');
  assert.equal(room.hostView().round.result.caught, false);
  assert.equal(room.hostView().round.result.tied, true);
  assert.equal(room.game.scores.get(mysteryId), MYSTERY_ESCAPE_POINTS);
  assert.equal(room.game.scores.get(innocents[0].id), SLEUTH_POINTS);
  assert.equal(room.game.scores.get(innocents[1].id), SLEUTH_POINTS);
  assert.equal(room.game.scores.get(innocents[2].id), 0);
});

test('disconnect auto-advances answer & vote, and finishing all rounds reaches final with nightPoints', () => {
  const { room, players } = makeRoom(['أحمد', 'سارة', 'خالد', 'نورة']);
  room.game.updateSettings({ rounds: 3, answerSeconds: 0 });
  room.game.start();

  // 3 players answer, 4th disconnects -> auto-advances to discuss
  room.mysteryAnswer(players[0].id, '1');
  room.mysteryAnswer(players[1].id, '2');
  room.mysteryAnswer(players[2].id, '3');
  assert.equal(room.game.phase, 'answer');
  room.disconnect(players[3].id, 'sock-3');
  assert.equal(room.game.phase, 'discuss');

  // Reconnect and play through remaining rounds to final
  room.connect(players[3].id, 'sock-3');
  for (let roundIdx = 0; roundIdx < 3; roundIdx += 1) {
    if (room.game.phase === 'answer') {
      for (const p of players) room.mysteryAnswer(p.id, `جواب ${roundIdx}`);
    }
    room.game.openVote(room.game.step);
    const mId = room.game.round.mysteryId;
    const other = players.find((p) => p.id !== mId);
    for (const p of players) {
      room.mysteryVote(p.id, p.id === mId ? other.id : mId);
    }
    assert.equal(room.game.phase, 'reveal');
    room.game.next(room.game.step);
  }

  assert.equal(room.game.phase, 'final');
  const night = room.game.nightPoints();
  assert.ok(Object.keys(night).length > 0);
  room.game.restart();
  assert.equal(room.game.phase, 'lobby');
});

test('MysteryGame.skipRound draws a fresh question pair without changing roundNumber or scores', () => {
  const { room, players } = makeRoom();
  room.game.updateSettings({ rounds: 3, answerSeconds: 0 });
  room.game.start();
  const firstMain = room.game.round.pair.main;
  room.mysteryAnswer(players[0].id, 'جواب تجريبي');
  room.game.skipRound(room.game.step);
  assert.equal(room.game.phase, 'answer');
  assert.equal(room.game.roundNumber, 1);
  assert.equal(room.game.round.answers.size, 0);
  assert.notEqual(room.game.round.pair.main, firstMain);
});

