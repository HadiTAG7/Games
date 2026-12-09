/* global $, h, act, state, app, field, joinCard, gamePicker, kickButton, groupBox, banksBox, endGame, HOST_GAMES */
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
      field('عدد الجولات', h('select', { id: 'dallal-rounds', onchange: e => act('host:settings', { rounds: Number(e.target.value) }) },
        state.roundsOptions.map(n => h('option', { value: n }, n)))),
      banksBox(),
      groupBox(),
      h('p', {}, 'كل جوال فيه جزء من الحل. اقرأوا قرائنكم لبعض، وحرّكوا الدلال لين تتفقون على صف واحد. لكم تسليم واحد بكل جولة.'),
      h('button', { id: 'start', class: 'btn primary big', onclick: () => act('host:start', {}) }, 'ابدأ صفّ الدلال'),
      h('p', { id: 'dallal-hint', class: 'hint center' })));
  }

  function updateLobby() {
    $('#players').replaceChildren(...state.players.map(p =>
      h('li', { class: `chip${p.connected ? '' : ' away'}` }, h('span', {}, p.name), kickButton(p))));
    $('#player-count').textContent = state.players.length;
    $('#dallal-rounds').value = state.settings.rounds;
    const count = state.players.filter(p => p.connected).length;
    $('#start').disabled = count < state.rules.minPlayers;
    $('#dallal-hint').textContent = count < state.rules.minPlayers ? 'تحتاجون لاعبين متصلين على الأقل' : '';
  }

  function row(pots, editing) {
    return h('ol', { style: 'list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr));gap:.6rem' },
      pots.map((p, i) => h('li', { class: 'card center', style: `border-top:.32rem solid ${p.color};padding:1rem .4rem` },
        h('small', {}, `المكان ${i + 1}`), h('h2', {}, h('span', { style: `color:${p.color}` }, p.symbol), ' ', p.name),
        editing ? h('div', { class: 'actions' },
          button('قدّم', () => send('move', { id: p.id, direction: -1 }), false, i === 0 || state.round.paused),
          button('أخّر', () => send('move', { id: p.id, direction: 1 }), false, i === pots.length - 1 || state.round.paused)) : null)));
  }

  function stage() {
    const r = state.round;
    if (state.phase === 'final') return h('main', { class: 'stage narrow final' },
      h('h1', { class: 'center' }, 'نتيجة الشلة'), h('p', { class: 'question center' }, `حلّيتوا ${state.solved} من ${state.completed} جولات مكتملة`),
      button('العبوا من جديد', () => act('host:restart'), true));
    if (state.phase === 'reveal') return h('main', { class: 'stage' },
      h('h1', { class: 'center' }, r.won ? 'صح عليكم! صفّيتوها' : 'راحت هالجولة'),
      h('h2', {}, 'الصف الصحيح'), row(r.solution, false),
      r.won ? null : [h('h2', {}, 'الصف اللي سلّمتوه'), row(r.order, false)],
      h('details', { class: 'rules' }, h('summary', {}, 'قرائن الجولة'), h('ul', {}, r.clues.map(c => h('li', {}, c)))),
      h('div', { class: 'actions' }, button(r.number === r.total ? 'النتيجة النهائية' : 'الجولة الجاية',
        () => act('host:next', { step: state.step }), true), button('إنهاء اللعبة', endGame)));
    return h('main', { class: 'stage' }, h('h1', { class: 'center' }, 'كيف تصفّون الدلال؟'),
      h('p', { class: 'center' }, 'اقرأوا القرائن من جوالاتكم. المكان ١ هو أول الصف.'),
      row(r.order, true), h('p', { class: 'center', 'aria-live': 'polite' }, r.paused ? 'بانتظار لاعب ثانٍ يكمل الصف' : `وافق ${r.agreedCount} من ${r.activeCount} على هذا الصف`),
      h('div', { class: 'actions' }, button('سلّموا الصف النهائي', () => send('submit'), true, !r.canSubmit), button('إنهاء اللعبة', endGame)));
  }

  function render() {
    const r = state.round;
    const header = h('header', { class: 'topbar' }, h('div', { class: 'brand' }, 'صفّ الدلال'),
      r ? h('div', { class: 'pill' }, `جولة ${r.number} من ${r.total}`) : null,
      h('div', { class: 'pill' }, 'الغرفة ', state.code));
    app.replaceChildren(header, state.phase === 'lobby' ? lobby() : stage());
  }

  HOST_GAMES.dallal = { render, updateLobby };
})();
