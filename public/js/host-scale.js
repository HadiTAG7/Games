/* global $, h, act, state, app, field, joinCard, gamePicker, kickButton, endGame, confetti, timerEl, standingsList,
   groupBox, HOST_GAMES, sfx, icon, avatarBadge, WL_CATS, wlCategoryBadge, wlRulesList, wlDial, wlResultsList, wlRoundTitle */
'use strict';

// Host / TV screens for «المقياس» (Wavelength).
// Anti-spoiler: the TV NEVER shows the secret target during 'clue' or 'guess';
// only once guesses are locked/revealed does the dial snap open!
(() => {
let busy = false;
let pendingCategories = null;
let categoriesSeq = 0;

async function send(event, payload = {}) {
  if (busy) return;
  busy = true;
  const release = setTimeout(() => { busy = false; }, 3000);
  try {
    await act(event, { ...payload, step: state.step });
  } finally {
    clearTimeout(release);
    busy = false;
  }
}

function topbar() {
  const inGame = !['lobby', 'final'].includes(state.phase);
  return h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, 'المقياس ', icon('compass')),
    inGame ? h('div', { class: 'pill' }, wlRoundTitle(state)) : null,
    h('div', { class: 'pill' }, 'الغرفة ', h('b', {}, state.code)),
  );
}

/* ---------- Lobby ---------- */

function currentCategories() {
  return pendingCategories ?? state.settings.categories;
}

async function setCategories(categories) {
  pendingCategories = categories;
  const seq = ++categoriesSeq;
  updateLobby();
  await act('host:settings', { categories });
  if (seq === categoriesSeq) {
    pendingCategories = null;
    if (state.phase === 'lobby' && state.gameType === 'scale') updateLobby();
  }
}

function toggleCategory(id) {
  const picked = new Set(currentCategories());
  if (picked.has(id)) picked.delete(id);
  else picked.add(id);
  setCategories(state.categories.filter((c) => picked.has(c.id)).map((c) => c.id));
}

function renderLobby() {
  const s = state.settings;
  const rounds = h('select', { id: 'wl-rounds', onchange: (e) => act('host:settings', { rounds: Number(e.target.value) }) },
    state.roundsOptions.map((n) => h('option', { value: n, selected: n === s.rounds }, `${n} جولات`)));
  const timer = h('select', { id: 'wl-timer', onchange: (e) => act('host:settings', { timer: Number(e.target.value) }) },
    state.timerOptions.map((n) => h('option', { value: n, selected: n === s.timer }, n === 0 ? 'بدون مؤقت' : `${n} ثانية`)));
  const categories = h('div', { class: 'chips wl-categories', role: 'group', 'aria-label': 'فئات المقاييس' },
    state.categories.map((c) => h('button', {
      type: 'button',
      class: 'category-chip',
      'data-category': c.id,
      onclick: () => toggleCategory(c.id),
    }, icon(WL_CATS[c.id]?.icon ?? 'compass'), h('span', {}, ` ${c.name}`), h('small', { class: 'category-count' }, c.count))));

  return h('main', { class: 'lobby' },
    joinCard(),
    h('section', { class: 'card' },
      gamePicker(),
      h('h2', {}, 'اللاعبين ', h('span', { id: 'player-count', class: 'count' })),
      h('ul', { id: 'players', class: 'chips' }),
      h('h2', {}, 'الإعدادات'),
      h('div', { class: 'settings' },
        field('عدد الجولات', rounds),
        field('وقت التخمين', timer),
        h('div', { class: 'field wide' },
          h('div', { class: 'field-head' },
            h('span', {}, 'فئات المقاييس ', h('b', { id: 'wl-cat-count' })),
            h('button', { type: 'button', class: 'link-btn small', onclick: () => setCategories(state.categories.map((c) => c.id)) }, 'الكل'),
            h('button', { type: 'button', class: 'link-btn small', onclick: () => setCategories([]) }, 'ولا وحدة'),
          ),
          categories,
        ),
      ),
      groupBox(),
      h('details', { class: 'rules' }, h('summary', {}, 'طريقة اللعب'), h('div', { id: 'rules-body' })),
      h('button', { id: 'start', class: 'btn primary big', onclick: () => send('host:start') }, 'ابدأ اللعبة ', icon('compass')),
      h('p', { id: 'start-hint', class: 'hint center' }),
    ),
  );
}

function updateLobby() {
  const list = $('#players');
  list.replaceChildren(...state.players.map((p) => h('li', { class: `chip${p.connected ? '' : ' away'}` },
    h('span', {}, p.name),
    kickButton(p),
  )));
  if (!state.players.length) list.append(h('li', { class: 'empty' }, 'امسحوا الباركود وادخلوا من جوالاتكم'));
  $('#player-count').textContent = state.players.length;

  const picked = new Set(currentCategories());
  document.querySelectorAll('.wl-categories .category-chip').forEach((el) => {
    const on = picked.has(el.dataset.category);
    el.classList.toggle('picked', on);
    el.setAttribute('aria-pressed', String(on));
  });
  $('#wl-cat-count').textContent = `(${picked.size} من ${state.categories.length})`;
  $('#rules-body').replaceChildren(wlRulesList());

  const enough = state.players.length >= state.rules.minPlayers;
  $('#start').disabled = !enough || !picked.size;
  let hint = '';
  if (!enough) hint = `تحتاجون ${state.rules.minPlayers} لاعبين على الأقل (دخل ${state.players.length})`;
  else if (!picked.size) hint = 'اختر فئة واحدة على الأقل';
  $('#start-hint').textContent = hint;
}

/* ---------- Gameplay ---------- */

function renderClue() {
  const { round } = state;
  return h('main', { class: 'stage narrow wl-stage' },
    wlCategoryBadge(round.categoryId, round.categoryName),
    h('div', { class: 'wl-psychic-banner' },
      avatarBadge(round.psychic.id, 'sm'),
      h('span', {}, 'المرشد هالجولة: ', h('b', {}, round.psychic.name)),
    ),
    h('h1', { class: 'center' }, `${round.psychic.name} يكتب تلميحه الحين…`),
    wlDial({ left: round.left, right: round.right, target: null, rules: state.rules }),
    h('p', { class: 'hint center' }, 'المرشد يشوف المكان السري على جواله ويكتب تلميح يقرّبكم منه!'),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', onclick: () => send('host:wl-skip') }, icon('skip-forward'), ' غيّر المقياس'),
      h('button', { class: 'btn ghost', onclick: endGame }, 'إنهاء اللعبة'),
    ),
  );
}

function renderGuess() {
  const { round } = state;
  const done = new Set(round.guessed);
  const guessers = round.players.filter((p) => p.id !== round.psychic.id);
  return h('main', { class: 'stage narrow wl-stage' },
    wlCategoryBadge(round.categoryId, round.categoryName),
    timerEl(round.endsAt),
    h('div', { class: 'card wl-clue-card' },
      h('small', { class: 'muted' }, `تلميح ${round.psychic.name}`),
      h('h1', { class: 'question' }, `«${round.clue}»`),
    ),
    wlDial({ left: round.left, right: round.right, target: null, rules: state.rules }),
    h('ul', { class: 'chips os-voters' }, guessers.map((p) => h('li', { class: `chip${done.has(p.id) ? ' done' : ''}` },
      done.has(p.id) ? [icon('circle-check'), ' '] : [icon('hourglass'), ' '], avatarBadge(p.id, 'xs'), ' ', p.name))),
    h('p', { class: 'center' }, h('b', {}, `${round.guessedCount} من ${round.guesserCount}`), ' ثبّتوا مؤشرهم'),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary big', onclick: () => send('host:wl-reveal') }, icon('eye'), ' اكشف المقياس الحين'),
      h('button', { class: 'btn ghost', onclick: () => send('host:wl-skip') }, icon('skip-forward'), ' غيّر المقياس'),
    ),
  );
}

function renderReveal() {
  const { round } = state;
  const last = state.roundNumber >= state.totalRounds;
  if (round.aborted) {
    return h('main', { class: 'stage narrow wl-stage' },
      h('div', { class: 'verdict bad' }, 'المرشد طلع من الغرفة، ننتقل للجولة الجاية'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary big', onclick: () => send('host:next') }, last ? 'النتيجة النهائية' : 'الجولة الجاية'),
      ),
    );
  }
  const hasBullseye = (round.result?.bullseyes?.length ?? 0) > 0;
  return h('main', { class: 'stage narrow wl-stage' },
    hasBullseye ? h('div', { class: 'verdict good' }, icon('sparkles'), ' بالصميم! 4 نقاط!') : null,
    h('div', { class: 'card wl-clue-card compact' },
      h('small', { class: 'muted' }, `تلميح ${round.psychic.name}`),
      h('h2', { class: 'question small' }, `«${round.clue}»`),
    ),
    wlDial({
      left: round.left,
      right: round.right,
      target: round.target,
      pins: round.result?.entries ?? [],
      rules: state.rules,
    }),
    wlResultsList(round.result, round.psychic),
    h('h2', { class: 'center' }, 'الترتيب'),
    standingsList(state.standings),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary big', onclick: () => send('host:next') },
        last ? ['النتيجة النهائية ', icon('trophy')] : ['الجولة الجاية ', icon('play')]),
      last ? null : h('button', { class: 'btn ghost', onclick: endGame }, 'إنهاء اللعبة'),
    ),
  );
}

function renderFinal() {
  const top = state.standings.filter((r) => r.rank === 1 && r.score > 0);
  return h('main', { class: 'stage narrow final' },
    top.length ? confetti() : null,
    h('div', { class: 'trophy' }, top.length ? icon('trophy') : icon('handshake')),
    h('h1', { class: 'winner-name' }, top.length ? top.map((r) => r.name).join(' و') : 'محد كسب نقاط'),
    top.length ? h('p', { class: 'muted center' }, `بـ ${top[0].score} نقطة`) : null,
    standingsList(state.standings, { showGain: false }),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary big', onclick: () => act('host:restart') }, 'لعبة جديدة ', icon('repeat')),
    ),
  );
}

const SCREENS = {
  clue: renderClue,
  guess: renderGuess,
  reveal: renderReveal,
  final: renderFinal,
};

function render() {
  if (state.phase === 'lobby') {
    app.replaceChildren(topbar(), renderLobby());
    return;
  }
  const key = JSON.stringify([state.phase, state.step, state.round, state.standings]);
  if ($('#wl-root')?.dataset.key === key) return;
  const main = SCREENS[state.phase]();
  main.id = 'wl-root';
  main.dataset.key = key;
  app.replaceChildren(topbar(), main);
}

function sounds(prev, next) {
  if (prev.phase === next.phase && prev.step === next.step) {
    if (next.phase === 'guess' && next.round?.guessedCount > prev.round?.guessedCount) sfx.play('join');
    return;
  }
  if (next.phase === 'clue') sfx.play('turn');
  else if (next.phase === 'guess') sfx.play('reveal');
  else if (next.phase === 'reveal') sfx.play(next.round?.result?.bullseyes?.length ? 'correct' : 'reveal');
}

HOST_GAMES.scale = { render, updateLobby, sounds };
})();
