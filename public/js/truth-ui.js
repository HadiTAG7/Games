/* global shortRules, h, icon */
'use strict';

// Pieces of «صح ولا خطأ» shared by the host and player pages.

function tfRulesList(s, rules) {
  const { right, speed } = rules.points;
  return shortRules('truth',
    `تطلع عبارة، ومعك ${s.seconds} ثواني: «صح» ولا «خطأ»؟`,
    'أول ضغطة هي جوابك.',
    `الجواب الصح ${right}، وفوقها لين ${speed} على السرعة.`,
  );
}

function tfRoundTitle(round) {
  return `العبارة ${round.number} من ${round.total}`;
}

/** «صح» or «خطأ», big, with the line on why. */
function tfAnswer(result) {
  return h('div', { class: `tf-answer ${result.answer ? 'yes' : 'no'}` },
    h('b', {}, icon(result.answer ? 'circle-check-big' : 'circle-x'), result.answer ? ' صح' : ' خطأ'),
    result.why ? h('p', { class: 'tf-why' }, result.why) : null,
  );
}

/** How the room split: said «صح», said «خطأ», didn't answer. */
function tfSplit(result) {
  const box = (cls, label, n, right) => h('div', { class: `tf-split-box ${cls}${right ? ' right' : ''}` }, h('b', {}, n), h('small', {}, label));
  return h('div', { class: 'tf-split' },
    box('yes', 'قالوا صح', result.yes, result.answer === true),
    box('no', 'قالوا خطأ', result.no, result.answer === false),
    result.none ? box('none', 'ما جاوبوا', result.none, false) : null,
  );
}

/** The fastest right answers of this statement. */
function tfBest(result) {
  if (!result.best.length) return h('p', { class: 'hint center' }, 'محد جابها هالمرة');
  return h('ol', { class: 'chips tf-best' }, result.best.map((r, i) => h('li', { class: 'chip' },
    i === 0 ? [icon('zap'), ' '] : '', r.name, h('b', {}, h('bdi', { dir: 'ltr' }, ` +${r.points}`)))));
}
