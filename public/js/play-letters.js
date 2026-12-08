/* global $, h, emit, toast, socket, app, state, screenKey: writable, confetti, timerEl, PLAY_GAMES, otherTeam, teamLabel,
   teamShort, scoreboardEl, hrBoard, hrSides, hrLetter, hrBuzzStatus, hrLastEvent, hrRulesList, hrRoundTitle, sfx, icon */
'use strict';

// Player screens for «حروف»:
// - In 'host' mode: tap the big buzzer and speak your answer aloud.
// - In 'auto' mode: picking team taps a hexagon directly on their phone,
//   the buzzer winner types their answer on their phone for instant auto-judging,
//   and phones can advance from missed / roundOver hands-free!
(() => {
const myTeam = () => state.me.team;
let pressedStep = null; // the step this phone already buzzed on
let draftText = '';
let draftStep = -1;

function topbar() {
  const team = myTeam();
  return h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, 'حروف ', icon('hexagon')),
    team ? h('div', { class: `pill team-pill ${team}` }, teamLabel(team)) : null,
    h('div', { class: 'pill' }, state.me.name),
  );
}

function teamCard() {
  const team = myTeam();
  if (!team) return null;
  const mates = state.teams[team].filter((p) => p.id !== state.me.id).map((p) => p.name);
  return h('div', { class: `tc-myteam ${team}` },
    h('small', {}, 'فريقك'),
    h('b', {}, teamLabel(team)),
    h('div', { class: 'tc-mates' }, mates.length ? `معك: ${mates.join(' · ')}` : 'لسا ما أحد معك'),
    h('div', { class: 'tc-mates' }, team === 'red' ? 'توصّلون من اليمين لليسار ↔' : 'توصّلون من فوق لتحت ↕'),
  );
}

function renderLobby() {
  return h('main', { class: 'stage narrow' },
    h('div', { class: 'wave' }, icon('hand')),
    h('h1', { class: 'center' }, `أهلاً ${state.me.name}`),
    teamCard(),
    state.settings?.judge === 'auto'
      ? h('div', { class: 'banner good' }, icon('bot'), ' التحكيم آلي: تختارون الحرف وتكتبون الإجابة من جوالاتكم!')
      : null,
    h('p', { class: 'muted center' }, 'انتظر المضيف يبدأ اللعبة…'),
    h('div', { class: 'card' }, h('h2', {}, 'طريقة اللعب'), hrRulesList(state.settings)),
  );
}

async function pickCell(cell) {
  const res = await emit(socket, 'player:hr-pick', { cell });
  if (!res.ok) toast(res.error);
}

function renderPick() {
  const mine = state.picker === myTeam();
  const auto = state.settings?.judge === 'auto';
  return h('main', { class: 'stage narrow hr-stage' },
    hrLastEvent(state.lastEvent),
    h('div', { class: `tc-turn ${state.picker}${mine ? ' mine' : ''}` },
      mine
        ? [auto ? 'دوركم! اضغطوا الحرف اللي تبونه من اللوحة ' : 'دوركم! اختاروا حرف وقولوه للمضيف ', icon('crosshair')]
        : `دور ${teamLabel(state.picker)} يختار حرف`),
    hrBoard(state, { onPick: auto && mine ? pickCell : null }),
    hrSides(),
    scoreboardEl(state),
  );
}

async function pressBuzzer(button) {
  if (pressedStep === state.step) return;
  pressedStep = state.step;
  button.classList.add('pressed');
  sfx.play('buzz');
  navigator.vibrate?.(60);
  const res = await emit(socket, 'player:buzz');
  if (!res.ok) toast(res.error);
  else if (!res.first) button.classList.add('late');
}

function buzzer() {
  const { current } = state;
  const team = myTeam();
  if (!team) return h('p', { class: 'muted center' }, 'ما عندك فريق');
  if (current.locked.includes(team)) {
    return h('div', { class: 'hr-buzzer locked' }, h('span', {}, icon('ban')), h('small', {}, 'فريقكم جاوب غلط، الفرصة للفريق الثاني'));
  }
  const button = h('button', {
    type: 'button',
    class: `hr-buzzer ${team}${pressedStep === state.step ? ' pressed' : ''}`,
    'aria-label': 'البازر',
    onpointerdown: (e) => { e.preventDefault(); pressBuzzer(button); },
    onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') pressBuzzer(button); },
  }, h('span', {}, icon('bell-ring')), h('small', {}, 'اضغط!'));
  return button;
}

async function submitAutoAnswer(text) {
  const res = await emit(socket, 'player:hr-answer', { text });
  if (!res.ok) toast(res.error);
  else sfx.play(res.correct ? 'correct' : 'wrong');
}

async function playerAction(ev) {
  const res = await emit(socket, ev, {});
  if (!res.ok) toast(res.error);
}

function renderQuestion() {
  const { current, phase } = state;
  const auto = state.settings?.judge === 'auto';
  const parts = [
    hrLetter(current.letter),
    h('div', { class: 'sj-q hr-q', dir: 'auto' }, current.question),
    hrLastEvent(state.lastEvent),
  ];
  if (phase === 'question') {
    parts.push(buzzer(), h('p', { class: 'hint center' }, hrBuzzStatus(current)));
  } else if (phase === 'answer') {
    const { buzz } = current;
    const me = buzz.playerId === state.me.id;
    const mine = buzz.team === myTeam();
    parts.push(h('div', { class: `tc-turn ${buzz.team}${me ? ' mine' : ''}` },
      me
        ? (auto ? `أنت ضغطت أول! اكتب جوابك بحرف (${current.letter})` : 'أنت ضغطت أول! جاوب بصوت عالي')
        : buzz.name
          ? [icon('bell-ring'), ` ${buzz.name} ضغط أول${mine ? ' (من فريقك)' : ''}${auto ? ' ويكتب جوابه…' : ''}`]
          : [icon('bell-ring'), ` ${teamLabel(buzz.team)} يجاوب`],
      timerEl(buzz.endsAt)));

    if (auto && me) {
      if (draftStep !== state.step) {
        draftStep = state.step;
        draftText = '';
      }
      const input = h('input', {
        id: 'hr-auto-input',
        type: 'text',
        maxlength: 80,
        placeholder: `اكتب جواب يبدأ بحرف ${current.letter}…`,
        autocomplete: 'off',
        value: draftText,
        oninput: (e) => { draftText = e.target.value; },
      });
      parts.push(h('form', {
        class: 'card my-answer-form',
        onsubmit: (e) => {
          e.preventDefault();
          submitAutoAnswer(input.value);
        },
      },
        input,
        h('button', { type: 'submit', class: 'btn primary big' }, 'أرسل الجواب ', icon('send')),
      ));
    }
  } else {
    parts.push(h('div', { class: 'sj-result none' }, 'الفريقين غلطوا'));
    if (current.answer) {
      parts.push(h('div', { class: 'tc-answer' }, h('small', {}, 'الجواب الصحيح'), h('b', {}, current.answer)));
    }
    if (auto && myTeam()) {
      parts.push(h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn primary', onclick: () => playerAction('player:hr-new') }, icon('refresh-cw'), ' سؤال ثاني لنفس الحرف'),
        h('button', { type: 'button', class: 'btn', onclick: () => playerAction('player:hr-release') }, icon('undo-2'), ' رجوع للحروف'),
      ));
    } else {
      parts.push(h('p', { class: 'hint center' }, 'المضيف بيقرر السؤال الجاي'));
    }
  }
  parts.push(h('div', { class: 'hr-mini' }, hrBoard(state, { current: current.cell })), scoreboardEl(state));
  return h('main', { class: 'stage narrow hr-stage' }, parts);
}

function renderRoundOver() {
  const won = state.result.winner === myTeam();
  const auto = state.settings?.judge === 'auto';
  return h('main', { class: 'stage narrow hr-stage' },
    h('div', { class: `verdict ${won ? 'good' : 'bad'}` }, won ? ['فريقكم وصّل وكسب الجولة! ', icon('party-popper')] : hrRoundTitle(state.result)),
    hrLastEvent(state.lastEvent),
    hrBoard(state),
    scoreboardEl(state),
    auto && myTeam()
      ? h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn primary big', onclick: () => playerAction('player:hr-next') },
          state.matchWinner ? ['النتيجة النهائية ', icon('trophy')] : ['الجولة الجاية ', icon('hexagon')]))
      : h('p', { class: 'hint center' }, state.matchWinner ? 'انتظر النتيجة النهائية…' : 'انتظر الجولة الجاية…'),
  );
}

function renderFinal() {
  const winner = state.matchWinner;
  const won = winner && winner === myTeam();
  let title = 'تعادل!';
  if (winner) title = won ? 'فريقكم فاز!' : `فاز ${teamLabel(winner)}`;
  return h('main', { class: 'stage narrow final' },
    won ? confetti() : null,
    h('div', { class: 'trophy' }, won ? icon('trophy') : winner ? icon('gamepad-2') : icon('handshake')),
    h('h1', { class: 'center' }, title),
    scoreboardEl(state),
    h('p', { class: 'hint center' }, 'المضيف يقدر يبدأ لعبة جديدة'),
  );
}

const SCREENS = {
  lobby: renderLobby,
  pick: renderPick,
  question: renderQuestion,
  answer: renderQuestion,
  missed: renderQuestion,
  roundOver: renderRoundOver,
  final: renderFinal,
};

function render() {
  screenKey = 'letters';
  const key = JSON.stringify([state.phase, state.step, state.me, state.score, state.board, state.current, state.lastEvent,
    state.settings, ['lobby', 'final'].includes(state.phase) && state.teams]);
  if ($('#hr-root')?.dataset.key === key) return;
  const main = SCREENS[state.phase]();
  main.id = 'hr-root';
  main.dataset.key = key;
  app.replaceChildren(topbar(), main);
  // Auto-focus typing input when this phone just won the buzzer in auto-judge mode
  if (state.phase === 'answer' && state.settings?.judge === 'auto' && state.current?.buzz?.playerId === state.me.id) {
    $('#hr-auto-input')?.focus();
  }
}

PLAY_GAMES.letters = { render };
})();
