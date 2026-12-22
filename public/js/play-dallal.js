/* global shortRules, h, emit, socket, toast, state, app, timerEl, dallalChoices, dallalRaceBoard, dallalRow, dallalHolds, icon, screenKey: writable, PLAY_GAMES */
'use strict';
(() => {
  async function send(action, data = {}) {
    const res = await emit(socket, 'player:party-action', { game: 'dallal', action, step: state.step, ...data });
    if (!res.ok) toast(res.error);
  }

  const row = (pots, editing = false) => dallalRow(pots, editing ? { send, paused: state.round.paused } : {});

  function content() {
    const { phase, round: r, me } = state;
    if (state.race) {
      if (phase === 'final') return dallalRaceBoard(state.race);
      if (me.lockedUntil) return [h('h1', {}, `الفريق ${me.team} متوقف`), h('p', {}, 'الحل غلط. أوقفوا النقاش لين ينتهي الوقت.'), timerEl(me.lockedUntil)];
      if (!r) return [h('p', {}, 'تتابع السباق. تقدر تشارك من البداية في السباق الجاي.'), dallalRaceBoard(state.race)];
    }
    if (phase === 'lobby' && state.settings.mode === 'race') return h('p', {}, 'بانتظار البداية. بيتحدد فريقك على جوالك، والأسرع في حل الألغاز الخمسة يفوز.');
    if (phase === 'lobby') return [h('h1', {}, `حيّاك ${me.name}`),
      h('div', { class: 'card' }, shortRules('dallal', 'بتوصلك قرينة هنا. اقرأها للشلة وحلّوا مع بعض.'))];
    if (phase === 'final') return [h('h1', {}, 'نتيجة الشلة'), h('h2', {}, `حلّيتوا ${state.solved} من ${state.completed} جولات مكتملة`)];
    if (phase === 'reveal') return [h('h1', {}, r.won ? 'صح عليكم!' : 'راحت هالجولة'),
      h('h2', {}, r.prompt || 'الصف الصحيح'), r.prompt ? h('p', {}, 'الجواب الصحيح: ' + r.solution[0].name) : row(r.solution), r.won || r.prompt ? null : [h('h2', {}, 'الصف اللي سلّمتوه'), row(r.order)],
      h('p', { class: 'hint' }, 'انتظر المضيف يكمّل')];
    return [h('section', { class: 'card' }, h('h2', {}, 'قرينتك الخاصة'),
      r.paused ? h('p', {}, 'بانتظار لاعب ثانٍ يكمل معك') : [me.clues.map(c => h('p', { class: 'question' }, c)),
        (me.clueImages || []).map(p => h('figure', { style: 'display:inline-block;margin:.4rem;text-align:center' },
          h('img', { src: p.image, width: 96, height: 96, alt: '', style: 'border-radius:12px' }), h('figcaption', {}, p.name)))]),
      r.title ? h('p', {}, r.title) : null, h('h2', {}, r.prompt || (me.team ? `صفّ الفريق ${me.team}` : 'صفّ الشلة')), r.prompt ? dallalChoices(r, send) : row(r.order, true),
      h('p', { class: 'hint center' }, r.prompt ? 'أي تعديل يلغي الموافقات السابقة.' : 'اسحب القطعة لمكانها. أي تعديل يلغي الموافقات السابقة.'),
      h('p', { class: 'center', 'aria-live': 'polite' }, `وافق ${r.agreedCount} من ${r.activeCount}`),
      h('button', { type: 'button', class: 'btn primary big', disabled: r.paused || (r.prompt && !r.selected),
        'aria-pressed': String(me.agreed), onclick: () => send('agree', { agree: !me.agreed }) }, me.agreed ? 'تراجع عن موافقتي' : 'موافق على الحل'),
      r.canSubmit ? h('button', { type: 'button', class: 'btn good big', onclick: () => send('submit') }, 'سلّموا حل اللغز') : null];
  }

  function render() {
    screenKey = 'dallal';
    if (dallalHolds(render)) return;
    app.replaceChildren(h('header', { class: 'topbar' }, h('div', { class: 'brand' }, 'صفّ الدلال'),
      state.round ? h('div', { class: 'pill' }, `جولة ${state.roundNumber} من ${state.totalRounds}`) : null, h('div', { class: 'pill' }, state.me.name)),
    h('main', { class: 'stage narrow' }, content()));
  }

  PLAY_GAMES.dallal = { render, won: s => s.me.score > 0 };
})();
