'use strict';

// «📚 بنوكي» in a room: the host's banks join each game's categories.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { RoomManager } = require('../src/rooms');
const { FileAccounts } = require('../src/accounts');
const banks = require('../src/banks');

const content = {
  categories: require('../data/questions.json').categories,
  timeCategories: require('../data/time-challenge.json').categories,
  seenCategories: require('../data/seen-jeem.json').categories,
  letters: require('../data/letters.json').letters,
  outsiderCategories: require('../data/outsider.json').categories,
};
const PUBLIC = { herd: content.categories, time: content.timeCategories, seen: content.seenCategories, letters: content.letters, outsider: content.outsiderCategories };

async function setup() {
  const store = new FileAccounts(fs.mkdtempSync(path.join(os.tmpdir(), 'room-banks-')));
  const { id: accountId } = await store.createAccount('hind', 'h');
  const add = async (game, name, items) => (await banks.addItems(store, accountId, { game, name, items }, PUBLIC[game])).bank;
  const made = {
    seen: await add('seen', 'سوالف الشلة', [200, 200, 400, 400, 600, 600].map((value, i) => ({ value, q: `سؤال الشلة رقم ${i}`, a: `جواب ${i}` }))),
    letters: await add('letters', 'حروفنا', [{ q: 'وش اسم جمل الشلة؟ (بنك)', a: 'جمل الشلة' }]),
    herd: await add('herd', 'قطيعنا', ['اذكر أكلة الشلة 1', 'اذكر أكلة الشلة 2', 'اذكر أكلة الشلة 3'].map((q) => ({ mode: 'same', q }))),
    outsider: await add('outsider', 'استراحاتنا', ['مخيم الشلة', 'شاليه الشلة', 'استراحة الشلة', 'مزرعة الشلة'].map((word) => ({ word }))),
    time: await add('time', 'بطاقاتنا', Array.from({ length: 15 }, (_, i) => ({ type: 'text', face: `تلميح ${i}`, answer: `جواب ${i}` }))),
  };
  const room = new RoomManager(content).create();
  room.ownerId = accountId;
  room.ownerName = 'hind';
  room.bankList = (await store.listBanks(accountId)).map(banks.summary);
  const switchOn = async (game) => room.useBanks(await banks.playableContent(store, accountId, game, [made[game].id]));
  return { room, made, switchOn };
}

test('a switched-on bank shows up in every question game', async () => {
  const { room, made, switchOn } = await setup();

  room.setGameType('seen');
  assert.deepEqual(room.hostView().myBanks.list.map((b) => [b.name, b.on]), [['سوالف الشلة', false]]);
  await switchOn('seen');
  assert.ok(room.game.categories.some((c) => c.id === `bank-${made.seen.id}`), 'a board category');
  assert.equal(room.hostView().myBanks.list[0].on, true);

  room.setGameType('letters');
  await switchOn('letters');
  const jeem = room.game.letters.find((l) => l.letter === 'ج');
  assert.deepEqual(jeem.questions[0], { q: 'وش اسم جمل الشلة؟ (بنك)', a: 'جمل الشلة', custom: true }, 'drawn before the site\'s own');

  room.setGameType('herd');
  await switchOn('herd');
  const sub = `bank-${made.herd.id}-all`;
  assert.ok(room.game.settings.subcategories.includes(sub), 'picked straight away');
  assert.equal(room.game.subcategories.find((s) => s.id === sub).same.length, 3);

  room.setGameType('outsider');
  await switchOn('outsider');
  assert.ok(room.game.settings.categories.includes(`bank-${made.outsider.id}`));

  room.setGameType('time');
  await switchOn('time');
  const wheel = room.game.enabledCategories().find((c) => c.id === `bank-${made.time.id}`);
  assert.deepEqual(wheel.cards[0], { type: 'text', text: 'تلميح 0', answer: 'جواب 0' });

  // Back to سين جيم: the bank is still on there.
  room.setGameType('seen');
  assert.ok(room.game.categories.some((c) => c.id === `bank-${made.seen.id}`));
  room.useBanks([]);
  assert.ok(!room.game.categories.some((c) => c.id.startsWith('bank-')), 'switched off');
  assert.ok(!room.game.settings.categories.some((id) => id.startsWith('bank-')));
});

test('banks only change between games, and a room without a login shows the link', async () => {
  const { room, switchOn } = await setup();
  room.setGameType('outsider');
  room.game.phase = 'clues';
  await assert.rejects(switchOn('outsider'), /خلّص/);
  room.game.phase = 'lobby';
  await switchOn('outsider');

  const guest = new RoomManager(content).create();
  guest.setGameType('seen');
  assert.deepEqual(guest.hostView().myBanks, { loggedIn: false, owner: null, list: [] });
  guest.setGameType('mafia');
  assert.equal(guest.hostView().myBanks, null, 'no banks in مافيا');
});

test('the party games play the host\'s banks: «المزاد» challenges, a «فزعة» scene and «صفّ الدلال» sets', async () => {
  const store = new FileAccounts(fs.mkdtempSync(path.join(os.tmpdir(), 'room-banks-')));
  const { id: accountId } = await store.createAccount('saud', 's');
  const add = async (game, name, items) => (await banks.addItems(store, accountId, { game, name, items })).bank;
  const made = {
    auction: await add('auction', 'أنمي', ['شخصيات ون بيس', 'أنميات رياضية', 'أفلام غيبلي'].map((prompt) => ({ prompt }))),
    fazaa: await add('fazaa', 'كشتة', Array.from({ length: 9 }, (_, i) => ({ button: `غرض ${i}`, call: `هات غرض ${i}` }))),
    dallal: await add('dallal', 'شلتنا', [{ things: ['فهد', 'نورة', 'سلمان', 'ريم'] }]),
  };
  const room = new RoomManager(content).create();
  room.ownerId = accountId;
  room.bankList = (await store.listBanks(accountId)).map(banks.summary);
  const players = ['سعود', 'هند', 'ريما', 'تركي'].map((name) => room.join({ name }).id);
  const switchOn = async (game) => room.useBanks(await banks.playableContent(store, accountId, game, [made[game].id]));

  // «المزاد»: with the site's topics off, the bank plays alone; with one topic on, they take turns.
  room.setGameType('auction');
  assert.deepEqual(room.hostView().myBanks.list.map((b) => [b.name, b.on]), [['أنمي', false]]);
  await switchOn('auction');
  room.game.onConnectionsChanged(new Set(players));
  room.game.updateSettings({ rounds: 7, topics: [] });
  room.game.start();
  const drawn = [room.game.round.category];
  for (let i = 0; i < 3; i++) {
    room.game.resolve(null);
    room.game.next();
    drawn.push(room.game.round.category);
  }
  assert.deepEqual([...drawn.slice(0, 3)].sort(), ['أفلام غيبلي', 'أنميات رياضية', 'شخصيات ون بيس'].sort());
  assert.ok(['أفلام غيبلي', 'أنميات رياضية', 'شخصيات ون بيس'].includes(drawn[3]), 'then round again');
  await assert.rejects(switchOn('auction'), /خلّص/);
  room.game.finish();
  room.game.restart();
  room.game.updateSettings({ topics: ['animals'] });
  room.game.start();
  const mixed = [room.game.round.category];
  for (let i = 0; i < 3; i++) {
    room.game.resolve(null);
    room.game.next();
    mixed.push(room.game.round.category);
  }
  const fromBank = mixed.map((c) => ['أفلام غيبلي', 'أنميات رياضية', 'شخصيات ون بيس'].includes(c));
  assert.deepEqual(fromBank.slice(1), fromBank.slice(0, 3).map((b) => !b), 'the bank and the topic take turns');
  room.game.finish();

  // «فزعة»: three phones get exactly the scene's nine buttons; a fourth borrows from the built-in scene.
  room.setGameType('fazaa');
  await switchOn('fazaa');
  room.game.onConnectionsChanged(new Set(players.slice(0, 3)));
  room.game.start();
  const labels = () => [...room.game.round.stations.values()].flatMap((s) => s.buttons.map((b) => b.label));
  assert.deepEqual(labels().sort(), Array.from({ length: 9 }, (_, i) => `غرض ${i}`));
  assert.match(room.game.round.stations.get(players[0]).order.control.call, /^هات غرض \d$/);
  room.game.finish();
  room.game.restart();
  room.game.onConnectionsChanged(new Set(players));
  room.game.start();
  assert.equal(labels().filter((l) => l.startsWith('غرض')).length, 9, 'the whole scene is dealt');
  assert.equal(new Set(labels()).size, 12, 'and three built-in buttons, with no tables');
  room.game.finish();

  // «صفّ الدلال»: the set's names wear the pots' colours, on the board and in the clues.
  room.setGameType('dallal');
  await switchOn('dallal');
  room.game.onConnectionsChanged(new Set(players));
  room.game.start();
  const host = room.hostView();
  assert.deepEqual(host.round.order.map((p) => p.name).sort(), ['ريم', 'سلمان', 'فهد', 'نورة']);
  assert.equal(new Set(host.round.order.map((p) => p.color)).size, 4);
  const clues = players.flatMap((id) => room.playerView(id).me.clues);
  assert.ok(clues.length >= 4 && clues.every((c) => /فهد|نورة|سلمان|ريم/.test(c) && !/الحمراء|دلّة/.test(c)), clues.join(' '));
  room.game.finish();
  room.game.restart();
  room.useBanks([]);
  room.game.start();
  assert.ok(room.hostView().round.order.some((p) => p.name === 'الحمراء'), 'switched off: the pots are back');
});
