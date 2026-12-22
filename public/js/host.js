/* global dressRoomHeader, resumeRoom, io, $, h, emit, storage, toast, connectionBanner, stayInSync, syncClock, setTheme, sfx, nightList, syncCrown, TEAM_ORDER, TEAM_INFO, otherTeam, teamLabel, useTeamNames,
   showScreen, motionKind, bumpChanges, icon, teamDot, gameLogo, Tv */
'use strict';

// The host page shell: connection, room session, the shared lobby pieces
// (join QR, game picker) and dispatch to the current game's screens, which
// host-herd.js and host-time.js register in HOST_GAMES.

// Connect once every game's screens have loaded.
const socket = io({ autoConnect: false });
document.addEventListener('DOMContentLoaded', () => socket.connect());
const app = $('#app');
const SESSION_KEY = 'herd:host';
const REMOTE_KEY = 'host:remote'; // this device is the host's phone («ريموت الهوست»)
const PLAY_REMOTE_KEY = 'host:play-remote'; // saved remote token when host plays on /play with embedded remote bar
const HOST_GAMES = {};
const homeLink = h('a', { class: 'btn small', href: '/' }, 'الرئيسية');
const cancelGameButton = h('button', {
  type: 'button', class: 'btn small',
  onclick: () => {
    if (confirm('تلغي القيم للجميع؟ بترجعون لنفس الغرفة بدون احتساب نتيجة هالقيم.')) act('host:restart');
  },
}, 'إلغاء القيم');

let state = null;
let info = null; // { code, hostToken, joinUrl, qrSvg, remoteUrl, remoteQrSvg }
let renderedKey = null;
let lastScreenKey = '';
let lastScene = null; // "game:phase:round": a new one slides in
let remoteFullView = false;
const params = new URLSearchParams(location.search);
let forceNew = params.has('new');
let initialGame = forceNew ? params.get('game') : null;
if (forceNew) {
  storage(REMOTE_KEY, null);
  history.replaceState(null, '', location.pathname);
}
// «ريموت الهوست»: this device joins the host's room as a remote control pad.
const remoteLink = params.get('code') && params.get('token') ? { code: params.get('code'), hostToken: params.get('token') } : null;
if (remoteLink) {
  storage(SESSION_KEY, remoteLink);
  if (params.has('remote')) storage(REMOTE_KEY, true);
  history.replaceState(null, '', location.pathname); // don't leave the host key in the address bar
}
/** Is this device acting as the host's remote control rather than the big TV screen? */
const requestedRemote = Boolean(remoteLink && params.has('remote')) || Boolean(storage(REMOTE_KEY));
const isRemote = () => info?.isRemote ?? requestedRemote;
const majlis = Majlis.mount({ isTV: () => !isRemote() });
let hostAttached = false;
socket.on('disconnect', () => {
  hostAttached = false;
  majlis.update(null);
});
function exitRemote() {
  storage(REMOTE_KEY, null);
  storage(SESSION_KEY, null);
  storage(PLAY_REMOTE_KEY, null);
  location.href = '/';
}
function playWithRemote() {
  if (!info?.code || !info?.hostToken) return;
  storage(PLAY_REMOTE_KEY, { code: info.code, hostToken: info.hostToken });
  location.href = `/play?room=${encodeURIComponent(info.code)}`;
}
function setRemoteFullView(on) {
  remoteFullView = Boolean(on);
  renderedKey = null;
  render();
}
document.body.classList.toggle('is-remote', isRemote());
if (initialGame) setTheme(initialGame); // the game page's colours carry on while the room opens

const roomStatus = connectionBanner(socket);
stayInSync(socket, { rev: () => state?.rev, inRoom: () => Boolean(info && state && hostAttached) });
if (!isRemote()) {
  sfx.dock({ withMusic: true });
  sfx.timerTicks = true; // the big screen ticks through the last seconds
}

socket.on('connect', async () => {
  const saved = info ? { code: info.code, hostToken: info.hostToken } : forceNew ? null : storage(SESSION_KEY);
  const connection = socket.id;
  roomStatus(saved ? 'نرجعك للغرفة…' : 'نجهّز الغرفة…');
  const res = saved
    ? await resumeRoom(socket, 'host:resume', saved)
    : await emit(socket, 'host:create', { gameType: initialGame });
  if (!res || !socket.connected || socket.id !== connection) return;
  if (!res.ok) {
    if (res.sessionExpired && storage(SESSION_KEY)?.hostToken === saved?.hostToken) {
      storage(SESSION_KEY, null);
      storage(REMOTE_KEY, null);
    }
    socket.disconnect();
    roomStatus();
    app.replaceChildren(h('main', { class: 'narrow card center' },
      h('h1', {}, res.error), homeLink,
      !isRemote() && h('a', { class: 'btn primary big', href: '/host?new=1' }, 'افتح غرفة جديدة')));
    return;
  }
  roomStatus();
  forceNew = false;
  initialGame = null;
  if (!info || info.code !== res.code) renderedKey = null;
  info = res;
  hostAttached = true;
  storage(SESSION_KEY, { code: res.code, hostToken: res.hostToken });
  render();
});

socket.on('host:state', (next) => {
  const prev = state;
  state = next;
  syncClock(next.serverTime);
  announceGamePick(prev, next);
  if (next.gameType !== 'seen' && typeof BlindAudio !== 'undefined') BlindAudio.stopAll();
  render();
  playSounds(prev, next);
});

socket.on('host:audio-cmd', ({ action }) => {
  if (!isRemote() && typeof BlindAudio !== 'undefined') BlindAudio.handleCommand(action);
});

async function act(event, payload) {
  const res = await emit(socket, event, payload);
  if (!res.ok) toast(res.error);
  return res;
}

function render() {
  if (!state || !info || state.code !== info.code) return;
  majlis.update(hostAttached ? state : null);
  // A new phase or round slides in; switching games inside the lobby swaps instantly with no freeze.
  const scene = `${state.gameType}:${state.phase}:${state.roundNumber ?? ''}`;
  const prev = lastScene;
  lastScene = scene;
  const lobbySwitch = prev && prev.split(':')[1] === 'lobby' && state.phase === 'lobby';
  showScreen(drawRoom, !lobbySwitch && prev && prev !== scene ? motionKind(prev, state.phase) : null);
}

function mountRemoteLobbyChrome() {
  let bar = app.querySelector('.rm-lobby-bar');
  if (!bar) {
    bar = h('div', { class: 'rm-lobby-bar' },
      h('span', { class: 'rm-badge' }, icon('smartphone'), ' ريموت الهوست'),
      h('span', { class: 'pill' }, 'غرفة ', h('b', { id: 'rm-lobby-code' })),
      h('button', {
        type: 'button',
        class: 'btn small',
        title: 'العب معهم بنفس الجوال مع شريط تحكم الهوست',
        onclick: playWithRemote,
      }, icon('gamepad-2'), ' العب معهم'),
      h('button', {
        type: 'button',
        class: 'btn small primary',
        id: 'rm-lobby-start',
        onclick: () => document.getElementById('start')?.click(),
      }, icon('play'), ' ابدأ'),
      h('button', {
        type: 'button',
        class: 'btn small ghost',
        title: 'إنهاء وضع الريموت',
        onclick: () => { if (confirm('تطلع من وضع الريموت؟')) exitRemote(); },
      }, icon('log-out')),
    );
    app.prepend(bar);
  }
  const codeEl = bar.querySelector('#rm-lobby-code');
  if (codeEl) codeEl.textContent = state.code;
  const startBtn = document.getElementById('start');
  const quickStart = bar.querySelector('#rm-lobby-start');
  if (quickStart && startBtn) quickStart.disabled = Boolean(startBtn.disabled);
}

function mountRemoteBackPill() {
  if (app.querySelector('.rm-back-bar')) return;
  app.prepend(h('div', { class: 'rm-back-bar' },
    h('button', {
      type: 'button',
      class: 'btn small primary',
      onclick: () => setRemoteFullView(false),
    }, icon('smartphone'), ' رجوع لوضع الريموت'),
    h('button', {
      type: 'button',
      class: 'btn small',
      onclick: playWithRemote,
    }, icon('gamepad-2'), ' العب معهم'),
    h('button', {
      type: 'button',
      class: 'btn small ghost',
      onclick: () => { if (confirm('تطلع من وضع الريموت؟')) exitRemote(); },
    }, icon('log-out'), ' إنهاء الريموت'),
  ));
}

function attachLobbyAvatars() {
  const list = document.getElementById('players');
  if (!list || !Array.isArray(state.players)) return;
  const items = list.querySelectorAll(':scope > li.chip');
  items.forEach((li, i) => {
    if (li.querySelector('.av-badge')) return;
    const player = state.players[i];
    const badge = player && avatarBadge(player.avatar || player.id, 'xs');
    if (badge) li.prepend(badge);
  });
}

function drawRoom() {
  if (!state || !info || state.code !== info.code) return;
  const ui = HOST_GAMES[state.gameType];
  if (!ui) {
    // A new game was deployed while this tab had an older host.html open; reload once to fetch its script.
    const reloadKey = `alshilla:reload:${state.gameType}`;
    if (!sessionStorage.getItem(reloadKey)) {
      sessionStorage.setItem(reloadKey, '1');
      location.reload();
    } else {
      toast('حدّث الصفحة عشان تشتغل اللعبة الجديدة');
    }
    return;
  }
  const game = state.games.find((g) => g.id === state.gameType);
  const remote = isRemote();
  document.body.classList.toggle('is-remote', remote);
  document.title = remote ? `${game.name} · ريموت الهوست` : `${game.name} · المضيف`;
  setTheme(state.gameType);
  useTeamNames(state.settings?.teamNames);
  useAvatars(state.avatars);

  if (state.gamePick) {
    renderedKey = null;
    app.replaceChildren(h('main', { class: 'narrow' }, gamePickCard(state, true, act)));
    Tv.dress();
    return;
  }

  // Remote pad mode during active gameplay & final (unless host switched to Full Screen view).
  if (remote && state.phase !== 'lobby' && !remoteFullView && typeof window.renderHostRemote === 'function') {
    renderedKey = null;
    app.classList.add('calm');
    Tv.dress();
    window.renderHostRemote();
    if (state.phase === 'final') app.querySelector('main').append(gamePickCard(state, true, act));
    syncCrown(state.night, { onClose: () => act('host:night-crown', { on: false }) });
    return;
  }

  // Switching a bank on or off redraws the lobby, since it changes the categories; so does picking the group.
  const banks = state.myBanks ? `${state.myBanks.loggedIn}:${state.myBanks.list.map((b) => `${b.id}${b.on ? '+' : ''}`).join('.')}` : '';
  const group = state.myGroup ? `${state.myGroup.loggedIn}:${state.myGroup.current?.id ?? ''}:${state.myGroup.list.map((g) => g.id).join('.')}` : '';
  // A game can ask for a fresh lobby when a setting changes its layout.
  const key = `${state.gameType}:${state.phase}:${banks}:${group}:${ui.lobbyKey?.() ?? ''}`;
  // The lobby holds form fields, so keep it and only refresh what changed.
  if (state.phase === 'lobby' && renderedKey === key) {
    ui.updateLobby();
  } else {
    renderedKey = key;
    // Only animate cards the first time a screen appears, not on every update.
    const screenKey = `${key}:${state.roundNumber}`;
    app.classList.toggle('calm', screenKey === lastScreenKey);
    lastScreenKey = screenKey;
    ui.render();
    if (state.phase === 'lobby') ui.updateLobby();
  }
  if (state.phase === 'lobby') attachLobbyAvatars();
  if (['lobby', 'final'].includes(state.phase) && !app.querySelector('.game-pick-card')) {
    const picker = app.querySelector('.game-picker');
    const card = gamePickCard(state, true, act);
    if (picker) picker.after(card);
    else app.querySelector('main')?.append(card);
  }
  dressRoomHeader(app, state);
  const online = app.querySelector('.lobby-online');
  if (online) online.textContent = 'المتصلون الآن · ' + state.players.filter(p => p.connected).length;
  const topbar = app.querySelector('.topbar');
  if (topbar) {
    if (!remote && info?.remoteQrSvg) {
      let rbtn = topbar.querySelector('.remote-btn');
      const live = Boolean(state.remoteConnected);
      if (!rbtn) {
        rbtn = remoteButton();
        topbar.append(rbtn);
      }
      rbtn.classList.toggle('connected', live);
      const labelEl = rbtn.querySelector('.rm-btn-label');
      if (labelEl) labelEl.textContent = live ? ' ريموت متصل' : ' ريموت الهوست';
    }
    const roomAction = ['lobby', 'final'].includes(state.phase) ? homeLink : cancelGameButton;
    if (!roomAction.isConnected) topbar.append(roomAction);
  }
  if (remote && state.phase === 'lobby') mountRemoteLobbyChrome();
  else if (remote && remoteFullView) mountRemoteBackPill();
  placeNightCard();
  Tv.dress();
  bumpChanges(app);
  syncCrown(state.night, { onClose: () => act('host:night-crown', { on: false }) });
  if (!remote) sfx.music(state.phase === 'lobby' && !state.night.crowned);
}

/** Sounds for what just changed; each game adds its own through HOST_GAMES[id].sounds. */
function playSounds(prev, next) {
  if (isRemote()) return;
  if (!prev || prev.code !== next.code) return;
  if (!prev.night.crowned && next.night.crowned) {
    sfx.play('crown');
    return;
  }
  if (prev.gameType !== next.gameType) return;
  if (next.phase === 'lobby' && next.playerCount > prev.playerCount) sfx.play('join');
  if (prev.phase !== 'final' && next.phase === 'final') {
    if (PODIUM_GAMES.includes(next.gameType) && next.standings.some((row) => row.score > 0)) {
      sfx.play('drumroll'); // the podium fills from third to first
      setTimeout(() => { if (state.phase === 'final') sfx.play('win'); }, PODIUM_FIRST_MS);
    } else sfx.play('win');
    return;
  }
  HOST_GAMES[next.gameType]?.sounds?.(prev, next);
}

/* ---------- «بطل السهرة» ---------- */

function nightCard() {
  const rows = state.night.standings;
  if (!rows.length) return null;
  const final = state.phase === 'final';
  return h('section', { class: `card night-card${final ? ' compact' : ''}`, id: 'night-card' },
    h('div', { class: 'field-head' },
      h('h2', {}, final ? [icon('trophy'), ' بطل السهرة لين الحين'] : [icon('trophy'), ' بطل السهرة']),
      final ? null : h('button', {
        type: 'button',
        class: 'link-btn small',
        onclick: () => { if (confirm('تصفّر نقاط بطل السهرة لكل اللاعبين؟')) act('host:night-reset'); },
      }, 'صفّر'),
    ),
    h('p', { class: 'hint' }, 'كل لعبة تخلص تضيف نقاط: الفايز 3، والثاني 2، والثالث 1. وفي ألعاب الفرق، كل الفريق الفايز ياخذ 3.'),
    nightList(rows, { limit: final ? 5 : 10 }),
    h('button', { type: 'button', class: 'btn big night-crown-btn', onclick: () => act('host:night-crown', { on: true }) },
      icon('crown'), ' أعلن بطل السهرة'),
  );
}

/** Keeps the «بطل السهرة» card at the end of the lobby and final screens. */
function placeNightCard() {
  const main = app.querySelector('main');
  const old = $('#night-card');
  const card = main && ['lobby', 'final'].includes(state.phase) ? nightCard() : null;
  if (old && card && old.isEqualNode(card)) return;
  old?.remove();
  if (card) main.append(card);
}

/* ---------- Shared pieces ---------- */

function field(label, control) {
  return h('label', { class: 'field' }, h('span', {}, label), control);
}

function joinCard() {
  return h('section', { class: 'card join-card' },
    h('span', { class: 'lobby-online', role: 'status' }),
    h('h2', {}, 'امسحوا الرمز وادخلوا'),
    h('div', { class: 'qr', html: info.qrSvg }),
    h('div', { class: 'big-code' }, h('small', {}, 'أو ادخلوا برقم الغرفة'), h('b', {}, state.code)),
    h('button', { class: 'btn', title: info.joinUrl, onclick: copyLink }, icon('smartphone'), ' نسخ رابط الغرفة'),
  );
}

function gamePicker() {
  const current = state.games.find(game => game.id === state.gameType);
  const choices = h('div', { class: 'game-picker', role: 'radiogroup', 'aria-label': 'اللعبة' },
    state.games.map((game) => h('button', {
      type: 'button',
      class: `game-option${game.id === state.gameType ? ' picked' : ''}`,
      role: 'radio',
      'aria-checked': String(game.id === state.gameType),
      onclick: () => { if (game.id !== state.gameType) act('host:game-type', { gameType: game.id }); },
    }, gameLogo(game.id), h('b', {}, game.name))));
  return h('details', { class: 'room-switch' },
    h('summary', {}, gameLogo(current.id), h('b', {}, current.name),
      h('span', {}, 'تغيير أو تصويت ', icon('dices'))),
    choices);
}

function kick(player) {
  if (confirm(`تطرد ${player.name} من الغرفة؟`)) act('host:kick', { playerId: player.id });
}

function kickButton(player) {
  return h('button', {
    class: 'x',
    title: `طرد ${player.name}`,
    'aria-label': `طرد ${player.name}`,
    onclick: (e) => { e.stopPropagation(); kick(player); },
  }, '×');
}

/** In place of the QR code when nobody plays on a phone («📺 بدون جوالات»): the two teams' names. */
function noPhonesCard(text) {
  const names = state.settings.teamNames;
  return h('section', { class: 'card join-card sj-nophones' },
    h('h2', {}, icon('tv'), ' بدون جوالات'),
    h('p', { class: 'muted' }, text),
    TEAM_ORDER.map((team, i) => h('label', { class: `field sj-team-name ${team}` },
      h('span', {}, teamDot(team), `اسم الفريق ${i ? 'الثاني' : 'الأول'}`),
      h('input', {
        id: `team-name-${team}`,
        maxlength: 20,
        value: names[team],
        placeholder: TEAM_INFO[team].name,
        onchange: (e) => act('host:settings', { teamNames: { [team]: e.target.value } }),
      }))),
    h('button', { type: 'button', class: 'link-btn', onclick: () => act('host:settings', { phones: true }) }, icon('smartphone'), ' نلعب بالجوالات'),
  );
}

/**
 * «ريموت الهوست»: a QR code that opens a dedicated thumb-friendly remote control
 * on the host's own phone. Works across all 13 games and lets the host toggle
 * answer visibility freely (safe even if the host is playing too).
 */
async function copyRemoteLink() {
  if (!info?.remoteUrl) return;
  try {
    await navigator.clipboard.writeText(info.remoteUrl);
    toast('انتسخ رابط الريموت', 'ok');
  } catch {
    toast(info.remoteUrl, 'ok');
  }
}

function remoteButton() {
  return h('button', {
    type: 'button',
    class: 'btn small remote-btn',
    onclick: () => {
      document.getElementById('remote-modal')?.remove();
      const close = () => modal.remove();
      const modal = h('div', { id: 'remote-modal', class: 'remote-modal', onclick: (e) => { if (e.target === modal) close(); } },
        h('div', { class: 'card remote-card' },
          h('h2', {}, icon('smartphone'), ' ريموت الهوست'),
          h('p', { class: 'muted' }, 'امسحه بجوالك وتتحكم بكل الألعاب من مكانك. ولو تلعب معهم اضغط «العب معهم» داخل الريموت وبيطلع لك شريط تحكم صغير بأسفل شاشة اللعب بدون ما تبدّل صفحات!'),
          h('div', { class: 'qr', html: info.remoteQrSvg }),
          h('div', { class: 'actions' },
            h('button', { type: 'button', class: 'btn small', onclick: copyRemoteLink }, icon('copy'), ' نسخ رابط الريموت'),
            h('button', { type: 'button', class: 'btn small primary', onclick: close }, 'تم'),
          ),
          h('p', { class: 'hint' }, icon('triangle-alert'), ' اللي يمسحه يتحكم بالغرفة، فخلّه لك. يختفي بعد دقيقة ونص.')));
      document.body.append(modal);
      setTimeout(close, 90 * 1000);
    },
  },
  h('span', { class: 'rm-dot', 'aria-hidden': 'true' }),
  icon('smartphone'),
  h('span', { class: 'rm-btn-label' }, ' ريموت الهوست'));
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(info.joinUrl);
    toast('انتسخ الرابط', 'ok');
  } catch {
    toast(info.joinUrl, 'ok');
  }
}

function endGame() {
  if (confirm('تنهي اللعبة الحين وتطلع النتيجة النهائية؟')) act('host:end');
}

/* ---------- «بنوكي» ---------- */

/** The logged-in host's own question banks for this game, to switch on for the room. */
function banksBox() {
  const mine = state.myBanks;
  if (!mine) return null;
  if (!mine.loggedIn) {
    return h('p', { class: 'hint banks-login' }, icon('library'), ' بنوك أسئلتك و', icon('users'), ' شلتك تنحفظ في حسابك. ',
      h('a', { href: `/account?next=${encodeURIComponent('/host')}` }, 'سجّل دخول'), ' وترجع لنفس الغرفة.');
  }
  const on = mine.list.filter((b) => b.on).map((b) => b.id);
  const ready = mine.list.filter((b) => b.playable).map((b) => b.id);
  const allOn = ready.length > 0 && ready.every((id) => on.includes(id));
  return h('div', { class: 'banks-box' },
    h('div', { class: 'field-head' },
      h('span', {}, h('b', {}, icon('library'), ' بنوكي'), h('small', { class: 'muted' }, ` · ${mine.owner}`)),
      ready.length > 1 ? h('button', {
        type: 'button', class: 'link-btn small', id: 'banks-all', onclick: () => act('host:banks', { ids: allOn ? [] : ready }),
      }, icon(allOn ? 'x' : 'circle-check'), allOn ? ' إلغاء الكل' : ' تحديد الكل') : null,
      h('button', { type: 'button', class: 'link-btn small', onclick: () => act('host:banks-refresh') }, icon('refresh-cw'), ' تحديث'),
      h('a', { class: 'link-btn small', href: `/market?game=${state.gameType}`, target: '_blank', rel: 'noopener' }, 'متجر البنوك'),
      h('a', { class: 'link-btn small', href: '/account', target: '_blank' }, 'حسابي')),
    mine.list.length
      ? h('div', { class: 'chips' }, mine.list.map((b) => h('button', {
        type: 'button',
        class: `category-chip bank${b.on ? ' picked' : ''}${b.sample ? ' has-sample' : ''}`,
        disabled: !b.playable,
        'aria-pressed': String(b.on),
        title: b.playable ? '' : 'البنك يحتاج عناصر أكثر عشان ينلعب',
        onclick: () => act('host:banks', { ids: b.on ? on.filter((id) => id !== b.id) : [...on, b.id] }),
      }, h('span', {}, b.name), h('small', { class: 'category-count' }, b.count),
      // A few of the bank's own items, so a made-up name still says what's inside.
      b.sample ? h('small', { class: 'bank-sample' }, b.sample) : null)))
      : h('p', { class: 'hint' }, 'ما عندك بنوك لهاللعبة. سوّ واحد من ', h('a', { href: '/account', target: '_blank' }, 'حسابك'), '، أو اطلب من الذكاء الاصطناعي.'),
    on.length ? h('p', { class: 'hint' }, icon('circle-check'), ' البنوك المختارة انضافت للعبة.') : null,
  );
}

/* ---------- «👥 الشلة» ---------- */

const number = (n) => n.toLocaleString('en-US');

/** Who's playing tonight: with a group, the questions it has had on other nights don't come back. */
function groupBox() {
  const mine = state.myGroup;
  if (!mine?.applies) return null;
  if (!mine.loggedIn) {
    if (state.myBanks) return null; // the banks box asks them to log in, for both
    return h('p', { class: 'hint banks-login' }, icon('users'), ' تلعبون مع نفس الشلة؟ ',
      h('a', { href: `/account?next=${encodeURIComponent('/host')}` }, 'سجّل دخول'), ' واحفظها عشان الأسئلة ما تتكرر عليكم.');
  }
  const { current } = mine;
  const pick = h('select', {
    id: 'group-pick',
    'aria-label': 'الشلة',
    onchange: (e) => act('host:group', { id: e.target.value ? Number(e.target.value) : null }),
  },
  h('option', { value: '', selected: !current }, 'بدون شلة'),
  mine.list.map((g) => h('option', { value: g.id, selected: current?.id === g.id }, g.owner ? `${g.name} (لـ${g.owner})` : g.name)));
  const create = () => {
    const name = prompt('اسم الشلة؟ مثلاً: ولاد خالتي');
    if (name?.trim()) act('host:group-create', { name: name.trim() });
  };
  const left = current ? Math.max(0, current.total - current.played) : 0;
  return h('div', { class: 'banks-box group-box' },
    h('div', { class: 'field-head' },
      h('span', {}, h('b', {}, icon('users'), ' الشلة'), h('small', { class: 'muted' }, ' · الأسئلة ما تتكرر على نفس الشلة')),
      h('a', { class: 'link-btn small', href: '/account#groups', target: '_blank' }, 'شللي')),
    h('div', { class: 'group-row' }, pick, h('button', { type: 'button', class: 'btn small', id: 'group-new', onclick: create }, icon('plus'), ' شلة جديدة')),
    current
      ? h('p', { class: 'hint group-stat' }, h('b', {}, current.name), current.played
        ? ` لعبوا ${number(current.played)} من أسئلة هاللعبة، وباقي ${number(left)} جديدة عليهم.`
        : ' ما لعبوا هاللعبة قبل: كل الأسئلة جديدة عليهم.')
      : h('p', { class: 'hint' }, 'اختر الشلة اللي تلعبون معها الليلة، والموقع يتذكر وش انسأل عليهم ويرتّبهم.'),
    current?.top.length
      ? h('p', { class: 'hint group-top' }, h('b', {}, icon('trophy'), ' ترتيب الشلة: '), current.top.slice(0, 3).map((r) => `${r.name} ${number(r.points)}`).join(' · '))
      : null,
  );
}

/* ---------- «أسئلتكم الخاصة» ---------- */

/** Sends questions to the site, where they wait for the owner's approval. */
async function sendToSite(game, items) {
  if (!items.length) {
    toast('ما فيه أسئلة صالحة ترسلها');
    return;
  }
  try {
    const res = await fetch('/api/contrib', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ game, items: items.slice(0, 50) }),
    });
    const out = await res.json();
    if (!res.ok) toast(out.error);
    else toast(`وصلت ${out.added} للموقع وتنتظر الموافقة${out.errors.length ? ` (${out.errors.length} موجودة أو ناقصة)` : ''}`, 'ok');
  } catch {
    toast('ما قدرنا نرسل، تأكد من النت');
  }
}

/**
 * The lobby box where the host writes questions just for this room. Saving
 * puts them in the room; ticking 📤 also sends them to the site.
 * items(): the saved questions, as entries for «أضف أسئلة».
 */
function customBox({ game, help, inputs, save, items, open = false }) {
  const share = h('input', { type: 'checkbox', id: `${game}-share` });
  return h('details', { class: 'custom-box', open },
    h('summary', {}, icon('pen-line'), ' أسئلتكم الخاصة'),
    h('p', { class: 'hint' }, help),
    ...inputs,
    h('p', { class: 'hint custom-status', id: 'custom-status' }),
    h('label', { class: 'check' }, share, ' ', icon('send'), ' أرسلها للموقع كمان، عشان تطلع للكل (بعد موافقة صاحب الموقع)'),
    h('button', {
      type: 'button',
      class: 'btn',
      onclick: async () => {
        const res = await save();
        if (!res?.ok) return;
        toast('انحفظت لهالغرفة', 'ok');
        if (share.checked) await sendToSite(game, items());
      },
    }, icon('save'), ' احفظ'),
  );
}

/* ---------- Teams (the team games' lobbies) ---------- */

function teamsSection() {
  return [
    h('div', { class: 'field-head tc-teams-head' },
      h('h2', {}, 'الفرق ', h('span', { id: 'player-count', class: 'count' })),
      h('button', { type: 'button', class: 'btn small', onclick: () => act('host:shuffle') }, icon('shuffle'), ' وزّعهم عشوائي'),
    ),
    h('div', { class: 'tc-teams' }, TEAM_ORDER.map((team) => h('div', { class: `tc-team ${team}` },
      h('h3', {}, teamLabel(team), h('span', { class: 'count', 'data-team-count': team })),
      h('ul', { class: 'chips', 'data-team': team }),
    ))),
    h('p', { class: 'hint' }, 'اضغط على اسم أي لاعب عشان تنقله للفريق الثاني'),
  ];
}

function updateTeamsSection() {
  for (const team of TEAM_ORDER) {
    const players = state.teams[team];
    const list = $(`[data-team="${team}"]`);
    list.replaceChildren(...players.map((p) => h('li', { class: `chip${p.connected ? '' : ' away'}` },
      h('button', {
        type: 'button',
        class: 'chip-btn',
        title: `انقل ${p.name} للفريق ${TEAM_INFO[otherTeam(team)].name}`,
        onclick: () => act('host:team', { playerId: p.id, team: otherTeam(team) }),
      }, avatarBadge(p.avatar || p.id, 'xs'), ' ', p.name),
      kickButton(p),
    )));
    if (!players.length) list.append(h('li', { class: 'empty' }, 'ما فيه أحد'));
    $(`[data-team-count="${team}"]`).textContent = players.length;
  }
  $('#player-count').textContent = state.players.length;
}
