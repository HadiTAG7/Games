'use strict';

// The account pages' API (/api/account/*), the session cookie, and the bank
// pictures (/bank-img/:id.webp). Requests are JSON only, and the cookie is
// SameSite=Lax, so other sites can't make a logged-in browser call these.

const express = require('express');
const { GameError } = require('./errors');
const { hashPassword, checkPassword, sha256, token, USERNAME, MIN_PASSWORD } = require('./accounts');
const banks = require('./banks');
const { GENERAL, categoryList, categoryFor } = require('./market-categories');
const groups = require('./groups');
const { limiter } = require('./limits');
const { NEW } = require('./contrib');

const COOKIE = 'gs_session';
const SESSION_DAYS = 90;

function cookies(header) {
  const out = {};
  for (const part of String(header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/** The account logged in on this browser, from the session cookie (also used for socket handshakes). */
async function accountFromCookie(accounts, cookieHeader) {
  const raw = cookies(cookieHeader)[COOKIE];
  if (!raw || !accounts) return null;
  const session = await accounts.getSession(sha256(raw));
  return session ? accounts.getAccount(session.accountId) : null;
}

/** The account these credentials open, or null. For pages that must know who's there now (not who's logged in on this browser). */
async function checkLogin(accounts, username, password) {
  const found = await accounts.findAccount(String(username ?? '').trim());
  return found && (await checkPassword(String(password ?? ''), found.passwordHash)) ? accounts.getAccount(found.id) : null;
}

async function startSession(accounts, req, res, accountId) {
  const raw = token();
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await accounts.addSession(sha256(raw), accountId, expires);
  res.cookie(COOKIE, raw, { httpOnly: true, sameSite: 'lax', secure: req.secure, expires, path: '/' });
}

/** Turns a bank's items into entries for «أضف أسئلة», so the owner can share it with everyone. */
function shareEntries(bank, { subcategory } = {}) {
  const textOnly = bank.items.filter((i) => !i.img && !i.audio && !i.yt);
  switch (bank.game) {
    case 'seen': return textOnly.map((i) => ({ category: NEW, newName: bank.name, newEmoji: bank.emoji, value: i.value, q: i.q, a: i.a }));
    case 'letters': return textOnly.map(({ q, a }) => ({ q, a }));
    case 'herd':
      if (!subcategory) throw new GameError('اختر القسم اللي تروح له الأسئلة');
      return textOnly.map(({ mode, q, choices, narration, source }) => ({ subcategory, mode, q, choices, narration, source }));
    case 'outsider': return textOnly.map(({ word }) => ({ category: NEW, newName: bank.name, newEmoji: bank.emoji, word }));
    default: throw new GameError(`بنوك «${banks.GAMES[bank.game].name}» ما تنرسل للكل حالياً`);
  }
}

/**
 * accounts: the account store (a promise while it opens); content(): the games' public banks;
 * community: { submit(game, entries, submitter) } for sharing.
 */
/** games(): [{ id, name, emoji }], for naming what each «👥 الشلة» group has played. */
function accountRouter({ accountsReady, content, community, games = () => [] }) {
  const router = express.Router();
  const signupLimit = limiter(5, 60 * 60 * 1000);
  const loginLimit = limiter(10, 15 * 60 * 1000);
  let accounts = null;
  const wrap = (fn) => (req, res, next) => accountsReady.then((store) => {
    accounts = store;
    return fn(req, res);
  }).catch(next);

  router.use(express.json({ limit: '5mb' }));
  router.use((req, res, next) => {
    if (req.method === 'POST' && !req.is('application/json')) return res.status(415).json({ error: 'JSON بس' });
    return next();
  });
  const me = async (req) => accountFromCookie(accounts, req.headers.cookie);
  const mine = (fn) => wrap(async (req, res) => {
    const account = await me(req);
    if (!account) return res.status(401).json({ error: 'سجّل دخول أول' });
    return fn(req, res, account);
  });

  router.get('/me', wrap(async (req, res) => {
    res.json({ account: await me(req), persistent: accounts.persistent });
  }));

  router.post('/signup', wrap(async (req, res) => {
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    if (!USERNAME.test(username)) return res.status(400).json({ error: 'اسم المستخدم من 3 إلى 20 حرف أو رقم (بدون مسافات)' });
    if (password.length < MIN_PASSWORD) return res.status(400).json({ error: `كلمة السر ${MIN_PASSWORD} أحرف على الأقل` });
    if (!signupLimit(req.ip)) return res.status(429).json({ error: 'سويت حسابات كثير، جرّب بعد ساعة' });
    const account = await accounts.createAccount(username, await hashPassword(password));
    if (!account) return res.status(409).json({ error: 'الاسم مأخوذ، اختر اسم ثاني' });
    await startSession(accounts, req, res, account.id);
    return res.json({ account });
  }));

  router.post('/login', wrap(async (req, res) => {
    const username = String(req.body?.username ?? '').trim();
    if (!loginLimit(`${req.ip}:${username.toLowerCase()}`)) return res.status(429).json({ error: 'محاولات كثير، جرّب بعد ربع ساعة' });
    const found = await accounts.findAccount(username);
    if (!found || !(await checkPassword(String(req.body?.password ?? ''), found.passwordHash))) {
      return res.status(401).json({ error: 'اسم المستخدم أو كلمة السر غلط' });
    }
    await startSession(accounts, req, res, found.id);
    return res.json({ account: await accounts.getAccount(found.id) });
  }));

  router.post('/logout', wrap(async (req, res) => {
    const raw = cookies(req.headers.cookie)[COOKIE];
    if (raw) await accounts.deleteSessions({ hash: sha256(raw) });
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  }));

  router.post('/password', mine(async (req, res, account) => {
    const found = await accounts.findAccount(account.username);
    if (!(await checkPassword(String(req.body?.current ?? ''), found.passwordHash))) return res.status(401).json({ error: 'كلمة السر الحالية غلط' });
    const next = String(req.body?.next ?? '');
    if (next.length < MIN_PASSWORD) return res.status(400).json({ error: `كلمة السر ${MIN_PASSWORD} أحرف على الأقل` });
    await accounts.setPassword(account.id, await hashPassword(next));
    return res.json({ ok: true });
  }));

  router.post('/delete', mine(async (req, res, account) => {
    if (!loginLimit(`delete:${req.ip}:${account.id}`)) return res.status(429).json({ error: 'محاولات كثير، جرّب بعد ربع ساعة' });
    const found = await accounts.findAccount(account.username);
    if (!found || !(await checkPassword(String(req.body?.password ?? ''), found.passwordHash))) {
      return res.status(401).json({ error: 'كلمة السر غلط' });
    }
    await accounts.deleteAccount(account.id);
    res.clearCookie(COOKIE, { path: '/' });
    return res.json({ ok: true });
  }));

  router.get('/market', wrap(async (req, res) => {
    const account = await me(req);
    const before = Number(req.query.before ?? 2147483647);
    if (!Number.isSafeInteger(before) || before < 1 || before > 2147483647) return res.status(400).json({ error: 'صفحة غير صالحة' });
    const list = await accounts.marketBanks(account?.id ?? null, {
      category: String(req.query.category ?? '').trim() || null,
      before, limit: 25, game: String(req.query.game ?? '') || null, search: String(req.query.q ?? '').trim().slice(0, 100),
    });
    const page = list.slice(0, 24);
    res.set('Cache-Control', 'private, no-store').json({
      categories: await categoryList(accounts),
      loggedIn: Boolean(account), banks: page, next: list.length > page.length ? page.at(-1).id : null,
      games: Object.entries(banks.GAMES).map(([id, g]) => ({ id, name: g.name, unit: g.unit })),
    });
  }));

  router.post('/market/categories', mine(async (req, res) => {
    const name = await categoryFor(accounts, req.body?.name);
    res.json({ name });
  }));

  router.post('/market/:id/save', mine(async (req, res, account) => {
    const id = Number(req.params.id);
    const saved = req.body?.saved;
    if (typeof saved !== 'boolean' || !Number.isInteger(id) || id <= 0 || id > 2147483647) return res.status(400).json({ error: 'طلب غير صالح' });
    if (!await accounts.setBankSaved(account.id, id, saved)) return res.status(404).json({ error: 'البنك غير متاح للإضافة' });
    res.json({ saved });
  }));

  router.post('/banks/:id/publication', mine(async (req, res, account) => {
    const published = req.body?.published;
    if (typeof published !== 'boolean') return res.status(400).json({ error: 'حدّد حالة النشر' });
    await banks.setPublished(accounts, account.id, req.params.id, published, req.body?.category);
    res.json({ published });
  }));

  router.get('/banks', mine(async (req, res, account) => {
    const list = await accounts.listBanks(account.id);
    res.json({
      categories: await categoryList(accounts),
      banks: list.map((b) => ({ ...banks.summary(b), category: b.category ?? GENERAL, published: Boolean(b.published) })),
      saved: (await accounts.savedBankList(account.id)).map(banks.summary),
      games: Object.entries(banks.GAMES).map(([id, g]) => ({ id, name: g.name, emoji: g.emoji, unit: g.unit, paste: g.paste, prompt: banks.pastePrompt(id) })),
      limits: banks.LIMITS,
    });
  }));

  router.get('/banks/:id', mine(async (req, res, account) => {
    const bank = await accounts.getBank(Number(req.params.id));
    if (!bank || bank.accountId !== account.id) return res.status(404).json({ error: 'ما لقينا البنك' });
    return res.json({
      bank: {
        ...banks.summary(bank),
        items: bank.items.map((i) => ({
          ...i,
          ...(i.img ? { img: `/bank-img/${i.img}.webp` } : {}),
          ...(i.audio ? { audio: `/bank-audio/${i.audio}` } : {}),
        })),
      },
    });
  }));

  const addFromBody = (bankIdOf) => mine(async (req, res, account) => {
    const bankId = bankIdOf(req);
    let game = req.body?.game;
    if (bankId) game = (await accounts.getBank(bankId))?.game;
    const spec = banks.GAMES[game];
    if (!spec) return res.status(400).json({ error: 'اختر اللعبة' });
    const items = Array.isArray(req.body?.items) ? req.body.items : spec.parseText(req.body?.text);
    if (!items.length) return res.status(400).json({ error: 'ما لقينا شي في النص' });
    const out = await banks.addItems(accounts, account.id, { game, bankId, name: req.body?.name, emoji: req.body?.emoji, items }, content()[game] ?? []);
    return res.json(out);
  });
  router.post('/banks', addFromBody(() => null));
  router.post('/banks/:id/items', addFromBody((req) => Number(req.params.id)));

  router.post('/banks/:id/items/:itemId/timing', mine(async (req, res, account) => {
    res.json(await banks.updateItemTiming(accounts, account.id, req.params.id, req.params.itemId, {
      start: req.body?.start,
      duration: req.body?.duration,
    }));
  }));

  router.post('/banks/:id/remove', mine(async (req, res, account) => {
    res.json(await banks.removeItems(accounts, account.id, req.params.id, Array.isArray(req.body?.ids) ? req.body.ids : []));
  }));

  router.post('/banks/:id/rename', mine(async (req, res, account) => {
    res.json(await banks.renameBank(accounts, account.id, req.params.id, req.body?.name));
  }));

  router.post('/banks/:id/delete', mine(async (req, res, account) => {
    res.json(await banks.deleteBank(accounts, account.id, req.params.id));
  }));

  router.post('/banks/:id/share', mine(async (req, res, account) => {
    const bank = await accounts.getBank(Number(req.params.id));
    if (!bank || bank.accountId !== account.id) return res.status(404).json({ error: 'ما لقينا البنك' });
    const entries = shareEntries(bank, { subcategory: req.body?.subcategory });
    if (!entries.length) return res.status(400).json({ error: 'ما فيه أسئلة نصية ترسلها' });
    const out = await community.submit(bank.game, entries, account.username);
    return res.json({ ...out, skipped: bank.items.length - entries.length });
  }));

  // «👥 الشلة»: the groups the account plays with, and the questions each has had.
  router.get('/groups', mine(async (req, res, account) => {
    res.json({ groups: await groups.list(accounts, account.id), games: games(), limits: groups.LIMITS });
  }));

  router.post('/groups', mine(async (req, res, account) => {
    res.json({ group: await groups.create(accounts, account.id, req.body?.name) });
  }));

  router.post('/groups/:id/rename', mine(async (req, res, account) => {
    res.json({ group: await groups.rename(accounts, account.id, req.params.id, req.body?.name) });
  }));

  router.post('/groups/:id/reset', mine(async (req, res, account) => {
    await groups.reset(accounts, account.id, req.params.id);
    res.json({ ok: true });
  }));

  router.post('/groups/:id/delete', mine(async (req, res, account) => {
    await groups.remove(accounts, account.id, req.params.id);
    res.json({ ok: true });
  }));

  router.post('/groups/:id/members', mine(async (req, res, account) => {
    res.json({ member: await groups.addMember(accounts, account.id, req.params.id, req.body?.username) });
  }));

  router.post('/groups/:id/members/:accountId/remove', mine(async (req, res, account) => {
    await groups.removeMember(accounts, account.id, req.params.id, req.params.accountId);
    res.json({ ok: true });
  }));

  router.post('/groups/:id/leave', mine(async (req, res, account) => {
    await groups.leave(accounts, account.id, req.params.id);
    res.json({ ok: true });
  }));

  router.post('/groups/:id/scores/reset', mine(async (req, res, account) => {
    await groups.resetScores(accounts, account.id, req.params.id);
    res.json({ ok: true });
  }));

  router.post('/groups/:id/scores/remove', mine(async (req, res, account) => {
    await groups.removeScore(accounts, account.id, req.params.id, req.body?.name);
    res.json({ ok: true });
  }));

  router.get('/connections', mine(async (req, res, account) => {
    res.json({ connections: await accounts.listConnections(account.id) });
  }));

  router.post('/connections/:clientId/revoke', mine(async (req, res, account) => {
    await accounts.deleteTokens({ accountId: account.id, clientId: req.params.clientId });
    res.json({ ok: true });
  }));

  // AI conversations linked to this account («اربط حسابك» in links.js).
  router.get('/links', mine(async (req, res, account) => {
    res.json({ links: await accounts.listLinks(account.id) });
  }));

  router.post('/links/revoke', mine(async (req, res, account) => {
    await accounts.deleteLinks({ accountId: account.id });
    res.json({ ok: true });
  }));

  router.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err instanceof GameError) return res.status(400).json({ error: err.message });
    console.error('[account]', err);
    return res.status(500).json({ error: 'صار خطأ، جرّب مرة ثانية' });
  });
  return router;
}

/** Bank pictures, by their unguessable id. */
function pictureRoute(accountsReady) {
  return async (req, res, next) => {
    try {
      const store = await accountsReady;
      const data = /^[0-9a-f]{24}$/.test(req.params.id) ? await store.getImage(req.params.id) : null;
      if (!data) return res.status(404).end();
      res.set({ 'content-type': 'image/webp', 'cache-control': 'public, max-age=31536000, immutable' });
      return res.end(data);
    } catch (err) {
      return next(err);
    }
  };
}

/** Bank audio clips, by their unguessable id, with HTTP Range support for mobile seeking. */
function audioRoute(accountsReady) {
  return async (req, res, next) => {
    try {
      const store = await accountsReady;
      const found = /^[0-9a-f]{24}$/.test(req.params.id) ? await store.getAudio(req.params.id) : null;
      if (!found?.data) return res.status(404).end();
      const buf = Buffer.isBuffer(found.data) ? found.data : Buffer.from(found.data);
      const total = buf.length;
      const baseHeaders = {
        'content-type': found.mime || 'audio/mpeg',
        'accept-ranges': 'bytes',
        'cache-control': 'public, max-age=31536000, immutable',
      };
      const range = req.headers.range;
      if (range && /^bytes=\d*-\d*$/.test(range)) {
        const [rawStart, rawEnd] = range.slice(6).split('-');
        const start = rawStart ? Number(rawStart) : Math.max(0, total - Number(rawEnd));
        const end = rawStart && rawEnd ? Math.min(total - 1, Number(rawEnd)) : total - 1;
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
          res.status(416).set({ 'content-range': `bytes */${total}` }).end();
          return;
        }
        const slice = buf.subarray(start, end + 1);
        res.status(206).set({ ...baseHeaders, 'content-range': `bytes ${start}-${end}/${total}`, 'content-length': String(slice.length) });
        res.end(slice);
        return;
      }
      res.set({ ...baseHeaders, 'content-length': String(total) });
      res.end(buf);
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { accountRouter, pictureRoute, audioRoute, accountFromCookie, checkLogin, startSession, cookies, COOKIE };
