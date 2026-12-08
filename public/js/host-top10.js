/* global $, h, act, state, app, field, joinCard, gamePicker, kickButton, endGame, remoteButton, isRemote, drawRoom,
   timerEl, standingsList, confetti, groupBox, HOST_GAMES, sfx, icon, pointsText,
   T10_LIFELINES, T10_JUDGES, t10Board, t10Traps, t10EventBanner, t10TurnRail, t10RulesList */
'use strict';

// Host screens for «عدّدها» (Top 10 بالعكس).
// In «auto» mode: TV shows the hidden board, live turns, and traps as they open.
// In «host» mode: answers & traps stay hidden on the TV unless peeking (or on «تحكم من جوالك»).
(() => {
let busy = false;
let peek = null; // null = remote phone shows answers, TV hides them
const peeking = () => (state.settings?.judge === 'host' ? (peek ?? isRemote()) : false);

function setPeek(on) {
  peek = on;
  drawRoom();
}

function judge(event, payload = {}) {
  act(event, { ...payload, step: state.step });
}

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
  const playing = state.phase === 'playing' || state.phase === 'roundOver';
  return h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, 'عدّدها ', icon('list-ordered')),
    playing ? h('div', { class: 'pill' }, `جولة ${state.roundNumber} من ${state.totalRounds}`) : null,
    playing && state.settings.judge === 'host' && !isRemote() ? remoteButton() : null,
    h('div', { class: 'pill' }, 'الغرفة ', h('b', {}, state.code)),
  );
}

/* ---------- Lobby ---------- */

let pendingCategories = null;
let categoriesSeq = 0;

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
    if (state.phase === 'lobby' && state.gameType === 'top10') updateLobby();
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
  const rounds = h('select', { id: 't10-rounds', onchange: (e) => act('host:settings', { rounds: Number(e.target.value) }) },
    state.roundsOptions.map((n) => h('option', { value: n, selected: n === s.rounds }, `${n} جولات`)));
  const timer = h('select', { id: 't10-timer', onchange: (e) => act('host:settings', { timer: Number(e.target.value) }) },
    state.timerOptions.map((n) => h('option', { value: n, selected: n === s.timer }, n ? `${n} ثانية للدور` : 'بدون مؤقت')));
  const judgePicker = h('div', { class: 'mode-picker', role: 'radiogroup', 'aria-label': 'نظام التحكيم' },
    state.judges.map((id) => {
      const m = T10_JUDGES[id];
      return h('button', {
        type: 'button',
        class: `mode-option${s.judge === id ? ' picked' : ''}`,
        'data-judge': id,
        role: 'radio',
        'aria-checked': String(s.judge === id),
        onclick: () => act('host:settings', { judge: id }),
      }, h('span', { class: 'mode-emoji' }, icon(m.icon)), h('b', {}, m.name), h('small', {}, m.desc));
    }));
  const categories = h('div', { class: 'chips t10-categories', role: 'group', 'aria-label': 'الفئات' },
    state.categories.map((c) => h('button', {
      type: 'button',
      class: 'category-chip',
      'data-category': c.id,
      onclick: () => toggleCategory(c.id),
    }, h('span', {}, c.name), h('small', { class: 'category-count' }, c.count))));

  return h('main', { class: 'lobby' },
    joinCard(),
    h('section', { class: 'card' },
      gamePicker(),
      h('h2', {}, 'اللاعبين ', h('span', { id: 'player-count', class: 'count' })),
      h('ul', { id: 'players', class: 'chips' }),
      h('h2', {}, 'نظام التحكيم'),
      judgePicker,
      h('h2', {}, 'الإعدادات'),
      h('div', { class: 'settings' },
        field('عدد الجولات', rounds),
        field('وقت الدور', timer),
        h('div', { class: 'field wide' },
          h('div', { class: 'field-head' },
            h('span', {}, 'الفئات ', h('b', { id: 't10-cat-count' })),
            h('button', { type: 'button', class: 'link-btn small', onclick: () => setCategories(state.categories.map((c) => c.id)) }, 'الكل'),
            h('button', { type: 'button', class: 'link-btn small', onclick: () => setCategories([]) }, 'ولا وحدة'),
          ),
          categories,
        ),
      ),
      groupBox(),
      h('details', { class: 'rules' }, h('summary', {}, 'طريقة اللعب'), h('div', { id: 'rules-body' })),
      h('button', { id: 'start', class: 'btn primary big', onclick: () => send('host:start') }, 'ابدأ اللعبة ', icon('list-ordered')),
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

  document.querySelectorAll('[data-judge]').forEach((el) => {
    const picked = el.dataset.judge === state.settings.judge;
    el.classList.toggle('picked', picked);
    el.setAttribute('aria-checked', String(picked));
  });

  const picked = new Set(currentCategories());
  document.querySelectorAll('.t10-categories .category-chip').forEach((el) => {
    const on = picked.has(el.dataset.category);
    el.classList.toggle('picked', on);
    el.setAttribute('aria-pressed', String(on));
  });
  $('#t10-cat-count').textContent = `(${picked.size} من ${state.categories.length})`;
  $('#rules-body').replaceChildren(t10RulesList(state.settings));

  const enough = state.players.length >= state.rules.minPlayers;
  $('#start').disabled = !enough || !picked.size;
  let hint = '';
  if (!enough) hint = 'ادخل على الأقل بلاعب واحد عشان تبدأ';
  else if (!picked.size) hint = 'اختر فئة وحدة على الأقل';
  $('#start-hint').textContent = hint;
}

/* ---------- Playing ---------- */

function peekToggle() {
  if (state.settings.judge !== 'host') return null;
  const on = peeking();
  return h('button', { type: 'button', class: 'btn ghost small', onclick: () => setPeek(!on) },
    icon(on ? 'eye-off' : 'eye'), on ? ' أخفِ الأجوبة' : ' اكشف الأجوبة للمضيف');
}

function hostLifelinesBar(round) {
  if (state.settings.judge !== 'host' || !round.current) return null;
  const cur = round.order.find((p) => p.id === round.current.id);
  if (!cur) return null;
  return h('div', { class: 't10-lifelines host-lifelines' },
    h('small', { class: 'muted' }, `مساعدات ${cur.name}:`),
    state.rules.lifelines.map((id) => {
      const m = T10_LIFELINES[id];
      const avail = cur.lifelines.includes(id);
      const disabled = !avail
        || (id === 'trap' && round.hiddenTrapsCount === 0)
        || (id === 'double' && round.doubleActive)
        || (id === 'hint' && round.hintUsedThisTurn);
      return h('button', {
        type: 'button',
        class: `btn small t10-life-btn${!avail ? ' used' : ''}${id === 'double' && round.doubleActive ? ' active' : ''}`,
        disabled,
        onclick: () => judge('host:t10-lifeline', { name: id }),
      }, icon(m.icon), ` ${m.name}`);
    }),
  );
}

function renderPlaying() {
  const { round } = state;
  const hostMode = state.settings.judge === 'host';
  const showAnswers = peeking();
  const canJudge = hostMode && showAnswers;

  return h('main', { class: 'stage t10-stage' },
    h('div', { class: 't10-header' },
      h('div', { class: 'category-tag' }, round.category),
      h('div', { class: 'pill' }, `انفتح ${round.revealedCount} من 10`),
      timerEl(round.endsAt),
    ),
    h('h1', { class: 'question t10-question' }, round.q),
    round.current ? h('div', { class: `t10-turn-banner${round.doubleActive ? ' doubled' : ''}` },
      icon('pointer'), ' الدور على ', h('b', {}, round.current.name),
      round.doubleActive ? h('span', { class: 't10-x2-badge' }, icon('zap'), ' ×2') : null,
    ) : null,
    round.activeHint && hostMode ? h('div', { class: 'banner info t10-hint-box' },
      icon('lightbulb'), ` تلميح المركز #${round.activeHint.rank} (${round.activeHint.points} نقطة): `, h('b', {}, round.activeHint.hint)) : null,
    t10EventBanner(round.lastEvent),
    t10TurnRail(round, { maxStrikes: state.rules.maxStrikes }),
    t10Board(round, {
      peek: showAnswers,
      onReveal: canJudge ? (slot) => judge('host:t10-reveal', { slot }) : null,
    }),
    t10Traps(round, {
      peek: showAnswers,
      onTrap: canJudge ? (trap) => judge('host:t10-trap', { trap }) : null,
    }),
    hostLifelinesBar(round),
    h('div', { class: 'actions' },
      hostMode ? h('button', { type: 'button', class: 'btn danger', onclick: () => judge('host:t10-miss') }, icon('circle-x'), ' خطأ')
        : h('button', { type: 'button', class: 'btn ghost', onclick: () => judge('host:t10-miss') }, icon('skip-forward'), ' تخطي الدور (خطأ)'),
      round.canUndo ? h('button', { type: 'button', class: 'btn ghost', onclick: () => judge('host:t10-undo') }, icon('undo-2'), ' تراجع') : null,
      h('button', { type: 'button', class: 'btn ghost', onclick: () => send('host:t10-end-round') }, icon('eye'), ' أنهِ الجولة'),
    ),
    h('div', { class: 'actions t10-tools' },
      peekToggle(),
      h('button', { type: 'button', class: 'btn ghost small', onclick: endGame }, 'إنهاء اللعبة'),
    ),
  );
}

/* ---------- Round Over ---------- */

function renderRoundOver() {
  const { round } = state;
  const isLast = state.roundNumber >= state.totalRounds;
  const reasonText = round.reason === 'cleared'
    ? 'انكشفت القائمة كلها!'
    : round.reason === 'out'
      ? 'خلصت محاولات الكل!'
      : 'انتهت الجولة';

  return h('main', { class: 'stage t10-stage' },
    h('div', { class: 'category-tag' }, round.category),
    h('h1', { class: 'question small' }, round.q),
    h('div', { class: `banner ${round.reason === 'cleared' ? 'good' : 'info'}` },
      icon(round.reason === 'cleared' ? 'sparkles' : 'list-ordered'), ` ${reasonText} (${round.revealedCount} من 10)`),
    t10EventBanner(round.lastEvent),
    t10Board(round, { over: true }),
    t10Traps(round, { over: true }),
    h('h2', { class: 'center' }, 'الترتيب'),
    standingsList(state.standings),
    h('div', { class: 'actions' },
      round.canUndo ? h('button', { type: 'button', class: 'btn ghost', onclick: () => judge('host:t10-undo') }, icon('undo-2'), ' تراجع') : null,
      h('button', { type: 'button', class: 'btn primary big', onclick: () => send('host:next') },
        isLast ? ['النتيجة النهائية ', icon('trophy')] : ['الجولة التالية ', icon('arrow-left')]),
      !isLast ? h('button', { type: 'button', class: 'btn ghost', onclick: endGame }, 'إنهاء اللعبة') : null,
    ),
  );
}

/* ---------- Final ---------- */

function renderFinal() {
  const winners = state.standings.filter((r) => r.rank === 1);
  return h('main', { class: 'stage final' },
    confetti(),
    h('div', { class: 'trophy' }, icon('trophy')),
    winners.length ? h('h1', { class: 'winner-name' }, winners.map((r) => r.name).join(' و ')) : null,
    winners.length ? h('p', { class: 'muted center' }, `بـ ${pointsText(winners[0].score)}`) : null,
    standingsList(state.standings, { showGain: false }),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn primary big', onclick: () => act('host:restart') }, 'لعبة جديدة ', icon('repeat')),
    ),
  );
}

function render() {
  const screens = { lobby: renderLobby, playing: renderPlaying, roundOver: renderRoundOver, final: renderFinal };
  app.replaceChildren(topbar(), screens[state.phase]());
}

document.addEventListener('keydown', (e) => {
  if (!state || state.gameType !== 'top10' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest?.('input, textarea, select')) return;
  if (e.code === 'KeyX' && state.phase === 'playing') judge('host:t10-miss');
  else if (e.code === 'KeyZ' && state.round?.canUndo) judge('host:t10-undo');
  else if (e.code === 'Space' && state.phase === 'roundOver') send('host:next');
  else return;
  e.preventDefault();
});

function sounds(prev, next) {
  if (prev.phase === next.phase && prev.step === next.step) return;
  const ev = next.round?.lastEvent;
  if (next.phase === 'roundOver' && prev.phase === 'playing') {
    sfx.play(next.round?.reason === 'cleared' ? 'win' : 'reveal');
    return;
  }
  if (!ev) return;
  if (ev.kind === 'hit') sfx.play('correct');
  else if (ev.kind === 'trap') sfx.play('timeUp');
  else if (ev.kind === 'miss' || ev.kind === 'timeout') sfx.play('wrong');
  else if (ev.kind === 'lifeline') sfx.play('reveal');
}

HOST_GAMES.top10 = { render, updateLobby, sounds };
})();
