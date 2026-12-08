/* global h, icon, pointsText */
'use strict';

// Shared UI pieces for «عدّدها» (Top 10 بالعكس), used on both host and player screens.

const T10_LIFELINES = {
  hint: { name: 'تلميح', icon: 'lightbulb', desc: 'يعطيك تلميح لأصعب خانة مخفية' },
  trap: { name: 'كشف فخ', icon: 'crosshair', desc: 'يكشف وحدة من بطاقات الفخ المخفية' },
  double: { name: 'مضاعفة x2', icon: 'zap', desc: 'يضاعف نقاط إجابتك الصح في هالدور' },
};

const T10_JUDGES = {
  auto: { name: 'تصحيح آلي ذكي', icon: 'bot', desc: 'كل لاعب يكتب من جواله والسيرفر يطابقها فوراً' },
  host: { name: 'تحكيم المضيف', icon: 'gavel', desc: 'يتكلمون بصوت عالي والمضيف يكشف الخانات والفخاخ' },
};

function t10StrikeDots(strikes, maxStrikes) {
  return h('span', { class: 't10-strikes', 'aria-label': `${strikes} من ${maxStrikes} أخطاء` },
    Array.from({ length: maxStrikes }, (_, i) => h('span', { class: `t10-dot${i < strikes ? ' hit' : ''}` })));
}

/** The 2-column Top-10 board (#1 = 100 … #10 = 1,000). */
function t10Board(round, { peek = false, onReveal = null, over = false } = {}) {
  return h('ol', { class: 't10-board' }, round.slots.map((slot) => {
    const show = slot.open || over || peek;
    const clickable = Boolean(onReveal && !slot.open && !over);
    const tier = slot.rank >= 8 ? ' high' : slot.rank >= 4 ? ' mid' : ' low';
    const cls = `t10-slot${slot.open ? ' open' : ''}${!slot.open && over ? ' missed' : ''}${!slot.open && peek ? ' peek' : ''}${tier}${clickable ? ' clickable' : ''}`;
    const body = [
      h('span', { class: 't10-rank' }, `#${slot.rank}`),
      h('span', { class: 't10-answer' },
        show ? slot.a : '؟',
        slot.open && slot.by ? h('small', { class: 't10-by' }, slot.by.name) : null),
      h('span', { class: `t10-pts${slot.doubled ? ' doubled' : ''}` },
        slot.open && slot.doubled ? `${slot.earned} (×2)` : slot.points),
    ];
    if (clickable) {
      return h('li', {}, h('button', { type: 'button', class: cls, onclick: () => onReveal(slot.index) }, ...body));
    }
    return h('li', { class: cls }, ...body);
  }));
}

/** Trap cards strip: revealed traps for everyone, plus hidden traps clickable when host is peeking. */
function t10Traps(round, { peek = false, onTrap = null, over = false } = {}) {
  const visible = round.traps.filter((t) => t.open || over || peek);
  if (!visible.length && !round.hiddenTrapsCount) return null;
  return h('section', { class: 't10-traps-wrap' },
    h('div', { class: 't10-traps-head' },
      h('span', {}, icon('triangle-alert'), ' بطاقات الفخ (−150 نقطة)'),
      !over && round.hiddenTrapsCount ? h('small', { class: 'muted' }, `مخفي: ${round.hiddenTrapsCount}`) : null),
    visible.length ? h('div', { class: 't10-traps' }, visible.map((tr) => {
      const clickable = Boolean(onTrap && !tr.open && !over);
      const cls = `t10-trap${tr.open ? ' open' : ' peek'}${tr.by === 'hit' ? ' hit' : ''}${tr.by === 'lifeline' ? ' safe' : ''}`;
      const badge = tr.open
        ? (tr.by === 'hit' ? `طيّح ${tr.player?.name ?? ''} (−150)` : `كشفه ${tr.player?.name ?? ''}`)
        : 'فخ مخفي';
      const content = [
        h('div', { class: 't10-trap-top' }, h('b', {}, icon('triangle-alert'), ' ', tr.a), h('small', {}, badge)),
        tr.why ? h('p', { class: 't10-trap-why' }, tr.why) : null,
      ];
      if (clickable) {
        return h('button', { type: 'button', class: `${cls} clickable`, onclick: () => onTrap(tr.index) }, ...content);
      }
      return h('div', { class: cls }, ...content);
    })) : null);
}

/** Dramatic event banner showing what happened on the last turn. */
function t10EventBanner(ev) {
  if (!ev) return null;
  const who = ev.player?.name ?? 'لاعب';
  if (ev.kind === 'hit') {
    return h('div', { class: 'banner good t10-event' },
      icon('circle-check'), ` ${who} جاب المركز #${ev.rank}: «`, h('b', {}, ev.text), `» (+${ev.points}${ev.doubled ? ' مضاعفة ×2!' : ''})`);
  }
  if (ev.kind === 'trap') {
    return h('div', { class: 'banner bad t10-event' },
      icon('triangle-alert'), ` فخ! ${who} طاح في «`, h('b', {}, ev.text), `» (−${Math.abs(ev.points)} نقطة)`,
      ev.why ? h('small', { class: 't10-event-why' }, ev.why) : null);
  }
  if (ev.kind === 'timeout') {
    return h('div', { class: 'banner bad t10-event' }, icon('timer'), ` خلص وقت ${who}${ev.out ? ' وطلع من هالجولة' : ''}`);
  }
  if (ev.kind === 'miss') {
    return h('div', { class: 'banner bad t10-event' },
      icon('circle-x'), ev.text ? ` ${who} كتب «${ev.text}» — مو في القائمة` : ` خطأ على ${who}`,
      ev.out ? ' (3 أخطاء: طلع من الجولة)' : '');
  }
  if (ev.kind === 'lifeline') {
    const meta = T10_LIFELINES[ev.lifeline];
    if (ev.lifeline === 'trap') {
      return h('div', { class: 'banner t10-event info' },
        icon('crosshair'), ` ${who} استخدم كشف فخ وانكشف: «`, h('b', {}, ev.text), '»');
    }
    if (ev.lifeline === 'double') {
      return h('div', { class: 'banner t10-event gold' },
        icon('zap'), ` ${who} فعّل مضاعفة ×2 على هالدور!`);
    }
    return h('div', { class: 'banner t10-event info' },
      icon(meta?.icon ?? 'lightbulb'), ` ${who} استخدم تلميح للمركز #${ev.rank}`);
  }
  return null;
}

/** Player turn order rail with live scores, strikes, and active highlight. */
function t10TurnRail(round, { maxStrikes, meId = null } = {}) {
  return h('ul', { class: 't10-rail' }, round.order.map((p) => h('li', {
    class: `t10-player${p.current ? ' current' : ''}${p.out ? ' out' : ''}${p.id === meId ? ' me' : ''}${p.connected ? '' : ' away'}`,
  },
    h('span', { class: 't10-player-name' }, p.name),
    h('span', { class: 't10-player-score', 'data-bump': `t10-score-${p.id}` }, p.score),
    t10StrikeDots(p.strikes, maxStrikes),
  )));
}

function t10RulesList(settings) {
  const auto = settings?.judge !== 'host';
  return h('ul', { class: 'rules-list' },
    h('li', {}, 'في كل جولة قائمة توب 10 مخفية، لكن النقاط بالعكس: المركز #1 يعطي 100 نقطة، والمركز #10 يعطي 1,000 نقطة!'),
    h('li', {}, 'انتبه من بطاقات الفخ: إجابات شكلها مضمونة لكنها تخصم 150 نقطة وتحسب خطأ.'),
    h('li', {}, auto
      ? 'اللاعب اللي عليه الدور يكتب إجابته من جواله، والسيرفر يصححها فوراً.'
      : 'اللاعب اللي عليه الدور يقول إجابته بصوت عالي، والمضيف يكشف الخانة أو الفخ (ويقدر يتحكم من جواله).'),
    h('li', {}, 'كل لاعب له 3 أخطاء في الجولة؛ إذا خلصت أخطاؤه ينتظر الجولة الجاية. وتخلص الجولة بانكشاف الـ 10 خانات أو خروج الكل.'),
    h('li', {}, 'لكل لاعب 3 وسائل مساعدة مرة وحدة في القيم كامل: تلميح لأصعب خانة، كشف فخ، ومضاعفة ×2.'),
  );
}
