/* Shared helpers for the host and player pages. */
'use strict';

const $ = (selector, root = document) => root.querySelector(selector);

/** Tiny DOM builder: h('div', { class: 'x', onclick }, 'text', child). */
function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'html') el.innerHTML = value; // trusted server markup only (QR SVG)
    else if (key === 'value') el.value = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

/* ---------- Icons ---------- */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A line icon from /icons.svg (Lucide), drawn in the text colour: icon('trophy'), icon('crown', 'xl'). */
function icon(name, size = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', size ? `icon ${size}` : 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `/icons.svg#i-${name}`);
  svg.append(use);
  return svg;
}

/** Each game's logo: its icon in a tile of the game's colour. */
const GAME_ICONS = {
  herd: 'users-round',
  time: 'timer',
  seen: 'circle-help',
  letters: 'hexagon',
  outsider: 'venetian-mask',
  mafia: 'drama',
  feud: 'chart-bar-big',
  who: 'pointer',
  truth: 'circle-check-big',
  scam: 'fingerprint',
  top10: 'list-ordered',
  faker: 'clapperboard',
  mystery: 'search',
  scale: 'compass',
  fazaa: 'zap',
  dallal: 'list-ordered',
  auction: 'gavel',
};
function gameLogo(id, size = '') {
  if (GAME_ICONS[id]) {
    return h('span', { class: `game-logo has-art${size ? ` ${size}` : ''}`, 'data-theme': id },
      h('img', { class: 'game-logo-art', src: `/covers/${id}.webp`, alt: '', loading: 'lazy' }));
  }
  return h('span', { class: `game-logo${size ? ` ${size}` : ''}`, 'data-theme': id }, icon('dices'));
}

/** Primary actions shared by the host's compact remote and the player-side host dock. */
function cooperativeRemoteAction(s) {
  const next = { label: 'الجولة الجاية', icon: 'play', event: 'host:next' };
  if (s.gameType === 'fazaa') {
    if (s.phase === 'roundOver') return next;
    if (s.phase === 'playing' && !s.round.waiting) {
      return s.round.hostPaused
        ? { label: 'كمّل الجولة', icon: 'play', action: 'resume' }
        : { label: 'إيقاف مؤقت', icon: 'pause', action: 'pause' };
    }
  }
  if (s.gameType === 'dallal') {
    if (s.phase === 'reveal') return next;
    if (s.phase === 'arrange' && s.round.canSubmit) {
      return { label: s.round.prompt ? 'اعتمد جواب الشلة' : 'اعتمد ترتيب الشلة', icon: 'circle-check', action: 'submit' };
    }
  }
  return null;
}

function dallalChoices(round, send) {
  return h('div', { class: 'actions', role: 'group', 'aria-label': round.prompt }, round.order.map(p => {
    const selected = p.id === round.selected;
    return h('button', { type: 'button', class: 'btn ' + (selected ? 'primary' : 'ghost'),
      disabled: round.paused, 'aria-pressed': String(selected), onclick: () => send('pick', { id: p.id }) },
    selected ? '✓ ' + p.name : p.name);
  }));
}

function dallalRaceBoard(race) {
  return h('section', { class: 'card' },
    h('h1', {}, race.winner ? `فاز الفريق ${race.winner}!` : 'سباق صفّ الدلال'),
    race.winner ? h('p', {}, `أنهى الألغاز الخمسة في ${(race.duration / 1000).toFixed(1)} ثانية`) : null,
    race.teams.map(t => h('section', { class: 'card' },
      h('h2', {}, `الفريق ${t.name} · ${t.solved} / ${race.total}`), h('p', {}, t.members.join('، ')),
      t.lockedUntil ? h('div', {}, 'الفريق متوقف', timerEl(t.lockedUntil)) : null)));
}

/* ---------- Player avatars ---------- */

const AVATAR_ICONS = ['ghost', 'bot', 'flame', 'rocket', 'crown', 'star', 'sparkles', 'gem', 'zap', 'heart', 'compass', 'dices'];
const AVATAR_COLORS = ['#f43f5e', '#fb923c', '#facc15', '#22c55e', '#14b8a6', '#38bdf8', '#6366f1', '#a855f7', '#ec4899', '#84cc16'];
let currentAvatars = {};

function useAvatars(map) {
  currentAvatars = map && typeof map === 'object' ? map : {};
}

function avatarOf(avatarOrId) {
  if (!avatarOrId) return null;
  if (typeof avatarOrId === 'object' && avatarOrId.icon) return avatarOrId;
  return currentAvatars[avatarOrId] ?? null;
}

function avatarBadge(avatarOrId, size = 'sm') {
  const av = avatarOf(avatarOrId);
  if (!av) return null;
  return h('span', {
    class: `av-badge av-${size}`,
    style: `--av-color:${av.color}`,
    'aria-hidden': 'true',
  }, icon(av.icon));
}

/** 1, 2 and 3 in gold, silver and bronze; the rest as plain numbers. */
function rankBadge(rank) {
  return h('span', { class: `rank-badge${rank <= 3 ? ` r${rank}` : ''}` }, rank);
}

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

function toLatinDigits(text) {
  return String(text).replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660)
    .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x06f0);
}

function emit(socket, event, payload) {
  return new Promise((resolve) => socket.emit(event, payload, resolve));
}

/**
 * «جرّبها لحالك» (/try) shows the real TV and phone pages in frames
 * (?practice=tv, ?practice=phone). They keep what they save in memory, starting
 * from what /try gives them, so the room saved on this device isn't touched.
 */
const PRACTICE = (() => {
  const kind = new URLSearchParams(location.search).get('practice');
  if (!kind || window.parent === window) return null;
  try {
    const saved = window.parent.practiceSession?.[kind];
    return saved ? new Map(Object.entries(saved).map(([key, value]) => [key, JSON.stringify(value)])) : null;
  } catch {
    return null; // another site's frame
  }
})();
document.body.classList.toggle('practice', Boolean(PRACTICE));

function storage(key, value) {
  if (PRACTICE) {
    if (value === undefined) return JSON.parse(PRACTICE.get(key) ?? 'null');
    if (value === null) PRACTICE.delete(key);
    else PRACTICE.set(key, JSON.stringify(value));
    return value;
  }
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(key));
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return null;
  }
  return value;
}

let toastTimer;
function toast(message, kind = 'error') {
  let el = $('#toast');
  if (!el) {
    el = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(el);
  }
  el.textContent = message;
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

function connectionBanner(socket) {
  const el = h('div', { class: 'offline', role: 'status', hidden: true });
  document.body.append(el);
  function status(message) {
    el.hidden = !message;
    el.textContent = message || '';
    $('#app').inert = Boolean(message);
  }
  const offline = () => status('انقطع الاتصال، بنحاول نرجعك للغرفة…');
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  return status;
}

/**
 * Keeps a room screen in step with the room. A phone that slept, switched
 * apps or lost its network can look connected while it hears nothing:
 * socket.io only notices after about 45 seconds, so the screen would sit on
 * the previous round while everyone moves on. Every few seconds while the
 * page is in view, and at once when it comes back, the page asks the server
 * whether it has the latest update («room:sync»): a missed one is sent again.
 * No answer means the connection is dead, so it reconnects, and the page's
 * own connect handler takes it back into the room.
 * rev() is the rev of the last state drawn; inRoom() says whether the page is in a room.
 */
const SYNC_EVERY_MS = 5000;
const SYNC_WAIT_MS = 5000;
function stayInSync(socket, { rev, inRoom }) {
  let checking = false;
  let lastRejoin = 0;
  const reconnect = () => {
    socket.disconnect();
    socket.connect();
  };
  async function check() {
    if (checking || document.hidden || !socket.connected || !inRoom()) return;
    checking = true;
    try {
      const res = await socket.timeout(SYNC_WAIT_MS).emitWithAck('room:sync', { rev: rev() ?? null });
      // The room forgot this connection (say, it dropped and came back as a new one): join again, at most twice a minute.
      if (res?.ok && res.joined === false && inRoom() && Date.now() - lastRejoin > 30000) {
        lastRejoin = Date.now();
        reconnect();
      }
    } catch {
      if (socket.connected) reconnect();
    } finally {
      checking = false;
    }
  }
  setInterval(check, SYNC_EVERY_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  window.addEventListener('pageshow', check);
  window.addEventListener('online', check);
  window.addEventListener('focus', check);
  return check;
}

function dressRoomHeader(app, state, player = false) {
  app.dataset.phase = state.phase;
  const brand = app.querySelector('.topbar .brand');
  if (!brand || brand.querySelector('.game-logo')) return;
  brand.prepend(gameLogo(state.gameType));
  if (player) brand.append(h('small', { class: 'room-number' }, 'غرفة ', state.code));
}

/** Dresses the page in a game's colours ([data-theme] in style.css); null goes back to the plain look. */
function setTheme(gameType) {
  if ((document.body.dataset.theme ?? null) === (gameType ?? null)) return;
  if (gameType) document.body.dataset.theme = gameType;
  else delete document.body.dataset.theme;
  const bg = getComputedStyle(document.body).getPropertyValue('--bg').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
}

/* ---------- Motion ---------- */

let pendingDraw = null; // a swap waiting for its first frame draws whatever is newest
let motionToken = 0;
const canAnimate = () => Boolean(document.startViewTransition) && !document.hidden
  && !matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Draws a screen. With a kind ('start', 'next' or 'final', styled under
 * [data-motion] in style.css) the new screen slides in over the old one;
 * without one, or where the browser can't or the player asked for less
 * motion, it just draws.
 */
function showScreen(draw, kind = null) {
  if (pendingDraw) {
    pendingDraw = draw;
    return;
  }
  if (!kind || !canAnimate()) {
    draw();
    return;
  }
  pendingDraw = draw;
  const token = ++motionToken;
  const root = document.documentElement;
  const done = () => { if (motionToken === token) delete root.dataset.motion; };
  const run = () => {
    if (!pendingDraw) return;
    const latest = pendingDraw;
    pendingDraw = null;
    try {
      latest();
    } catch (err) {
      setTimeout(() => { throw err; }); // still reaches the console instead of the transition's promise
    }
  };
  root.dataset.motion = kind;
  let transition;
  try {
    transition = document.startViewTransition(run);
  } catch {
    run();
    done();
    return;
  }
  setTimeout(run, 1000); // the browser always calls run; this only makes sure the screen can never get stuck
  transition.ready.catch(() => {});
  transition.finished.then(done, done);
}

/** How one scene ("game:phase:round") moves to the next. */
function motionKind(prevScene, phase) {
  if (phase === 'final') return 'final';
  if (prevScene.split(':')[1] === 'lobby' && phase !== 'lobby') return 'start';
  return 'next';
}

/** Numbers marked data-bump="key" pop when their value changes from one draw to the next. */
const bumpValues = new Map();
function bumpChanges(root = document) {
  root.querySelectorAll('[data-bump]').forEach((el) => {
    const key = el.dataset.bump;
    const value = el.textContent;
    if (bumpValues.has(key) && bumpValues.get(key) !== value) {
      el.classList.remove('bump');
      void el.offsetWidth; // restart the animation
      el.classList.add('bump');
    }
    bumpValues.set(key, value);
  });
}

// Countdowns follow the server clock so every screen shows the same number.
let clockOffset = 0;
function syncClock(serverTime) {
  if (serverTime) clockOffset = serverTime - Date.now();
}
const serverNow = () => Date.now() + clockOffset;
function secondsLeft(endsAt) {
  return Math.max(0, Math.ceil((endsAt - serverNow()) / 1000));
}
function timerEl(endsAt) {
  if (!endsAt) return null;
  return h('div', { class: 'timer', 'data-ends': endsAt }, secondsLeft(endsAt));
}
setInterval(() => {
  let lowest = null;
  document.querySelectorAll('[data-ends]').forEach((el) => {
    const left = secondsLeft(Number(el.dataset.ends));
    el.textContent = left;
    el.classList.toggle('urgent', left <= 5);
    if (left > 0 && left <= 5) lowest = Math.min(lowest ?? left, left);
  });
  globalThis.sfx?.countdown(lowest);
}, 250);

const GAME_NAME = 'عقلية القطيع';

const MODES = {
  same: {
    name: 'مع القطيع',
    icon: 'users-round',
    goal: 'جاوب نفس جواب الأغلبية',
    prompt: 'اكتب الجواب اللي تتوقع الأغلبية تكتبه',
    winLabel: 'الأغلبية',
    winnersTitle: 'جواب الأغلبية',
    noWinners: 'ما فيه أغلبية هالمرة',
  },
  different: {
    name: 'عكس القطيع',
    icon: 'sparkles',
    goal: 'جاوب جواب صحيح ما أحد غيرك يقوله',
    prompt: 'اكتب جواب صحيح تتوقع ما أحد غيرك بيكتبه',
    winLabel: 'انفرد فيه',
    winnersTitle: 'الأجوبة اللي ما تكررت',
    noWinners: 'ما أحد انفرد بجوابه هالمرة',
  },
};

function categoryTag(category) {
  if (!category) return null;
  return h('div', { class: 'category-tag' },
    `${category.name}`, category.sub ? ` · ${category.sub}` : null);
}

function herdReading(reading) {
  if (!reading) return null;
  return h('figure', { class: 'herd-reading' },
    h('p', {}, reading.text),
    h('figcaption', {}, reading.source));
}

function lastVoteBanner(lastVote) {
  if (!lastVote) return null;
  const detail = lastVote.decidedBy === 'host'
    ? `تعادل ${lastVote.keep}–${lastVote.reject} وقرر المضيف`
    : `${lastVote.reject} رفض · ${lastVote.keep} قبول`;
  return h('div', { class: `banner ${lastVote.rejected ? 'bad' : 'good'}` },
    icon('vote'), ' الجواب «', h('b', {}, lastVote.text), `» ${lastVote.rejected ? 'انرفض' : 'انقبل'} (${detail})`);
}

function standingsList(rows, { highlightId = null, showGain = true } = {}) {
  return h('ol', { class: 'standings' }, rows.map((row) => h('li', { class: row.id === highlightId ? 'me' : null },
    h('span', { class: 'rank' }, row.score > 0 ? rankBadge(row.rank) : row.rank),
    h('span', { class: 'name' }, avatarBadge(row.avatar || row.id, 'sm'), ' ', row.name),
    showGain && row.gained ? h('span', { class: row.gained < 0 ? 'gain loss' : 'gain', dir: 'ltr' }, `${row.gained > 0 ? '+' : ''}${row.gained}`) : null,
    h('span', { class: 'score', 'data-bump': `score-${row.id}` }, row.score),
  )));
}

/* ---------- The podium ---------- */

// Games that end with one winner; the team games crown a team instead.
const PODIUM_GAMES = ['herd', 'outsider', 'who', 'truth', 'scam', 'top10', 'faker', 'mystery', 'scale', 'auction'];
const PODIUM_FIRST_MS = 2100; // third steps up, then second, then first (.podium in style.css)

/** The end of a game on the TV: the best three step up, the last to appear being the winner; the rest are listed below. */
function podiumFinal(rows, { note = null } = {}) {
  const best = rows.filter((row) => row.rank <= 3 && row.score > 0);
  if (!best.length) {
    return [h('div', { class: 'trophy' }, icon('handshake')), h('h1', { class: 'winner-name' }, 'محد كسب نقاط'),
      standingsList(rows, { showGain: false })];
  }
  const rest = rows.filter((row) => !best.includes(row));
  const names = (list) => list.map((row) => row.name).join(' و');
  const first = best.filter((row) => row.rank === 1);
  const step = (rank) => {
    const here = best.filter((row) => row.rank === rank);
    if (!here.length) return null;
    return h('li', { class: `podium-place p${rank}`, 'aria-label': `المركز ${rank}: ${names(here)}` },
      h('div', { class: 'podium-who' },
        rank === 1 ? h('span', { class: 'podium-crown' }, icon('crown')) : null,
        h('div', { class: 'podium-avatars' }, here.slice(0, 4).map((row) => avatarBadge(row.avatar || row.id, 'xl')
          ?? h('span', { class: 'av-badge av-xl' }, icon('user-round')))),
        h('b', {}, names(here))),
      h('div', { class: 'podium-step' }, h('span', { class: 'podium-rank' }, rank), h('small', {}, pointsText(here[0].score))));
  };
  return [
    h('div', { class: 'podium-confetti' }, confetti()),
    h('h1', { class: 'winner-name podium-title' }, first.length > 1 ? `تعادل! ${names(first)}` : `${names(first)} فاز باللعبة`),
    note ? h('p', { class: 'muted center podium-title' }, note) : null,
    // The page reads right to left: second, first, third.
    h('ol', { class: 'podium' }, [2, 1, 3].map(step)),
    rest.length ? h('div', { class: 'podium-rest' }, standingsList(rest, { showGain: false })) : null,
  ];
}

/** The winning team's players, stepping up one by one. */
function teamHeroes(players) {
  if (!players?.length) return null;
  return h('ul', { class: 'team-heroes' }, players.map((p, i) => h('li', { style: `--i:${i}` },
    avatarBadge(p.avatar || p.id, 'xl') ?? h('span', { class: 'av-badge av-xl' }, icon('user-round')), h('b', {}, p.name))));
}

/** How a game is played: a few short lines, and «جرّبها لحالك» for whoever wants to see it. */
function shortRules(game, ...lines) {
  return h('div', { class: 'short-rules' },
    h('ul', { class: 'rules-list' }, lines.flat().filter(Boolean).map((line) => h('li', {}, line))),
    // A new tab, so the room stays open behind it.
    h('a', { class: 'btn small try-link', href: `/try?game=${game}`, target: '_blank' }, icon('gamepad-2'), ' جرّبها لحالك'));
}

/** «المزاد» for the lobby on both screens. */
function auctionRules() {
  return shortRules('auction',
    'زايد بالسر: كم جواب تقدر تقول في 30 ثانية؟',
    'أعلى رقم يلعب: يوفّي وياخذ 100 على كل جواب، وإلا يخسرها.',
    'الباقين يتوقعون: يقدر ولا لا؟ التوقع الصحيح بـ100.',
  );
}

function rulesList(mode = 'same') {
  const different = mode === 'different';
  return shortRules('herd',
    different ? 'اكتب جواب صحيح ما تتوقع أحد غيرك يكتبه.' : 'اكتب الجواب اللي تتوقع أغلبهم بيكتبونه.',
    'راهن برقم من 1 إلى 15، وكل رقم مرة وحدة.',
    different ? 'محد كتب جوابك؟ تاخذ رقمك. تكرر؟ يروح عليك.' : 'مع الأغلبية؟ تاخذ رقمك. وإلا يروح عليك.',
  );
}

/* ---------- «بطل السهرة» ---------- */

/** «نقطة وحدة», «نقطتين», «3 نقاط», «11 نقطة». */
function pointsText(n) {
  if (n < 0) return `\u2066−${-n}\u2069 نقطة`; // the minus stays in front, in Arabic text too
  if (n === 1) return 'نقطة وحدة';
  if (n === 2) return 'نقطتين';
  return n >= 3 && n <= 10 ? `${n} نقاط` : `${n} نقطة`;
}

/** «مرة», «مرتين», «3 مرات», «11 مرة». */
function timesText(n) {
  if (n === 1) return 'مرة';
  if (n === 2) return 'مرتين';
  return n >= 3 && n <= 10 ? `${n} مرات` : `${n} مرة`;
}

function nightList(rows, { meId = null, limit = 10 } = {}) {
  return h('ol', { class: 'standings night-list' }, rows.slice(0, limit).map((row) => h('li', { class: row.id === meId ? 'me' : null },
    h('span', { class: 'rank' }, rankBadge(row.rank)),
    h('span', { class: 'name' }, avatarBadge(row.avatar || row.id, 'sm'), ' ', row.name),
    row.wins ? h('span', { class: 'night-wins', title: 'عدد مرات الفوز' }, icon('medal'), ` ${row.wins}`) : null,
    h('span', { class: 'score', 'data-bump': `night-${row.id}` }, row.points),
  )));
}

/** The champion of the night, full screen on the host and every phone. */
function crownOverlay(night, { meId = null, onClose = null, onLeave = null } = {}) {
  const champions = night.standings.filter((row) => row.rank === 1);
  const mine = champions.some((row) => row.id === meId);
  return h('div', { class: 'crown-overlay', id: 'crown', role: 'dialog', 'aria-label': 'بطل السهرة' },
    confetti(),
    h('div', { class: 'crown-box' },
      h('div', { class: 'crown-emoji' }, icon('crown')),
      h('p', { class: 'crown-kicker' }, champions.length > 1 ? 'أبطال السهرة' : 'بطل السهرة'),
      champions.length === 1 ? h('div', { class: 'crown-av' }, avatarBadge(champions[0].avatar || champions[0].id, 'lg')) : null,
      h('h1', {}, mine ? ['أنت بطل السهرة! ', icon('party-popper')] : champions.map((row) => row.name).join(' و')),
      h('p', { class: 'muted' }, `${pointsText(champions[0].points)}${champions[0].wins ? ` · فاز ${timesText(champions[0].wins)}` : ''}`),
      nightList(night.standings, { meId, limit: 6 }),
      onClose ? h('button', { class: 'btn primary big', onclick: onClose }, 'رجوع للغرفة') : null,
      onLeave ? h('button', { class: 'btn', onclick: onLeave }, 'مغادرة الغرفة') : null,
    ),
  );
}

/** Shows or hides the champion screen to match the room. */
function syncCrown(night, options) {
  const old = document.getElementById('crown');
  const key = night.crowned ? JSON.stringify(night.standings) : null;
  if (old && old.dataset.key === key) return false;
  old?.remove();
  if (!key) return false;
  const overlay = crownOverlay(night, options);
  overlay.dataset.key = key;
  document.body.append(overlay);
  return !old;
}

function confetti() {
  const colors = ['#ffd23f', '#2fe0a0', '#ff5d7d', '#7cc8ff', '#c792ff'];
  return h('div', { class: 'confetti', 'aria-hidden': 'true' }, range(1, 40).map((i) => h('span', {
    style: `left:${Math.random() * 100}%;background:${colors[i % colors.length]};`
      + `animation-delay:${(Math.random() * 3).toFixed(2)}s;animation-duration:${(3 + Math.random() * 3).toFixed(2)}s`,
  })));
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
