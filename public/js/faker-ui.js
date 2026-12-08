/* global h, icon */
'use strict';

// Shared UI helpers for «الممثل» (Fakin' It) on host and player screens.

const FK_TYPES = {
  point: { name: 'التأشير', icon: 'pointer', short: 'أشّر على شخص' },
  fingers: { name: 'الأصابع (0–10)', icon: 'hand-grab', short: 'ارفع أصابعك' },
  face: { name: 'تعبير الوجه', icon: 'laugh', short: 'سوِّ تعبير وجهك' },
  hand: { name: 'ارفع يدك', icon: 'hand', short: 'ارفع يدك أو خلّها تحت' },
  thumbs: { name: 'إبهام فوق / تحت', icon: 'thumbs-up', short: 'فوق أو تحت' },
};

function fkTypeBadge(categoryId, categoryName) {
  const meta = FK_TYPES[categoryId] ?? { name: categoryName ?? '', icon: 'clapperboard' };
  return h('div', { class: `fk-type-badge fk-type-${categoryId}` }, icon(meta.icon), ` ${categoryName || meta.name}`);
}

function fkRulesList(settings = {}) {
  const tasks = settings.tasksPerRound ?? 3;
  return h('ul', { class: 'rules-list' },
    h('li', {}, 'في كل جولة يوصل نص المهمة لكل الجوالات إلا لاعب واحد هو «الممثل» — ما يدري وش السؤال، بس يعرف نوع الحركة!'),
    h('li', {}, 'يبدأ العدّ التنازلي 3… 2… 1… والكل ينفّذ الحركة في نفس اللحظة قدام بعض (تأشير، أصابع 0–10، تعبير وجه، رفع يد، أو إبهام فوق/تحت).'),
    h('li', {}, 'بعدها ينكشف السؤال على الشاشة الكبيرة، ويبدأ التحقيق والضحك على اللي حركته مشبوهة!'),
    h('li', {}, `في كل جولة ${tasks === 1 ? 'مهمة وحدة' : tasks === 2 ? 'مهمتين' : '3 مهام'} لنفس الممثل. بعد كل مهمة تصوّتون من الجوالات: لو الأغلبية كشفت الممثل تنتهي الجولة وتاخذون نقاط أكبر كل ما كشفتوه بدري.`),
    h('li', {}, 'لو نجا الممثل وما كشفته الأغلبية ياخذ نقاط نجاة وتكملون للمهمة الجاية!'),
  );
}

function fkTally(result) {
  if (!result?.tally?.length) return h('p', { class: 'muted center' }, 'محد صوّت هالمرة');
  return h('ul', { class: 'fk-tally' }, result.tally.map((row) => h('li', {
    class: `fk-tally-row${result.accused?.id === row.id ? ' accused' : ''}`,
  },
    h('span', { class: 'fk-tally-name' }, row.name),
    h('span', { class: 'pill' }, `${row.votes} ${row.votes === 1 ? 'صوت' : row.votes === 2 ? 'صوتين' : 'أصوات'}`),
  )));
}

function fkRoundTitle(state) {
  const r = state.round;
  if (!r) return '';
  return `جولة ${state.roundNumber}/${state.totalRounds} · مهمة ${r.taskNumber}/${r.tasksPerRound}`;
}
