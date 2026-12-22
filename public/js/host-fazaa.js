/* global $, h, act, state, app, joinCard, gamePicker, kickButton, groupBox, banksBox, endGame, timerEl, confetti, icon, sfx, HOST_GAMES */
'use strict';

(() => {
  const SLOTS = 24; // a big group's gathering has more requests than fit on the screen: the latest are shown
  let drawn = { round: null, count: 0 };

  /** The gathering coming together: an empty place for every request, filled by a picture as it's done. */
  function gathering(r) {
    const key = `${state.code}:${state.roundNumber}`;
    const before = drawn.round === key ? drawn.count : r.done.length;
    drawn = { round: key, count: r.done.length };
    const from = Math.max(0, Math.min(r.done.length, r.goal) - SLOTS + (r.done.length < r.goal ? 1 : 0));
    return h('ol', { class: `fz-scene${r.result ? ` ${r.result}` : ''}`, 'aria-label': `${r.completed} من ${r.goal} طلب جاهز` },
      Array.from({ length: Math.min(SLOTS, r.goal) }, (_, i) => {
        const item = r.done[from + i];
        if (!item) return h('li', { class: 'fz-slot', 'aria-hidden': 'true' });
        return h('li', { class: `fz-slot done${from + i >= before ? ' enter' : ''}` },
          item.art ? h('img', { src: `/fazaa/${item.art}.webp`, alt: '', width: 224, height: 224 }) : h('span', { class: 'fz-check' }, icon('check')),
          h('b', {}, item.label));
      }));
  }

  /** One mark per mistake allowed; a big group is allowed many, so then a number. */
  function mistakes(r) {
    return h('div', { class: 'fz-errors', 'aria-label': `الأخطاء ${r.errors} من ${r.maxErrors}` },
      h('small', {}, 'الأخطاء'),
      r.maxErrors <= 8
        ? h('span', { class: 'fz-marks' }, Array.from({ length: r.maxErrors }, (_, i) => h('span', { class: i < r.errors ? 'hit' : '' }, icon('x'))))
        : h('b', { 'data-bump': 'fz-errors' }, `${r.errors} من ${r.maxErrors}`));
  }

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
    $('#start-hint').textContent = online < state.rules.minPlayers ? 'تحتاجون 3 جوالات متصلة على الأقل' : '3 جولات · دقيقة لكل عزيمة';
  }

  function render() {
    const r = state.round;
    const step = state.step;
    const playing = state.phase === 'playing';
    const button = (label, click) => h('button', { class: 'btn primary big', onclick: click }, label);
    const main = state.phase === 'lobby' ? lobby() : h('main', { class: `stage fz-stage${state.phase === 'final' ? ' final' : ''}` },
      state.phase === 'final' ? h('div', { class: 'trophy' }, icon(state.wins > 0 ? 'trophy' : 'handshake')) : h('div', { class: 'fz-head' },
        h('div', { class: 'fz-count' }, h('small', {}, 'جاهز'), h('b', { 'data-bump': 'fz-done' }, `${r.completed} من ${r.goal}`)),
        playing ? timerEl(r.endsAt) : null,
        mistakes(r)),
      state.phase === 'final' && state.wins > 0 ? confetti() : null,
      h('h1', { class: 'question center' }, playing ? 'جهّزوا العزيمة' : state.phase === 'final' ? `جهّزتوا ${state.wins} من ${state.totalRounds} عزايم` : r.resultText),
      state.phase === 'final' ? h('p', { class: 'center muted' }, state.wins === state.totalRounds ? 'ما قصّرتوا، كل العزايم جهزت!' : state.wins ? 'كل مشارك أخذ نقطة سهرة عن كل عزيمة جهزت.' : 'المرة الجاية تضبط. جرّبوا تنادون بصوت أعلى!')
        : gathering(r),
      playing && r.endsAt === null ? h('p', { class: 'verdict' }, r.waiting ? 'ننتظر 3 جوالات متصلة' : 'المضيف وقّف الوقت', h('small', { class: 'verdict-note' }, ` · باقي ${r.remainingSeconds} ث`)) : null,
      playing ? h('p', { class: 'muted center' }, 'نادوا بطلباتكم واضغطوا الأزرار من الجوالات') : null,
      h('div', { class: 'actions' }, playing
        ? button(r.hostPaused ? 'كمّل الوقت' : 'وقّف الوقت', () => act('host:party-action', { game: 'fazaa', action: r.hostPaused ? 'resume' : 'pause', step }))
        : state.phase === 'final'
          ? button('لعبة جديدة', () => act('host:restart'))
          : button(state.roundNumber === state.totalRounds ? 'النتيجة النهائية' : 'العزيمة الجاية', () => act('host:next', { step })),
      state.phase !== 'final' ? h('button', { class: 'btn ghost', onclick: endGame }, 'إنهاء اللعبة') : null),
    );
    app.replaceChildren(h('header', { class: 'topbar' }, h('div', { class: 'brand' }, 'فزعة'),
      state.roundNumber && state.phase !== 'final' ? h('div', { class: 'pill' }, `العزيمة ${state.roundNumber} من ${state.totalRounds}`) : null,
      h('div', { class: 'pill' }, 'الغرفة ', h('b', {}, state.code))), main);
  }

  function sounds(prev, next) {
    if (next.phase === 'roundOver' && prev.phase === 'playing') sfx.play(next.round.result === 'ready' ? 'win' : 'timeUp');
    else if (prev.phase === 'playing' && next.phase === 'playing' && next.round.errors > prev.round.errors) sfx.play('wrong');
    else if (prev.phase === 'playing' && next.phase === 'playing' && next.round.completed > prev.round.completed) sfx.play('correct');
  }

  HOST_GAMES.fazaa = { render, updateLobby, sounds };
})();
