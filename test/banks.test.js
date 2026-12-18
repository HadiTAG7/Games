'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const sharp = require('sharp');
const { FileAccounts, hashPassword, checkPassword, usernameKey } = require('../src/accounts');
const { GAMES, addItems, removeItems, renameBank, deleteBank, playableContent, isEmojiOnly } = require('../src/banks');
const { isPrivate, savePicture } = require('../src/images');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'banks-'));
const seenBank = require('../data/seen-jeem.json').categories;
const lettersBank = require('../data/letters.json').letters;

test('passwords are salted and checked in constant time; names ignore case', async () => {
  const a = await hashPassword('كلمة سر طويلة');
  const b = await hashPassword('كلمة سر طويلة');
  assert.notEqual(a, b, 'a fresh salt each time');
  assert.equal(await checkPassword('كلمة سر طويلة', a), true);
  assert.equal(await checkPassword('غلط', a), false);
  assert.equal(usernameKey('Fahad'), usernameKey(' fahad '));
});

test('accounts, sessions, tokens and banks in the file store', async () => {
  const store = new FileAccounts(tmp());
  const fahad = await store.createAccount('Fahad', 'h');
  assert.equal(await store.createAccount('fahad', 'h2'), null, 'the name is taken');
  assert.equal((await store.findAccount('FAHAD')).id, fahad.id);
  await store.addSession('s1', fahad.id, new Date(Date.now() + 1000));
  assert.deepEqual(await store.getSession('s1'), { accountId: fahad.id });
  await store.addToken({ hash: 't1', kind: 'refresh', accountId: fahad.id, clientId: 'c1', expiresAt: new Date(Date.now() + 1000) });
  await store.saveClient({ client_id: 'c1', client_name: 'Claude' });
  assert.deepEqual((await store.listConnections(fahad.id)).map((c) => c.name), ['Claude']);
  await store.deleteTokens({ accountId: fahad.id, clientId: 'c1' });
  assert.equal(await store.getToken('t1'), null);
  const again = new FileAccounts(store.dir);
  assert.equal((await again.getAccount(fahad.id)).username, 'Fahad', 'kept on disk');
});

test('each game checks its items; duplicates and bad letters are refused', () => {
  assert.throws(() => GAMES.seen.check({ value: 300, q: 'س', a: 'ج' }), /200/);
  assert.equal(GAMES.letters.check({ q: 'سفينة الصحراء؟', a: 'الجمل' }).item.letter, 'ج');
  assert.throws(() => GAMES.letters.check({ q: 'س', a: '42' }), /حرف عربي/);
  assert.throws(() => GAMES.herd.check({ mode: 'x', q: 'س' }), /same/);
  assert.throws(() => GAMES.time.check({ type: 'emoji', face: 'أسد', answer: 'x' }), /إيموجي/);
  assert.equal(GAMES.time.check({ type: 'emoji', face: '🦁👑', answer: 'الأسد الملك' }).item.face, '🦁👑');
  assert.deepEqual(GAMES.time.check({ type: 'image', image_url: 'https://x/y.jpg', answer: 'برج' }).picture, { url: 'https://x/y.jpg', base64: null });
  assert.ok(isEmojiOnly('👨‍👩‍👧‍👦🏠') && !isEmojiOnly('🦁 أسد'));
});

test('text copied from an AI chat: list marks, bold and headings go', () => {
  const reply = [
    '# القطيع القطيفي',
    '',
    'جاوب بالإجابة اللي تتوقع أغلب الشلة تختارها!',
    '',
    ...Array.from({ length: 30 }, (_, i) => `${i + 1}. ${i === 1 ? '**سمّ أكلة**' : 'سؤال'} رقم ${i + 1} عن القطيف؟`),
  ].join('\n');
  const items = GAMES.herd.parseText(reply);
  assert.equal(items.length, 30);
  assert.deepEqual(items[0], { mode: 'same', q: 'سؤال رقم 1 عن القطيف؟' });
  assert.equal(items[1].q, 'سمّ أكلة رقم 2 عن القطيف؟');
  assert.deepEqual(GAMES.letters.parseText('١- وش صغير الأسد؟ | شبل\n٢- سفينة الصحراء؟ | جمل\n• عاصمة اليابان؟ | طوكيو').map((i) => i.a), ['شبل', 'جمل', 'طوكيو']);
  assert.deepEqual(GAMES.seen.parseText('1) 200 | سؤال | جواب\n2) 400 | سؤال ثاني | جواب\n3) 600 | سؤال ثالث | جواب').map((i) => i.value), ['200', '400', '600']);
  assert.deepEqual(GAMES.outsider.parseText('1. مخيم، استراحة\n2. شاليه\n3. مزرعة').map((i) => i.word), ['مخيم', 'استراحة', 'شاليه', 'مزرعة']);
  assert.deepEqual(GAMES.herd.parseText('3.5 مليون وش تسوي فيها؟\nاذكر لون').map((i) => i.q), ['3.5 مليون وش تسوي فيها؟', 'اذكر لون'], 'a number that isn\'t a list mark stays');
});

test('apps registered when secrets still expired keep working', async () => {
  const { createOAuth } = require('../src/oauth');
  const store = new FileAccounts(tmp());
  await store.saveClient({ client_id: 'old', client_secret: 's', client_secret_expires_at: 1, client_name: 'ChatGPT' });
  const { provider } = createOAuth({ accountsReady: Promise.resolve(store), baseUrl: 'http://localhost:1' });
  assert.equal((await provider.clientsStore.getClient('old')).client_secret_expires_at, 0);
  assert.equal(await provider.clientsStore.getClient('nope'), undefined);
});

test('pasted text: one line per item in each game\'s format', () => {
  assert.deepEqual(GAMES.seen.parseText('200 | سؤال | جواب'), [{ value: '200', q: 'سؤال', a: 'جواب', image_url: undefined }]);
  assert.deepEqual(GAMES.herd.parseText('عكس | يوم من أيام الأسبوع\nاذكر لون'), [{ mode: 'different', q: 'يوم من أيام الأسبوع' }, { mode: 'same', q: 'اذكر لون' }]);
  assert.deepEqual(GAMES.outsider.parseText('مخيم، استراحة\nشاليه').map((i) => i.word), ['مخيم', 'استراحة', 'شاليه']);
  assert.deepEqual(GAMES.time.parseText('🦁👑 | الأسد الملك\nعاصمة اليابان | طوكيو').map((i) => i.type), ['emoji', 'text']);
  assert.deepEqual(GAMES.auction.parseText('1. أندية سعودية\n2. دول آسيوية\n3. أكلات شعبية'), [{ prompt: 'أندية سعودية' }, { prompt: 'دول آسيوية' }, { prompt: 'أكلات شعبية' }]);
  assert.deepEqual(GAMES.fazaa.parseText('الحطب | ولّع الحطب'), [{ button: 'الحطب', call: 'ولّع الحطب' }]);
  assert.deepEqual(GAMES.dallal.parseText('فهد | نورة | سلمان | ريم\nكبسة، جريش، مندي، مطازيز').map((i) => i.things.length), [4, 4]);
  assert.throws(() => GAMES.dallal.check({ things: ['فهد', 'نورة', 'سلمان'] }), /أربع/);
  assert.throws(() => GAMES.fazaa.check({ button: 'الحطب' }), /النداء/);
});

test('adding to a bank: new or existing, bad items reported, ready to play once enough', async () => {
  const store = new FileAccounts(tmp());
  const { id } = await store.createAccount('reem', 'h');
  const existing = seenBank[0].questions[200][0].q;
  const first = await addItems(store, id, { game: 'seen', name: 'دوري روشن', emoji: '⚽', items: [
    { value: 200, q: 'كم فريق في دوري روشن؟', a: '18' },
    { value: 200, q: 'كم فريق في دوري روشن؟', a: '18' },
    { value: 200, q: existing, a: 'x' },
    { value: 900, q: 'س', a: 'ج' },
  ] }, seenBank);
  assert.equal(first.added, 1);
  assert.deepEqual(first.errors.map((e) => e.index), [1, 2, 3]);
  assert.equal(first.bank.playable, false);
  const more = [200, 400, 400, 600, 600].map((value, i) => ({ value, q: `سؤال دوري ${i}`, a: `جواب ${i}` }));
  const second = await addItems(store, id, { game: 'seen', bankId: first.bank.id, items: more }, seenBank);
  assert.equal(second.bank.count, 6);
  assert.equal(second.bank.playable, true);
  await assert.rejects(addItems(store, id, { game: 'letters', bankId: first.bank.id, items: [{ q: 'س', a: 'جمل' }] }), /سين جيم/);
  const [{ content }] = await playableContent(store, id, 'seen', [first.bank.id]);
  assert.equal(content.id, `bank-${first.bank.id}`);
  assert.equal(content.questions[400].length, 2);
  const bank = await store.getBank(first.bank.id);
  const removed = await removeItems(store, id, first.bank.id, [bank.items[0].id]);
  assert.equal(removed.bank.count, 5);
  const other = await store.createAccount('noura', 'h');
  const renamed = await renameBank(store, id, first.bank.id, '  أسئلة الدوري السعودي  ');
  assert.equal(renamed.bank.name, 'أسئلة الدوري السعودي');
  assert.equal(GAMES.seen.toContent(await store.getBank(first.bank.id)).name, 'أسئلة الدوري السعودي', 'rooms show the new name');
  await assert.rejects(renameBank(store, id, first.bank.id, '   '), /اسم/);
  await assert.rejects(renameBank(store, other.id, first.bank.id, 'سرقة'), /ما لقينا/, 'only the owner renames');
  await assert.rejects(deleteBank(store, other.id, first.bank.id), /ما لقينا/, 'not your bank');
  await deleteBank(store, id, first.bank.id);
  assert.equal((await store.listBanks(id)).length, 0);
  void lettersBank;
});

test('pictures: fetched, shrunk to WebP, private addresses refused', async (t) => {
  assert.ok(['127.0.0.1', '10.1.2.3', '192.168.0.9', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1'].every(isPrivate));
  assert.ok(isPrivate('2001:db8::1') && isPrivate('198.51.100.1'), 'documentation ranges');
  assert.ok(isPrivate(''), 'invalid addresses fail closed');
  const ipaddr = require('ipaddr.js');
  for (const address of ['127.0.0.1', '192.168.0.9', '8.8.8.8']) {
    const mapped = ipaddr.parse(address).toIPv4MappedAddress();
    assert.equal(isPrivate(mapped.toNormalizedString()), isPrivate(address));
  }
  assert.ok(!isPrivate('8.8.8.8') && !isPrivate('2606:4700::1111'));
  const png = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#c33' } }).png().toBuffer();
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/pic.png')) { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); return; }
    if (req.url === '/moved') { res.writeHead(302, { location: '/pic.png' }); res.end(); return; }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const store = new FileAccounts(tmp());
  const { id } = await store.createAccount('khaled', 'h');
  await assert.rejects(savePicture(store, id, { url: `${base}/pic.png` }), /مو مسموح/, 'local addresses are refused');
  process.env.IMAGE_ALLOW_PRIVATE = '1';
  t.after(() => { delete process.env.IMAGE_ALLOW_PRIVATE; });
  const pic = await savePicture(store, id, { url: `${base}/moved` });
  const meta = await sharp(await store.getImage(pic)).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ['webp', 800, 450]);
  await assert.rejects(savePicture(store, id, { url: `${base}/page` }), /مو صورة/);
  await assert.rejects(savePicture(store, id, { url: 'ftp://x/y.png' }), /http/);
  const b64 = await savePicture(store, id, { base64: `data:image/png;base64,${png.toString('base64')}` });
  assert.ok(await store.getImage(b64));
  // A time-challenge bank with picture cards.
  const cards = Array.from({ length: 15 }, (_, i) => ({ type: 'image', image_url: `${base}/pic.png?${i}`, answer: `صورة ${i}` }));
  const out = await addItems(store, id, { game: 'time', name: 'صورنا', items: cards });
  assert.equal(out.added, 15);
  assert.equal(out.bank.images, 15);
  assert.equal(out.bank.playable, true);
  const [{ content }] = await playableContent(store, id, 'time', [out.bank.id]);
  assert.match(content.cards[0].src, /^\/bank-img\/[0-9a-f]{24}\.webp$/);
});

test('a bank\'s sample says what it is about, only where the items are no secret', () => {
  const { summary } = require('../src/banks');
  const auction = summary({ id: 1, game: 'auction', name: 'جناح وسنام', items: [
    { prompt: 'ثدييات تعيش في الماء أو تقضي فيه جزءًا من يومها' }, { prompt: 'طيور نعرف أسماءها' },
    { prompt: 'أشجار مثمرة' }, { prompt: 'نباتات نأكل أوراقها' }, { prompt: 'حيوانات تبيض غير الطيور' },
  ] });
  assert.equal(auction.sample, 'أشجار مثمرة · طيور نعرف أسماءها · نباتات نأكل أوراقها');
  const long = summary({ id: 2, game: 'auction', name: 'طويل', items: [{ prompt: 'ا'.repeat(60) }] });
  assert.equal(long.sample.length, 34);
  assert.ok(long.sample.endsWith('…'));
  assert.equal(summary({ id: 3, game: 'dallal', name: 'شلتنا', items: [{ things: ['فهد', 'نورة', 'سلمان', 'ريم'] }] }).sample, 'فهد، نورة، سلمان، ريم');
  for (const game of ['seen', 'letters', 'outsider', 'time']) {
    const items = game === 'seen' ? [{ value: 200, q: 'سؤال', a: 'جواب' }] : game === 'outsider' ? [{ word: 'سر' }] : game === 'time' ? [{ type: 'text', face: 'وجه', answer: 'جواب' }] : [{ q: 'سؤال', a: 'جواب' }];
    assert.equal(summary({ id: 4, game, name: 'سر', items }).sample, undefined, `${game}: no spoilers on the big screen`);
  }
});
