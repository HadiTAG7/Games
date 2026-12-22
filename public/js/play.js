/* global dressRoomHeader, resumeRoom, io, $, h, emit, storage, toast, toLatinDigits, connectionBanner, stayInSync, syncClock, setTheme, sfx, syncCrown, pointsText, useTeamNames,
   showScreen, motionKind, bumpChanges, icon */
'use strict';

// The player page shell: joining, the room session and dispatch to the
// current game's screens, which play-herd.js and play-time.js register in
// PLAY_GAMES.

// Connect once every game's screens have loaded.
const socket = io({ autoConnect: false });
document.addEventListener('DOMContentLoaded', () => socket.connect());
const app = $('#app');
const params = new URLSearchParams(location.search);
const sessionKey = (code) => `herd:player:${code}`;
const PLAY_GAMES = {};
const leaveButton = h('button', { type: 'button', class: 'btn small leave', title: 'مغادرة الغرفة', 'aria-label': 'مغادرة الغرفة', onclick: leaveRoom },
  icon('log-out'), h('span', { class: 'leave-text' }, 'مغادرة الغرفة'));

let session = null; // { code, playerId, resumeToken, name }
let state = null;
let screenKey = ''; // the game screens use this to skip redraws that change nothing
let lastScene = null; // "game:phase:round", or 'join': a new one slides in

const roomStatus = connectionBanner(socket);
stayInSync(socket, { rev: () => state?.rev, inRoom: () => Boolean(session && state) });
let joinAttempt = 0;
Majlis.mount();
sfx.dock();

socket.on('connect', () => {
  const code = session?.code || toLatinDigits(params.get('room') || '').trim();
  const saved = session || (code && storage(sessionKey(code)));
  if (saved) join(code, saved.name, saved);
  else {
    roomStatus();
    if (!app.querySelector('.join-form')) renderJoin({ code });
  }
});

socket.on('player:state', (next) => {
  const prev = state;
  state = next;
  syncClock(next.serverTime);
  announceGamePick(prev, next);
  render();
  playSounds(prev, next);
});

socket.on('player:kicked', () => {
  joinAttempt++;
  roomStatus();
  const code = session?.code || state?.code;
  if (code) storage(sessionKey(code), null);
  session = null;
  state = null;
  renderJoin({ code, error: 'المضيف طلعك من الغرفة' });
});

async function leaveRoom() {
  if (!confirm('تغادر الغرفة وترجع للرئيسية؟ بينشال اسمك ونقاطك من ترتيب السهرة في هالغرفة.')) return;
  const res = await emit(socket, 'player:leave', {});
  if (!res.ok) toast(res.error);
}

socket.on('player:left', ({ code }) => {
  storage(sessionKey(code), null);
  location.replace('/');
});

const AVATAR_KEY = 'player:avatar';

function savedAvatar() {
  const saved = storage(AVATAR_KEY);
  if (saved && AVATAR_ICONS.includes(saved.icon) && AVATAR_COLORS.includes(saved.color)) return saved;
  return {
    icon: AVATAR_ICONS[Math.floor(Math.random() * AVATAR_ICONS.length)],
    color: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
  };
}

async function join(code, name, saved, avatar = null) {
  const { playerId, resumeToken } = saved ?? {};
  const chosenAvatar = avatar || saved?.avatar || savedAvatar();
  const attempt = ++joinAttempt;
  const connection = socket.id;
  if (saved) roomStatus('نرجعك للغرفة…');
  const res = saved
    ? await resumeRoom(socket, 'player:join', { code, playerId, resumeToken }, () => attempt === joinAttempt)
    : await socket.emitWithAck('player:join', { code, name, avatar: chosenAvatar }).catch(() => null);
  if (!res || !socket.connected || connection !== socket.id || attempt !== joinAttempt) return;
  roomStatus();
  if (!res.ok) {
    if (res.sessionExpired) {
      storage(sessionKey(code), null);
      session = null;
      state = null;
    }
    renderJoin({ code, name, error: res.error });
    return;
  }
  session = { code: res.code, playerId: res.playerId, resumeToken: res.resumeToken, name: res.name, avatar: res.avatar };
  storage(sessionKey(res.code), session);
  if (res.avatar) storage(AVATAR_KEY, res.avatar);
  if (params.get('room') !== res.code) {
    params.set('room', res.code);
    history.replaceState(null, '', `?room=${res.code}`);
  }
  window.syncPlayRemote?.(res.code);
  render();
}

/* ---------- Join ---------- */

function renderJoin({ code = '', name = '', error = '' } = {}) {
  app.dataset.phase = 'join';
  screenKey = 'join';
  lastScene = 'join';
  setTheme(null);
  document.getElementById('crown')?.remove();
  window.syncPlayRemote?.(toLatinDigits(code).trim());

  let pickedAvatar = savedAvatar();
  const preview = h('div', { class: 'av-preview' });
  const renderPreview = () => {
    preview.replaceChildren(
      avatarBadge(pickedAvatar, 'lg'),
      h('span', { class: 'muted' }, 'أفاتارك ولونك على الشاشة'),
    );
  };
  renderPreview();

  const iconRow = h('div', { class: 'av-icons', role: 'radiogroup', 'aria-label': 'اختر رمزك' },
    AVATAR_ICONS.map((ic) => h('button', {
      type: 'button',
      class: `av-icon-btn${pickedAvatar.icon === ic ? ' picked' : ''}`,
      'data-icon': ic,
      onclick: () => {
        pickedAvatar = { ...pickedAvatar, icon: ic };
        storage(AVATAR_KEY, pickedAvatar);
        iconRow.querySelectorAll('.av-icon-btn').forEach((b) => b.classList.toggle('picked', b.dataset.icon === ic));
        renderPreview();
      },
    }, icon(ic))));

  const colorRow = h('div', { class: 'av-colors', role: 'radiogroup', 'aria-label': 'اختر لونك' },
    AVATAR_COLORS.map((col) => h('button', {
      type: 'button',
      class: `av-color-btn${pickedAvatar.color === col ? ' picked' : ''}`,
      style: `--av-color:${col}`,
      'data-color': col,
      'aria-label': col,
      onclick: () => {
        pickedAvatar = { ...pickedAvatar, color: col };
        storage(AVATAR_KEY, pickedAvatar);
        colorRow.querySelectorAll('.av-color-btn').forEach((b) => b.classList.toggle('picked', b.dataset.color === col));
        renderPreview();
      },
    })));

  const codeInput = h('input', {
    id: 'code', inputmode: 'numeric', maxlength: 4, placeholder: '1234', autocomplete: 'off', value: code,
  });
  const nameInput = h('input', {
    id: 'name', maxlength: 20, placeholder: 'اسمك', autocomplete: 'nickname', enterkeyhint: 'go', value: name,
  });
  const button = h('button', { class: 'btn primary big', type: 'submit' }, 'ادخل الغرفة');
  // «👥 الشلة»: the room's group offers its names, so everyone keeps the same name in its ranking.
  const picks = h('div', { class: 'name-picks', hidden: true });
  const offerNames = async (room) => {
    picks.hidden = true;
    if (!/^\d{4}$/.test(room)) return;
    const { names = [] } = await fetch(`/api/rooms/${room}/names`).then((r) => r.json()).catch(() => ({}));
    if (!names.length || toLatinDigits(codeInput.value).trim() !== room) return;
    picks.replaceChildren(h('small', {}, icon('users'), ' من الشلة؟ اضغط اسمك:'), ...names.map((n) => h('button', {
      type: 'button',
      class: 'category-chip',
      onclick: () => { nameInput.value = n; },
    }, n)));
    picks.hidden = false;
  };
  codeInput.addEventListener('input', () => {
    const c = toLatinDigits(codeInput.value).trim();
    offerNames(c);
    window.syncPlayRemote?.(c);
  });
  const form = h('form', {
    class: 'card join-form',
    onsubmit: async (e) => {
      e.preventDefault();
      const c = toLatinDigits(codeInput.value).trim();
      const n = nameInput.value.trim();
      if (!c || !n) {
        toast('اكتب رقم الغرفة واسمك');
        return;
      }
      button.disabled = true;
      await join(c, n, storage(sessionKey(c)), pickedAvatar);
      button.disabled = false;
    },
  },
    h('div', { class: 'join-title' },
      h('h1', {}, 'ادخل مع الشلة'), h('a', { class: 'btn small', href: '/' }, 'الرئيسية')),
    error ? h('p', { class: 'banner bad' }, error) : null,
    h('label', { class: 'field' }, h('span', {}, 'رقم الغرفة'), codeInput),
    h('label', { class: 'field' }, h('span', {}, 'اسمك'), nameInput),
    picks,
    h('h2', { class: 'avatar-title' }, 'اختر صورتك ولونك'),
    h('div', { class: 'av-picker' }, preview, iconRow, colorRow),
    button,
  );
  app.replaceChildren(h('main', { class: 'narrow' }, form));
  (code ? nameInput : codeInput).focus();
  offerNames(toLatinDigits(code).trim());
}

function render() {
  if (!state || !session) return;
  // A new phase or round slides in; updates within one or lobby game switches just redraw.
  const scene = `${state.gameType}:${state.phase}:${state.roundNumber ?? ''}`;
  const prev = lastScene;
  lastScene = scene;
  const lobbySwitch = prev && prev.split(':')[1] === 'lobby' && state.phase === 'lobby';
  showScreen(drawGame, !lobbySwitch && prev && prev !== scene ? motionKind(prev, state.phase) : null);
}

function drawGame() {
  if (!state || !session) return;
  const ui = PLAY_GAMES[state.gameType];
  if (!ui) {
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
  document.title = game.name;
  setTheme(state.gameType);
  useTeamNames(state.settings?.teamNames);
  useAvatars(state.avatars);
  window.syncPlayRemote?.(state.code);
  if (state.gamePick) {
    screenKey = '';
    app.replaceChildren(h('main', { class: 'narrow' }, gamePickCard(state, false, async (event, payload) => {
      const res = await emit(socket, event, payload);
      if (!res.ok) toast(res.error);
    }), leaveButton));
    return;
  }
  ui.render();
  dressRoomHeader(app, state, true);
  if (!leaveButton.isConnected) app.querySelector('.topbar').append(leaveButton);
  placeNightMe();
  placeGroupLine();
  bumpChanges(app);
  syncCrown(state.night, { meId: session.playerId, onLeave: leaveRoom });
}

/** A few sounds on the phone: your turn, the end of a game, the champion of the night. */
function playSounds(prev, next) {
  if (!prev || prev.code !== next.code) return;
  if (!prev.night.crowned && next.night.crowned) {
    sfx.play('crown');
    return;
  }
  if (prev.gameType !== next.gameType) return;
  if (prev.phase !== 'final' && next.phase === 'final') {
    const team = next.me?.team;
    const winner = next.matchWinner ?? next.winner;
    const won = PLAY_GAMES[next.gameType]?.won?.(next) ?? next.isWinner ?? (team && winner === team);
    sfx.play(won ? 'win' : 'lose');
    return;
  }
  PLAY_GAMES[next.gameType]?.sounds?.(prev, next);
}

/** «👥 الشلة» playing tonight, at the top of the lobby. */
function placeGroupLine() {
  const main = app.querySelector('main');
  const old = $('#group-line');
  const me = state.groupMe;
  const el = main && state.phase === 'lobby' && state.groupName
    ? h('div', { class: 'night-me group-line', id: 'group-line' }, h('b', {}, icon('users'), ' شلة: '), state.groupName,
      me ? ` · ترتيبك ${me.rank} من ${me.of} (${pointsText(me.points)})` : null)
    : null;
  if (old && el && old.isEqualNode(el)) return;
  old?.remove();
  if (el) main.prepend(el);
}

/** Your place in «بطل السهرة», at the top of the lobby. */
function placeNightMe() {
  const main = app.querySelector('main');
  const old = $('#night-me');
  const rows = state.night.standings;
  const mine = rows.find((row) => row.id === session.playerId);
  const leader = rows[0];
  let text = null;
  if (mine?.rank === 1) text = `أنت في الصدارة بـ${pointsText(mine.points)}`;
  else if (mine) text = `ترتيبك ${mine.rank} بـ${pointsText(mine.points)} · الصدارة لـ${leader.name}`;
  else if (leader) text = `الصدارة لـ${leader.name} بـ${pointsText(leader.points)}`;
  const el = main && state.phase === 'lobby' && text
    ? h('div', { class: 'night-me', id: 'night-me' }, h('b', {}, icon('trophy'), ' بطل السهرة: '), text)
    : null;
  if (old && el && old.isEqualNode(el)) return;
  old?.remove();
  if (el) main.prepend(el);
}
