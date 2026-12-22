/* global io, $, h, icon, gameLogo, setTheme, storage, emit, toast */
'use strict';

// «جرّبها لحالك»: one person tries a game with bots. They pick a role, then see
// the room's two real screens (the TV and their phone, each in a frame) under
// one sentence that says what to do now. The bots and the guide are the
// server's (src/practice.js).

const app = $('#app');
const params = new URLSearchParams(location.search);
const socket = io({ autoConnect: false });
const wide = matchMedia('(min-width: 900px)');
const TV_WIDTH = 1280; // on a wide page the TV frame is a real TV layout, scaled down

let games = [];
let game = null; // { id, name, roles }
let role = null;
let room = null; // { code, hostToken, player }
let guide = null;
let view = 'phone'; // the screen shown on a narrow page
let frames = null; // { phone, tv }: the frames' boxes
let starting = false;

const gameOf = (id) => games.find((g) => g.id === id) ?? null;
const createHref = () => `/host?new=1&game=${game.id}`;

function address(roleId) {
  const query = new URLSearchParams({ game: game.id, ...(roleId ? { role: roleId } : {}) });
  history.replaceState(null, '', `/try?${query}`);
}

/* ---------- Picking a game and a role ---------- */

function topbar(...rest) {
  return h('header', { class: 'try-top' },
    h('a', { class: 'btn small', href: game ? `/${game.id}` : '/', 'aria-label': 'رجوع' }, icon('arrow-right'), h('span', {}, 'رجوع')),
    rest);
}

function renderGames() {
  setTheme(null);
  app.replaceChildren(topbar(), h('main', { class: 'try-pick' },
    h('h1', {}, 'أي لعبة تبي تجرّب؟'),
    h('div', { class: 'try-games' }, games.map((g) => h('a', { class: 'try-game', href: `/try?game=${g.id}` }, gameLogo(g.id), h('b', {}, g.name))))));
}

function renderRoles() {
  room = null;
  guide = null;
  frames = null;
  document.body.classList.remove('try-on');
  setTheme(game.id);
  document.title = `جرّب ${game.name} · ألعاب الشلة`;
  address();
  app.replaceChildren(topbar(), h('main', { class: 'try-pick' },
    h('div', { class: 'try-title' }, gameLogo(game.id), h('h1', {}, `جرّب ${game.name}`)),
    h('p', { class: 'try-lead' }, game.roles.length > 2 ? 'اختر دورك. الباقين لاعبين آليين.' : 'اختر كيف تجرّبها. الباقين لاعبين آليين.'),
    h('div', { class: 'try-roles' }, game.roles.map((r) => h('button', { type: 'button', class: `try-role${r.id === 'host' ? ' host' : ''}`, 'data-role': r.id, onclick: () => start(r.id) },
      icon(r.icon), h('b', {}, r.name), h('small', {}, r.about))))));
}

/* ---------- The practice ---------- */

async function start(roleId) {
  if (starting) return;
  starting = true;
  role = roleId;
  const res = await emit(socket, 'practice:create', { game: game.id, role: roleId });
  starting = false;
  if (!res.ok) {
    toast(res.error);
    if (!app.querySelector('.try-role')) renderRoles();
    return;
  }
  room = res;
  guide = null;
  // The frames read this instead of the browser's storage, so a real room saved on this device stays as it is (see storage() in common.js).
  const sound = storage('sound:prefs') ?? {};
  window.practiceSession = {
    tv: { 'herd:host': { code: res.code, hostToken: res.hostToken }, 'sound:prefs': { ...sound, music: false } },
    phone: res.player ? { [`herd:player:${res.code}`]: res.player, 'sound:prefs': { on: false } } : {},
  };
  address(roleId);
  view = res.player ? 'phone' : 'tv';
  renderStage();
  setGuide(res.guide);
}

function frame(kind, title, src) {
  const el = h('iframe', { class: 'try-frame', src, title });
  return h('section', { class: `try-screen ${kind}`, 'data-screen': kind, 'aria-label': title }, h('div', { class: 'try-screen-box' }, el));
}

function renderStage() {
  document.body.classList.add('try-on');
  const code = encodeURIComponent(room.code);
  frames = {
    tv: frame('tv', 'شاشة التلفزيون', '/host?practice=tv'),
    phone: room.player ? frame('phone', 'جوالك', `/play?practice=phone&room=${code}`) : null,
  };
  const tab = (kind, name, ic) => h('button', { type: 'button', class: 'try-tab', role: 'tab', 'data-tab': kind, onclick: () => show(kind) }, icon(ic), ` ${name}`);
  app.replaceChildren(...[
    topbar(
      h('span', { class: 'try-now' }, gameLogo(game.id), h('b', {}, game.name)),
      h('button', { type: 'button', class: 'btn small', onclick: renderRoles }, icon('shuffle'), h('span', {}, 'غيّر الدور'))),
    h('section', { class: 'try-guide', id: 'guide', 'aria-live': 'polite' }),
    frames.phone ? h('div', { class: 'try-tabs', role: 'tablist' }, tab('phone', 'جوالك', 'smartphone'), tab('tv', 'التلفزيون', 'tv')) : null,
    h('main', { class: `try-stage${frames.phone ? '' : ' solo'}` }, frames.tv, frames.phone),
  ].filter(Boolean));
  show(view);
  fit();
}

/** On a narrow page one screen shows at a time; both frames keep running. */
function show(kind) {
  view = kind;
  for (const box of [frames.tv, frames.phone]) box?.classList.toggle('shown', box.dataset.screen === kind);
  for (const tab of app.querySelectorAll('.try-tab')) {
    const on = tab.dataset.tab === kind;
    tab.classList.toggle('on', on);
    tab.setAttribute('aria-selected', String(on));
  }
}

/** The TV frame is drawn at TV size and scaled to its box. */
function fit() {
  if (!frames) return;
  const box = frames.tv.querySelector('.try-screen-box');
  const el = box.firstElementChild;
  if (!wide.matches) {
    el.style.cssText = '';
    return;
  }
  // Taller than 16:9 is fine, narrower than that isn't a TV.
  const width = Math.max(TV_WIDTH, (TV_WIDTH * 9) / 16 * (box.clientWidth / box.clientHeight));
  const scale = box.clientWidth / width;
  el.style.cssText = `width:${width}px;height:${box.clientHeight / scale}px;transform:scale(${scale})`;
}

function guideButtons(g) {
  if (g.done) {
    return [
      h('button', { type: 'button', class: 'btn primary', onclick: renderRoles }, game.roles.length > 2 ? 'جرّب دور ثاني' : 'جرّبها مرة ثانية'),
      h('a', { class: 'btn', href: createHref() }, 'أنشئ غرفة'),
    ];
  }
  return g.buttons.map((b, i) => h('button', {
    type: 'button',
    class: `btn${i === 0 || g.buttons.length > 2 ? ' primary' : ''}`,
    onclick: async (e) => {
      for (const el of e.target.closest('.try-buttons').children) el.disabled = true;
      const res = await socket.timeout(6000).emitWithAck('practice:press', { id: b.id, key: g.key }).catch(() => ({ error: 'الاتصال ضعيف، جرّب مرة ثانية' }));
      if (res.ok) return; // the next guide redraws the buttons
      toast(res.error);
      for (const el of app.querySelectorAll('.try-buttons button')) el.disabled = false;
    },
  }, b.label));
}

function setGuide(next) {
  if (!frames || !next || next.code !== room.code) return;
  const changed = guide?.where !== next.where || guide?.key !== next.key;
  const same = guide && JSON.stringify(guide) === JSON.stringify(next);
  guide = next;
  // Follow the action between the two screens, but only when it moves: the person may be looking at the other one.
  if (changed && next.where && frames[next.where]) show(next.where);
  for (const box of [frames.tv, frames.phone]) box?.classList.toggle('active', !next.done && box.dataset.screen === next.where);
  if (same && !app.querySelector('.try-buttons button:disabled')) return;
  $('#guide').replaceChildren(...[
    h('div', { class: 'try-text' },
      h('span', { class: 'try-role-tag' }, icon(next.role.icon), ` ${next.role.name}`),
      h('p', { class: 'try-say' }, next.say),
      next.tip ? h('p', { class: 'try-tip' }, icon('lightbulb'), ` ${next.tip}`) : null,
      next.said ? h('p', { class: 'try-said' }, h('b', {}, `${next.said.name}: `), next.said.text) : null),
    next.lines.length ? h('ul', { class: 'try-lines' }, next.lines.map((l) => h('li', { class: l.mine ? 'mine' : '' }, h('b', {}, `${l.name}: `), l.text))) : null,
    next.done || next.buttons.length ? h('div', { class: 'try-buttons' }, guideButtons(next)) : null,
  ].filter(Boolean));
  fit();
}

function ended(message) {
  frames = null;
  room = null;
  document.body.classList.remove('try-on');
  app.replaceChildren(topbar(), h('main', { class: 'try-pick' }, h('h1', {}, message),
    h('button', { type: 'button', class: 'btn primary big', onclick: () => start(role) }, 'ابدأ من جديد')));
}

socket.on('practice:guide', setGuide);
socket.on('connect', async () => {
  if (!room) return;
  const res = await emit(socket, 'host:resume', { code: room.code, hostToken: room.hostToken });
  if (!res.ok) ended('انتهت التجربة');
});
new ResizeObserver(fit).observe(document.documentElement);
wide.addEventListener('change', fit);

(async () => {
  socket.connect();
  const res = await fetch('/api/practice').then((r) => r.json()).catch(() => null);
  if (!res) {
    app.replaceChildren(topbar(), h('main', { class: 'try-pick' }, h('h1', {}, 'ما قدرنا نفتح التجربة'), h('a', { class: 'btn primary big', href: location.href }, 'حاول مرة ثانية')));
    return;
  }
  games = res.games;
  game = gameOf(params.get('game'));
  if (!game) renderGames();
  else if (game.roles.some((r) => r.id === params.get('role'))) {
    setTheme(game.id);
    start(params.get('role'));
  } else renderRoles();
})();
