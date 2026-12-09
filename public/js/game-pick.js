/* global h, timerEl, icon, gameLogo, toast */
'use strict';

function gamePickCard(room, host, send) {
  const poll = room.gamePick;
  const btn = (label, action, primary = false) => h('button', {
    type: 'button', class: 'btn' + (primary ? ' primary' : ''), onclick: action,
  }, label);
  if (!poll) return h('section', { class: 'card game-pick-card' },
    h('h2', {}, icon('dices'), ' وش نلعب؟'),
    h('p', { class: 'hint' }, 'اختاروا لعبتكم الجاية بتصويت مدته ٢٠ ثانية.'),
    h('div', { class: 'actions' },
      btn('رشّح ثلاث ألعاب', () => send('host:pick-open', { quick: false }), true),
      btn('ألعاب سريعة', () => send('host:pick-open', { quick: true })),
    ),
  );
  const voting = poll.phase === 'voting';
  const tying = poll.phase === 'tie';
  const subtitle = voting ? (host ? 'صوّتوا من جوالاتكم' : poll.myVote ? 'تم تسجيل صوتك' : 'اختر اللعبة اللي تبيها')
    : tying ? (poll.total ? 'تعادلت الأصوات. المضيف يحسم الاختيار.' : 'ما وصل أي صوت. المضيف يختار اللعبة.')
      : poll.error;
  return h('section', { class: 'card game-pick-card' },
    h('h1', {}, icon('dices'), ' وش نلعب؟'),
    h('p', { class: 'muted' }, `غرفة ${room.code} · ${poll.quick ? 'ألعاب سريعة' : 'كل الألعاب'}`),
    h('p', { role: 'status' }, subtitle),
    voting ? timerEl(poll.endsAt) : null,
    h('div', { class: 'game-pick-options' }, poll.options.map(({ id, name, count }) => {
      const selected = poll.myVote === id;
      const choose = voting && !host && !poll.myVote;
      const decide = host && tying && poll.leaders.includes(id);
      const label = [gameLogo(id, 'sm'), h('b', {}, name), h('span', {}, selected ? 'صوتك' : null),
        h('span', { class: 'pill', 'aria-label': `عدد الأصوات ${count}` }, String(count))];
      return choose || decide
        ? btn(label, () => send(choose ? 'player:pick-vote' : 'host:pick-resolve', { id: poll.id, choice: id }), decide)
        : h('div', { class: 'game-pick-row' }, label);
    })),
    h('p', { class: 'hint' }, `مجموع الأصوات: ${poll.total}`),
    host && poll.phase === 'blocked' ? btn('حاول تبدأ اللعبة', () => send('host:pick-resolve', { id: poll.id, choice: poll.winner }), true) : null,
    host ? btn('إلغاء التصويت', () => send('host:pick-cancel', { id: poll.id })) : null,
  );
}

function announceGamePick(previous, next) {
  const result = next.lastGamePick;
  if (result && previous?.gamePick?.id === result.id) {
    const winner = result.options.find((o) => o.id === result.winner);
    toast(`اختيار الشلة: ${winner.name} · الأصوات: ${winner.count}`, 'ok');
  }
}
