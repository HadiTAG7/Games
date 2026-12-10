'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { MafiaGame, autoMafia } = require('../src/games/mafia');
const { RoomManager } = require('../src/rooms');

const IDS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

/** A started game with the roles dealt as given: { id: role }. */
function dealt(roles) {
  const game = new MafiaGame({ random: () => 0.5 });
  Object.keys(roles).forEach((id) => game.addPlayer(id));
  game.start();
  for (const [id, role] of Object.entries(roles)) game.players.set(id, { role, alive: true });
  game.hushing = Object.values(roles).includes('silencer');
  return game;
}

const SEVEN = { a: 'mafia', b: 'doctor', c: 'police', d: 'sniper', e: 'mayor', f: 'citizen', g: 'citizen' };

/** Everyone alive picks: the given picks, or a harmless guess. */
function night(game, picks) {
  game.startNight();
  for (const id of game.alive()) {
    const target = picks[id] !== undefined ? picks[id] : game.alive().find((t) => t !== id && game.roleOf(t) !== 'mafia');
    if (game.roleOf(id) === 'sniper' && picks[id] === undefined) game.pick(id, null);
    else game.pick(id, target);
  }
  game.endNight();
  game.tell();
}

test('the lineup: mafia by player count, special roles while a citizen is left', () => {
  assert.deepEqual([5, 7, 8, 11, 12, 20].map(autoMafia), [1, 1, 2, 2, 3, 3]);
  const game = new MafiaGame();
  IDS.slice(0, 5).forEach((id) => game.addPlayer(id));
  assert.deepEqual(game.lineup(), { mafia: 1, doctor: 1, police: 1, mayor: 1, citizen: 1 });
  game.addPlayer('f');
  assert.deepEqual(game.lineup(), { mafia: 1, doctor: 1, police: 1, mayor: 1, sniper: 1, citizen: 1 });
  game.addPlayer('g');
  assert.deepEqual(game.lineup(), { mafia: 1, doctor: 1, police: 1, mayor: 1, sniper: 1, jester: 1, citizen: 1 }, 'the jester from 7 players');
  game.updateSettings({ roles: { jester: false } });
  assert.deepEqual(game.lineup(), { mafia: 1, doctor: 1, police: 1, mayor: 1, sniper: 1, citizen: 2 });
  game.removePlayer('g');
  game.updateSettings({ roles: { sniper: false, mayor: false }, mafia: 3 });
  assert.deepEqual(game.lineup(), { mafia: 1, doctor: 1, police: 1, citizen: 3 }, 'mafia capped below a third');
  game.start();
  const roles = [...game.players.values()].map((p) => p.role).sort();
  assert.deepEqual(roles, ['citizen', 'citizen', 'citizen', 'doctor', 'mafia', 'police']);
});

test('the doctor saves the mafia\'s victim; the police learn the truth at once', () => {
  const game = dealt(SEVEN);
  game.startNight();
  game.pick('c', 'a');
  assert.deepEqual(game.checks, [{ night: 1, target: 'a', mafia: true }]);
  assert.throws(() => game.pick('c', 'f'), /خلاص/, 'one question a night');
  assert.throws(() => game.pick('a', 'a'), /غيرك/);
  game.pick('a', 'f');
  game.pick('b', 'f');
  game.endNight();
  game.tell();
  assert.equal(game.phase, 'morning');
  assert.deepEqual(game.announcement, { kind: 'morning', deaths: [], saved: true, shot: false });
  assert.ok(game.players.get('f').alive);
  // Not the same person two nights running.
  game.startDiscussion();
  game.startVote();
  game.endVote();
  game.tell();
  game.startNight();
  assert.throws(() => game.pick('b', 'f'), /ليلتين/);
});

test('the sniper has one bullet; a kill without the doctor lands', () => {
  const game = dealt(SEVEN);
  night(game, { a: 'g', d: 'f', b: 'b' });
  assert.deepEqual(game.announcement.deaths.sort(), ['f', 'g']);
  assert.equal(game.announcement.shot, true);
  assert.equal(game.bulletUsed, true);
  game.startDiscussion();
  game.startVote();
  game.endVote();
  game.tell();
  game.startNight();
  assert.throws(() => game.pick('d', null), /اختر لاعب/, 'no bullet left to hold');
});

test('the mayor\'s vote counts twice; a tie sends nobody out', () => {
  const game = dealt(SEVEN);
  night(game, { a: 'g', b: 'g' }); // saved
  game.startDiscussion();
  game.startVote();
  game.castVote('e', 'a'); // mayor: 2
  game.castVote('f', 'b');
  game.castVote('g', 'b'); // 2 – 2
  game.endVote();
  game.tell();
  assert.equal(game.announcement.out, null, 'a tie');
  game.startNight();
  game.endNight();
  game.tell();
  game.startDiscussion();
  game.startVote();
  game.castVote('e', 'a');
  game.castVote('f', 'b');
  game.endVote();
  game.tell();
  assert.equal(game.announcement.out, 'a');
  assert.equal(game.winner, 'town', 'the only mafia is out');
  game.next();
  assert.equal(game.phase, 'final');
  assert.deepEqual(game.nightPoints(), { b: 3, c: 3, d: 3, e: 3, f: 3, g: 3 });
});

test('«ما نطلّع أحد» on top keeps everyone in', () => {
  const game = dealt(SEVEN);
  night(game, { a: 'g', b: 'g' });
  game.startVote();
  game.castVote('b', 'none');
  game.castVote('c', 'none');
  game.castVote('f', 'a');
  game.endVote();
  game.tell();
  assert.equal(game.announcement.out, null);
});

test('the mafia win once they match the rest', () => {
  const game = dealt({ a: 'mafia', b: 'citizen', c: 'citizen', d: 'citizen', e: 'citizen' });
  night(game, { a: 'b' });
  assert.equal(game.winner, null);
  game.startVote();
  game.castVote('a', 'c');
  game.castVote('d', 'c');
  game.endVote(); // c out: a vs d, e
  game.tell();
  night(game, { a: 'd' }); // d dead: a vs e
  assert.equal(game.winner, 'mafia');
  assert.deepEqual(game.nightPoints(), { a: 3 });
});

const EIGHT = { ...SEVEN, h: 'mafia' };

test('two mafia: they point, see each other, and only an agreed and confirmed victim dies', () => {
  const game = dealt(EIGHT);
  game.startNight();
  game.pick('d', null);
  game.pick('a', 'f');
  assert.deepEqual(game.mafiaPlan(), { team: true, pointed: ['a'], agreed: 'f', confirmed: [], locked: false, victim: null });
  assert.throws(() => game.confirmPick('b'), /للمافيا/);
  assert.throws(() => game.confirmPick('h'), /اتفقوا/, 'h hasn\'t pointed at f');
  game.pick('h', 'g');
  assert.throws(() => game.confirmPick('a'), /اتفقوا/, 'f and g: no agreement');
  game.endNight();
  game.tell();
  assert.deepEqual(game.announcement.deaths, [], 'no agreement, nobody dies');

  game.phase = 'verdict';
  game.startNight();
  game.pick('a', 'f');
  game.pick('h', 'f');
  game.confirmPick('a');
  assert.equal(game.mafiaPlan().locked, false, 'h still to confirm');
  game.endNight();
  game.tell();
  assert.deepEqual(game.announcement.deaths, [], 'agreed but not confirmed by both');

  game.phase = 'verdict';
  game.startNight();
  game.pick('a', 'f');
  game.confirmPick('a');
  assert.equal(game.mafiaPlan().locked, true, 'alone so far: h hasn\'t pointed');
  game.pick('h', 'f');
  assert.deepEqual(game.mafiaPlan().confirmed, ['a'], 'pointing at the agreed one keeps a\'s confirmation');
  game.pick('h', 'g');
  assert.deepEqual(game.mafiaPlan().confirmed, [], 'pointing elsewhere undoes everyone\'s');
  game.pick('h', 'f');
  assert.equal(game.mafiaPlan().confirmed.length, 0, 'back on f, both confirm again');
  game.confirmPick('a');
  game.confirmPick('h');
  assert.equal(game.mafiaPlan().victim, 'f');
  game.endNight();
  game.tell();
  assert.deepEqual(game.announcement.deaths, ['f']);
});

test('two mafia: the doctor still saves their victim; the night waits for their «اعتمد»', () => {
  const game = dealt(EIGHT);
  game.startNight();
  const online = game.alive();
  for (const id of online) {
    if (id === 'a' || id === 'h') game.pick(id, 'g');
    else if (id === 'b') game.pick(id, 'g');
    else if (id === 'd') game.pick(id, null);
    else game.pick(id, 'a');
  }
  game.maybeEndNight(online);
  assert.equal(game.night.ending, false, 'everyone picked, the mafia haven\'t confirmed');
  assert.equal(game.hasActed('a'), false);
  game.confirmPick('a');
  game.maybeEndNight(online);
  assert.equal(game.night.ending, false);
  game.confirmPick('h');
  game.maybeEndNight(online);
  assert.equal(game.night.ending, true);
  game.endNight();
  game.tell();
  assert.deepEqual([game.announcement.deaths, game.announcement.saved], [[], true]);
  game.dispose();
});

test('a lone mafia (the other one out) picks with one tap', () => {
  const game = dealt(EIGHT);
  game.players.get('h').alive = false;
  game.startNight();
  game.pick('a', 'f');
  assert.equal(game.hasActed('a'), true);
  game.confirmPick('a'); // harmless
  game.endNight();
  game.tell();
  assert.deepEqual(game.announcement.deaths, ['f']);
});

const WITH_JESTER = { a: 'mafia', b: 'doctor', c: 'police', d: 'sniper', e: 'mayor', f: 'jester', g: 'citizen' };

test('the jester voted out wins alone and the game ends', () => {
  const game = dealt(WITH_JESTER);
  game.startNight();
  assert.equal(game.endsAt - Date.now() > 55000, true, 'a minute by default');
  game.endNight();
  game.tell();
  game.startVote();
  for (const id of ['a', 'b', 'c', 'd', 'g']) game.castVote(id, 'f');
  game.castVote('f', 'a');
  game.endVote();
  game.tell();
  assert.equal(game.winner, 'jester');
  assert.deepEqual(game.nightPoints(), { f: 3 });
  game.next();
  assert.equal(game.phase, 'final');
  game.dispose();
});

test('the jester killed at night just loses; a town win gives him nothing', () => {
  const game = dealt(WITH_JESTER);
  night(game, { a: 'f', b: 'g' });
  assert.deepEqual(game.announcement.deaths, ['f']);
  assert.equal(game.winner, null);
  game.startVote();
  for (const id of game.alive()) game.castVote(id, id === 'a' ? 'b' : 'a');
  game.endVote();
  game.tell();
  assert.equal(game.winner, 'town');
  const points = game.nightPoints();
  assert.equal(points.f, undefined);
  assert.equal(points.g, 3);
  game.dispose();
});

test('the night lasts 15, 30 or 60 seconds, set in the lobby', () => {
  const game = new MafiaGame();
  IDS.slice(0, 5).forEach((id) => game.addPlayer(id));
  game.updateSettings({ nightSeconds: 45 });
  assert.equal(game.settings.nightSeconds, 60, 'only the offered lengths');
  game.updateSettings({ nightSeconds: '15' });
  assert.equal(game.settings.nightSeconds, 15);
  game.start();
  assert.throws(() => game.updateSettings({ nightSeconds: 30 }), /أثناء اللعب/);
  game.startNight();
  const left = game.endsAt - Date.now();
  assert.ok(left > 14000 && left <= 15000, String(left));
  game.dispose();
});

test('the night ends a few seconds after everyone online has picked', async () => {
  const game = new MafiaGame({ random: () => 0 });
  let woke = 0;
  game.onTimeout = () => { woke += 1; };
  IDS.slice(0, 5).forEach((id) => game.addPlayer(id));
  game.start();
  game.startNight();
  const alive = game.alive();
  for (const id of alive.slice(0, 4)) {
    const role = game.roleOf(id);
    const target = alive.find((t) => t !== id && (role !== 'mafia' || game.roleOf(t) !== 'mafia'));
    game.pick(id, target);
  }
  game.maybeEndNight(alive);
  assert.equal(game.night.ending, false, 'one still to pick');
  game.maybeEndNight(alive.slice(0, 4)); // the fifth went offline
  assert.equal(game.night.ending, true);
  await new Promise((r) => setTimeout(r, 2100));
  assert.equal(game.phase, 'morning');
  assert.equal(woke, 1);
  game.dispose();
});

test('screens: roles go to their owner, the mafia see each other, the big screen sees none', () => {
  const manager = new RoomManager({ categories: [] });
  const room = manager.create();
  const ps = ['أحمد', 'سارة', 'فهد', 'نورة', 'خالد', 'ريم', 'سلطان', 'منى'].map((name, i) => {
    const p = room.join({ name });
    room.connect(p.id, `s${i}`);
    return p;
  });
  room.setGameType('mafia');
  room.game.start();
  const roleOf = (p) => room.game.roleOf(p.id);
  const host = room.hostView();
  for (const row of host.players) assert.equal(row.role, roleOf({ id: row.id }) === 'mayor' ? 'mayor' : null);
  const mafia = ps.filter((p) => roleOf(p) === 'mafia');
  assert.equal(mafia.length, 2);
  const mine = room.playerView(mafia[0].id);
  assert.equal(mine.me.role, 'mafia');
  assert.deepEqual(mine.me.team.map((t) => t.id), [mafia[1].id]);
  const citizen = ps.find((p) => roleOf(p) !== 'mafia' && roleOf(p) !== 'mayor');
  const theirs = room.playerView(citizen.id);
  assert.equal(theirs.me.team, null);
  assert.ok(theirs.players.every((row) => row.role === null || row.role === 'mayor' || row.id === citizen.id));
  // Night: the room waits for everyone, the mafia's «اعتمد» too, then the host screen still shows no roles.
  room.game.startNight();
  for (const p of ps) {
    const target = ps.find((t) => t !== p && (roleOf(p) !== 'mafia' || roleOf(t) !== 'mafia'));
    room.mafiaPick(p.id, target.id);
  }
  assert.equal(room.game.night.ending, false, 'the mafia agree but haven\'t confirmed');
  // Each mafia sees the other's pointing; nobody else does.
  const plan = room.playerView(mafia[0].id).me;
  const target = room.game.night.picks.get(mafia[1].id);
  assert.deepEqual(plan.team[0].pick, { id: target, name: room.nameOf(target) });
  assert.deepEqual(plan.plan, { team: true, agreed: { id: target, name: room.nameOf(target) }, confirmed: false, locked: false });
  assert.equal(room.playerView(citizen.id).me.plan, null);
  assert.ok(!JSON.stringify(room.hostView()).includes('"plan"'));
  room.mafiaConfirm(mafia[0].id);
  assert.equal(room.playerView(mafia[1].id).me.team[0].confirmed, true);
  for (const p of mafia) room.mafiaConfirm(p.id);
  assert.equal(room.game.night.ending, true);
  room.game.endNight();
  room.game.tell();
  const dead = room.game.announcement.deaths;
  for (const id of dead) {
    const ghost = room.playerView(id);
    assert.ok(ghost.players.every((row) => row.role), 'the dead see everyone');
  }
  room.dispose();
});

test('«بطل السهرة» reaches the screens when a mafia game ends', () => {
  const room = new RoomManager({ categories: [] }).create();
  const ps = ['a', 'b', 'c', 'd', 'e'].map((name, i) => {
    const p = room.join({ name });
    room.connect(p.id, `s${i}`);
    return p;
  });
  room.setGameType('mafia');
  room.game.start();
  const game = room.game;
  const mafia = ps.find((p) => game.roleOf(p.id) === 'mafia');
  game.startNight();
  game.endNight();
  game.tell();
  game.startVote();
  for (const p of ps) if (p !== mafia) game.castVote(p.id, mafia.id);
  game.endVote();
  game.tell();
  game.next();
  room.settleNight();
  assert.equal(room.hostView().night.standings.length, 4);
  assert.equal(room.playerView(mafia.id).night.standings.length, 4);
});

/* ---------- The story of the night and of the vote ---------- */

const { nightStory, voteStory, LINES } = require('../src/games/mafia-story');

/** Everyone alive picks (as in night()), and the story starts; it isn't told yet. */
function untoldNight(game, picks) {
  game.startNight();
  for (const id of game.alive()) {
    const target = picks[id] !== undefined ? picks[id] : game.alive().find((t) => t !== id && game.roleOf(t) !== 'mafia');
    if (game.roleOf(id) === 'sniper' && picks[id] === undefined) game.pick(id, null);
    else game.pick(id, target);
  }
  game.endNight();
}

/** A room with seven named players dealt SEVEN's roles, in order. */
function storyRoom() {
  const room = new RoomManager({ categories: [] }).create();
  const names = ['أحمد', 'سارة', 'فهد', 'نورة', 'خالد', 'ريم', 'سلطان'];
  const ids = names.map((name, i) => {
    const p = room.join({ name });
    room.connect(p.id, `s${i}`);
    return p.id;
  });
  room.setGameType('mafia');
  room.game.start();
  Object.values(SEVEN).forEach((role, i) => room.game.players.set(ids[i], { role, alive: true }));
  const [mafia, doctor, police, sniper, mayor, f, g] = ids;
  return { room, game: room.game, ids: { mafia, doctor, police, sniper, mayor, f, g }, name: (id) => room.nameOf(id) };
}

const has = (list, text) => list.includes(text);

test('the night is told as a story first: nobody dies, and no screen knows, until it is told', () => {
  const { room, game, ids, name } = storyRoom();
  untoldNight(game, { [ids.mafia]: ids.f, [ids.doctor]: ids.g });
  assert.equal(game.phase, 'morning');
  assert.equal(game.story.told, false);
  assert.ok(game.players.get(ids.f).alive, 'not dead yet');
  const host = room.hostView();
  assert.equal(host.announcement, null);
  assert.equal(host.players.find((p) => p.id === ids.f).alive, true);
  assert.equal(room.playerView(ids.f).me.alive, true, 'their own phone doesn\'t know');
  const { beats } = host.story;
  assert.deepEqual(beats.map((b) => b.kind), ['scene', 'line', 'suspense', 'reveal', 'scene']);
  assert.ok(beats.every((b, i) => i === 0 || b.at > beats[i - 1].at), 'one after the other');
  assert.equal(beats[2].name, name(ids.f));
  assert.equal(beats[2].sound, 'heartbeat');
  assert.ok(has(LINES.died, beats[3].text));
  assert.deepEqual([beats[3].tone, beats[3].role], ['bad', 'citizen']);
  assert.ok(!beats.some((b) => b.name === name(ids.g)), 'a save nobody needed isn\'t told');
  // Nothing moves on until it's told.
  assert.throws(() => game.startDiscussion(), /القصة/);
  assert.throws(() => game.startVote(), /القصة/);
  game.tell(game.step - 1); // a stale tap does nothing
  assert.equal(game.story.told, false);
  game.tell(game.step);
  assert.equal(game.players.get(ids.f).alive, false);
  assert.deepEqual(room.hostView().announcement.deaths.map((p) => p.id), [ids.f]);
  assert.equal(room.playerView(ids.f).me.alive, false);
  assert.throws(() => game.tell(), /مو وقتها/);
  game.startDiscussion();
  room.dispose();
});

test('the doctor saves the mafia\'s victim: the story names them, and nobody dies', () => {
  const { room, game, ids, name } = storyRoom();
  untoldNight(game, { [ids.mafia]: ids.f, [ids.doctor]: ids.f });
  const { beats } = room.hostView().story;
  const save = beats.find((b) => b.kind === 'reveal');
  assert.deepEqual([save.tone, save.name, save.sound, save.role], ['good', name(ids.f), 'correct', null]);
  assert.ok(has(LINES.saved, save.text));
  assert.ok(has(LINES.dawnSafe, beats.at(-1).text));
  assert.equal(beats.at(-1).sound, 'morning');
  game.tell();
  assert.deepEqual(game.announcement, { kind: 'morning', deaths: [], saved: true, shot: false });
  room.dispose();
});

test('the sniper: a shot of its own is told after the mafia, one on the mafia\'s victim only once', () => {
  let { room, game, ids, name } = storyRoom();
  untoldNight(game, { [ids.mafia]: ids.f, [ids.sniper]: ids.g, [ids.doctor]: ids.doctor });
  let { beats } = room.hostView().story;
  assert.ok(beats.some((b) => b.sound === 'shot' && has(LINES.shotRing, b.text)));
  assert.deepEqual(beats.filter((b) => b.kind === 'reveal').map((b) => [b.name, b.tone]), [[name(ids.f), 'bad'], [name(ids.g), 'bad']]);
  assert.ok(beats.at(-1).text.includes('اثنين'));
  room.dispose();

  ({ room, game, ids, name } = storyRoom());
  untoldNight(game, { [ids.mafia]: ids.f, [ids.sniper]: ids.f, [ids.doctor]: ids.doctor });
  beats = room.hostView().story.beats;
  assert.equal(beats.filter((b) => b.kind === 'reveal').length, 1, 'one outcome for one person');
  assert.ok(beats.some((b) => has(LINES.sameShot, b.text)));
  game.tell();
  assert.deepEqual(game.announcement.deaths, [ids.f]);
  room.dispose();
});

test('the mafia\'s night: split, hesitating or idle is told without a victim', () => {
  const told = (plan) => nightStory({ dayNumber: 2, plan, victim: null, shot: null, deaths: [], random: () => 0 }).beats;
  assert.ok(has(LINES.mafiaSplit, told({ pointed: true, agreed: false })[1].text));
  assert.ok(has(LINES.mafiaHesitated, told({ pointed: true, agreed: true })[1].text));
  assert.ok(has(LINES.mafiaIdle, told({ pointed: false, agreed: false })[1].text));
  assert.ok(told({ pointed: false, agreed: false })[0].text.includes('الثانية'), 'the night by its name');
  const { length, beats } = nightStory({ dayNumber: 1, plan: { pointed: true, agreed: true }, victim: 'x', shot: null, deaths: ['x'] });
  assert.ok(length > beats.at(-1).at && length >= 10000 && length <= 20000, `a story of ${length} ms`);
});

test('roles in the story show only when roles show on death (or for the mayor)', () => {
  const { room, game, ids } = storyRoom();
  game.settings.revealOnDeath = false;
  untoldNight(game, { [ids.mafia]: ids.f });
  assert.equal(room.hostView().story.beats.find((b) => b.kind === 'reveal').role, null);
  game.tell();
  game.startVote();
  game.endVote();
  assert.ok(!room.hostView().story.beats.some((b) => b.kind === 'role'), 'no «and they were…» either');
  room.dispose();
});

test('the vote is counted out loud, fewest first, then who goes and what they were', () => {
  const game = dealt(SEVEN);
  night(game, { a: 'f', b: 'f' }); // saved, nobody out
  game.startVote();
  for (const id of ['b', 'c', 'd', 'g']) game.castVote(id, 'a');
  game.castVote('e', 'f'); // the mayor: two
  game.castVote('f', 'none');
  game.castVote('a', 'f');
  game.endVote();
  assert.equal(game.phase, 'verdict');
  assert.ok(game.players.get('a').alive, 'still in until it\'s told');
  assert.equal(game.winner, null);
  const { beats } = game.story;
  assert.deepEqual(beats.filter((b) => b.kind === 'tally').map((b) => [b.who ?? 'none', b.votes]), [['none', 1], ['f', 3], ['a', 4]]);
  assert.deepEqual(beats.slice(-4).map((b) => b.kind), ['suspense', 'reveal', 'suspense', 'role']);
  assert.deepEqual([beats.at(-1).who, beats.at(-1).tone], ['a', 'good']);
  game.tell();
  assert.equal(game.players.get('a').alive, false);
  assert.equal(game.winner, 'town');
  assert.equal(game.announcement.out, 'a');
});

test('the vote\'s story: a tie, «ما نطلّع أحد» on top, and nobody voting', () => {
  const told = (tally) => voteStory({ tally, out: null, role: null, revealOnDeath: true, random: () => 0 }).beats.at(-1).text;
  assert.ok(has(LINES.tie, told([{ target: 'a', votes: 2 }, { target: 'b', votes: 2 }])));
  assert.ok(has(LINES.noneWins, told([{ target: 'none', votes: 3 }, { target: 'b', votes: 1 }])));
  assert.ok(has(LINES.noVotes, told([])));
  const jester = voteStory({ tally: [{ target: 'j', votes: 3 }], out: 'j', role: 'jester', revealOnDeath: true, random: () => 0 }).beats.at(-1);
  assert.ok(has(LINES.roleJester, jester.text));
});

test('the story tells itself when its time is up', () => {
  const game = dealt(SEVEN);
  let scheduled = null;
  game.schedule = (ms, action) => { scheduled = { ms, action }; };
  untoldNight(game, { a: 'f' });
  const { startedAt, endsAt } = game.story;
  assert.equal(scheduled.ms, endsAt - startedAt + 400);
  scheduled.action();
  assert.equal(game.story.told, true);
  assert.equal(game.players.get('f').alive, false);
});

test('someone leaving mid-story decides nothing early, and the story is still told', () => {
  const game = dealt(SEVEN);
  untoldNight(game, { a: 'f' });
  game.removePlayer('a'); // the only mafia leaves: the town would win
  assert.equal(game.winner, null, 'not before the story is told');
  game.removePlayer('f'); // the victim leaves too
  game.tell();
  assert.deepEqual(game.announcement.deaths, []);
  assert.equal(game.winner, 'town');
});

test('leaving during the night releases picks and ends the game if the last mafia leaves', () => {
  const game = dealt(SEVEN);
  game.startNight();
  game.pick('a', 'f');
  game.pick('c', 'f');
  game.maybeEndNight(['a', 'c']);
  assert.equal(game.night.ending, true);
  game.removePlayer('f');
  game.maybeEndNight(['a', 'c']);
  assert.equal(game.night.ending, false);
  assert.equal(game.hasActed('a'), false);
  assert.equal(game.hasActed('c'), true);
  game.pick('a', 'g');
  game.removePlayer('a');
  assert.equal(game.phase, 'final');
  assert.equal(game.winner, 'town');
  assert.equal(game.timer, null);
});

/* ---------- «مافيا التسكيت» ---------- */

const SPLIT = { a: 'mafia', b: 'silencer', c: 'doctor', d: 'police', e: 'citizen', f: 'citizen', g: 'citizen', h: 'citizen' };

test('the silencer: off by default; on, one of two or more mafia silences', () => {
  const game = new MafiaGame();
  ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].forEach((id) => game.addPlayer(id));
  assert.equal(game.settings.silencer, false);
  assert.equal(game.lineup().mafia, 2, 'off: both kill');
  assert.equal(game.lineup().silencer, undefined);
  game.updateSettings({ silencer: true });
  assert.equal(game.lineup().mafia, 1);
  assert.equal(game.lineup().silencer, 1);
  game.updateSettings({ mafia: 1 });
  assert.equal(game.lineup().mafia, 1, 'a lone mafia always kills');
  assert.equal(game.lineup().silencer, undefined);
  game.updateSettings({ mafia: 0 });
  game.start();
  const roles = [...game.players.values()].map((p) => p.role);
  assert.equal(roles.filter((r) => r === 'silencer').length, 1);
  assert.equal(roles.filter((r) => r === 'mafia').length, 1);
});

test('the silencer hushes someone: told in the story, no vote that day, not the same one twice', () => {
  const game = dealt(SPLIT);
  game.startNight();
  assert.throws(() => game.pick('b', 'a'), /المافيا معك/, 'not a teammate');
  assert.throws(() => game.pick('a', 'b'), /المافيا معك/);
  game.pick('a', 'e'); // the only killer: counts at once
  game.pick('b', 'f');
  assert.ok(game.hasActed('a') && game.hasActed('b'));
  assert.equal(game.mafiaPlan().victim, 'e', 'the silencer\'s pick is no vote for the victim');
  assert.throws(() => game.confirmPick('b'), /تسكّت/);
  game.pick('d', 'b');
  assert.equal(game.checks.at(-1).mafia, true, 'the police see the silencer as mafia');
  game.endNight();
  assert.equal(game.silenced, null, 'nothing shows before the story is told');
  assert.ok(game.story.beats.some((beat) => beat.icon === 'mic-off' && beat.who === 'f'));
  game.tell();
  assert.deepEqual(game.announcement, { kind: 'morning', deaths: ['e'], saved: false, shot: false, silenced: 'f' });
  game.startVote();
  assert.throws(() => game.castVote('f', 'a'), /مسكّت/);
  for (const id of game.alive()) if (id !== 'f') game.castVote(id, 'none');
  assert.ok(game.allVoted(game.alive()), 'the vote doesn\'t wait for the silenced');
  game.endVote();
  game.tell();
  game.startNight();
  assert.equal(game.silenced, null, 'a new night, a new voice');
  assert.throws(() => game.pick('b', 'f'), /ليلتين/);
  game.pick('b', 'g');
});

test('the silencer: a silenced victim is just dead; with the killers out, the silencer kills and silences', () => {
  const game = dealt(SPLIT);
  game.startNight();
  game.pick('a', 'e');
  game.pick('b', 'e');
  game.endNight();
  game.tell();
  assert.equal(game.announcement.silenced, undefined);
  assert.equal(game.silenced, null);
  game.players.get('a').alive = false;
  game.startDiscussion();
  game.startVote();
  game.endVote();
  game.tell();
  game.startNight();
  assert.equal(game.silencer(), 'b');
  assert.deepEqual(game.killers(), ['b']);
  game.pick('b', 'g');
  assert.equal(game.mafiaPlan().victim, 'g');
  assert.equal(game.night.hush, null, 'the pick is the kill now');
  assert.equal(game.hasActed('b'), false, 'and the silencing is still to come');
  assert.throws(() => game.hush('b', 'b'), /غيرك/);
  game.hush('b', 'h');
  assert.equal(game.hasActed('b'), true);
  game.endNight();
  game.tell();
  assert.deepEqual(game.announcement.deaths, ['g']);
  assert.equal(game.announcement.silenced, 'h');
});

test('the silencer caught: the mafia left kills and silences; with a team, one of them takes it on', () => {
  const game = dealt(SPLIT);
  game.players.get('b').alive = false;
  game.startNight();
  assert.equal(game.silencer(), 'a');
  assert.throws(() => game.hush('c', 'e'), /التسكيت/, 'nobody else silences');
  game.pick('a', 'e');
  game.hush('a', 'f');
  game.endNight();
  game.tell();
  assert.deepEqual(game.announcement, { kind: 'morning', deaths: ['e'], saved: false, shot: false, silenced: 'f' });

  // Three mafia, the silencer out: one of the two killers silences too, and both still agree on the victim.
  const three = dealt({ a: 'mafia', b: 'silencer', i: 'mafia', c: 'doctor', d: 'police', e: 'citizen', f: 'citizen', g: 'citizen', h: 'citizen', j: 'citizen' });
  three.players.get('b').alive = false;
  three.startNight();
  assert.equal(three.silencer(), 'a');
  assert.deepEqual(three.killers(), ['a', 'i']);
  three.pick('a', 'e');
  three.pick('i', 'e');
  three.confirmPick('a');
  three.confirmPick('i');
  assert.equal(three.hasActed('i'), true);
  assert.equal(three.hasActed('a'), false, 'a still has to silence someone');
  three.hush('a', 'g');
  assert.equal(three.hasActed('a'), true);
  three.endNight();
  three.tell();
  assert.deepEqual(three.announcement.deaths, ['e']);
  assert.equal(three.announcement.silenced, 'g');
});

test('without the silencer setting, nobody silences even with two mafia', () => {
  const game = dealt({ a: 'mafia', b: 'mafia', c: 'doctor', d: 'police', e: 'citizen', f: 'citizen', g: 'citizen', h: 'citizen' });
  game.startNight();
  assert.equal(game.silencer(), null);
  assert.throws(() => game.hush('a', 'e'), /التسكيت/);
});

test('the silencer wins and loses with the mafia, and counts toward their number', () => {
  const { wonWith } = require('../src/games/mafia');
  assert.equal(wonWith('silencer', 'mafia'), true);
  assert.equal(wonWith('silencer', 'town'), false);
  const game = dealt({ a: 'mafia', b: 'silencer', c: 'citizen', d: 'citizen', e: 'citizen' });
  game.players.get('e').alive = false;
  game.startNight();
  game.pick('a', 'd');
  game.pick('b', 'c');
  game.endNight();
  game.tell();
  assert.equal(game.winner, 'mafia', 'two mafia match the two left');
});

test('screens: the silencer and the killers see each other; everyone sees who is silenced once told', () => {
  const manager = new RoomManager({ categories: [] });
  const room = manager.create();
  const ps = ['أحمد', 'سارة', 'فهد', 'نورة', 'خالد', 'ريم', 'سلطان', 'منى'].map((name, i) => {
    const p = room.join({ name });
    room.connect(p.id, `s${i}`);
    return p;
  });
  room.setGameType('mafia');
  room.game.updateSettings({ silencer: true });
  room.game.start();
  const roleOf = (p) => room.game.roleOf(p.id);
  const killer = ps.find((p) => roleOf(p) === 'mafia');
  const hush = ps.find((p) => roleOf(p) === 'silencer');
  const town = ps.filter((p) => !['mafia', 'silencer'].includes(roleOf(p)));
  assert.deepEqual(room.playerView(killer.id).me.team.map((t) => [t.id, t.role]), [[hush.id, 'silencer']]);
  assert.deepEqual(room.playerView(hush.id).me.team.map((t) => t.id), [killer.id]);
  room.game.startNight();
  assert.equal(room.playerView(hush.id).me.silencing, true);
  assert.equal(room.playerView(hush.id).me.plan, null);
  assert.equal(room.playerView(killer.id).me.team[0].silencing, true);
  assert.equal(room.playerView(killer.id).me.plan.team, false, 'the lone killer picks with one tap');
  room.mafiaPick(killer.id, town[0].id);
  room.mafiaPick(hush.id, town[1].id);
  room.game.endNight();
  assert.ok(room.hostView().players.every((row) => !row.silenced));
  room.game.tell();
  const host = room.hostView();
  assert.deepEqual(host.announcement.silenced, { id: town[1].id, name: room.nameOf(town[1].id) });
  assert.deepEqual(host.players.filter((row) => row.silenced).map((row) => row.id), [town[1].id]);
  assert.equal(room.playerView(town[1].id).me.silenced, true);
  assert.equal(room.playerView(town[2].id).me.silenced, false);
  room.dispose();
});
