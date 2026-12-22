/* global h, state, app, emit, socket, toast, icon, session, timerEl, standingsList, screenKey, PLAY_GAMES */
'use strict';

(() => {
  let draft = { round: null, value: 5 }; // the number on the stepper, kept through redraws

  /** A big − 5 + for the bid; holding a button keeps counting. */
  function stepper(max) {
    const shown = h('output', { id: 'auction-bid', 'aria-live': 'polite' }, draft.value);
    const buttons = [];
    const set = (value) => {
      draft.value = Math.min(max, Math.max(1, value));
      shown.textContent = draft.value;
      buttons.forEach(([el, by]) => { el.disabled = by < 0 ? draft.value === 1 : draft.value === max; });
    };
    const button = (by, label, sign) => {
      let timer;
      const stop = () => clearTimeout(timer);
      const el = h('button', {
        type: 'button', class: 'bid-step', 'aria-label': label,
        onclick: (e) => { if (e.detail === 0) set(draft.value + by); }, // the keyboard; a finger is handled below
        onpointerdown: (e) => {
          if (e.button) return;
          const again = (wait) => { timer = setTimeout(() => { set(draft.value + by); again(110); }, wait); };
          set(draft.value + by);
          again(450);
        },
        onpointerup: stop, onpointerleave: stop, onpointercancel: stop,
        oncontextmenu: (e) => e.preventDefault(),
      }, sign);
      buttons.push([el, by]);
      return el;
    };
    const box = h('div', { class: 'bid-stepper', role: 'group', 'aria-label': 'رقم المزايدة' },
      button(1, 'زد واحد', '+'), shown, button(-1, 'نقّص واحد', '−'));
    set(draft.value);
    return box;
  }

  function content() {
    const { phase, round: r, me, step } = state;
    const note = text => h('p', { class: 'muted' }, text);
    const button = (label, click) => h('button', { class: 'btn primary big', onclick: click }, label);
    const send = async (action, value) => {
      const reply = await emit(socket, 'player:party-action', { game: 'auction', action, value, step });
      if (!reply.ok) toast(reply.error);
    };
    if (phase === 'lobby') return [h('h2', {}, 'جاهز للمزاد؟'), note('زايد على عدد إجاباتك في 30 ثانية، وتقدر تعدّل رقمك لين ينقفل المزاد. عند التعادل يفوز أول من ثبّت الرقم. تكسب أو تخسر قيمة مزايدتك × 100. التوقّع الصحيح بـ100 نقطة.')];
    if (phase === 'final') return [h('h1', {}, state.isWinner ? 'فزت بالمزاد!' : 'انتهى المزاد'),
      h('p', {}, `ترتيبك ${me.rank} · نقاطك ${me.score}`), standingsList(state.standings, { highlightId: me.id, showGain: false })];
    if (!me.inRound) return [h('h2', {}, 'جولة شغّالة'), note('تدخل المزاد من الجولة الجاية')];
    const heading = h('h2', { class: 'question' }, r.category);
    if (phase === 'bidding') {
      // Until the bids close, a bid can change; a new number loses its place in a tie.
      const placed = r.myBid !== null;
      const round = `${state.code}:${state.roundNumber}`;
      if (draft.round !== round) draft = { round, value: r.myBid ?? 5 };
      return [heading,
        placed ? h('p', { class: 'pill' }, icon('lock'), ' مزايدتك السرّية ', h('b', {}, r.myBid)) : null,
        h('p', {}, placed ? 'تبي تغيّر الرقم؟' : 'كم إجابة مختلفة تقدر تذكر في 30 ثانية؟'),
        stepper(state.rules.maxBid),
        button(placed ? 'عدّل مزايدتي' : 'ثبّت مزايدتي السرّية', () => send('bid', draft.value)),
        note(placed
          ? 'تقدر تعدّل لين ينقفل المزاد. عند التعادل يفوز أول من ثبّت الرقم، فلو غيّرت رقمك يُحسب وقت التعديل.'
          : 'عند التعادل يفوز أول من ثبّت الرقم.')];
    }
    if (phase === 'predicting') return [heading, h('h2', {}, `${r.bidder.name} عليه يذكر ${r.target}`),
      r.tied ? note('تعادل أعلى رقم وفاز أسرع مزايد') : null,
      me.isBidder ? note('أنت صاحب المزاد! جهّز إجاباتك وانتظر إشارة البداية.') :
        r.myPrediction !== null ? note('ثبّتّ توقعك · ' + (r.myPrediction ? 'يقدر' : 'ما يقدر')) :
          [note('تتوقع يقدر يوصل للعدد؟'), h('div', { class: 'bid-guess' },
            h('button', { type: 'button', class: 'btn big can', onclick: () => send('predict', true) }, icon('thumbs-up'), ' يقدر'),
            h('button', { type: 'button', class: 'btn big cannot', onclick: () => send('predict', false) }, icon('x'), ' ما يقدر'))]];
    if (phase === 'challenge') return [heading, timerEl(r.endsAt),
      h('h1', { dir: 'ltr' }, `${r.count} / ${r.target}`),
      note(me.isBidder ? 'دورك! عدّد بصوتك والمضيف يحسب إجاباتك المختلفة.' : r.bidder.name + ' يعدّد الحين')];
    return [heading, h('h2', {}, r.success === null ? 'جولة بدون نقاط' : r.success ? 'نجح التحدّي!' : 'ما اكتمل العدد'),
      r.reviewed ? h('p', { class: 'muted' }, icon('tv'), ' تعدّل العدّ بعد مراجعة الفار') : null,
      r.success !== null ? note(`${r.bidder.name} ذكر ${r.count} من ${r.target} · تغيّر رصيدك بـ${me.gained} نقاط`) : null,
      standingsList(state.standings, { highlightId: me.id })];
  }

  function render() {
    const key = JSON.stringify(['auction', state.code, state.phase, state.step, state.me, state.round?.myBid,
      state.round?.myPrediction, state.phase === 'final' || state.phase === 'reveal' ? state.standings : null]);
    if (screenKey === key) return;
    screenKey = key;
    app.replaceChildren(h('header', { class: 'topbar' }, h('div', { class: 'brand' }, icon('gavel'), ' المزاد'),
      h('span', { class: 'pill' }, session.name)), h('main', { class: 'stage narrow' },
      state.round ? h('p', { class: 'center muted' }, `الجولة ${state.roundNumber} من ${state.totalRounds}`) : null,
      h('section', { class: 'card center' }, ...content())));
  }

  PLAY_GAMES.auction = { render };
})();
