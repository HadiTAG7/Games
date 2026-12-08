/* global $, h, emit, toast, socket, app, state, screenKey: writable, confetti, timerEl, standingsList, PLAY_GAMES, sfx, icon, pointsText,
   myCategoryBadge, myRulesList, myAnswersGrid, myTally, myRoundTitle */
'use strict';

// Player screens for «خمن المجهول».
// Strict anti-spoiler: during 'answer', every player sees the EXACT same clean
// question + answer form — the odd player does NOT know they got a different
// question until answers are revealed on the big screen in 'discuss'!
(() => {
let draftText = '';
let draftStep = -1;

function topbar() {
  return h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, 'خمن المجهول ', icon('search')),
    state.phase !== 'lobby' ? h('div', { class: 'pill' }, pointsText(state.me.score)) : null,
    h('div', { class: 'pill' }, state.me.name),
  );
}

function renderLobby() {
  return h('main', { class: 'stage narrow' },
    h('div', { class: 'wave' }, icon('search')),
    h('h1', { class: 'center' }, `أهلاً ${state.me.name}`),
    h('p', { class: 'muted center' }, 'انتظر المضيف يبدأ اللعبة…'),
    h('p', { class: 'center' }, `عدد اللاعبين: ${state.playerCount}`),
    h('div', { class: 'card' }, h('h2', {}, 'طريقة اللعب'), myRulesList()),
  );
}

function renderWaiting() {
  return h('main', { class: 'stage narrow my-stage' },
    h('div', { class: 'os-big' }, icon('hourglass')),
    h('h1', { class: 'center' }, 'دخلت والجولة شغّالة'),
    h('p', { class: 'center muted' }, 'تلعب معهم من الجولة الجاية.'),
  );
}

async function submitAnswer(text) {
  const res = await emit(socket, 'player:my-answer', { text });
  if (!res.ok) toast(res.error);
  else toast('انرسلت إجابتك!');
}

function renderAnswer() {
  const { round, me } = state;
  if (draftStep !== state.step) {
    draftStep = state.step;
    draftText = me.answer ?? '';
  }
  const input = h('input', {
    id: 'my-answer-input',
    type: 'text',
    maxlength: state.rules.maxAnswerLength,
    placeholder: 'اكتب إجابتك هنا…',
    autocomplete: 'off',
    value: draftText,
    oninput: (e) => { draftText = e.target.value; },
  });
  const form = h('form', {
    class: 'card my-answer-form',
    onsubmit: (e) => {
      e.preventDefault();
      submitAnswer(input.value);
    },
  },
    h('label', { class: 'field' },
      h('span', {}, 'إجابتك'),
      input,
    ),
    h('button', { type: 'submit', class: 'btn primary big' },
      me.answer ? ['تعديل الإجابة ', icon('circle-check')] : ['أرسل الإجابة ', icon('send')]),
  );

  return h('main', { class: 'stage narrow my-stage' },
    h('p', { class: 'center muted' }, myRoundTitle(state)),
    myCategoryBadge(round.categoryId, round.categoryName),
    round.endsAt ? timerEl(round.endsAt) : null,
    h('div', { class: 'card fk-prompt-card my-question-card' },
      h('small', { class: 'muted' }, 'سؤالك'),
      h('h1', { class: 'question small' }, me.question),
    ),
    me.answer
      ? h('div', { class: 'banner good' }, icon('circle-check'), ` وصلت إجابتك: «${me.answer}» · تقدر تعدلها لين يخلص الكل`)
      : null,
    form,
    h('p', { class: 'hint center' }, `جاوب ${round.answeredCount} من ${round.players.length}`),
  );
}

function renderDiscuss() {
  const { round, me } = state;
  const realisedOdd = me.question && round.mainQuestion && me.question !== round.mainQuestion;
  return h('main', { class: 'stage narrow my-stage' },
    myCategoryBadge(round.categoryId, round.categoryName),
    h('div', { class: 'card fk-prompt-card my-question-card' },
      h('small', { class: 'muted' }, 'السؤال الحقيقي للجميع'),
      h('h1', { class: 'question small' }, round.mainQuestion),
    ),
    realisedOdd
      ? h('div', { class: 'banner bad' }, icon('venetian-mask'), ` مفاجأة! أنت المجهول! سؤالك كان: «${me.question}» — حاول تبرّر إجابتك!`)
      : h('p', { class: 'center muted' }, 'شوفوا إجابات بعض وناقشوا مين اللي سؤاله كان غير!'),
    myAnswersGrid(round.answers, { myId: me.id }),
    h('p', { class: 'hint center' }, 'انتظر المضيف يفتح التصويت…'),
  );
}

async function castVote(target) {
  const res = await emit(socket, 'player:my-vote', { target });
  if (!res.ok) toast(res.error);
}

function renderVote() {
  const { round, me } = state;
  const realisedOdd = me.question && round.mainQuestion && me.question !== round.mainQuestion;
  return h('main', { class: 'stage narrow my-stage' },
    h('p', { class: 'center muted' }, round.mainQuestion),
    h('h1', { class: 'center' }, icon('vote'), ' مين المجهول؟'),
    realisedOdd
      ? h('p', { class: 'hint center' }, 'صوّت لأي شخص عشان تبعد الشبهة عنك!')
      : h('p', { class: 'center muted' }, me.vote ? `اخترت ${me.voteName} · تقدر تغيّر لين يقفل التصويت` : 'اختر اللي تشك إنه المجهول'),
    h('div', { class: 'os-vote-grid' }, round.answers.filter((a) => a.id !== me.id).map((a) => h('button', {
      type: 'button',
      class: `btn big os-vote-btn my-vote-btn${me.vote === a.id ? ' picked' : ''}`,
      onclick: () => castVote(a.id),
    },
      h('span', { class: 'my-vote-who' }, a.name, me.vote === a.id ? [' ', icon('circle-check')] : ''),
      h('small', { class: 'my-vote-ans' }, a.text || 'ما جاوب'),
    ))),
    h('p', { class: 'hint center' }, `صوّت ${round.votedCount} من ${round.players.length}`),
  );
}

function renderReveal() {
  const { round, me } = state;
  if (round.aborted) {
    return h('main', { class: 'stage narrow my-stage' },
      h('div', { class: 'verdict bad' }, 'المجهول طلع من الغرفة'),
      h('p', { class: 'hint center' }, 'انتظر الجولة الجاية…'));
  }
  const caught = round.result?.caught;
  const gained = round.gains?.[me.id] ?? 0;
  const goodForMe = me.isMystery ? !caught : caught;
  return h('main', { class: 'stage narrow my-stage' },
    h('div', { class: `verdict ${goodForMe ? 'good' : 'bad'}` },
      caught
        ? (me.isMystery ? 'انكشفت!' : `كشفتوا المجهول: ${round.mystery.name}!`)
        : (me.isMystery ? [icon('party-popper'), ' نجوت! ما كشفوك!'] : `نجا المجهول: كان ${round.mystery.name}`)),
    gained ? h('div', { class: 'banner good' }, icon('sparkles'), ` كسبت في هالجولة +${gained} نقطة`) : null,
    h('div', { class: 'card my-q-box odd' },
      h('small', {}, `سؤال المجهول (${round.mystery.name}) كان`),
      h('b', {}, round.oddQuestion),
    ),
    myTally(round.result, round.mystery.id),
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
  answer: renderAnswer,
  discuss: renderDiscuss,
  vote: renderVote,
  reveal: renderReveal,
  final: renderFinal,
};

function render() {
  screenKey = 'mystery';
  const key = state.phase === 'answer'
    // Avoid re-rendering and losing keyboard focus while typing in 'answer'; only re-render on phase/step/answer/count change
    ? JSON.stringify([state.phase, state.step, state.me.answer, state.round?.answeredCount])
    : JSON.stringify([state.phase, state.step, state.me, state.round, state.standings, state.settings]);
  if ($('#my-root')?.dataset.key === key) return;
  const focused = state.phase === 'answer' && document.activeElement?.id === 'my-answer-input';
  const selStart = focused ? document.activeElement.selectionStart : null;
  const inRound = state.me.inRound || ['lobby', 'final'].includes(state.phase);
  const main = inRound ? SCREENS[state.phase]() : renderWaiting();
  main.id = 'my-root';
  main.dataset.key = key;
  app.replaceChildren(topbar(), main);
  if (focused) {
    const inp = $('#my-answer-input');
    if (inp) {
      inp.focus();
      if (selStart != null) inp.setSelectionRange(selStart, selStart);
    }
  }
}

function sounds(prev, next) {
  if (prev.phase === next.phase && prev.step === next.step) return;
  if (next.phase === 'answer') sfx.play('turn');
  else if (next.phase === 'discuss') sfx.play('reveal');
  else if (next.phase === 'reveal') {
    const good = next.me.isMystery ? !next.round?.result?.caught : next.round?.result?.caught;
    sfx.play(good ? 'correct' : 'wrong');
  }
}

const won = (s) => s.me.rank === 1 && s.me.score > 0;

PLAY_GAMES.mystery = { render, sounds, won };
})();
