/* global $, h, act, state, app, field, joinCard, gamePicker, kickButton, endGame, confetti, timerEl, standingsList,
   groupBox, HOST_GAMES, sfx, icon, FK_TYPES, fkTypeBadge, fkRulesList, fkTally, fkRoundTitle */
'use strict';

// Host / TV screens for «الممثل» (Fakin' It).
// Anti-spoiler: the TV screen NEVER shows the secret prompt during 'prompt' or 'countdown',
// and NEVER reveals who the Faker is until 'roundOver'.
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
    h('div', { class: 'brand' }, 'الممثل ', icon('clapperboard')),
    inGame ? h('div', { class: 'pill' }, fkRoundTitle(state)) : null,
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
    if (state.phase === 'lobby' && state.gameType === 'faker') updateLobby();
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
  const rounds = h('select', { id: 'fk-rounds', onchange: (e) => act('host:settings', { rounds: Number(e.target.value) }) },
    state.roundsOptions.map((n) => h('option', { value: n, selected: n === s.rounds },
      n === 1 ? 'جولة وحدة' : n === 2 ? 'جولتين' : `${n} جولات`)));
  const tasks = h('select', { id: 'fk-tasks', onchange: (e) => act('host:settings', { tasksPerRound: Number(e.target.value) }) },
    state.tasksOptions.map((n) => h('option', { value: n, selected: n === s.tasksPerRound },
      n === 1 ? 'مهمة وحدة لكل جولة' : n === 2 ? 'مهمتين لكل جولة' : '3 مهام لكل جولة (الأصلية)')));
  const categories = h('div', { class: 'chips fk-categories', role: 'group', 'aria-label': 'أنواع المهام' },
    state.categories.map((c) => h('button', {
      type: 'button',
      class: 'category-chip',
      'data-category': c.id,
      onclick: () => toggleCategory(c.id),
    }, icon(FK_TYPES[c.id]?.icon ?? 'clapperboard'), h('span', {}, ` ${c.name}`), h('small', { class: 'category-count' }, c.count))));

  return h('main', { class: 'lobby' },
    joinCard(),
    h('section', { class: 'card' },
      gamePicker(),
      h('h2', {}, 'اللاعبين ', h('span', { id: 'player-count', class: 'count' })),
      h('ul', { id: 'players', class: 'chips' }),
      h('h2', {}, 'الإعدادات'),
      h('div', { class: 'settings' },
        field('عدد الجولات', rounds),
        field('مهام كل جولة', tasks),
        h('div', { class: 'field wide' },
          h('div', { class: 'field-head' },
            h('span', {}, 'أنواع المهام ', h('b', { id: 'fk-cat-count' })),
            h('button', { type: 'button', class: 'link-btn small', onclick: () => setCategories(state.categories.map((c) => c.id)) }, 'الكل'),
            h('button', { type: 'button', class: 'link-btn small', onclick: () => setCategories([]) }, 'ولا وحدة'),
          ),
          categories,
        ),
      ),
      groupBox(),
      h('details', { class: 'rules' }, h('summary', {}, 'طريقة اللعب'), h('div', { id: 'rules-body' })),
      h('button', { id: 'start', class: 'btn primary big', onclick: () => send('host:start') }, 'ابدأ اللعبة ', icon('clapperboard')),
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
  document.querySelectorAll('.fk-categories .category-chip').forEach((el) => {
    const on = picked.has(el.dataset.category);
    el.classList.toggle('picked', on);
    el.setAttribute('aria-pressed', String(on));
  });
  $('#fk-cat-count').textContent = `(${picked.size} من ${state.categories.length})`;
  $('#rules-body').replaceChildren(fkRulesList(state.settings));

  const enough = state.players.length >= state.rules.minPlayers;
  $('#start').disabled = !enough || !picked.size;
  let hint = '';
  if (!enough) hint = `تحتاجون ${state.rules.minPlayers} لاعبين على الأقل (دخل ${state.players.length})`;
  else if (!picked.size) hint = 'اختر نوع مهمة واحد على الأقل';
  $('#start-hint').textContent = hint;
}

/* ---------- Gameplay ---------- */

function renderPrompt() {
  const { round } = state;
  return h('main', { class: 'stage narrow fk-stage' },
    fkTypeBadge(round.categoryId, round.categoryName),
    h('div', { class: 'fk-big-icon' }, icon(FK_TYPES[round.categoryId]?.icon ?? 'clapperboard')),
    h('h1', { class: 'center' }, 'اقرؤوا مهمتكم في الجوال!'),
    h('p', { class: 'center muted' }, round.action),
    h('p', { class: 'hint center' }, 'واحد منكم هو «الممثل» وما وصله السؤال… استعدوا تنفّذون مع بعض!'),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary big', onclick: () => send('host:fk-go') }, 'عدّ تنازلي 3… 2… 1… نفّذ! ', icon('play')),
      h('button', { class: 'btn ghost', onclick: () => send('host:fk-reveal') }, 'اكشف السؤال على طول ', icon('eye')),
      h('button', { class: 'btn ghost', onclick: () => send('host:fk-skip') }, icon('skip-forward'), ' تخطي المهمة'),
    ),
  );
}

function renderCountdown() {
  const { round } = state;
  return h('main', { class: 'stage narrow fk-stage fk-countdown' },
    fkTypeBadge(round.categoryId, round.categoryName),
    h('h1', { class: 'center' }, 'استعدوا… الكل ينفّذ مع بعض!'),
    timerEl(round.endsAt),
    h('p', { class: 'center muted' }, round.action),
    h('div', { class: 'actions' },
      h('button', { class: 'btn ghost', onclick: () => send('host:fk-reveal') }, 'اكشف السؤال الحين ', icon('eye')),
    ),
  );
}

function renderDiscuss() {
  const { round } = state;
  return h('main', { class: 'stage narrow fk-stage' },
    fkTypeBadge(round.categoryId, round.categoryName),
    h('div', { class: 'card fk-prompt-card' },
      h('small', { class: 'muted' }, 'المهمة كانت'),
      h('h1', { class: 'question' }, round.prompt),
    ),
    h('p', { class: 'center muted' }, 'شوفوا حركات بعض وحقّقوا! مين اللي كان يمثّل وما يدري وش السالفة؟'),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary big', onclick: () => send('host:fk-vote') }, 'يلا نصوّت: مين الممثل؟ ', icon('vote')),
      h('button', { class: 'btn ghost', onclick: () => send('host:fk-skip') }, icon('skip-forward'), ' تخطي المهمة'),
      h('button', { class: 'btn ghost', onclick: endGame }, 'إنهاء اللعبة'),
    ),
  );
}

function renderVote() {
  const { round } = state;
  const voted = new Set(round.voted);
  return h('main', { class: 'stage narrow fk-stage' },
    h('p', { class: 'muted center' }, round.prompt),
    h('h1', { class: 'center' }, icon('vote'), ' صوّتوا من جوالاتكم: مين الممثل؟'),
    h('p', { class: 'hint center' }, `يُكشف الممثل لو صوّت عليه ${Math.floor(round.players.length / 2) + 1} أو أكثر`),
    h('ul', { class: 'chips os-voters' }, round.players.map((p) => h('li', { class: `chip${voted.has(p.id) ? ' done' : ''}` },
      voted.has(p.id) ? [icon('circle-check'), ' '] : [icon('hourglass'), ' '], p.name))),
    h('p', { class: 'center' }, h('b', {}, `${voted.size} من ${round.players.length}`), ' صوّتوا'),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', onclick: () => send('host:fk-close') }, 'اقفل التصويت'),
    ),
  );
}

function renderTaskResult() {
  const { round } = state;
  const res = round.lastResult;
  const msg = res?.accused
    ? `${res.accused.name} أخذ الأغلبية (${res.accusedVotes} أصوات)… لكنه مو الممثل! الممثل لسا بينكم!`
    : 'ما اتفقتوا على أغلبية! الممثل نجا هالمرة ولسا بينكم!';
  return h('main', { class: 'stage narrow fk-stage' },
    h('div', { class: 'verdict bad' }, icon('venetian-mask'), ' الممثل نجا!'),
    h('p', { class: 'center' }, msg),
    fkTally(res),
    h('p', { class: 'hint center' }, `باقي ${round.tasksPerRound - round.taskNumber} ${round.tasksPerRound - round.taskNumber === 1 ? 'مهمة أخيرة' : 'مهام'} لنفس الممثل`),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary big', onclick: () => send('host:fk-next-task') }, 'المهمة الجاية ', icon('play')),
      h('button', { class: 'btn ghost', onclick: endGame }, 'إنهاء اللعبة'),
    ),
  );
}

function renderRoundOver() {
  const { round } = state;
  const last = state.roundNumber >= state.totalRounds;
  if (round.aborted) {
    return h('main', { class: 'stage narrow fk-stage' },
      h('div', { class: 'verdict bad' }, 'الممثل طلع من الغرفة، ننتقل للجولة الجاية'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary big', onclick: () => send('host:next') }, last ? 'النتيجة النهائية' : 'الجولة الجاية'),
      ),
    );
  }
  return h('main', { class: 'stage narrow fk-stage' },
    h('div', { class: `verdict ${round.caught ? 'good' : 'bad'}` },
      round.caught
        ? [icon('circle-check'), ` كشفتوه! الممثل هو ${round.faker.name}`]
        : [icon('clapperboard'), ` نجا الممثل! كان ${round.faker.name}`]),
    fkTally(round.lastResult),
    round.history?.length ? h('div', { class: 'card' },
      h('h3', {}, 'مهام الجولة'),
      h('ul', { class: 'rules-list' }, round.history.map((item) => h('li', {}, h('b', {}, `${item.categoryName}: `), item.text))),
    ) : null,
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
    h('h1', { class: 'winner-name' }, top.length ? top.map((r) => r.name).join(' و ') : 'محد كسب نقاط'),
    top.length ? h('p', { class: 'muted center' }, `بـ ${top[0].score} نقطة`) : null,
    standingsList(state.standings, { showGain: false }),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary big', onclick: () => act('host:restart') }, 'لعبة جديدة ', icon('repeat')),
    ),
  );
}

const SCREENS = {
  prompt: renderPrompt,
  countdown: renderCountdown,
  discuss: renderDiscuss,
  vote: renderVote,
  taskResult: renderTaskResult,
  roundOver: renderRoundOver,
  final: renderFinal,
};

function render() {
  if (state.phase === 'lobby') {
    app.replaceChildren(topbar(), renderLobby());
    return;
  }
  const key = JSON.stringify([state.phase, state.step, state.round, state.standings]);
  if ($('#fk-root')?.dataset.key === key) return;
  const main = SCREENS[state.phase]();
  main.id = 'fk-root';
  main.dataset.key = key;
  app.replaceChildren(topbar(), main);
}

function sounds(prev, next) {
  if (prev.phase === next.phase && prev.step === next.step) {
    if (next.phase === 'vote' && next.round?.votedCount > prev.round?.votedCount) sfx.play('join');
    return;
  }
  if (next.phase === 'countdown') sfx.play('drumroll');
  else if (next.phase === 'discuss') sfx.play('reveal');
  else if (next.phase === 'vote') sfx.play('turn');
  else if (next.phase === 'taskResult') sfx.play('wrong');
  else if (next.phase === 'roundOver') sfx.play(next.round?.caught ? 'correct' : 'lose');
}

HOST_GAMES.faker = { render, updateLobby, sounds };
})();
