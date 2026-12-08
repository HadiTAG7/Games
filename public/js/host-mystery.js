/* global $, h, act, state, app, field, joinCard, gamePicker, kickButton, endGame, confetti, timerEl, standingsList,
   groupBox, HOST_GAMES, sfx, icon, MY_CATS, myCategoryBadge, myRulesList, myAnswersGrid, myTally, myRoundTitle */
'use strict';

// Host / TV screens for «خمن المجهول».
// Anti-spoiler: during 'answer', the TV NEVER shows either question or any answer;
// during 'discuss' and 'vote', only the main question & answers show, never who the Mystery player is.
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
    h('div', { class: 'brand' }, 'خمن المجهول ', icon('search')),
    inGame ? h('div', { class: 'pill' }, myRoundTitle(state)) : null,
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
    if (state.phase === 'lobby' && state.gameType === 'mystery') updateLobby();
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
  const rounds = h('select', { id: 'my-rounds', onchange: (e) => act('host:settings', { rounds: Number(e.target.value) }) },
    state.roundsOptions.map((n) => h('option', { value: n, selected: n === s.rounds }, `${n} جولات`)));
  const seconds = h('select', { id: 'my-seconds', onchange: (e) => act('host:settings', { answerSeconds: Number(e.target.value) }) },
    state.answerSecondsOptions.map((n) => h('option', { value: n, selected: n === s.answerSeconds },
      n === 0 ? 'بدون وقت محدد' : `${n} ثانية`)));
  const categories = h('div', { class: 'chips my-categories', role: 'group', 'aria-label': 'فئات الأسئلة' },
    state.categories.map((c) => h('button', {
      type: 'button',
      class: 'category-chip',
      'data-category': c.id,
      onclick: () => toggleCategory(c.id),
    }, icon(MY_CATS[c.id]?.icon ?? 'search'), h('span', {}, ` ${c.name}`), h('small', { class: 'category-count' }, c.count))));

  return h('main', { class: 'lobby' },
    joinCard(),
    h('section', { class: 'card' },
      gamePicker(),
      h('h2', {}, 'اللاعبين ', h('span', { id: 'player-count', class: 'count' })),
      h('ul', { id: 'players', class: 'chips' }),
      h('h2', {}, 'الإعدادات'),
      h('div', { class: 'settings' },
        field('عدد الجولات', rounds),
        field('وقت الإجابة', seconds),
        h('div', { class: 'field wide' },
          h('div', { class: 'field-head' },
            h('span', {}, 'فئات الأسئلة ', h('b', { id: 'my-cat-count' })),
            h('button', { type: 'button', class: 'link-btn small', onclick: () => setCategories(state.categories.map((c) => c.id)) }, 'الكل'),
            h('button', { type: 'button', class: 'link-btn small', onclick: () => setCategories([]) }, 'ولا وحدة'),
          ),
          categories,
        ),
      ),
      groupBox(),
      h('details', { class: 'rules' }, h('summary', {}, 'طريقة اللعب'), h('div', { id: 'rules-body' })),
      h('button', { id: 'start', class: 'btn primary big', onclick: () => send('host:start') }, 'ابدأ اللعبة ', icon('search')),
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
  document.querySelectorAll('.my-categories .category-chip').forEach((el) => {
    const on = picked.has(el.dataset.category);
    el.classList.toggle('picked', on);
    el.setAttribute('aria-pressed', String(on));
  });
  $('#my-cat-count').textContent = `(${picked.size} من ${state.categories.length})`;
  $('#rules-body').replaceChildren(myRulesList());

  const enough = state.players.length >= state.rules.minPlayers;
  $('#start').disabled = !enough || !picked.size;
  let hint = '';
  if (!enough) hint = `تحتاجون ${state.rules.minPlayers} لاعبين على الأقل (دخل ${state.players.length})`;
  else if (!picked.size) hint = 'اختر فئة واحدة على الأقل';
  $('#start-hint').textContent = hint;
}

/* ---------- Gameplay ---------- */

function renderAnswer() {
  const { round } = state;
  const done = new Set(round.answered);
  return h('main', { class: 'stage narrow my-stage' },
    myCategoryBadge(round.categoryId, round.categoryName),
    h('div', { class: 'fk-big-icon' }, icon('message-circle')),
    h('h1', { class: 'center' }, 'كل واحد يجاوب على سؤاله من جواله!'),
    round.endsAt ? timerEl(round.endsAt) : null,
    h('p', { class: 'hint center' }, 'واحد منكم وصله سؤال مختلف… وما يدري إنه هو المجهول!'),
    h('ul', { class: 'chips os-voters' }, round.players.map((p) => h('li', { class: `chip${done.has(p.id) ? ' done' : ''}` },
      done.has(p.id) ? [icon('circle-check'), ' '] : [icon('hourglass'), ' '], p.name))),
    h('p', { class: 'center' }, h('b', {}, `${done.size} من ${round.players.length}`), ' جاوبوا'),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary', onclick: () => send('host:my-close-answers') }, 'اكشف الإجابات الحين ', icon('eye')),
      h('button', { class: 'btn ghost', onclick: () => send('host:my-skip') }, icon('skip-forward'), ' تخطي السؤال'),
      h('button', { class: 'btn ghost', onclick: endGame }, 'إنهاء اللعبة'),
    ),
  );
}

function renderDiscuss() {
  const { round } = state;
  return h('main', { class: 'stage my-stage' },
    myCategoryBadge(round.categoryId, round.categoryName),
    h('div', { class: 'card fk-prompt-card my-question-card' },
      h('small', { class: 'muted' }, 'السؤال الحقيقي للجميع'),
      h('h1', { class: 'question' }, round.mainQuestion),
    ),
    h('p', { class: 'center muted' }, 'شوفوا إجابات بعض وحللوا! مين اللي جوابه غريب وحاس إنه كان يجاوب على سؤال ثاني؟'),
    myAnswersGrid(round.answers),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary big', onclick: () => send('host:my-vote') }, 'افتح التصويت: مين المجهول؟ ', icon('vote')),
      h('button', { class: 'btn ghost', onclick: () => send('host:my-skip') }, icon('skip-forward'), ' تخطي السؤال'),
      h('button', { class: 'btn ghost', onclick: endGame }, 'إنهاء اللعبة'),
    ),
  );
}

function renderVote() {
  const { round } = state;
  const voted = new Set(round.voted);
  return h('main', { class: 'stage my-stage' },
    h('div', { class: 'card fk-prompt-card my-question-card' },
      h('small', { class: 'muted' }, 'السؤال الحقيقي'),
      h('h2', { class: 'question small' }, round.mainQuestion),
    ),
    myAnswersGrid(round.answers),
    h('h2', { class: 'center' }, icon('vote'), ' صوّتوا من جوالاتكم: مين المجهول؟'),
    h('ul', { class: 'chips os-voters' }, round.players.map((p) => h('li', { class: `chip${voted.has(p.id) ? ' done' : ''}` },
      voted.has(p.id) ? [icon('circle-check'), ' '] : [icon('hourglass'), ' '], p.name))),
    h('p', { class: 'center' }, h('b', {}, `${voted.size} من ${round.players.length}`), ' صوّتوا'),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', onclick: () => send('host:my-close-vote') }, 'اقفل التصويت واكشف المجهول'),
    ),
  );
}

function renderReveal() {
  const { round } = state;
  const last = state.roundNumber >= state.totalRounds;
  if (round.aborted) {
    return h('main', { class: 'stage narrow my-stage' },
      h('div', { class: 'verdict bad' }, 'المجهول طلع من الغرفة، ننتقل للجولة الجاية'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary big', onclick: () => send('host:next') }, last ? 'النتيجة النهائية' : 'الجولة الجاية'),
      ),
    );
  }
  const caught = round.result?.caught;
  return h('main', { class: 'stage my-stage' },
    h('div', { class: `verdict ${caught ? 'good' : 'bad'}` },
      caught
        ? [icon('circle-check'), ` كشفتوه! المجهول هو ${round.mystery.name}`]
        : [icon('venetian-mask'), ` نجا المجهول! كان ${round.mystery.name}`]),
    h('div', { class: 'my-reveal-compare' },
      h('div', { class: 'card my-q-box main' },
        h('small', { class: 'muted' }, 'السؤال الحقيقي'),
        h('b', {}, round.mainQuestion),
      ),
      h('div', { class: 'card my-q-box odd' },
        h('small', {}, `سؤال المجهول (${round.mystery.name})`),
        h('b', {}, round.oddQuestion),
      ),
    ),
    myAnswersGrid(round.answers, { mysteryId: round.mystery.id }),
    h('h3', { class: 'center' }, 'نتيجة التصويت'),
    myTally(round.result, round.mystery.id),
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
  answer: renderAnswer,
  discuss: renderDiscuss,
  vote: renderVote,
  reveal: renderReveal,
  final: renderFinal,
};

function render() {
  if (state.phase === 'lobby') {
    app.replaceChildren(topbar(), renderLobby());
    return;
  }
  const key = JSON.stringify([state.phase, state.step, state.round, state.standings]);
  if ($('#my-root')?.dataset.key === key) return;
  const main = SCREENS[state.phase]();
  main.id = 'my-root';
  main.dataset.key = key;
  app.replaceChildren(topbar(), main);
}

function sounds(prev, next) {
  if (prev.phase === next.phase && prev.step === next.step) {
    if (next.phase === 'answer' && next.round?.answeredCount > prev.round?.answeredCount) sfx.play('join');
    if (next.phase === 'vote' && next.round?.votedCount > prev.round?.votedCount) sfx.play('join');
    return;
  }
  if (next.phase === 'answer') sfx.play('turn');
  else if (next.phase === 'discuss') sfx.play('reveal');
  else if (next.phase === 'vote') sfx.play('turn');
  else if (next.phase === 'reveal') sfx.play(next.round?.result?.caught ? 'correct' : 'lose');
}

HOST_GAMES.mystery = { render, updateLobby, sounds };
})();
