/* global $, h, emit, toast, socket, app, state, screenKey: writable, confetti, timerEl, standingsList, PLAY_GAMES, sfx, icon, pointsText,
   FK_TYPES, fkTypeBadge, fkRulesList, fkTally, fkRoundTitle */
'use strict';

// Player screens for «الممثل» (Fakin' It).
// Your secret task card shows on press-and-hold (or tap) so nobody peeking at
// your phone can tell whether you're the Faker or got the real prompt!
(() => {
function topbar() {
  return h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, 'الممثل ', icon('clapperboard')),
    state.phase !== 'lobby' ? h('div', { class: 'pill' }, pointsText(state.me.score)) : null,
    h('div', { class: 'pill' }, state.me.name),
  );
}

function secretTaskCard() {
  const { me, round } = state;
  const meta = FK_TYPES[round.categoryId] ?? { name: round.categoryName, icon: 'clapperboard' };
  const face = me.isFaker
    ? [
      h('span', { class: 'os-card-emoji' }, icon('clapperboard')),
      h('b', { class: 'os-card-word' }, 'أنت الممثل!'),
      h('small', {}, `نوع الحركة: ${round.categoryName}`),
      h('div', { class: 'sc-card-mission' }, h('small', {}, 'خطتك'), h('b', {}, me.fakerHint)),
    ]
    : [
      h('small', {}, `${round.categoryName} · ${round.action}`),
      h('b', { class: 'os-card-word fk-card-prompt' }, round.prompt),
      h('small', {}, 'لا تقرأها بصوت عالي! انتظر العدّ التنازلي'),
    ];
  const card = h('button', {
    type: 'button',
    class: `os-card fk-card${me.isFaker ? ' impostor' : ''}`,
    'aria-label': 'اضغط مطولاً عشان تشوف مهمتك',
    oncontextmenu: (e) => e.preventDefault(),
  },
    h('div', { class: 'os-card-cover' },
      h('span', { class: 'os-card-emoji' }, icon(meta.icon)),
      h('b', {}, 'اضغط مطولاً عشان تشوف مهمتك'),
      h('small', {}, `نوع الحركة: ${round.categoryName}`)),
    h('div', { class: 'os-card-face' }, ...face),
  );
  const show = (on) => card.classList.toggle('open', on);
  card.addEventListener('pointerdown', (e) => { e.preventDefault(); show(true); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) card.addEventListener(ev, () => show(false));
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(true); } });
  card.addEventListener('keyup', () => show(false));
  return card;
}

function renderLobby() {
  return h('main', { class: 'stage narrow' },
    h('div', { class: 'wave' }, icon('clapperboard')),
    h('h1', { class: 'center' }, `أهلاً ${state.me.name}`),
    h('p', { class: 'muted center' }, 'انتظر المضيف يبدأ اللعبة…'),
    h('p', { class: 'center' }, `عدد اللاعبين: ${state.playerCount}`),
    h('div', { class: 'card' }, h('h2', {}, 'طريقة اللعب'), fkRulesList(state.settings)),
  );
}

function renderWaiting() {
  return h('main', { class: 'stage narrow fk-stage' },
    h('div', { class: 'os-big' }, icon('hourglass')),
    h('h1', { class: 'center' }, 'دخلت والجولة شغّالة'),
    h('p', { class: 'center muted' }, 'تلعب معهم من الجولة الجاية.'),
  );
}

function renderPrompt() {
  const { round } = state;
  return h('main', { class: 'stage narrow fk-stage' },
    h('p', { class: 'center muted' }, fkRoundTitle(state)),
    fkTypeBadge(round.categoryId, round.categoryName),
    secretTaskCard(),
    h('p', { class: 'hint center' }, 'اقرأ مهمتك بالسر واستعد لما يبدأ المضيف العدّ التنازلي!'),
  );
}

function renderCountdown() {
  const { round, me } = state;
  return h('main', { class: 'stage narrow fk-stage fk-countdown' },
    fkTypeBadge(round.categoryId, round.categoryName),
    h('h1', { class: 'center' }, me.isFaker ? 'مثّل معهم الحين!' : 'استعد… نفّذ مع الكل!'),
    timerEl(round.endsAt),
    h('p', { class: 'center muted' }, me.isFaker ? me.fakerHint : round.action),
    secretTaskCard(),
  );
}

function renderDiscuss() {
  const { round, me } = state;
  return h('main', { class: 'stage narrow fk-stage' },
    fkTypeBadge(round.categoryId, round.categoryName),
    h('div', { class: 'card fk-prompt-card' },
      h('small', { class: 'muted' }, 'المهمة كانت'),
      h('h1', { class: 'question small' }, round.prompt),
    ),
    me.isFaker
      ? h('div', { class: 'banner bad' }, icon('clapperboard'), ' أنت الممثل! برّر حركتك وحاول تبعد الشك عنك!')
      : h('p', { class: 'center muted' }, 'مين اللي حركته أو تعبيره كان غريب؟ ناقشوا قبل التصويت!'),
  );
}

async function castVote(target) {
  const res = await emit(socket, 'player:fk-vote', { target });
  if (!res.ok) toast(res.error);
}

function renderVote() {
  const { round, me } = state;
  return h('main', { class: 'stage narrow fk-stage' },
    h('p', { class: 'center muted' }, round.prompt),
    h('h1', { class: 'center' }, icon('vote'), ' مين الممثل؟'),
    me.isFaker
      ? h('p', { class: 'hint center' }, 'صوّت لأي شخص عشان تبعد الشبهة عنك!')
      : h('p', { class: 'center muted' }, me.vote ? `اخترت ${me.voteName} · تقدر تغيّر لين يقفل التصويت` : 'اختر اللي تشك إنه الممثل'),
    h('div', { class: 'os-vote-grid' }, round.players.filter((p) => p.id !== me.id).map((p) => h('button', {
      type: 'button',
      class: `btn big os-vote-btn${me.vote === p.id ? ' picked' : ''}`,
      onclick: () => castVote(p.id),
    }, p.name, me.vote === p.id ? [' ', icon('circle-check')] : ''))),
    h('p', { class: 'hint center' }, `صوّت ${round.votedCount} من ${round.players.length}`),
  );
}

function renderTaskResult() {
  const { round, me } = state;
  const res = round.lastResult;
  return h('main', { class: 'stage narrow fk-stage' },
    h('div', { class: `verdict ${me.isFaker ? 'good' : 'bad'}` },
      me.isFaker ? [icon('party-popper'), ` نجوت هالمرة! (+${me.taskGained})`] : [icon('venetian-mask'), ' الممثل نجا!']),
    !me.isFaker && me.taskGained
      ? h('div', { class: 'banner good' }, icon('sparkles'), ` أنت صِدته بصوتك! (+${me.taskGained} نقطة)`)
      : null,
    fkTally(res),
    h('p', { class: 'hint center' }, 'انتظر المهمة الجاية لنفس الممثل…'),
  );
}

function renderRoundOver() {
  const { round, me } = state;
  if (round.aborted) {
    return h('main', { class: 'stage narrow fk-stage' },
      h('div', { class: 'verdict bad' }, 'الممثل طلع من الغرفة'),
      h('p', { class: 'hint center' }, 'انتظر الجولة الجاية…'));
  }
  const gained = round.gains?.[me.id] ?? 0;
  return h('main', { class: 'stage narrow fk-stage' },
    h('div', { class: `verdict ${round.caught ? (me.isFaker ? 'bad' : 'good') : (me.isFaker ? 'good' : 'bad')}` },
      round.caught
        ? (me.isFaker ? 'انكشفت!' : `كشفتوا الممثل: ${round.faker.name}!`)
        : (me.isFaker ? 'نجوت من كل المهام! بطل التمثيل!' : `نجا الممثل: كان ${round.faker.name}`)),
    gained ? h('div', { class: 'banner good' }, icon('sparkles'), ` كسبت في هالجولة +${gained} نقطة`) : null,
    standingsList(state.standings, { highlightId: me.id, showGain: false }),
    h('p', { class: 'hint center' }, state.roundNumber >= state.totalRounds ? 'انتظر النتيجة النهائية…' : 'انتظر الجولة الجاية…'),
  );
}

function renderFinal() {
  const { me } = state;
  const won = me.rank === 1 && me.score > 0;
  const top = state.standings.filter((r) => r.rank === 1 && r.score > 0).map((r) => r.name);
  return h('main', { class: 'stage narrow final' },
    won ? confetti() : null,
    h('div', { class: 'trophy' }, won ? icon('trophy') : icon('gamepad-2')),
    h('h1', { class: 'center' }, won ? 'أنت الفائز!' : 'انتهت اللعبة'),
    !won && top.length ? h('p', { class: 'center' }, 'الفائز: ', h('b', {}, top.join(' و '))) : null,
    standingsList(state.standings, { highlightId: me.id, showGain: false }),
    h('p', { class: 'hint center' }, 'المضيف يقدر يبدأ لعبة جديدة'),
  );
}

const SCREENS = {
  lobby: renderLobby,
  prompt: renderPrompt,
  countdown: renderCountdown,
  discuss: renderDiscuss,
  vote: renderVote,
  taskResult: renderTaskResult,
  roundOver: renderRoundOver,
  final: renderFinal,
};

function render() {
  screenKey = 'faker';
  const key = JSON.stringify([state.phase, state.step, state.me, state.round, state.standings, state.settings]);
  if ($('#fk-root')?.dataset.key === key) return;
  const inRound = state.me.inRound || ['lobby', 'final'].includes(state.phase);
  const main = inRound ? SCREENS[state.phase]() : renderWaiting();
  main.id = 'fk-root';
  main.dataset.key = key;
  app.replaceChildren(topbar(), main);
}

function sounds(prev, next) {
  if (prev.phase === next.phase && prev.step === next.step) return;
  if (next.phase === 'countdown') sfx.play('turn');
  else if (next.phase === 'discuss') sfx.play('reveal');
  else if (next.phase === 'roundOver') {
    const good = next.round?.caught ? !next.me.isFaker : next.me.isFaker;
    sfx.play(good ? 'correct' : 'wrong');
  }
}

const won = (s) => s.me.rank === 1 && s.me.score > 0;

PLAY_GAMES.faker = { render, sounds, won };
})();
