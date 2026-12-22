/* global shortRules, $, h, act, state, app, field, joinCard, gamePicker, kickButton, groupBox, dallalChoices, dallalRaceBoard, dallalRow, dallalHolds, confetti, icon, banksBox, endGame, HOST_GAMES */
'use strict';
(() => {
  function button(label, onClick, primary = false, disabled = false) {
    return h('button', { type: 'button', class: `btn ${primary ? 'primary big' : 'ghost'}`, disabled, onclick: onClick }, label);
  }

  function send(action, data = {}) {
    return act('host:party-action', { game: 'dallal', action, step: state.step, ...data });
  }

  function lobby() {
    return h('main', { class: 'lobby' }, joinCard(), h('section', { class: 'card' },
      gamePicker(), h('h2', {}, 'اللاعبين ', h('span', { id: 'player-count', class: 'count' })),
      h('ul', { id: 'players', class: 'chips' }),
      field('طريقة اللعب', h('select', { id: 'dallal-mode', onchange: e => act('host:settings', { mode: e.target.value }) },
        h('option', { value: 'coop' }, 'تعاون الشلة'), h('option', { value: 'race' }, 'سباق الفرق'))),
      state.settings.mode === 'race'
        ? field('عدد الفرق', h('select', { id: 'dallal-teams', onchange: e => act('host:settings', { teamCount: Number(e.target.value) }) },
          state.teamCountOptions.map(n => h('option', { value: n }, n))))
        : field('عدد الجولات', h('select', { id: 'dallal-rounds', onchange: e => act('host:settings', { rounds: Number(e.target.value) }) },
        state.roundsOptions.map(n => h('option', { value: n }, n)))),
      state.myBanks?.list.some(b => b.on)
        ? h('p', { class: 'hint' }, 'تلعبون بالأطقم من بنوككم المختارة.')
        : field('بنك الألغاز', h('select', { id: 'dallal-source', onchange: e => act('host:settings', { setSource: e.target.value }) },
          h('option', { value: 'classic' }, 'الدلال الكلاسيكية'), h('option', { value: 'pictures' }, 'ترتيب الصور · 30 طقمًا'), h('option', { value: 'challenges' }, 'التحدي الشامل · 80 لغزًا'))),
      banksBox(),
      groupBox(),
      shortRules('dallal', state.settings.mode === 'race'
        ? ['نفس الألغاز الخمسة لكل الفرق، والأسرع يفوز.', 'التسليم الغلط يوقف فريقه 30 ثانية.']
        : ['كل جوال فيه جزء من الحل. اقرأوها لبعض ورتّبوا.', 'إذا وافق الكل سلّموا. لكم محاولة وحدة كل جولة.']),
      h('button', { id: 'start', class: 'btn primary big', onclick: () => act('host:start', {}) }, 'ابدأ صفّ الدلال'),
      h('p', { id: 'dallal-hint', class: 'hint center' })));
  }

  function updateLobby() {
    $('#players').replaceChildren(...state.players.map(p =>
      h('li', { class: `chip${p.connected ? '' : ' away'}` }, h('span', {}, p.name), kickButton(p))));
    $('#player-count').textContent = state.players.length;
    if ($('#dallal-source')) $('#dallal-source').value = state.settings.setSource;
    $('#dallal-mode').value = state.settings.mode;
    if ($('#dallal-rounds')) $('#dallal-rounds').value = state.settings.rounds;
    if ($('#dallal-teams')) $('#dallal-teams').value = state.settings.teamCount;
    const count = state.players.filter(p => p.connected).length;
    $('#start').disabled = count < state.rules.minPlayers;
    $('#dallal-hint').textContent = count < state.rules.minPlayers ? `تحتاجون ${state.rules.minPlayers} لاعبين متصلين على الأقل` : '';
  }

  const row = (pots, editing) => dallalRow(pots, editing ? { send, paused: state.round.paused } : {});

  function stage() {
    const r = state.round;
    if (state.race) return h('main', { class: 'stage' }, dallalRaceBoard(state.race),
      state.phase === 'final' ? button('العبوا من جديد', () => act('host:restart'), true) : button('إنهاء السباق', endGame));
    if (state.phase === 'final') return h('main', { class: 'stage narrow final' },
      state.solved ? confetti() : null, h('div', { class: 'trophy' }, icon(state.solved ? 'trophy' : 'handshake')),
      h('h1', { class: 'winner-name' }, `حلّيتوا ${state.solved} من ${state.completed}`),
      h('p', { class: 'center muted' }, state.solved && state.solved === state.completed ? 'ولا صفّ فاتكم!' : 'نتيجة الشلة كلها مع بعض'),
      button('لعبة جديدة', () => act('host:restart'), true));
    if (state.phase === 'reveal') return h('main', { class: 'stage' },
      h('div', { class: `verdict ${r.won ? 'good' : 'bad'}` }, icon(r.won ? 'circle-check' : 'circle-x'), r.won ? ' صح عليكم!' : ' راحت هالجولة'),
      r.prompt ? [h('h2', { class: 'center' }, r.prompt), h('p', { class: 'question' }, 'الجواب الصحيح: ' + r.solution[0].name)]
        : h('div', { class: `dl-compare${r.won ? '' : ' two'}` },
          h('section', {}, h('h2', { class: 'center' }, 'الصف الصحيح'), row(r.solution, false)),
          r.won ? null : h('section', {}, h('h2', { class: 'center' }, 'الصف اللي سلّمتوه'), row(r.order, false))),
      h('details', { class: 'rules' }, h('summary', {}, 'قرائن الجولة'), h('ul', {}, r.clues.map(c => h('li', {}, c)))),
      h('div', { class: 'actions' }, button(r.number === r.total ? 'النتيجة النهائية' : 'الجولة الجاية',
        () => act('host:next', { step: state.step }), true), button('إنهاء اللعبة', endGame)));
    return h('main', { class: 'stage' }, h('h1', { class: 'center' }, r.prompt || (r.title ? `صفّوا قطع ${r.title}` : 'كيف تصفّون الدلال؟')),
      h('p', { class: 'center' }, r.prompt ? 'كل واحد يشرح بطاقته، واتفقوا على جواب.' : 'اقرأوا القرائن من جوالاتكم، واسحبوا كل قطعة لمكانها. المكان 1 هو أول الصف.'),
      r.prompt ? dallalChoices(r, send) : row(r.order, true), h('p', { class: 'center', 'aria-live': 'polite' }, r.paused ? 'بانتظار لاعب ثانٍ يكمل الصف' : `وافق ${r.agreedCount} من ${r.activeCount} على الحل`),
      h('div', { class: 'actions' }, button('سلّموا حل اللغز', () => send('submit'), true, !r.canSubmit), button('إنهاء اللعبة', endGame)));
  }

  function render() {
    if (dallalHolds(render)) return;
    const r = state.round;
    const header = h('header', { class: 'topbar' }, h('div', { class: 'brand' }, 'صفّ الدلال'),
      r ? h('div', { class: 'pill' }, `جولة ${r.number} من ${r.total}`) : null,
      h('div', { class: 'pill room-pill' }, 'الغرفة ', state.code));
    app.replaceChildren(header, state.phase === 'lobby' ? lobby() : stage());
  }

  HOST_GAMES.dallal = { render, updateLobby, lobbyKey: () => state.phase === 'lobby' && state.settings.mode === 'race' ? `race:${state.teamCountOptions.join('.')}` : 'coop' };
})();
