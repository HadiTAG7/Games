/* global h, state, act, timerEl, standingsList, icon */
'use strict';

function rmAuction({ state: view = state, tapStep: send = act } = {}) {
  const { round: r, phase, step } = view;
  if (!r) return [];
  const button = (label, action, options = {}) => h('button', {
    type: 'button', class: 'btn big ' + (options.primary ? 'primary' : ''), disabled: options.disabled,
    onclick: () => {
      if (options.confirm && !window.confirm(options.confirm)) return;
      send('host:party-action', { game: 'auction', action, step }, step);
    },
  }, label);
  const card = (...children) => h('section', { class: 'card center' }, ...children);
  const controls = (...children) => h('div', { class: 'actions rm-pad' }, ...children);
  const category = h('h2', { class: 'question' }, r.category);
  if (phase === 'bidding') return [
    card(h('p', { class: 'muted' }, 'المزايدة السرّية'), category,
      h('p', {}, 'كم إجابة مختلفة تقدر تقول في 30 ثانية؟'),
      h('span', { class: 'pill' }, `وصلت ${r.bidCount} من ${r.playerCount} مزايدات`)),
    controls(button('اقفل المزاد واكشف أعلى رقم', 'close', { primary: true, disabled: !r.bidCount }),
      button('تخطّ الجولة', 'void', { confirm: 'تتخطى الجولة بدون نقاط؟' })),
  ];
  if (phase === 'predicting') return [
    card(category, h('h1', {}, `${r.bidder.name} يتحدّى بـ ${r.target}`),
      r.tied ? h('p', {}, 'تعادل أعلى رقم وفاز اللي ثبّت مزايدته أول') : null,
      h('p', {}, 'البقية يتوقعون من جوالاتهم قبل ما يبدأ العدّ.'),
      h('span', { class: 'pill' }, `وصل ${r.predictionCount} من ${r.predictorCount} توقعات`)),
    controls(button('ابدأ الـ30 ثانية', 'go', { primary: true,
      confirm: r.predictionCount < r.predictorCount ? 'باقي توقعات. تبدأ التحدي وتقفل التوقعات؟' : null }),
      button('تخطّ الجولة', 'void', { confirm: 'تتخطى الجولة بدون نقاط؟' })),
  ];
  if (phase === 'challenge') return [
    card(category, h('p', {}, `الدور على ${r.bidder.name}`), timerEl(r.endsAt),
      h('h1', { dir: 'ltr' }, `${r.count} / ${r.target}`),
      h('p', {}, 'احسب كل إجابة صحيحة ومختلفة مرة واحدة.')),
    controls(button('✓ إجابة صحيحة', 'correct', { primary: true }),
      button('تراجع عن آخر إجابة', 'undo', { disabled: !r.count }),
      button('استسلم اللاعب', 'give-up', { confirm: 'تنهي التحدي وتحسبه محاولة غير ناجحة؟' })),
  ];
  if (phase === 'reveal') return [
    card(category, h('h1', {}, r.success === null ? 'جولة بدون نقاط' : r.success ? 'وفّى بالمزايدة!' : 'ما لحق على العدد'),
      r.success !== null ? h('p', {}, `${r.bidder.name} ذكر ${r.count} من ${r.target}`) : null,
      r.reviewed ? h('p', { class: 'muted' }, icon('tv'), ' تعدّل العدّ بعد مراجعة الفار') : null,
      r.success !== null && r.predictions.length ? h('ul', { class: 'chips bid-guesses' }, r.predictions.map(p =>
        h('li', { class: `chip${p.points ? ' right' : ''}` }, `${p.name}: ${p.value ? 'يقدر' : 'ما يقدر'}`, p.points ? h('b', { dir: 'ltr' }, ` +${p.points}`) : null))) : null),
    standingsList(view.standings),
    // «الفار»: fix the count after the challenge; the result and the points follow.
    r.success !== null ? card(h('p', { class: 'muted' }, icon('tv'), ' مراجعة الفار: صحّح العدّ والنتيجة تتعدّل'),
      h('div', { class: 'actions' },
        button('− احذف إجابة', 'review-remove', { disabled: !r.count }),
        button('+ أضف إجابة', 'review-add', { disabled: r.count >= r.target }))) : null,
    controls(h('button', { class: 'btn primary big', onclick: () => send('host:next', { step }, step) },
      view.roundNumber >= view.totalRounds ? 'النتيجة النهائية' : 'الجولة الجاية')),
  ];
  return [];
}
