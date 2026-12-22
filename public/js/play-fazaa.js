/* global shortRules, $, h, state, app, emit, socket, toast, screenKey: writable, timerEl, PLAY_GAMES */
'use strict';

(() => {
  async function press(button, step, revision) {
    const res = await emit(socket, 'player:party-action', { game: 'fazaa', action: 'press', button, step, revision });
    if (!res.ok) toast(res.error);
  }

  function render() {
    screenKey = 'fazaa';
    const { phase, round: r, me, step } = state;
    const live = phase === 'playing' && r.endsAt !== null && me.buttons.length > 0;
    const key = `${state.code}:${me.id}:${step}`;
    if (live && $('#fz-live')?.dataset.key === key) {
      updateLive();
      return;
    }
    const main = h('main', { class: 'stage narrow' });
    if (phase === 'lobby') {
      main.append(h('h1', { class: 'question center' }, 'عزيمة الشلة'),
        h('div', { class: 'card' }, shortRules('fazaa', state.rules.instructions)),
        h('p', { class: 'hint center' }, 'انتظر المضيف يبدأ العزيمة'));
    } else if (live) {
      main.id = 'fz-live';
      main.dataset.key = key;
      main.append(timerEl(r.endsAt),
        h('div', { class: 'card center' },
          h('p', { class: 'category-tag' }, 'نادِ على الشلة'),
          h('h1', { id: 'fz-call', class: 'question', 'aria-live': 'polite' })),
        h('h2', { class: 'center' }, 'أزرارك'),
        h('p', { class: 'hint center' }, 'إذا أحد طلب شي عندك، اضغط زرّه'),
        h('div', { id: 'fz-buttons', class: 'fz-buttons' }, me.buttons.map((b) => h('button', {
          class: 'fz-button', type: 'button', 'data-control': b.id,
        }, b.art ? h('img', { src: `/fazaa/${b.art}.webp`, alt: '', width: 144, height: 144, draggable: 'false' }) : null, h('b', {}, b.label)))),
        h('p', { id: 'fz-feedback', class: 'center', role: 'status' }),
        h('p', { id: 'fz-progress', class: 'hint center' }));
    } else if (phase === 'playing') {
      main.append(h('h1', { class: 'question center' }, r.waiting ? 'ننتظر 3 جوالات متصلة' : r.hostPaused ? 'المضيف وقّف الوقت' : 'تدخل مع العزيمة الجاية'),
        h('p', { class: 'muted center' }, r.endsAt === null ? `باقي ${r.remainingSeconds} ثانية` : 'تابع تجهيز الشلة على الشاشة'));
    } else {
      main.append(h('h1', { class: 'question center' }, phase === 'final' ? `جهّزتوا ${state.wins} من ${state.totalRounds} عزايم` : r.resultText),
        h('div', { class: 'card center' }, h('h2', {}, `${r.completed} من ${r.goal} طلب جاهز`), h('p', {}, `الأخطاء ${r.errors} من ${r.maxErrors}`)),
        h('p', { class: 'muted center' }, `نقاطك في السهرة من فزعة · ${me.nightPoints}`));
    }
    app.replaceChildren(h('header', { class: 'topbar' }, h('div', { class: 'brand' }, 'فزعة'),
      state.roundNumber ? h('div', { class: 'pill' }, `العزيمة ${state.roundNumber}`) : null, h('div', { class: 'pill' }, me.name)), main);
    if (live) updateLive();
  }

  // Keep controls mounted while teammates tap. A changing score shouldn't
  // remove a button underneath a finger, or move keyboard focus.
  function updateLive() {
    const { me, round: r, step } = state;
    const call = $('#fz-call');
    if (call.textContent !== me.call) call.textContent = me.call;
    for (const el of $('#fz-buttons').children) el.onclick = () => press(el.dataset.control, step, me.revision);
    const feedback = me.feedback === 'right' ? 'صح! تمّ الطلب' : me.feedback === 'wrong' ? 'ما أحد طلب هالزر. اسمع النداء وجرّب من جديد' : '';
    if ($('#fz-feedback').textContent !== feedback) $('#fz-feedback').textContent = feedback;
    $('#fz-progress').textContent = `${r.completed} من ${r.goal} طلب جاهز · الأخطاء ${r.errors} من ${r.maxErrors}`;
  }

  PLAY_GAMES.fazaa = { render, won: (s) => s.me.nightPoints > 0 };
})();
