'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { RoomManager } = require('../src/rooms');
const { FakerGame, SLEUTH_POINTS, CAUGHT_BONUS, FAKER_SURVIVE } = require('../src/games/faker');
const fakerData = require('../data/faker.json');

test('data/faker.json has all 5 task types and 150 well-formed prompts', () => {
  assert.equal(fakerData.categories.length, 5);
  const ids = fakerData.categories.map((c) => c.id);
  assert.deepEqual(ids, ['point', 'fingers', 'face', 'hand', 'thumbs']);
  let total = 0;
  for (const cat of fakerData.categories) {
    assert.ok(cat.name && cat.action && cat.fakerHint, `${cat.id} metadata`);
    assert.ok(cat.prompts.length >= 25, `${cat.id} has enough prompts`);
    const unique = new Set(cat.prompts);
    assert.equal(unique.size, cat.prompts.length, `${cat.id} prompts are unique`);
    total += cat.prompts.length;
  }
  assert.equal(total, 150);
});

test('spoiler isolation: host and faker never see prompt early; innocents never see faker early', () => {
  const mgr = new RoomManager({ fakerCategories: fakerData.categories, random: () => 0 });
  const room = mgr.create();
  room.setGameType('faker');
  const a = room.join({ name: 'أحمد' });
  const b = room.join({ name: 'بدر' });
  const c = room.join({ name: 'سعد' });
  room.connect(a.id, 'sa');
  room.connect(b.id, 'sb');
  room.connect(c.id, 'sc');

  room.game.start();
  assert.equal(room.game.phase, 'prompt');

  const hv = room.hostView();
  assert.equal(hv.round.prompt, null, 'TV must hide prompt during prompt phase');
  assert.equal(hv.round.faker, null, 'TV must hide faker');

  const fakerId = room.game.round.fakerId;
  const fakerView = room.playerView(fakerId);
  assert.equal(fakerView.me.isFaker, true);
  assert.equal(fakerView.round.prompt, null, 'Faker must NOT see prompt before countdown ends');
  assert.ok(fakerView.me.fakerHint);

  const innocentId = [a.id, b.id, c.id].find((id) => id !== fakerId);
  const innocentView = room.playerView(innocentId);
  assert.equal(innocentView.me.isFaker, false);
  assert.ok(innocentView.round.prompt, 'Innocent player sees prompt immediately');
  assert.equal(innocentView.round.faker, null, 'Innocent player does not know who faker is');

  // After revealPrompt -> discuss: prompt is public, faker still hidden
  room.game.revealPrompt(room.game.step);
  assert.equal(room.game.phase, 'discuss');
  assert.ok(room.hostView().round.prompt, 'TV reveals prompt in discuss');
  assert.equal(room.hostView().round.faker, null, 'TV still hides faker in discuss');
  assert.ok(room.playerView(fakerId).round.prompt, 'Faker sees prompt in discuss');
});

test('majority catch on task 1 ends round immediately and awards sleuth + caught bonus', () => {
  const mgr = new RoomManager({ fakerCategories: fakerData.categories, random: () => 0 });
  const room = mgr.create();
  room.setGameType('faker');
  const p1 = room.join({ name: 'أحمد' });
  const p2 = room.join({ name: 'بدر' });
  const p3 = room.join({ name: 'سعد' });
  const p4 = room.join({ name: 'خالد' });
  for (const p of [p1, p2, p3, p4]) room.connect(p.id, `s-${p.id}`);

  room.game.updateSettings({ rounds: 1, tasksPerRound: 3 });
  room.game.start();
  const fakerId = room.game.round.fakerId;
  const innocents = [p1, p2, p3, p4].map((p) => p.id).filter((id) => id !== fakerId);

  room.game.revealPrompt(room.game.step);
  room.game.openVote(room.game.step);
  // All 3 innocents vote for fakerId (majority = 3/4), faker votes for innocents[0]
  room.fakerVote(innocents[0], fakerId);
  room.fakerVote(innocents[1], fakerId);
  room.fakerVote(innocents[2], fakerId);
  room.fakerVote(fakerId, innocents[0]);

  assert.equal(room.game.phase, 'roundOver');
  assert.equal(room.game.round.caught, true);
  assert.equal(room.hostView().round.faker.id, fakerId);
  for (const id of innocents) {
    assert.equal(room.game.scores.get(id), SLEUTH_POINTS[0] + CAUGHT_BONUS[0]);
  }
  assert.equal(room.game.scores.get(fakerId), 0);

  room.game.next(room.game.step);
  assert.equal(room.game.phase, 'final');
  assert.ok(room.game.nightPoints());
});

test('faker surviving all 3 tasks collects full survival points across 3 tasks', () => {
  const mgr = new RoomManager({ fakerCategories: fakerData.categories, random: () => 0 });
  const room = mgr.create();
  room.setGameType('faker');
  const p1 = room.join({ name: 'أحمد' });
  const p2 = room.join({ name: 'بدر' });
  const p3 = room.join({ name: 'سعد' });
  for (const p of [p1, p2, p3]) room.connect(p.id, `s-${p.id}`);

  room.game.updateSettings({ rounds: 1, tasksPerRound: 3 });
  room.game.start();
  const fakerId = room.game.round.fakerId;
  const [i1, i2] = [p1.id, p2.id, p3.id].filter((id) => id !== fakerId);

  for (let t = 1; t <= 3; t += 1) {
    room.game.revealPrompt(room.game.step);
    room.game.openVote(room.game.step);
    // Split votes: i1 votes faker (gets sleuth!), i2 votes i1, faker votes i1 -> i1 gets majority (innocent!)
    room.fakerVote(i1, fakerId);
    room.fakerVote(i2, i1);
    room.fakerVote(fakerId, i1);

    if (t < 3) {
      assert.equal(room.game.phase, 'taskResult');
      assert.equal(room.hostView().round.faker, null, 'Faker remains secret between tasks');
      room.game.nextTask(room.game.step);
      assert.equal(room.game.phase, 'prompt');
      assert.equal(room.game.round.fakerId, fakerId, 'Same faker continues across tasks');
    } else {
      assert.equal(room.game.phase, 'roundOver');
      assert.equal(room.game.round.caught, false);
    }
  }

  assert.equal(room.game.scores.get(fakerId), FAKER_SURVIVE[0] + FAKER_SURVIVE[1] + FAKER_SURVIVE[2]);
  assert.equal(room.game.scores.get(i1), SLEUTH_POINTS[0] + SLEUTH_POINTS[1] + SLEUTH_POINTS[2]);
  assert.equal(room.game.scores.get(i2), 0);
});

test('FakerGame.skipTask draws a fresh task without changing roundNumber or fakerId', () => {
  const mgr = new RoomManager({ fakerCategories: fakerData.categories, random: () => 0 });
  const room = mgr.create();
  room.setGameType('faker');
  ['أحمد', 'بدر', 'سعد'].forEach((name) => {
    const p = room.join({ name });
    room.connect(p.id, `s-${p.id}`);
  });
  room.game.start();
  const firstText = room.game.round.task.text;
  const fakerId = room.game.round.fakerId;
  room.game.revealPrompt(room.game.step);
  assert.equal(room.game.phase, 'discuss');
  room.game.skipTask(room.game.step);
  assert.equal(room.game.phase, 'prompt');
  assert.equal(room.game.roundNumber, 1);
  assert.equal(room.game.round.taskNumber, 1);
  assert.equal(room.game.round.fakerId, fakerId);
  assert.notEqual(room.game.round.task.text, firstText);
});

