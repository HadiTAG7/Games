'use strict';

// Accounts over HTTP, and the whole MCP path the way Claude or ChatGPT use
// it: register, log in on the consent page, get a token, call the tools.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const sharp = require('sharp');
const { io } = require('socket.io-client');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const { UnauthorizedError } = require('@modelcontextprotocol/sdk/client/auth.js');

const { resumeRoom } = require('../mobile/src/lib/resumeRoom');

const ADMIN = 'كلمة سر المراجعة';

/**
 * The real server on a free port, with its accounts and community bank in a temp folder
 * (or in Postgres: TEST_DATABASE_URL=postgres://… npm test, on an empty database).
 */
async function startServer(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-'));
  const port = 4400 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? '',
      ACCOUNTS_DIR: path.join(dir, 'accounts'),
      COMMUNITY_FILE: path.join(dir, 'c.json'),
      ADMIN_PASSWORD: ADMIN,
      IMAGE_ALLOW_PRIVATE: '1',
      OAUTH_REFRESH_GRACE_MS: '1500',
      PUBLIC_URL: '',
      RENDER_EXTERNAL_URL: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => child.kill());
  await new Promise((resolve) => child.stdout.on('data', (d) => { if (String(d).includes('localhost')) resolve(); }));
  return `http://localhost:${port}`;
}

/** A browser: keeps the session cookie between requests. */
function browser(base) {
  let cookie = '';
  const call = async (url, { method = 'GET', body, headers = {} } = {}) => {
    const res = await fetch(base + url, {
      method,
      redirect: 'manual',
      headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    const json = (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : null;
    return { status: res.status, json, res };
  };
  return {
    get: (url) => call(url),
    post: (url, body = {}, headers) => call(url, { method: 'POST', body, headers }),
    get cookie() { return cookie; },
  };
}

async function pictureServer(t) {
  const png = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#2a7' } }).png().toBuffer();
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/pic.png')) { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); return; }
    res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

test('accounts over HTTP: sign up, log in, paste a bank, share it, and the owner\'s accounts tab', async (t) => {
  const base = await startServer(t);
  const fahad = browser(base);
  assert.equal((await fahad.post('/api/account/signup', { username: 'ab', password: '12345678' })).status, 400, 'name too short');
  assert.equal((await fahad.post('/api/account/signup', { username: 'فهد', password: '123' })).status, 400, 'password too short');
  const raw = await fetch(`${base}/api/account/signup`, { method: 'POST', body: 'username=x' });
  assert.equal(raw.status, 415, 'JSON only, so other sites can\'t post forms');

  const signup = await fahad.post('/api/account/signup', { username: 'فهد_99', password: 'كلمة سر فهد' });
  assert.equal(signup.status, 200);
  assert.match(signup.res.headers.get('set-cookie'), /HttpOnly/i);
  assert.match(signup.res.headers.get('set-cookie'), /SameSite=Lax/i);
  assert.equal((await fahad.get('/api/account/me')).json.account.username, 'فهد_99');
  assert.equal((await browser(base).post('/api/account/signup', { username: 'فهد_99', password: '12345678' })).status, 409);

  // A bank from pasted text, then more lines, then one removed.
  const made = await fahad.post('/api/account/banks', { game: 'outsider', name: 'استراحات', emoji: '🏕️', text: 'مخيم، شاليه\nاستراحة\nمزرعة\nمخيم' });
  assert.equal(made.status, 200);
  assert.equal(made.json.added, 4);
  assert.equal(made.json.errors.length, 1, 'the second «مخيم» is a duplicate');
  assert.equal(made.json.bank.playable, true);
  const bankId = made.json.bank.id;
  const more = await fahad.post(`/api/account/banks/${bankId}/items`, { text: 'خيمة' });
  assert.equal(more.json.bank.count, 5);
  const view = await fahad.get(`/api/account/banks/${bankId}`);
  assert.deepEqual(view.json.bank.items.map((i) => i.word), ['مخيم', 'شاليه', 'استراحة', 'مزرعة', 'خيمة']);
  await fahad.post(`/api/account/banks/${bankId}/remove`, { ids: [view.json.bank.items[4].id] });
  assert.equal((await fahad.get('/api/account/banks')).json.banks[0].count, 4);

  // Someone else can't see it.
  const noura = browser(base);
  await noura.post('/api/account/signup', { username: 'noura', password: 'كلمة سر نورة' });
  assert.equal((await noura.get(`/api/account/banks/${bankId}`)).status, 404);
  assert.equal((await noura.post(`/api/account/banks/${bankId}/delete`)).status, 400);
  assert.equal((await browser(base).get('/api/account/banks')).status, 401, 'logged out');

  // «👥 شللي»: the account's groups; only the owner can change one.
  assert.equal((await browser(base).get('/api/account/groups')).status, 401, 'logged out');
  const group = (await fahad.post('/api/account/groups', { name: 'ولاد خالتي' })).json.group;
  const listed = (await fahad.get('/api/account/groups')).json;
  assert.deepEqual(listed.groups.map((g) => [g.name, g.total]), [['ولاد خالتي', 0]]);
  assert.ok(listed.games.some((g) => g.id === 'feud') && !listed.games.some((g) => g.id === 'mafia'), 'games with questions');
  assert.equal((await noura.post(`/api/account/groups/${group.id}/delete`, {})).status, 400);
  // Members: added by username, they see it with the owner's name, can leave, can't change it.
  assert.equal((await fahad.post(`/api/account/groups/${group.id}/members`, { username: 'nobody_here' })).status, 400);
  assert.equal((await fahad.post(`/api/account/groups/${group.id}/members`, { username: 'noura' })).json.member.username, 'noura');
  const hers = (await noura.get('/api/account/groups')).json.groups;
  assert.deepEqual(hers.map((g) => [g.name, g.ownerName, g.mine]), [['ولاد خالتي', 'فهد_99', false]]);
  assert.equal((await noura.post(`/api/account/groups/${group.id}/rename`, { name: 'لا' })).status, 400);
  assert.equal((await noura.post(`/api/account/groups/${group.id}/scores/reset`, {})).status, 400);
  assert.equal((await noura.post(`/api/account/groups/${group.id}/leave`, {})).status, 200);
  assert.deepEqual((await noura.get('/api/account/groups')).json.groups, []);
  assert.equal((await fahad.post(`/api/account/groups/${group.id}/scores/reset`, {})).status, 200);
  assert.equal((await fahad.post(`/api/account/groups/${group.id}/rename`, { name: 'العيال' })).json.group.name, 'العيال');
  assert.equal((await fahad.post(`/api/account/groups/${group.id}/reset`, {})).status, 200);
  assert.equal((await fahad.post(`/api/account/groups/${group.id}/delete`, {})).status, 200);
  assert.deepEqual((await fahad.get('/api/account/groups')).json.groups, []);

  // «📤 أرسله للكل» goes to the review page under the account's name.
  const shared = await fahad.post(`/api/account/banks/${bankId}/share`);
  assert.equal(shared.json.added, 4);
  const admin = { 'x-admin-password': encodeURIComponent(ADMIN) };
  const pending = await (await fetch(`${base}/api/admin/submissions?status=pending`, { headers: admin })).json();
  assert.deepEqual(pending.items.map((i) => i.submitter), Array(4).fill('فهد_99'));
  assert.equal(pending.items[0].payload.newName, 'استراحات');

  // The account page and MCP can write to the same bank at the same time.
  const rows = (start) => Array.from({ length: 104 }, (_, i) => `كلمة اختبار ${start + i}`).join('\n');
  const batches = await Promise.all([0, 104].map((start) => fahad.post(`/api/account/banks/${bankId}/items`, { text: rows(start) })));
  assert.deepEqual(batches.map((r) => r.json.added), [104, 104]);
  const saved = (await fahad.get(`/api/account/banks/${bankId}`)).json.bank.items;
  assert.equal(saved.length, 212);
  assert.equal(new Set(saved.map((i) => i.id)).size, 212);
  const fullShare = await fahad.post(`/api/account/banks/${bankId}/share`);
  assert.deepEqual(fullShare.json, { added: 212, errors: [], skipped: 0 });
  const submitted = (await (await fetch(`${base}/api/admin/submissions?status=pending`, { headers: admin })).json()).items;
  const submittedWords = new Set(submitted.map((i) => i.payload.word));
  assert.ok(saved.every((item) => submittedWords.has(item.word)));

  const [removal, addition] = await Promise.all([
    fahad.post(`/api/account/banks/${bankId}/remove`, { ids: [saved[0].id] }),
    fahad.post(`/api/account/banks/${bankId}/items`, { text: 'إضافة متزامنة' }),
  ]);
  assert.equal(removal.json.removed, 1);
  assert.equal(addition.json.added, 1);
  const afterEdit = (await fahad.get(`/api/account/banks/${bankId}`)).json.bank.items;
  assert.equal(afterEdit.length, saved.length);
  assert.ok(!afterEdit.some((item) => item.id === saved[0].id));
  assert.ok(afterEdit.some((item) => item.word === 'إضافة متزامنة'));

  // Logging out ends the session; logging in again starts one.
  await fahad.post('/api/account/logout');
  assert.equal((await fahad.get('/api/account/me')).json.account, null);
  assert.equal((await fahad.post('/api/account/login', { username: 'فهد_99', password: 'غلط غلط غلط' })).status, 401);
  assert.equal((await fahad.post('/api/account/login', { username: 'فهد_99', password: 'كلمة سر فهد' })).status, 200);
  assert.equal((await fahad.post('/api/account/password', { current: 'غلط', next: 'جديدة جديدة' })).status, 401);
  assert.equal((await fahad.post('/api/account/password', { current: 'كلمة سر فهد', next: 'جديدة جديدة' })).status, 200);

  // The owner finds the account, sets a new password (logging it out everywhere), and deletes another.
  assert.equal((await fetch(`${base}/api/admin/accounts`)).status, 401);
  const found = await (await fetch(`${base}/api/admin/accounts?q=${encodeURIComponent('فهد')}`, { headers: admin })).json();
  assert.deepEqual(found.accounts.map((a) => a.username), ['فهد_99']);
  const post = (url, body) => fetch(base + url, { method: 'POST', headers: { ...admin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await post(`/api/admin/accounts/${found.accounts[0].id}/password`, { password: 'من المالك 1' })).status, 200);
  assert.equal((await fahad.get('/api/account/me')).json.account, null, 'logged out after the reset');
  assert.equal((await fahad.post('/api/account/login', { username: 'فهد_99', password: 'من المالك 1' })).status, 200);
  const nouraId = (await (await fetch(`${base}/api/admin/accounts?q=noura`, { headers: admin })).json()).accounts[0].id;
  assert.equal((await post(`/api/admin/accounts/${nouraId}/delete`, {})).status, 200);
  assert.equal((await noura.get('/api/account/me')).json.account, null);
});

/**
 * Connects an MCP client the way Claude does: registers, "opens the browser" at /authorize, and on our
 * consent page allows it with these credentials. Returns { client, saved, consentAsked }.
 */
async function connectAI(t, base, { username, password, name = 'Test AI' }) {
  const saved = {};
  let consentAsked = null;
  const provider = {
    redirectUrl: 'http://127.0.0.1:1/callback',
    clientMetadata: { client_name: name, redirect_uris: ['http://127.0.0.1:1/callback'], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] },
    clientInformation: () => saved.client,
    saveClientInformation: (c) => { saved.client = c; },
    tokens: () => saved.tokens,
    saveTokens: (tk) => { saved.tokens = tk; },
    saveCodeVerifier: (v) => { saved.verifier = v; },
    codeVerifier: () => saved.verifier,
    state: () => 'state-123',
    async redirectToAuthorization(url) {
      // The browser: /authorize sends it to our consent page…
      const start = await fetch(url, { redirect: 'manual' });
      assert.equal(start.status, 302);
      const consent = new URL(start.headers.get('location'), base);
      assert.equal(consent.pathname, '/oauth/consent');
      const req = consent.searchParams.get('req');
      const page = browser(base);
      consentAsked = (await page.get(`/oauth/request?req=${req}`)).json;
      assert.equal((await page.post('/oauth/decision', { req, allow: true })).status, 401, 'allowing takes a login');
      assert.equal((await page.post('/oauth/decision', { req, allow: true, username, password: 'غلط غلط غلط' })).status, 401, 'the right password');
      // …where the person types their username and password and presses «اسمح».
      const { json } = await page.post('/oauth/decision', { req, allow: true, username, password });
      assert.equal(json.username.toLowerCase(), username.toLowerCase());
      const back = new URL(json.redirect);
      assert.equal(back.searchParams.get('state'), 'state-123');
      saved.code = back.searchParams.get('code');
    },
  };
  const mcpUrl = new URL('/mcp', base);
  const client = new Client({ name: 'test-ai', version: '1.0.0' });
  await assert.rejects(client.connect(new StreamableHTTPClientTransport(mcpUrl, { authProvider: provider })), UnauthorizedError);
  await new StreamableHTTPClientTransport(mcpUrl, { authProvider: provider }).finishAuth(saved.code);
  await client.connect(new StreamableHTTPClientTransport(mcpUrl, { authProvider: provider }));
  t.after(() => client.close());
  return { client, saved, consentAsked };
}

const json = (result) => JSON.parse(result.content[0].text);

/** «اربط حسابك»: the AI asks for a link, and whoever opens it logs in. Returns the link_id. */
async function linkConversation(base, client, { username, password }) {
  const out = json(await client.callTool({ name: 'link_account', arguments: {} }));
  const url = new URL(out.link_url);
  assert.equal(url.pathname, '/link');
  const code = url.searchParams.get('code');
  assert.equal(code, out.link_id);
  const page = browser(base);
  assert.equal((await page.get(`/api/link/info?code=${encodeURIComponent(code)}`)).json.linked, false);
  assert.equal((await page.post('/api/link/confirm', { code, username, password: 'غلط غلط غلط' })).status, 401);
  const done = await page.post('/api/link/confirm', { code, username, password });
  assert.equal(done.status, 200);
  return out.link_id;
}

test('MCP: an AI app registers, the user allows it, links the conversation, and its tools fill the account\'s banks', async (t) => {
  const base = await startServer(t);
  const pics = await pictureServer(t);
  const user = browser(base);
  await user.post('/api/account/signup', { username: 'reem', password: 'كلمة سر ريم' });

  // The server says where to log in.
  const noToken = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(noToken.status, 401);
  assert.match(noToken.headers.get('www-authenticate'), /resource_metadata="[^"]*\/\.well-known\/oauth-protected-resource\/mcp"/);
  const meta = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json();
  assert.deepEqual(meta.code_challenge_methods_supported, ['S256']);

  const { client, saved, consentAsked } = await connectAI(t, base, { username: 'reem', password: 'كلمة سر ريم' });
  assert.deepEqual(consentAsked, { client: { name: 'Test AI', host: '127.0.0.1:1' } }, 'the consent page doesn\'t assume who\'s there');
  assert.ok(saved.tokens.access_token && saved.tokens.refresh_token);
  assert.equal(saved.client.client_secret_expires_at, 0, 'the app\'s secret never expires');

  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((x) => x.name).sort(), [
    'add_auction_challenges', 'add_dallal_sets', 'add_fazaa_buttons',
    'add_herd_questions', 'add_letters_questions', 'add_outsider_words', 'add_seen_questions', 'add_time_cards',
    'check_link', 'delete_bank', 'games_guide', 'get_bank', 'link_account', 'list_my_banks', 'remove_from_bank', 'rename_bank', 'search_media',
  ]);
  assert.match((await client.callTool({ name: 'games_guide', arguments: {} })).content[0].text, /سين جيم/);

  // With no link, the conversation works in the account that connected the app: no second login.
  assert.deepEqual(json(await client.callTool({ name: 'check_link', arguments: {} })), { linked: true, username: 'reem', via: 'connection' });
  const direct = json(await client.callTool({ name: 'add_outsider_words', arguments: { bank_name: 'بدون ربط', words: ['مخيم', 'شاليه', 'مزرعة', 'ديوانية'] } }));
  assert.deepEqual([direct.added, direct.account], [4, 'reem']);
  const mine = json(await client.callTool({ name: 'list_my_banks', arguments: {} }));
  assert.deepEqual([mine.account, mine.banks.map((b) => b.name)], ['reem', ['بدون ربط']]);
  assert.equal(json(await client.callTool({ name: 'rename_bank', arguments: { bank_id: direct.bank.id, name: 'أماكن الطلعات' } })).bank.name, 'أماكن الطلعات');
  assert.deepEqual(json(await client.callTool({ name: 'delete_bank', arguments: { bank_id: direct.bank.id } })), { deleted: true });

  // A link_id that isn't good is refused, never swapped for the connecting account.
  const questions = [200, 200, 400, 400, 600, 600].map((value, i) => ({ value, q: `سؤال عن الدوري ${i}`, a: `جواب ${i}` }));
  const unlinked = await client.callTool({ name: 'add_seen_questions', arguments: { link_id: 'nope', bank_name: 'x', questions } });
  assert.equal(unlinked.isError, true);
  assert.match(unlinked.content[0].text, /link_account/);
  const waiting = json(await client.callTool({ name: 'link_account', arguments: {} }));
  const early = await client.callTool({ name: 'list_my_banks', arguments: { link_id: waiting.link_id } });
  assert.equal(early.isError, true, 'not until someone logs in on the link');
  assert.equal(json(await client.callTool({ name: 'check_link', arguments: { link_id: waiting.link_id } })).linked, false);
  const link = await linkConversation(base, client, { username: 'reem', password: 'كلمة سر ريم' });
  assert.deepEqual(json(await client.callTool({ name: 'check_link', arguments: { link_id: link } })), { linked: true, username: 'reem' });

  // A سين جيم bank, one question with a picture.
  questions[5].image_url = `${pics}/pic.png`;
  const seen = json(await client.callTool({ name: 'add_seen_questions', arguments: { link_id: link, bank_name: 'دوري روشن', emoji: '⚽', questions } }));
  assert.equal(seen.added, 6);
  assert.equal(seen.bank.playable, true);
  const missing = await client.callTool({ name: 'add_seen_questions', arguments: { link_id: link, questions: questions.slice(0, 1) } });
  assert.equal(missing.isError, true, 'needs bank_name or bank_id');

  // A تحدي الوقت bank of picture, emoji and text cards; one broken link is reported, the rest are added.
  const cards = [
    ...Array.from({ length: 13 }, (_, i) => ({ type: 'image', image_url: `${pics}/pic.png?${i}`, answer: `صورة ${i}` })),
    { type: 'image', image_url: `${pics}/gone.png`, answer: 'مكسورة' },
    { type: 'emoji', face: '🦁👑', answer: 'الأسد الملك' },
    { type: 'text', face: 'عاصمة اليابان', answer: 'طوكيو' },
  ];
  const time = json(await client.callTool({ name: 'add_time_cards', arguments: { link_id: link, bank_name: 'صور', cards } }));
  assert.equal(time.added, 15);
  assert.deepEqual(time.errors.map((e) => e.index), [13]);
  assert.equal(time.bank.playable, true);

  // The party games: «المزاد» challenges, a «فزعة» scene and «صفّ الدلال» sets.
  const guide = (await client.callTool({ name: 'games_guide', arguments: {} })).content[0].text;
  for (const id of ['auction', 'fazaa', 'dallal']) assert.match(guide, new RegExp(`\\(game: ${id}\\)`));
  const longOne = 'أشخاص وردت أسماؤهم في أحداث رحلة الإمام الحسين من المدينة إلى كربلاء';
  const auction = json(await client.callTool({ name: 'add_auction_challenges', arguments: {
    link_id: link, bank_name: 'أنمي', challenges: ['شخصيات ون بيس', 'أنميات رياضية', 'مدن سعودية', 'أفلام غيبلي', 'ك'.repeat(101), longOne],
  } }));
  assert.equal(auction.added, 4, 'a 68-character challenge fits');
  assert.deepEqual(auction.errors.map((e) => e.index), [2, 4], 'one the site already has, and one too long, each on its own');
  assert.match(auction.errors[1].error, /طويل/);
  assert.equal(auction.bank.playable, true);
  const scene = Array.from({ length: 9 }, (_, i) => ({ button: `غرض ${i}`, call: `هات غرض ${i}` }));
  const fazaa = json(await client.callTool({ name: 'add_fazaa_buttons', arguments: {
    link_id: link, bank_name: 'كشتة', buttons: [...scene, { button: 'غرض 0', call: 'نداء ثاني' }, { button: 'بدون نداء', call: ' ' }],
  } }));
  assert.equal(fazaa.added, 9);
  assert.deepEqual(fazaa.errors.map((e) => e.index), [9, 10]);
  assert.equal(fazaa.covers_players, 3);
  assert.equal(fazaa.bank.playable, true);
  const dallal = json(await client.callTool({ name: 'add_dallal_sets', arguments: {
    link_id: link, bank_name: 'شلتنا', sets: [['فهد', 'نورة', 'سلمان', 'ريم'], ['ريم', 'سلمان', 'نورة', 'فهد'], ['قهوة', 'قهوة', 'شاهي', 'عصير']],
  } }));
  assert.equal(dallal.added, 1);
  assert.deepEqual(dallal.errors.map((e) => e.index), [1, 2], 'the same four again, and a set that repeats a name');
  const wrongSize = json(await client.callTool({ name: 'add_dallal_sets', arguments: { link_id: link, bank_id: dallal.bank.id, sets: [['واحد', 'اثنين', 'ثلاثة'], ['شمال', 'جنوب', 'شرق', 'غرب']] } }));
  assert.equal(wrongSize.added, 1, 'a set that is not four is reported on its own');
  assert.match(wrongSize.errors[0].error, /أربع/);

  const list = json(await client.callTool({ name: 'list_my_banks', arguments: { link_id: link } }));
  assert.deepEqual(list.banks.map((b) => [b.game, b.name, b.count]), [
    ['seen', 'دوري روشن', 6], ['time', 'صور', 15], ['auction', 'أنمي', 4], ['fazaa', 'كشتة', 9], ['dallal', 'شلتنا', 2],
  ]);
  const bank = json(await client.callTool({ name: 'get_bank', arguments: { link_id: link, bank_id: seen.bank.id } }));
  const removed = json(await client.callTool({ name: 'remove_from_bank', arguments: { link_id: link, bank_id: seen.bank.id, item_ids: [bank.items[0].id] } }));
  assert.equal(removed.bank.count, 5);

  // The account page sees the same banks, and the pictures are served.
  await user.post('/api/account/login', { username: 'reem', password: 'كلمة سر ريم' });
  const page = await user.get(`/api/account/banks/${time.bank.id}`);
  const img = await fetch(base + page.json.bank.items[0].img);
  assert.equal(img.headers.get('content-type'), 'image/webp');
  assert.equal((await sharp(Buffer.from(await img.arrayBuffer())).metadata()).width, 640);
  assert.deepEqual((await user.get('/api/account/connections')).json.connections.map((c) => c.name), ['Test AI']);
  assert.deepEqual((await user.get('/api/account/links')).json.links.map((l) => l.clientName), ['Test AI']);

  // Each use of a refresh token hands out a new pair; a retry soon after still works, later it doesn't.
  const refresh = (token) => fetch(`${base}/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: token, client_id: saved.client.client_id, client_secret: saved.client.client_secret }),
  });
  const old = saved.tokens.refresh_token;
  const fresh = await refresh(old);
  assert.equal(fresh.status, 200);
  const pair = await fresh.json();
  assert.notEqual(pair.refresh_token, old);
  assert.equal((await refresh(old)).status, 200, 'a retried refresh (a lost reply) still works');
  await new Promise((r) => setTimeout(r, 1700));
  assert.equal((await refresh(old)).status, 400, 'after the grace period the old refresh token is spent');

  // «إلغاء ربط كل المحادثات» unlinks the conversation; «إلغاء الربط» cuts the app off.
  await user.post('/api/account/links/revoke');
  assert.equal((await client.callTool({ name: 'list_my_banks', arguments: { link_id: link } })).isError, true);
  const call = (token) => fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  assert.equal((await call(pair.access_token)).status, 200);
  await user.post(`/api/account/connections/${encodeURIComponent(saved.client.client_id)}/revoke`);
  assert.equal((await call(pair.access_token)).status, 401);
  assert.equal((await refresh(pair.refresh_token)).status, 400);
  assert.deepEqual((await user.get('/api/account/connections')).json.connections, []);
});

test('a shared connection: each conversation works in the account of whoever linked it', async (t) => {
  const base = await startServer(t);
  const hessa = browser(base);
  const dana = browser(base);
  await hessa.post('/api/account/signup', { username: 'hessa', password: 'كلمة سر حصة' });
  await dana.post('/api/account/signup', { username: 'dana', password: 'كلمة سر دانة' });
  // Hessa's connection (say, one Claude account the two of them use).
  const { client } = await connectAI(t, base, { username: 'hessa', password: 'كلمة سر حصة' });

  // Dana starts a conversation and links it to her own account.
  const link = await linkConversation(base, client, { username: 'dana', password: 'كلمة سر دانة' });
  assert.deepEqual(json(await client.callTool({ name: 'check_link', arguments: { link_id: link } })), { linked: true, username: 'dana' });
  const words = ['استراحة', 'مخيم', 'ديوانية', 'كشتة'];
  const added = json(await client.callTool({ name: 'add_outsider_words', arguments: { link_id: link, bank_name: 'أماكننا', words } }));
  assert.deepEqual([added.added, added.account], [4, 'dana']);
  assert.deepEqual((await dana.get('/api/account/banks')).json.banks.map((b) => b.name), ['أماكننا'], 'in Dana\'s account');
  assert.deepEqual((await hessa.get('/api/account/banks')).json.banks, [], 'not in Hessa\'s');
  // Without the link, the same connection is Hessa's own.
  assert.equal(json(await client.callTool({ name: 'check_link', arguments: {} })).username, 'hessa');
  assert.deepEqual(json(await client.callTool({ name: 'list_my_banks', arguments: {} })), { account: 'hessa', banks: [] });

  // A link works once, and only for the connection that made it.
  const code = link;
  assert.equal((await browser(base).post('/api/link/confirm', { code, username: 'hessa', password: 'كلمة سر حصة' })).status, 409);
  assert.equal((await browser(base).get(`/api/link/info?code=${encodeURIComponent(code)}`)).json.linked, true);
  assert.equal((await browser(base).get('/api/link/info?code=nope')).status, 404);
  assert.equal((await fetch(`${base}/link?code=${encodeURIComponent(code)}`)).status, 200, 'the page itself');
  const { client: other } = await connectAI(t, base, { username: 'dana', password: 'كلمة سر دانة', name: 'Other AI' });
  const foreign = await other.callTool({ name: 'list_my_banks', arguments: { link_id: link } });
  assert.equal(foreign.isError, true, 'a link from another connection doesn\'t carry over');
  assert.match(foreign.content[0].text, /link_account/);

  const danaId = (await dana.get('/api/account/me')).json.account.id;
  const reset = await fetch(`${base}/api/admin/accounts/${danaId}/password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-admin-password': encodeURIComponent(ADMIN) },
    body: JSON.stringify({ password: 'كلمة سر بديلة' }),
  });
  assert.equal(reset.status, 200);
  assert.equal((await browser(base).get(`/api/link/info?code=${encodeURIComponent(link)}`)).status, 404);
  assert.equal((await client.callTool({ name: 'list_my_banks', arguments: { link_id: link } })).isError, true);
});

test('the consent page: «لا» sends the app away without a code, and each request is answered once', async (t) => {
  const base = await startServer(t);
  const user = browser(base);
  await user.post('/api/account/signup', { username: 'salem', password: 'كلمة سر سالم' });
  const reg = await (await fetch(`${base}/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: 'Other AI', redirect_uris: ['https://example.com/cb'], token_endpoint_auth_method: 'none' }),
  })).json();
  const authorize = (extra = {}) => fetch(`${base}/authorize?${new URLSearchParams({
    response_type: 'code', client_id: reg.client_id, redirect_uri: 'https://example.com/cb', code_challenge: 'x'.repeat(43), code_challenge_method: 'S256', state: 's1', ...extra,
  })}`, { redirect: 'manual' });

  const wrong = await authorize({ redirect_uri: 'https://evil.example/cb' });
  assert.equal(wrong.status, 400, 'only the registered redirect');
  const elsewhere = await authorize({ resource: 'https://other.example/mcp' });
  assert.match(elsewhere.headers.get('location'), /error=invalid_target/);

  const req = new URL((await authorize()).headers.get('location'), base).searchParams.get('req');
  const { json } = await user.post('/oauth/decision', { req, allow: false });
  const back = new URL(json.redirect);
  assert.deepEqual([back.searchParams.get('error'), back.searchParams.get('code'), back.searchParams.get('state')], ['access_denied', null, 's1']);
  assert.equal((await user.post('/oauth/decision', { req, allow: true })).status, 404, 'a request is answered once');
  assert.equal((await user.get('/oauth/request?req=nope')).status, 404);
  assert.equal((await fetch(`${base}/oauth/consent?req=${req}`)).status, 200, 'the page itself');
});


test('a second host screen keeps the first account’s banks and groups', async (t) => {
  const base = await startServer(t);
  async function host(username) {
    const user = browser(base);
    assert.equal((await user.post('/api/account/signup', { username, password: 'local-test-secret' })).status, 200);
    await user.post('/api/account/groups', { name: username });
    await user.post('/api/account/banks', { game: 'herd', name: username, text: 'سؤال الغرفة الخاص؟' });
    const socket = io(base, { extraHeaders: { cookie: user.cookie }, reconnection: false, ackTimeout: 3000 });
    t.after(() => socket.close());
    return socket;
  }
  const primary = await host('room_owner');
  const room = await primary.emitWithAck('host:create', { gameType: 'herd' });
  assert.ok(room.ok);
  const remote = await host('other_host');
  let view;
  remote.on('host:state', (next) => { view = next; });
  const remoteKey = new URL(room.remoteUrl).searchParams.get('token');
  const resumed = await remote.emitWithAck('host:resume', { code: room.code, hostToken: remoteKey });
  assert.ok(resumed.ok);
  assert.notEqual(remoteKey, room.hostToken);
  assert.equal(resumed.hostToken, remoteKey);
  assert.ok((await remote.emitWithAck('host:banks-refresh', {})).ok);
  assert.equal(view.myBanks.owner, 'room_owner');
  assert.deepEqual(view.myBanks.list.map((b) => b.name), ['room_owner']);
  assert.deepEqual(view.myGroup.list.map((g) => g.name), ['room_owner']);

  // A guest can log in later on the original screen. A remote cannot claim the room first.
  const guest = io(base, { reconnection: false, ackTimeout: 3000 });
  t.after(() => guest.close());
  const unowned = await guest.emitWithAck('host:create', {});
  const guestRemoteKey = new URL(unowned.remoteUrl).searchParams.get('token');
  assert.ok((await remote.emitWithAck('host:resume', { code: unowned.code, hostToken: guestRemoteKey })).ok);
  assert.equal(view.myGroup.loggedIn, false);
  let claimed;
  primary.on('host:state', (next) => { claimed = next; });
  assert.ok((await primary.emitWithAck('host:resume', { code: unowned.code, hostToken: unowned.hostToken })).ok);
  assert.equal(claimed.myBanks.owner, 'room_owner');
});

test('configured but unavailable accounts storage prevents startup and local account writes', { timeout: 10000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'accounts-unavailable-'));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: 'postgres://localhost/database?host=' + encodeURIComponent(dir),
      ACCOUNTS_DIR: dir, COMMUNITY_FILE: path.join(dir, 'community.json'), SURVEY_FILE: path.join(dir, 'survey.json') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => child.kill());
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  assert.equal(await new Promise((resolve) => child.once('close', resolve)), 1);
  assert.match(output, /Accounts storage unavailable/);
  assert.doesNotMatch(output, /السيرفر شغّال/);
  assert.ok(!fs.existsSync(path.join(dir, 'accounts.json')));
});

test('host and players recover the same live question and private answers after transport loss', { timeout: 15000 }, async (t) => {
  const base = await startServer(t);
  assert.equal((await fetch(base + '/js/resumeRoom.js')).status, 200);
  const connect = () => {
    const socket = io(base, { forceNew: true, ackTimeout: 3000, reconnection: false });
    t.after(() => socket.close());
    return socket;
  };
  const host = connect();
  let view;
  host.on('host:state', next => { view = next; });
  const { code, hostToken } = await host.emitWithAck('host:create', { gameType: 'herd' });
  const phones = [connect(), connect(), connect()];
  const sessions = [];
  const screens = [];
  for (const [i, phone] of phones.entries()) {
    phone.on('player:state', next => { screens[i] = next; });
    sessions.push(await phone.emitWithAck('player:join', { code, name: 'لاعب ' + i }));
  }
  assert.ok((await host.emitWithAck('host:settings', { timer: 0 })).ok);
  assert.ok((await host.emitWithAck('host:start', {})).ok);
  const question = view.question;
  const text = 'إجابة سرية';
  assert.ok((await phones[0].emitWithAck('player:answer', { value: 4, text })).ok);
  const reconnect = async socket => {
    const old = socket.id;
    socket.io.engine.close();
    const ready = new Promise(resolve => socket.once('connect', resolve));
    socket.connect();
    await ready;
    assert.notEqual(socket.id, old);
  };
  // One phone stays online so the question remains open.
  await Promise.all([host, ...phones.slice(0, 2)].map(reconnect));
  for (const i of [0, 1]) {
    const restored = await resumeRoom(phones[i], 'player:join', sessions[i]);
    assert.equal(restored.playerId, sessions[i].playerId);
    assert.equal(restored.resumeToken, sessions[i].resumeToken);
    assert.equal(screens[i].question, question);
  }
  assert.equal((await resumeRoom(host, 'host:resume', { code, hostToken })).code, code);
  assert.equal(view.phase, 'question');
  assert.equal(view.question, question);
  assert.equal(view.playerCount, 3);
  assert.equal(screens[0].myAnswer.text, text);
  assert.ok(!JSON.stringify([view, screens[1]]).includes(text));
  assert.ok((await host.emitWithAck('host:reveal', {})).ok);
  assert.equal(view.phase, 'reveal');
  const stranger = connect();
  await new Promise(resolve => stranger.once('connect', resolve));
  assert.ok((await resumeRoom(stranger, 'host:resume', { code, hostToken: 'invalid' })).sessionExpired);
  assert.ok((await resumeRoom(stranger, 'player:join', { ...sessions[0], resumeToken: 'invalid' })).sessionExpired);
});

test('resuming retries a lost acknowledgement with the same credentials and ignores stale replies', async () => {
  for (const event of ['host:resume', 'player:join']) {
    const credentials = { code: '4321' };
    let calls = 0;
    const socket = {
      id: 'first', connected: true, timeout() { return this; },
      async emitWithAck(name, payload) {
        assert.equal(name, event);
        assert.equal(payload, credentials);
        if (++calls === 1) throw new Error('timeout');
        if (calls === 3) this.id = 'second';
        return { ok: true };
      },
    };
    assert.ok((await resumeRoom(socket, event, credentials)).ok);
    assert.equal(calls, 2);
    assert.equal(await resumeRoom(socket, event, credentials), null);
  }
});

test('the host can cancel Mafia and a player can leave from all their devices', async (t) => {
  const base = await startServer(t);
  function connect() {
    const socket = io(base, { reconnection: false, ackTimeout: 3000 });
    t.after(() => socket.close());
    return socket;
  }
  const host = connect();
  let view;
  host.on('host:state', (next) => { view = next; });
  const { code } = await host.emitWithAck('host:create', { gameType: 'mafia' });
  const players = [];
  for (const name of ['علي', 'فهد', 'سعد', 'هند', 'هدى']) {
    const phone = connect();
    const session = await phone.emitWithAck('player:join', { code, name });
    assert.ok(session.ok);
    players.push({ phone, session });
  }
  const { phone, session } = players[0];
  const secondTab = connect();
  assert.ok((await secondTab.emitWithAck('player:join', session)).ok);
  assert.ok((await host.emitWithAck('host:start', {})).ok);
  assert.ok((await host.emitWithAck('host:mf-night', {})).ok);
  assert.equal(view.phase, 'night');
  assert.equal((await phone.emitWithAck('host:restart', {})).ok, false);
  assert.ok((await host.emitWithAck('host:restart', {})).ok);
  assert.equal(view.phase, 'lobby');
  assert.equal(view.code, code);
  assert.equal(view.players.length, 5);
  assert.deepEqual(view.night.standings, []);
  assert.ok((await host.emitWithAck('host:start', {})).ok);
  const afterLeave = new Promise((resolve) => host.once('host:state', resolve));
  const left = [phone, secondTab].map((tab) => new Promise((resolve) => tab.once('player:left', resolve)));
  assert.ok((await phone.emitWithAck('player:leave', {})).ok);
  assert.deepEqual(await Promise.all(left), [{ code }, { code }]);
  assert.equal((await afterLeave).players.length, 4);
  assert.equal((await secondTab.emitWithAck('player:join', session)).ok, false);
  const afterRejoin = new Promise((resolve) => host.once('host:state', resolve));
  assert.ok((await phone.emitWithAck('player:join', { code, name: session.name })).ok);
  assert.equal((await afterRejoin).players.length, 5);
});

test('MCP narration questions retain the full text and citation on both Herd screens', async (t) => {
  const base = await startServer(t);
  const user = browser(base);
  const credentials = { username: 'narration_test', password: 'كلمة سر للاختبار' };
  await user.post('/api/account/signup', credentials);
  const { client } = await connectAI(t, base, credentials);
  const link_id = await linkConversation(base, client, credentials);
  const guide = await client.callTool({ name: 'games_guide', arguments: {} });
  assert.match(guide.content[0].text, /انقل متنها العربي كاملًا/);
  assert.match(client.getInstructions(), /complete Arabic wording/);

  const q = 'أي اختيار من النص تختار؟';
  const passages = ['same', 'different'].map((mode) => ({
    mode, q, narration: ('نص تجريبي للتحقق من عرض جميع الكلمات. '.repeat(10) + '\n' + mode),
    source: 'مصدر تجريبي ' + mode, choices: [mode + ' أ', mode + ' ب'],
  }));
  const result = json(await client.callTool({ name: 'add_herd_questions', arguments: {
    bank_name: 'اختبار الروايات', link_id, questions: [
      ...passages, { mode: 'same', q: 'سؤال مستقل؟' }, { mode: 'same', q: 'ناقص؟', narration: 'بلا مصدر' },
    ],
  } }));
  assert.equal(result.added, 3);
  assert.deepEqual(result.errors.map((e) => e.index), [3]);
  const bank_id = result.bank.id;
  const bank = json(await client.callTool({ name: 'get_bank', arguments: { bank_id, link_id } }));
  for (const [i, passage] of passages.entries()) {
    assert.equal(bank.items[i].narration, passage.narration);
    assert.equal(bank.items[i].source, passage.source);
    assert.deepEqual(bank.items[i].choices, passage.choices);
  }

  const connect = (cookie) => {
    const socket = io(base, { extraHeaders: { cookie }, reconnection: false, ackTimeout: 3000 });
    t.after(() => socket.close());
    return socket;
  };
  const host = connect(user.cookie);
  const phones = [connect(''), connect('')];
  let hostState;
  host.on('host:state', (view) => { hostState = view; });
  const { code } = await host.emitWithAck('host:create', { gameType: 'herd' });
  for (const [i, phone] of phones.entries()) {
    assert.ok((await phone.emitWithAck('player:join', { code, name: 'لاعب ' + i })).ok);
  }
  assert.ok((await host.emitWithAck('host:banks', { ids: [bank_id] })).ok);
  for (const { mode, narration, source } of passages) {
    assert.ok((await host.emitWithAck('host:settings', {
      mode, subcategories: [`bank-${bank_id}-all`], timer: 0,
    })).ok);
    const atQuestion = new Promise((resolve) => {
      const check = (view) => {
        if (view.phase === 'question' && view.question === q) {
          phones[0].off('player:state', check);
          resolve(view);
        }
      };
      phones[0].on('player:state', check);
    });
    assert.ok((await host.emitWithAck('host:start', {})).ok);
    if (hostState.question !== q) {
      assert.equal(hostState.reading, null);
      for (const action of ['host:reveal', 'host:confirm', 'host:next']) {
        assert.ok((await host.emitWithAck(action, {})).ok);
      }
    }
    assert.equal(hostState.reading, null);
    const playerState = await atQuestion;
    assert.deepEqual(playerState.reading, hostState.reading);
    assert.equal(playerState.choices, undefined);
    for (const [action, phase] of [['host:reveal', 'reveal'], ['host:confirm', 'results']]) {
      const next = new Promise((resolve) => phones[0].once('player:state', resolve));
      assert.ok((await host.emitWithAck(action, {})).ok);
      const view = await next;
      assert.equal(view.phase, phase);
      assert.deepEqual(view.reading, { text: narration, source });
      assert.deepEqual(hostState.reading, view.reading);
    }
    assert.ok((await host.emitWithAck('host:restart', {})).ok);
  }
});

test('free market publication, borrowing in a room, and withdrawal', async (t) => {
  const base = await startServer(t);
  const owner = browser(base);
  const reader = browser(base);
  const guest = browser(base);
  for (const [user, username] of [[owner, 'market_owner'], [reader, 'market_reader']]) {
    assert.equal((await user.post('/api/account/signup', { username, password: 'market-test-only' })).status, 200);
  }
  const made = await owner.post('/api/account/banks', {
    game: 'letters', name: 'اختبار المتجر', items: [{ q: 'في بنك المتجر من صاحب القارب؟', a: 'سلمان' }],
  });
  const id = made.json.bank.id;
  const catalog = '/api/account/market?q=market_owner';
  const publication = `/api/account/banks/${id}/publication`;
  const save = `/api/account/market/${id}/save`;
  assert.deepEqual((await guest.get(catalog)).json.banks, []);
  assert.equal((await reader.post(save, { saved: true })).status, 404);
  assert.equal((await reader.post(publication, { published: true })).status, 400);
  assert.equal((await owner.post(publication, { published: true })).status, 200);
  const listing = (await guest.get(catalog)).json.banks[0];
  assert.deepEqual(listing, { id, game: 'letters', category: 'عام', name: 'اختبار المتجر', author: 'market_owner', count: 1, owned: false, saved: false });
  assert.deepEqual((await guest.get(catalog + '&game=herd')).json.banks, []);
  assert.equal((await guest.post(save, { saved: true })).status, 401);
  for (const res of await Promise.all([reader.post(save, { saved: true }), reader.post(save, { saved: true })])) {
    assert.equal(res.status, 200);
  }
  assert.deepEqual((await reader.get('/api/account/banks')).json.saved.map(b => b.id), [id]);
  assert.ok((await reader.get(catalog)).json.banks[0].saved);
  const categoriesPath = '/api/account/market/categories';
  assert.equal((await guest.post(categoriesPath, { name: 'الأفلام' })).status, 401);
  assert.equal((await reader.post(categoriesPath, { name: ' ' })).status, 400);
  const [first, second] = await Promise.all(['كأس   آسيا', ' كأس آسيا '].map(name => reader.post(categoriesPath, { name })));
  assert.equal(first.json.name, 'كأس آسيا');
  assert.equal(second.json.name, first.json.name);
  const categories = (await guest.get(catalog)).json.categories;
  assert.equal(categories.filter(name => name === first.json.name).length, 1);
  assert.ok(categories.includes('رياضة'));
  assert.equal((await reader.post(publication, { published: true, category: 'رياضة' })).status, 400);
  await owner.post(publication, { published: true, category: first.json.name });
  const byCategory = catalog + '&category=' + encodeURIComponent(first.json.name);
  assert.equal((await reader.get(byCategory + '&game=letters')).json.banks[0].saved, true);
  assert.deepEqual((await reader.get(byCategory + '&game=herd')).json.banks, []);
  await owner.post(publication, { published: true, category: 'قصص محلية' });
  await owner.post(publication, { published: true });
  assert.deepEqual((await guest.get(byCategory)).json.banks, []);
  assert.equal((await owner.get('/api/account/banks')).json.banks[0].category, 'قصص محلية');

  assert.equal((await reader.post(`/api/account/banks/${id}/remove`, { ids: [1] })).status, 400);

  const host = io(base, { extraHeaders: { cookie: reader.cookie }, reconnection: false, ackTimeout: 3000 });
  t.after(() => host.close());
  let state;
  host.on('host:state', view => { state = view; });
  assert.ok((await host.emitWithAck('host:create', { gameType: 'letters' })).ok);
  assert.ok(state.myBanks.list.some(b => b.id === id));
  assert.ok((await host.emitWithAck('host:banks', { ids: [id] })).ok);
  assert.ok(state.myBanks.list.find(b => b.id === id).on);
  assert.equal((await reader.post(save, { saved: false })).status, 200);
  assert.deepEqual((await reader.get('/api/account/banks')).json.saved, []);
  await reader.post(save, { saved: true });
  assert.equal((await owner.post(publication, { published: false })).status, 200);
  assert.deepEqual((await guest.get(catalog)).json.banks, []);
  assert.deepEqual((await reader.get('/api/account/banks')).json.saved, []);
  assert.ok((await host.emitWithAck('host:banks-refresh', {})).ok);
  assert.deepEqual(state.myBanks.list, []);
  await owner.post(publication, { published: true });
  assert.deepEqual((await reader.get('/api/account/banks')).json.saved, []);
  await owner.post(`/api/account/banks/${id}/remove`, { ids: [1] });
  assert.deepEqual((await guest.get(catalog)).json.banks, []);
  assert.equal((await owner.post(publication, { published: true })).status, 400);
});

test('a screen that missed updates catches up with «room:sync»; one the room forgot is told to join again', async (t) => {
  const base = await startServer(t);
  const connect = () => {
    const socket = io(base, { reconnection: false, ackTimeout: 3000 });
    t.after(() => socket.close());
    return socket;
  };
  const host = connect();
  let hostView;
  host.on('host:state', (next) => { hostView = next; });
  const { code } = await host.emitWithAck('host:create', { gameType: 'herd' });
  const phones = [];
  for (const name of ['علي', 'فهد', 'سعد']) {
    const phone = connect();
    phone.view = null;
    phone.on('player:state', (next) => { phone.view = next; });
    assert.ok((await phone.emitWithAck('player:join', { code, name })).ok);
    phones.push(phone);
  }
  const [sleepy] = phones;
  const seen = sleepy.view;
  assert.equal(typeof seen.rev, 'number');

  // Up to date: nothing is sent again.
  let resent = 0;
  sleepy.on('player:state', () => { resent++; });
  const quiet = await sleepy.emitWithAck('room:sync', { rev: seen.rev });
  assert.deepEqual(quiet, { ok: true, joined: true, rev: seen.rev });
  assert.equal(resent, 0);

  // The room moves on while this phone hears nothing (here: it ignores the update).
  sleepy.off('player:state');
  sleepy.on('player:state', () => { resent++; });
  assert.ok((await host.emitWithAck('host:start', {})).ok);
  assert.notEqual(hostView.phase, 'lobby');
  const caughtUp = new Promise((resolve) => sleepy.once('player:state', resolve));
  const behind = await sleepy.emitWithAck('room:sync', { rev: seen.rev });
  assert.equal(behind.joined, true);
  assert.ok(behind.rev > seen.rev);
  const fresh = await caughtUp;
  assert.equal(fresh.phase, hostView.phase, 'the phone gets the round everyone else is on');
  assert.equal(fresh.rev, behind.rev);

  // The host screen catches up the same way.
  const hostAgain = new Promise((resolve) => host.once('host:state', resolve));
  assert.equal((await host.emitWithAck('room:sync', { rev: -1 })).joined, true);
  assert.equal((await hostAgain).rev, hostView.rev);

  // A connection the room doesn't know (never joined, or kicked) is told so.
  assert.deepEqual(await connect().emitWithAck('room:sync', { rev: 1 }), { ok: true, joined: false });
  const kicked = phones[2];
  const gone = new Promise((resolve) => kicked.once('player:kicked', resolve));
  assert.ok((await host.emitWithAck('host:kick', { playerId: hostView.players.find((p) => p.name === 'سعد').id })).ok);
  await gone;
  assert.equal((await kicked.emitWithAck('room:sync', { rev: 1 })).joined, false);
});
