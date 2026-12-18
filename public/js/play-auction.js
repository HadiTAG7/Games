/* global h, state, app, emit, socket, toast, icon, session, timerEl, standingsList, screenKey, PLAY_GAMES */
'use strict';

(() => {
  function content() {
    const { phase, round: r, me, step } = state;
    const note = text => h('p', { class: 'muted' }, text);
    const button = (label, click) => h('button', { class: 'btn primary big', onclick: click }, label);
    const send = async (action, value) => {
      const reply = await emit(socket, 'player:party-action', { game: 'auction', action, value, step });
      if (!reply.ok) toast(reply.error);
    };
    if (phase === 'lobby') return [h('h2', {}, 'جاهز للمزاد؟'), note('زايد على عدد إجاباتك في ٣٠ ثانية، وتقدر تعدّل رقمك لين ينقفل المزاد. عند التعادل يفوز أول من ثبّت الرقم. تكسب أو تخسر قيمة مزايدتك × ١٠٠. التوقّع الصحيح بـ١٠٠ نقطة.')];
    if (phase === 'final') return [h('h1', {}, state.isWinner ? 'فزت بالمزاد!' : 'انتهى المزاد'),
      h('p', {}, `ترتيبك ${me.rank} · نقاطك ${me.score}`), standingsList(state.standings, { highlightId: me.id, showGain: false })];
    if (!me.inRound) return [h('h2', {}, 'جولة شغّالة'), note('تدخل المزاد من الجولة الجاية')];
    const heading = h('h2', { class: 'question' }, r.category);
    if (phase === 'bidding') {
      // Until the bids close, a bid can change; a new number loses its place in a tie.
      const placed = r.myBid !== null;
      const select = h('select', { id: 'auction-bid' },
        Array.from({ length: state.rules.maxBid }, (_, i) => h('option', { value: i + 1, selected: i + 1 === (placed ? r.myBid : 5) }, i + 1)));
      return [heading,
        placed ? h('p', { class: 'pill' }, 'مزايدتك السرّية ' + r.myBid) : null,
        h('label', { class: 'field' }, placed ? 'تبي تغيّر الرقم؟' : 'كم إجابة مختلفة تقدر تذكر في ٣٠ ثانية؟', select),
        button(placed ? 'عدّل مزايدتي' : 'ثبّت مزايدتي السرّية', () => send('bid', Number(select.value))),
        note(placed
          ? 'تقدر تعدّل لين ينقفل المزاد. عند التعادل يفوز أول من ثبّت الرقم، فلو غيّرت رقمك يُحسب وقت التعديل.'
          : 'عند التعادل يفوز أول من ثبّت الرقم.')];
    }
    if (phase === 'predicting') return [heading, h('h2', {}, `${r.bidder.name} عليه يذكر ${r.target}`),
      r.tied ? note('تعادل أعلى رقم وفاز أسرع مزايد') : null,
      me.isBidder ? note('أنت صاحب المزاد! جهّز إجاباتك وانتظر إشارة البداية.') :
        r.myPrediction !== null ? note('ثبّتّ توقعك · ' + (r.myPrediction ? 'يقدر' : 'ما يقدر')) :
          [note('تتوقع يقدر يوصل للعدد؟'), h('div', { class: 'actions' }, button('يقدر', () => send('predict', true)),
            button('ما يقدر', () => send('predict', false)))]];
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
