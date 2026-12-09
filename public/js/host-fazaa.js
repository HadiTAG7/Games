/* global $, h, act, state, app, joinCard, gamePicker, kickButton, groupBox, banksBox, endGame, timerEl, confetti, icon, sfx, HOST_GAMES */
'use strict';

(() => {
  function lobby() {
    return h('main', { class: 'lobby' }, joinCard(), h('section', { class: 'card' },
      gamePicker(),
      h('h2', {}, 'اللاعبين ', h('span', { id: 'player-count', class: 'count' })),
      h('ul', { id: 'players', class: 'chips' }),
      h('h2', {}, 'عزيمة الشلة'),
      h('p', {}, state.rules.instructions),
      h('p', { class: 'muted' }, state.rules.scoring),
      banksBox(),
      groupBox(),
      h('button', { id: 'start', class: 'btn primary big', onclick: () => act('host:start') }, 'ابدأ فزعة'),
      h('p', { id: 'start-hint', class: 'hint center' }),
    ));
  }

  function updateLobby() {
    const online = state.players.filter((p) => p.connected).length;
    $('#players').replaceChildren(...state.players.map((p) => h('li', { class: `chip${p.connected ? '' : ' away'}` },
      h('span', {}, p.name), kickButton(p))));
    $('#player-count').textContent = online;
    $('#start').disabled = online < state.rules.minPlayers;
    $('#start-hint').textContent = online < state.rules.minPlayers ? 'تحتاجون ٣ جوالات متصلة على الأقل' : '٣ جولات · دقيقة لكل عزيمة';
  }

  function render() {
    const r = state.round;
    const step = state.step;
    const playing = state.phase === 'playing';
    const button = (label, click) => h('button', { class: 'btn primary big', onclick: click }, label);
    const main = state.phase === 'lobby' ? lobby() : h('main', { class: 'stage narrow' },
      h('p', { class: 'category-tag' }, `العزيمة ${state.roundNumber} من ${state.totalRounds}`),
      playing ? timerEl(r.endsAt) : null,
      state.phase === 'final' && state.wins > 0 ? confetti() : null,
      h('h1', { class: 'question center' }, playing ? 'جهّزوا العزيمة' : state.phase === 'final' ? `جهّزتوا ${state.wins} من ${state.totalRounds} عزايم` : r.resultText),
      h('div', { class: 'card center' },
        h('h2', {}, `${r.completed} من ${r.goal} طلب جاهز`),
        h('div', { class: 'who-progress-bar' }, h('span', { style: `width:${100 * r.completed / r.goal}%` })),
        h('p', {}, `الأخطاء ${r.errors} من ${r.maxErrors}`),
      ),
      playing && r.endsAt === null ? h('p', { class: 'verdict' }, r.waiting ? 'ننتظر ٣ جوالات متصلة' : 'المضيف وقّف الوقت', h('small', { class: 'verdict-note' }, ` · باقي ${r.remainingSeconds} ث`)) : null,
      playing ? h('p', { class: 'muted center' }, 'نادوا بطلباتكم واضغطوا الأزرار من الجوالات') : null,
      h('div', { class: 'actions' }, playing
        ? button(r.hostPaused ? 'كمّل الوقت' : 'وقّف الوقت', () => act('host:party-action', { game: 'fazaa', action: r.hostPaused ? 'resume' : 'pause', step }))
        : state.phase === 'final'
          ? button('لعبة جديدة', () => act('host:restart'))
          : button(state.roundNumber === state.totalRounds ? 'النتيجة النهائية' : 'العزيمة الجاية', () => act('host:next', { step })),
      state.phase !== 'final' ? h('button', { class: 'btn ghost', onclick: endGame }, 'إنهاء اللعبة') : null),
    );
    app.replaceChildren(h('header', { class: 'topbar' }, h('div', { class: 'brand' }, 'فزعة'), h('div', { class: 'pill' }, 'الغرفة ', state.code)), main);
  }

  function sounds(prev, next) {
    if (next.phase === 'roundOver' && prev.phase === 'playing') sfx.play(next.round.result === 'ready' ? 'win' : 'timeUp');
    else if (prev.phase === 'playing' && next.phase === 'playing' && next.round.errors > prev.round.errors) sfx.play('wrong');
  }

  HOST_GAMES.fazaa = { render, updateLobby, sounds };
})();
