'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Room } = require('../src/rooms');
const { GroupHistory } = require('../src/groups');
const {
  Top10Game, top10Categories, matchEntry, MAX_STRIKES, TRAP_PENALTY, POINTS_STEP,
} = require('../src/games/top10');
const data = require('../data/top10.json');

const fixedRandom = () => 0;

function sampleLists() {
  return top10Categories(data.lists.slice(0, 6)); // all 6 Saudi lists
}

function makeGame(opts = {}) {
  const game = new Top10Game({ categories: sampleLists(), random: fixedRandom, ...opts });
  game.addPlayer('p1');
  game.addPlayer('p2');
  return game;
}

test('data/top10.json has 8 categories and well-formed Top-10 lists with hints and traps', () => {
  const cats = top10Categories(data.lists);
  assert.equal(cats.length, 8);
  assert.ok(data.lists.length >= 48);
  for (const list of data.lists) {
    assert.equal(list.items.length, 10, `${list.id} has 10 items`);
    assert.ok(list.traps.length >= 3, `${list.id} has 3+ traps`);
    for (const it of list.items) {
      assert.ok(it.a.trim() && it.hint.trim());
    }
    for (const tr of list.traps) {
      assert.ok(tr.a.trim() && tr.why.trim());
    }
  }
});

test('matchEntry handles Arabic normalization, synonyms, containment, and traps', () => {
  const sa1 = data.lists.find((l) => l.id === 'sa1');
  assert.deepEqual(matchEntry('الرياض', sa1), { kind: 'item', index: 0 });
  assert.deepEqual(matchEntry('رياض', sa1), { kind: 'item', index: 0 });
  assert.deepEqual(matchEntry('مكه', sa1), { kind: 'item', index: 2 });
  assert.deepEqual(matchEntry('الهفوف', sa1), { kind: 'item', index: 5 });
  assert.deepEqual(matchEntry('بريده', sa1), { kind: 'item', index: 9 });
  assert.deepEqual(matchEntry('ابها', sa1), { kind: 'trap', index: 0 });
  assert.equal(matchEntry('باريس', sa1), null);
});

test('inverted scoring: #1 scores 100, #10 scores 1000, trap deducts 150, 3 strikes eliminates player', () => {
  const game = makeGame();
  game.updateSettings({ rounds: 3, judge: 'auto', timer: 0 });
  game.start();
  assert.equal(game.phase, 'playing');

  const first = game.currentPlayer();
  const second = game.round.order.find((id) => id !== first);
  const { items, traps } = game.round.list;

  // First player gets #1 (100 pts)
  game.submitAnswer(first, items[0].a);
  assert.equal(game.players.get(first).score, 100);
  assert.equal(game.currentPlayer(), second);

  // Already-revealed answer throws without costing a strike or turn!
  assert.throws(() => game.submitAnswer(second, items[0].a), /انكشفت/);
  assert.equal(game.currentPlayer(), second);
  assert.equal(game.round.strikes.get(second), 0);

  // Second player gets #10 (1000 pts)
  game.submitAnswer(second, items[9].a);
  assert.equal(game.players.get(second).score, 10 * POINTS_STEP);
  assert.equal(game.currentPlayer(), first);

  // First player hits a trap (-150 pts + 1 strike)
  game.submitAnswer(first, traps[0].a);
  assert.equal(game.players.get(first).score, 100 - TRAP_PENALTY);
  assert.equal(game.round.strikes.get(first), 1);

  // Second player misses 3 times -> eliminated for the rest of the round
  for (let s = 1; s <= MAX_STRIKES; s++) {
    game.submitAnswer(second, 'جواب خطأ تماماً');
    if (s < MAX_STRIKES) {
      game.submitAnswer(first, items[s].a);
    }
  }
  assert.equal(game.round.strikes.get(second), MAX_STRIKES);
  // Turn stays on first player until they either clear or strike out
  assert.equal(game.currentPlayer(), first);
});

test('lifelines are once per match: hint (private), trap (reveals safely), double (x2)', () => {
  const game = makeGame();
  game.updateSettings({ rounds: 3, judge: 'auto', timer: 0 });
  game.start();

  const p = game.currentPlayer();
  const { items } = game.round.list;

  // Hint reveals clue for hardest unrevealed slot (#10)
  game.useLifeline(p, 'hint');
  assert.equal(game.round.activeHint.rank, 10);
  assert.equal(game.round.activeHint.hint, items[9].hint);
  assert.equal(game.players.get(p).lifelines.has('hint'), false);
  assert.throws(() => game.useLifeline(p, 'hint'), /استخدمت/);

  // Reveal trap safely without penalty
  game.useLifeline(p, 'trap');
  assert.equal(game.round.revealedTraps.size, 1);
  assert.equal(game.players.get(p).score, 0);

  // Double x2 doubles #10 to 2,000 points
  game.useLifeline(p, 'double');
  assert.equal(game.round.doubleActive, true);
  game.submitAnswer(p, items[9].a);
  assert.equal(game.players.get(p).score, 2000);
  assert.equal(game.round.doubleActive, false);
  assert.equal(game.round.activeHint, null);

  // Lifelines stay spent on the next round (once per match)
  game.endRoundEarly();
  game.next();
  assert.equal(game.players.get(p).lifelines.size, 0);
});

test('host judging mode supports reveal, hitTrap, miss, hostLifeline, and full score/lifeline undo', () => {
  const game = makeGame();
  game.updateSettings({ rounds: 3, judge: 'host', timer: 0 });
  game.start();
  const p1 = game.currentPlayer();

  // In host mode, phone typing is rejected
  assert.throws(() => game.submitAnswer(p1, 'أي شي'), /بيد المضيف/);

  game.hostLifeline('double');
  game.reveal(8); // #9 = 900 * 2 = 1800
  assert.equal(game.players.get(p1).score, 1800);

  // Undo restores score, slot, and active doubleActive
  game.undo();
  assert.equal(game.players.get(p1).score, 0);
  assert.equal(game.round.revealed.size, 0);
  assert.equal(game.round.doubleActive, true);

  // Undo again restores the double lifeline itself
  game.undo();
  assert.equal(game.players.get(p1).lifelines.has('double'), true);
  assert.equal(game.round.doubleActive, false);

  // Trap & miss work in host mode
  game.hitTrap(0);
  assert.equal(game.players.get(p1).score, -TRAP_PENALTY);
  const p2 = game.currentPlayer();
  game.miss();
  assert.equal(game.round.strikes.get(p2), 1);
});

test('turn timer auto-misses on timeout and lifelines do not cancel the active timer', async () => {
  let timedOut = 0;
  let clock = 1000;
  const game = makeGame({ now: () => clock, onTimeout: () => { timedOut += 1; } });
  game.updateSettings({ rounds: 3, judge: 'auto', timer: 20 });
  game.start();
  const first = game.currentPlayer();

  // Activating a lifeline increments step but must keep the timer running
  game.useLifeline(first, 'double');
  assert.ok(game.timer);

  // Manually trigger with short timer by testing startTurnTimer behavior
  game.dispose();
  const fastGame = new Top10Game({
    categories: sampleLists(),
    random: fixedRandom,
    now: () => Date.now(),
    onTimeout: () => { timedOut += 1; },
  });
  fastGame.addPlayer('a');
  fastGame.addPlayer('b');
  fastGame.settings.timer = 0.01; // 10ms for test
  fastGame.start();
  const starter = fastGame.currentPlayer();
  fastGame.useLifeline(starter, 'double');
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(timedOut, 1);
  assert.equal(fastGame.round.strikes.get(starter), 1);
  assert.equal(fastGame.round.lastEvent.kind, 'timeout');
  fastGame.dispose();
});

test('spoiler isolation, room integration, night points, and group history', () => {
  const added = [];
  const history = new GroupHistory([], { onAdd: (keys) => added.push(...keys) });
  const room = new Room({
    code: '9010',
    content: { top10: top10Categories(data.lists) },
    random: fixedRandom,
  });
  room.setGameType('top10');
  room.game.setGroupHistory(history);
  const p1 = room.join({ name: 'أبو فهد' });
  const p2 = room.join({ name: 'نورة' });

  room.game.updateSettings({ rounds: 3, judge: 'auto', timer: 0 });
  room.game.start();
  assert.equal(added.length, 1);

  const cur = room.game.currentPlayer();
  const other = cur === p1.id ? p2.id : p1.id;

  // In auto mode, hidden slots and hidden traps are null in both hostView and playerView
  const hv = room.hostView();
  assert.equal(hv.round.slots[0].a, null);
  assert.equal(hv.round.traps[0].a, null);

  // Active player uses hint -> only active player sees the hint text
  room.game.useLifeline(cur, 'hint');
  assert.ok(room.playerView(cur).round.activeHint.hint);
  assert.equal(room.playerView(other).round.activeHint, null);
  assert.equal(room.hostView().round.activeHint, null);

  // Answer #10 and finish game -> nightPoints awards 3 pts to winner
  room.game.submitAnswer(cur, room.game.round.list.items[9].a);
  room.game.finish();
  assert.equal(room.settleNight(), true);
  assert.equal(room.night.lastPoints[cur], 3);
  room.dispose();
});

test('removing active player mid-round advances turn cleanly without stalling', () => {
  const game = makeGame();
  game.addPlayer('p3');
  game.updateSettings({ rounds: 3, judge: 'auto', timer: 0 });
  game.start();
  const cur = game.currentPlayer();
  game.removePlayer(cur);
  assert.equal(game.phase, 'playing');
  assert.notEqual(game.currentPlayer(), cur);
  assert.ok(game.currentPlayer());
});
