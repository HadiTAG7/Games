/* global h, $, state, app, act, gamePicker, joinCard, groupBox, banksBox, kickButton, field, icon, standingsList, rmAuction, HOST_GAMES, endGame */
'use strict';

(() => {
  function lobby() {
    const rounds = h('select', { id: 'auction-rounds', onchange: e => act('host:settings', { rounds: Number(e.target.value) }) },
      state.roundsOptions.map(n => h('option', { value: n }, n + ' جولات')));
    return h('main', { class: 'lobby' }, joinCard(), h('section', { class: 'card' },
      gamePicker(), h('h2', {}, 'اللاعبين'), h('ul', { id: 'players', class: 'chips' }),
      field('عدد الجولات', rounds), banksBox(), groupBox(),
      h('details', { class: 'rules' }, h('summary', {}, 'طريقة اللعب'),
        h('p', {}, 'كل لاعب يزايد سرّاً على عدد الإجابات اللي يقدر يقولها في ٣٠ ثانية، ويقدر يعدّل رقمه لين ينقفل المزاد. أعلى رقم يفوز، وعند التعادل يفوز أول من ثبّت الرقم.'),
        h('p', {}, 'البقية يتوقعون إذا يقدر. المضيف يحسب الإجابات الصحيحة المختلفة. قيمة المزاد ١٠٠ نقطة لكل إجابة وعد فيها اللاعب. يكسبها إذا وفّى ويخسرها إذا ما لحق. التوقّع الصحيح بـ١٠٠ نقطة.'),
        h('p', {}, 'بعد التحدي يقدر المضيف يراجع العدّ (الفار): يضيف إجابة أو يحذفها، والنتيجة والنقاط تتعدّل.')),
      h('button', { id: 'start', class: 'btn primary big', onclick: () => act('host:start') }, 'افتح المزاد'),
      h('p', { id: 'auction-hint', class: 'hint center' })));
  }

  function updateLobby() {
    $('#players').replaceChildren(...state.players.map(p => h('li', { class: 'chip' + (p.connected ? '' : ' away') }, p.name, kickButton(p))));
    $('#auction-rounds').value = state.settings.rounds;
    const enough = state.players.filter(p => p.connected).length >= state.rules.minPlayers;
    $('#start').disabled = !enough;
    $('#auction-hint').textContent = enough ? '' : 'نحتاج لاعبين متصلين عشان نفتح المزاد';
  }

  function finalScreen() {
    const winners = state.standings.filter(row => row.rank === 1 && row.score > 0);
    return h('main', { class: 'stage narrow final' }, h('div', { class: 'trophy' }, icon('trophy')),
      h('h1', { class: 'winner-name' }, winners.length ? winners.map(p => p.name).join(' و') : 'انتهت اللعبة بدون نقاط'),
      standingsList(state.standings, { showGain: false }),
      h('button', { class: 'btn primary big', onclick: () => act('host:restart') }, 'العبوا مرة ثانية'));
  }

  function render() {
    const active = !['lobby', 'final'].includes(state.phase);
    const bar = h('header', { class: 'topbar' }, h('div', { class: 'brand' }, icon('gavel'), ' المزاد'),
      active ? h('span', { class: 'pill' }, `الجولة ${state.roundNumber} من ${state.totalRounds}`) : null,
      h('span', { class: 'pill' }, 'الغرفة ' + state.code));
    const main = active ? h('main', { class: 'stage narrow' }, ...rmAuction(),
      h('button', { class: 'btn ghost', onclick: endGame }, 'إنهاء اللعبة')) :
      state.phase === 'final' ? finalScreen() : lobby();
    app.replaceChildren(bar, main);
  }

  HOST_GAMES.auction = { render, updateLobby };
})();
