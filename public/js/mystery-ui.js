/* global h, icon */
'use strict';

// Shared UI helpers for «خمن المجهول» on host and player screens.

const MY_CATS = {
  lifestyle: { name: 'يوميات وأذواق', icon: 'sparkles' },
  numbers: { name: 'أرقام وتوقيت', icon: 'list-ordered' },
  people: { name: 'أصحاب ومواقف', icon: 'users' },
  entertainment: { name: 'ترفيه وأكل وسفر', icon: 'popcorn' },
  wild: { name: 'أسئلة شاطحة', icon: 'zap' },
};

function myCategoryBadge(categoryId, categoryName) {
  const meta = MY_CATS[categoryId] ?? { name: categoryName ?? '', icon: 'search' };
  return h('div', { class: 'my-cat-badge' }, icon(meta.icon), ` ${categoryName || meta.name}`);
}

function myRulesList() {
  return h('ul', { class: 'rules-list' },
    h('li', {}, 'في كل جولة يوصل نفس السؤال لكل اللاعبين على جوالاتهم إلا لاعب واحد هو «المجهول» يوصله سؤال مختلف بدون ما يدري إنه المختلف!'),
    h('li', {}, 'بعد ما الكل يكتب إجابته، يطلع «السؤال الحقيقي» وتطلع إجابات كل اللاعبين بأسمائهم على الشاشة الكبيرة.'),
    h('li', {}, 'هنا يبدأ التحليل والضحك! المجهول يحاول يرقّع إجابته الغريبة، والبقية يحاولون يصيدونه.'),
    h('li', {}, 'تصوّتون من الجوالات: اللي يصيد المجهول ياخذ 100 نقطة (+50 بونص لو كشفتوه كأغلبية).'),
    h('li', {}, 'ولو قدر المجهول ينجو وما أخذ أعلى الأصوات ياخذ 200 نقطة (+50 بونص لو محد صوّت عليه أبداً)!'),
  );
}

function myAnswersGrid(answers, { mysteryId = null, myId = null } = {}) {
  if (!answers?.length) return null;
  return h('div', { class: 'my-answers-grid' }, answers.map((item) => {
    const isMystery = mysteryId && item.id === mysteryId;
    const isMe = myId && item.id === myId;
    return h('div', {
      class: `my-answer-card${isMystery ? ' is-mystery' : ''}${isMe ? ' is-me' : ''}`,
    },
      h('div', { class: 'my-answer-head' },
        h('b', { class: 'my-answer-name' }, avatarBadge(item.id, 'xs'), ' ', item.name),
        isMystery ? h('span', { class: 'my-mystery-tag' }, icon('search'), ' المجهول') : null,
      ),
      h('div', { class: `my-answer-text${item.text ? '' : ' muted'}` }, item.text || 'ما جاوب بالوقت'),
    );
  }));
}

function myTally(result, mysteryId) {
  if (!result?.tally?.length) return h('p', { class: 'muted center' }, 'محد صوّت هالمرة');
  return h('ul', { class: 'fk-tally' }, result.tally.map((row) => h('li', {
    class: `fk-tally-row${row.id === mysteryId ? ' accused' : ''}`,
  },
    h('div', { class: 'my-tally-info' },
      h('span', { class: 'fk-tally-name' }, avatarBadge(row.id, 'xs'), ' ', row.name, row.id === mysteryId ? [' ', icon('search')] : ''),
      row.voters?.length ? h('small', { class: 'muted' }, `صوّت له: ${row.voters.join('، ')}`) : null,
    ),
    h('span', { class: 'pill' }, `${row.votes} ${row.votes === 1 ? 'صوت' : row.votes === 2 ? 'صوتين' : 'أصوات'}`),
  )));
}

function myRoundTitle(state) {
  return `جولة ${state.roundNumber} من ${state.totalRounds}`;
}
