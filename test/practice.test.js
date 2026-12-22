'use strict';

// «جرّبها لحالك»: one person and a room of bots, played to the end in every
// game and every role, with the clock faked so a game takes no time.

const test = require('node:test');
const assert = require('node:assert/strict');
const { RoomManager, GAMES } = require('../src/rooms');
const { Practice, rolesOf } = require('../src/practice');
const { whoCategories } = require('../src/games/who');
const { truthCategories } = require('../src/games/truth');
const { top10Categories } = require('../src/games/top10');

const manager = () => new RoomManager({
  categories: require('../data/questions.json').categories,
  timeCategories: require('../data/time-challenge.json').categories,
  seenCategories: require('../data/seen-jeem.json').categories,
  letters: require('../data/letters.json').letters,
  outsiderCategories: require('../data/outsider.json').categories,
  feudQuestions: require('../data/feud.json').questions,
  whoCategories: whoCategories(require('../data/who.json').questions),
  truthCategories: truthCategories(require('../data/truth.json').questions),
  top10Categories: top10Categories(require('../data/top10.json').lists),
  fakerCategories: require('../data/faker.json').categories,
  mysteryCategories: require('../data/mystery.json').categories,
  scaleCategories: require('../data/scale.json').categories,
});

/** What a person does on the phone when the guide has no button for it. */
const PHONE = {
  mafia({ room, g, me, others }) {
    if (g.phase === 'vote') return room.mafiaVote(me, others.find((id) => g.alive().includes(id)));
    if (g.phase !== 'night') return null;
    if (g.night.picks.has(me)) return room.mafiaConfirm(me);
    const role = g.roleOf(me);
    if (role === 'silencer') {
      if (!g.night.hush) return room.mafiaHush(me, others.find((id) => g.alive().includes(id) && !g.isMafia(id) && id !== g.lastSilenced));
    }
    const target = others.find((id) => g.alive().includes(id) && !(g.isMafia(me) && g.isMafia(id)) && id !== g.lastSaved);
    return room.mafiaPick(me, target);
  },
  outsider: ({ room, g, me, others }) => (g.phase === 'vote' ? room.outsiderVote(me, others[0]) : g.guess(me, g.round.choices[0])),
  scam: ({ room, g, me, others }) => (g.phase === 'vote' ? room.scamVote(me, { target: others[0], mission: g.round.missionChoices[0] }) : g.guess(me, g.round.guessChoices[0])),
  faker: ({ room, me, others }) => room.fakerVote(me, others[0]),
  mystery: ({ room, g, me, others }) => (g.phase === 'answer' ? room.mysteryAnswer(me, 'فول') : room.mysteryVote(me, others[0])),
  scale: ({ room, g, me }) => (g.phase === 'clue' ? room.scaleClue(me, 'شاهي') : room.scaleGuess(me, 50)),
  herd: ({ room, g, me }) => room.submitAnswer(me, { text: 'كبسة', value: [1, 2, 3].find((n) => !g.players.get(me).used.has(n)) }),
  who: ({ room, me, others }) => room.whoVote(me, others[0]),
  truth: ({ room, me }) => room.truthAnswer(me, true),
  top10: ({ g, me }) => g.submitAnswer(me, g.round.list.items.find((_, i) => !g.round.revealed.has(i)).a),
  seen: ({ g }) => g.pick(g.board.flatMap((c) => c.tiles).find((t) => !t.wonBy).id),
  letters({ g, me }) {
    if (g.phase === 'pick') return g.playerPick(me, g.board.findIndex((c) => !c.owner));
    if (g.phase === 'question') return g.buzz(me);
    return g.submitAnswer(me, g.question().a);
  },
  feud: ({ g, me }) => g.buzz(me),
  auction: ({ g, me }) => g.playerAction(me, g.phase === 'bidding' ? 'bid' : 'predict', { step: g.step, value: g.phase === 'bidding' ? 4 : true }),
  fazaa({ g, me }) {
    const wanted = [...g.round.stations.values()].find((s) => s.order.owner === me);
    if (wanted) g.playerAction(me, 'press', { step: g.step, button: wanted.order.control.id, revision: g.round.stations.get(me).revision });
  },
  dallal({ g, me }) {
    const r = g.round;
    const i = r.order.findIndex((id, n) => id !== r.solution[n]);
    if (i >= 0) return g.playerAction(me, 'place', { step: g.step, id: r.solution[i], index: i });
    if (g.canSubmit()) return g.playerAction(me, 'submit', { step: g.step });
    return r.agreed.has(me) ? null : g.playerAction(me, 'agree', { step: g.step, agree: true });
  },
};

/** What the host taps on the TV. */
const TV = {
  mafia: (g) => ({ roles: () => g.startNight(), morning: () => (g.story.told ? (g.winner ? g.next() : g.startVote()) : g.tell()), verdict: () => (g.story.told ? (g.winner ? g.next() : g.startNight()) : g.tell()) }),
  outsider: (g) => ({ roles: () => g.begin(), asking: () => g.nextAsker(), roundOver: () => g.next() }),
  scam: (g) => ({ roles: () => g.begin(), hints: () => g.nextHinter(), discuss: () => g.openVote(), reveal: () => g.toGuess(true), roundOver: () => g.next() }),
  faker: (g) => ({ prompt: () => g.startCountdown(), discuss: () => g.openVote(), taskResult: () => g.nextTask(), roundOver: () => g.next() }),
  mystery: (g) => ({ discuss: () => g.openVote(), reveal: () => g.next() }),
  scale: (g) => ({ reveal: () => g.next() }),
  herd: (g) => ({ reveal: () => g.confirm(), results: () => g.next() }),
  who: (g) => ({ reveal: () => g.next() }),
  truth: (g) => ({ reveal: () => g.next() }),
  top10: (g) => ({ playing: () => g.reveal(g.round.list.items.findIndex((_, i) => !g.round.revealed.has(i))), roundOver: () => g.next() }),
  time: (g) => ({ wheel: () => g.spin(), ready: () => g.go(), playing: () => (g.round.active === 'red' ? g.correct() : null), roundOver: () => g.next() }),
  seen: (g) => ({ board: () => PHONE.seen({ g }), picked: () => g.showQuestion(), question: () => g.judge(true), reveal: () => g.next() }),
  letters: (g) => ({ pick: () => g.pick(g.board.findIndex((c) => !c.owner)), answer: () => g.judge(true), roundOver: () => g.next() }),
  feud: (g) => ({ faceoff: () => (g.round.faceoff.turn ? g.reveal(g.round.question.answers.findIndex((_, i) => !g.round.revealed.includes(i))) : null), choose: () => g.choose(true), play: () => g.miss(), steal: () => g.miss(), roundOver: () => g.next() }),
  auction: (g) => ({ predicting: () => g.hostAction('go', { step: g.step }), challenge: () => g.hostAction('correct', { step: g.step }), reveal: () => g.next() }),
  fazaa: (g) => ({ roundOver: () => g.next() }),
  dallal: (g) => ({ reveal: () => g.next() }),
};

function start(t, game, role, extra = {}) {
  const room = manager().create();
  const screens = { updates: 0 };
  const practice = new Practice(room, { game, role, onChange: () => send(), ...extra });
  function send() {
    practice.sync();
    screens.updates += 1;
    screens.host = room.hostView();
    if (practice.meId) screens.phone = room.playerView(practice.meId);
    screens.guide = practice.view();
    practice.tick();
  }
  room.onChange = send;
  send();
  t.after(() => { practice.dispose(); room.dispose(); });
  return { room, practice, screens, send };
}

for (const game of Object.keys(GAMES)) {
  for (const role of rolesOf(game)) {
    test(`practice: ${game} as ${role.id} plays to the end`, (t) => {
      t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_700_000_000_000 });
      const { room, practice, screens, send } = start(t, game, role.id);
      assert.equal(practice.role.id, role.id);
      const seenSays = new Set();
      let stuck = 0;
      for (let i = 0; i < 20000 && room.game.phase !== 'final'; i++) {
        t.mock.timers.tick(400);
        const { guide } = screens;
        const { endsAt } = room.game;
        if (game === 'mafia' && room.game.phase === 'night') assert.ok(endsAt - Date.now() > 20_000, 'the night is waiting for a bot');
        assert.ok(guide.say, `${game}/${role.id}: nothing to say in ${room.game.phase}`);
        assert.ok(guide.say.length <= 95, `too long: ${guide.say}`);
        assert.doesNotMatch(guide.say, /undefined|«null»|^null/);
        seenSays.add(guide.say);
        if (i % 3) continue;
        const before = screens.updates;
        const g = room.game;
        try {
          if (role.id === 'host') TV[game](g)[g.phase]?.();
          else if (guide.buttons.length && !(game === 'top10' && g.phase === 'playing')) practice.press(guide.buttons[0].id, guide.key);
          else if (guide.where === 'phone' || (game === 'seen' && g.phase === 'board')) PHONE[game]?.({ room, g, me: practice.meId, others: practice.bots });
        } catch (err) {
          if (err.constructor.name !== 'GameError') throw err;
        }
        send();
        stuck = screens.updates > before + 1 ? 0 : stuck + 1;
      }
      assert.equal(room.game.phase, 'final', `${game}/${role.id} stopped in ${room.game.phase}: ${screens.guide.say}`);
      assert.equal(screens.guide.done, true);
      assert.ok(seenSays.size >= 2);
    });
  }
}

const clock = (t) => t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_700_000_000_000 });

test('practice: the person gets the role they chose, in every round', (t) => {
  clock(t);
  for (const { id } of rolesOf('mafia').filter((r) => r.id !== 'host')) {
    const { room, practice } = start(t, 'mafia', id);
    assert.equal(room.game.roleOf(practice.meId), id);
    assert.equal(room.playerView(practice.meId).me.role, id);
    const dealt = [...room.game.players.values()].map((p) => p.role).sort();
    assert.equal(dealt.length, 8, 'nobody lost a role in the swap');
    assert.equal(dealt.filter((r) => ['mafia', 'silencer'].includes(r)).length, 2);
  }
  const odd = { outsider: ['outsider', (r) => r.outsiders[0]], scam: ['impostor', (r) => r.impostor], faker: ['faker', (r) => r.fakerId], mystery: ['mystery', (r) => r.mysteryId], scale: ['psychic', (r) => r.psychicId] };
  for (const [game, [special, holder]] of Object.entries(odd)) {
    for (const { id } of rolesOf(game).filter((r) => r.id !== 'host')) {
      const { room, practice, send } = start(t, game, id);
      for (let round = 0; round < 2; round++) {
        assert.equal(holder(room.game.round) === practice.meId, id === special, `${game} as ${id}, round ${round + 1}`);
        room.game.phase = { mystery: 'reveal', scale: 'reveal' }[game] ?? 'roundOver';
        room.game.next();
        send();
      }
    }
  }
});

test('practice: the doctor sees a save on the first night, and the mafia sees a kill', (t) => {
  clock(t);
  for (let i = 0; i < 8; i++) {
    const doc = start(t, 'mafia', 'doctor');
    doc.practice.press('next');
    doc.send();
    const { game } = doc.room;
    const saved = doc.practice.bots.find((id) => !game.isMafia(id));
    doc.room.mafiaPick(doc.practice.meId, saved);
    doc.send();
    for (let n = 0; n < 100 && game.phase === 'night'; n++) t.mock.timers.tick(200);
    game.tell();
    assert.equal(game.announcement.saved, true);
    assert.deepEqual(game.announcement.deaths, []);

    const kill = start(t, 'mafia', 'mafia');
    kill.practice.press('next');
    kill.send();
    const g = kill.room.game;
    const victim = kill.practice.bots.find((id) => !g.isMafia(id));
    kill.room.mafiaPick(kill.practice.meId, victim);
    kill.send();
    t.mock.timers.tick(1500);
    assert.equal(g.mafiaPlan().agreed, victim, 'the partner points at the same person');
    assert.match(kill.screens.guide.say, /اعتمد/);
    kill.room.mafiaConfirm(kill.practice.meId);
    kill.send();
    for (let n = 0; n < 100 && g.phase === 'night'; n++) t.mock.timers.tick(200);
    g.tell();
    assert.deepEqual(g.announcement.deaths, [victim]);
  }
});

test('practice: a second tap on the same button does nothing', (t) => {
  clock(t);
  const { room, practice, screens, send } = start(t, 'outsider', 'insider');
  const { key } = screens.guide;
  practice.press('next', key);
  send();
  assert.equal(room.game.phase, 'asking');
  practice.press('next', key);
  assert.equal(room.game.round.askIndex, 0);
});
