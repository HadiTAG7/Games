/* global $, h, storage, act, state, app, field, joinCard, gamePicker, endGame, confetti, HOST_GAMES, teamsSection,
   updateTeamsSection, timerEl, teamLabel, teamShort, scoreboardEl, roundsText, hrBoard, hrSides, hrLetter,
   hrBuzzStatus, hrLastEvent, hrRulesList, hrRoundTitle, sfx, customBox, banksBox, groupBox, icon */
'use strict';

// Host screens for «حروف». Supports both:
// - 'host' (حكم إنسان): host taps the picked letter, sees the answer, and presses صح / غلط.
// - 'auto' (تحكيم آلي): hands-free big screen! Neither question nor answer spoils on TV;
//   teams pick hexagons, buzz, and type answers on their phones while the server auto-judges.
(() => {
// The TV is in front of the players, so the answer starts hidden every time; a tap shows it until the game ends.
let prefs = { answer: false };
let busy = false;

function savePrefs(patch) {
  prefs = { ...prefs, ...patch };
  drawRoom();
}

/** Actions carry the step they were pressed on, so the server ignores a double tap. */
async function send(event, payload = {}) {
  if (busy) return;
  busy = true;
  const release = setTimeout(() => { busy = false; }, 3000);
  try {
    await act(event, { ...payload, step: state.step });
  } finally {
    clearTimeout(release);
    busy = false;
  }
}

function sounds(prev, next) {
  if (prev.step === next.step) return;
  const from = prev.phase;
  const to = next.phase;
  if (to === 'answer' && from !== 'answer') sfx.play('buzz');
  else if (from === 'answer' && (to === 'question' || to === 'missed')) sfx.play('wrong');
  else if (from === 'answer' && to === 'pick') sfx.play('correct');
  else if (from === 'answer' && to === 'roundOver') sfx.play('win');
  else if (to === 'question' && (from === 'pick' || from === 'missed')) sfx.play('reveal');
}

document.addEventListener('keydown', (e) => {
  if (!state || state.gameType !== 'letters' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest?.('input, textarea, select')) return;
  const auto = state.settings?.judge === 'auto';
  let action = null;
  if (!auto && state.phase === 'answer' && e.code === 'KeyC') action = ['host:hr-judge', { correct: true }];
  else if (!auto && state.phase === 'answer' && e.code === 'KeyX') action = ['host:hr-judge', { correct: false }];
  else if (['question', 'missed'].includes(state.phase) && e.code === 'KeyN') action = ['host:hr-new'];
  if (!action) return;
  e.preventDefault();
  send(...action);
});

/* ---------- Shared bits ---------- */

function topbar() {
  const inGame = !['lobby', 'final'].includes(state.phase);
  const auto = state.settings?.judge === 'auto';
  return h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, 'حروف ', icon('hexagon')),
    inGame ? h('div', { class: 'pill' }, `الجولة ${state.roundNumber}`) : null,
    inGame && auto ? h('div', { class: 'pill' }, icon('bot'), ' تحكيم آلي') : null,
    h('div', { class: 'pill room-pill' }, 'الغرفة ', h('b', {}, state.code)),
  );
}

function answerBox(answer, { always = false } = {}) {
  if (!answer) return null;
  const masked = !prefs.answer && !always;
  return h('button', {
    type: 'button',
    class: `tc-answer${masked ? ' masked' : ''}`,
    title: masked ? 'اضغط عشان تشوف الجواب' : 'اضغط عشان تخفي الجواب (لو الشاشة قدام الكل)',
    onclick: () => { if (!always) savePrefs({ answer: masked }); },
  },
    h('small', {}, masked ? [icon('eye-off'), ' الجواب مخفي عن اللاعبين. اضغط عشان تشوفه'] : 'الجواب'),
    masked ? null : h('b', {}, answer),
  );
}

/* ---------- Lobby ---------- */

function renderLobby() {
  const s = state.settings;
  return h('main', { class: 'lobby' },
    joinCard(),
    h('section', { class: 'card' },
      gamePicker(),
      teamsSection(),
      h('h2', {}, 'الإعدادات'),
      h('div', { class: 'settings' },
        field('نظام التحكيم', h('select', {
          id: 'hr-judge',
          onchange: (e) => act('host:settings', { judge: e.target.value }),
        }, [
          h('option', { value: 'host', selected: s.judge !== 'auto' }, 'حكم إنسان (المضيف يحكم صح / غلط)'),
          h('option', { value: 'auto', selected: s.judge === 'auto' }, 'تحكيم آلي (بدون حكم — الكل يلعب والشاشة تدير)'),
        ])),
        field('يفوز باللعبة اللي يكسب', h('select', {
          id: 'hr-rounds',
          onchange: (e) => act('host:settings', { roundsToWin: Number(e.target.value) }),
        }, [1, 2, 3, 4].map((n) => h('option', { value: n, selected: n === s.roundsToWin }, roundsText(n))))),
      ),
      h('p', { id: 'hr-judge-hint', class: 'hint' }),
      customBox({
        game: 'letters',
        open: Boolean(state.custom.text),
        help: 'كل سطر: السؤال | الجواب. الحرف ينحسب من أول حرف في الجواب، وأسئلتكم تطلع قبل أسئلة البنك لنفس الحرف.',
        inputs: [h('textarea', { id: 'hr-custom-text', rows: 5, value: state.custom.text, placeholder: 'وش اسم استراحتنا؟ | الوناسة\nمين أكثر واحد يتأخر؟ | فهد' })],
        save: () => act('host:settings', { custom: $('#hr-custom-text').value }),
        items: () => state.custom.items.map(({ q, a }) => ({ q, a })),
      }),
      banksBox(),
      groupBox(),
      h('details', { class: 'rules' }, h('summary', {}, 'طريقة اللعب'), h('div', { id: 'rules-body' })),
      h('button', { id: 'start', class: 'btn primary big', onclick: () => send('host:start') }, 'ابدأ اللعبة ', icon('hexagon')),
      h('p', { id: 'start-hint', class: 'hint center' }),
    ),
  );
}

function updateLobby() {
  updateTeamsSection();
  $('#rules-body').replaceChildren(hrRulesList(state.settings));
  const auto = state.settings.judge === 'auto';
  const judgeHint = $('#hr-judge-hint');
  if (judgeHint) {
    judgeHint.textContent = auto
      ? `${state.letterCount} حرف · تحكيم آلي: الشاشة الكبيرة ما تكشف الجواب أبداً، واللاعبين يختارون الحرف ويكتبون الإجابة من جوالاتهم (مع تسامح ذكي للهمزات والأخطاء الإملائية البسيطة).`
      : `${state.letterCount} حرف، والأسئلة ما تتكرر في نفس الغرفة. اللاعبين يضغطون البازر من جوالاتهم والمضيف يحكم.`;
  }
  const { custom } = state;
  const letters = [...new Set(custom.items.map((i) => i.letter))];
  $('#custom-status').textContent = custom.items.length
    ? `${custom.items.length} سؤال على الحروف: ${letters.join(' ')}${custom.bad ? ` · ${custom.bad} سطر ما فهمناه (لازم «السؤال | الجواب» والجواب يبدأ بحرف عربي)` : ''}`
    : '';
  const ready = state.teams.red.length > 0 && state.teams.blue.length > 0;
  $('#start').disabled = !ready;
  $('#start-hint').textContent = !state.players.length
    ? 'امسحوا الباركود وادخلوا، واللعبة تقسمكم فريقين'
    : ready ? '' : 'كل فريق يحتاج لاعب واحد على الأقل';
}

/* ---------- The board ---------- */

function renderPick() {
  const auto = state.settings.judge === 'auto';
  return h('main', { class: 'stage hr-stage' },
    scoreboardEl(state),
    hrLastEvent(state.lastEvent),
    h('div', { class: `sj-turn ${state.picker}` },
      auto
        ? `دور ${teamLabel(state.picker)}: اختاروا حرف من جوالكم`
        : `دور ${teamLabel(state.picker)}: اختاروا حرف`),
    h('div', { class: 'hr-main' }, hrBoard(state, { onPick: (cell) => send('host:hr-pick', { cell }) })),
    hrSides(),
    h('div', { class: 'actions' },
      state.canUndo ? h('button', { class: 'btn', onclick: () => send('host:hr-undo') }, icon('undo-2'), ' تراجع عن آخر حكم') : null,
      h('button', { class: 'btn ghost', onclick: endGame }, 'إنهاء اللعبة'),
    ),
  );
}

function questionPanel() {
  const { current, phase } = state;
  const auto = state.settings.judge === 'auto';
  const status = hrBuzzStatus(current);
  const panel = [
    hrLetter(current.letter),
    h('div', { class: 'sj-q hr-q', dir: 'auto' }, current.question),
    hrLastEvent(state.lastEvent),
  ];
  if (phase === 'answer') {
    const { buzz } = current;
    panel.push(
      h('div', { class: `sj-turn ${buzz.team} hr-buzzed` },
        buzz.name
          ? [icon('bell-ring'), auto ? ` ${buzz.name} (${teamShort(buzz.team)}) يكتب جوابه الحين…` : ` ${buzz.name} (${teamShort(buzz.team)}) ضغط أول!`]
          : [icon('bell-ring'), ` ${teamLabel(buzz.team)} يجاوب`],
        timerEl(buzz.endsAt)),
    );
    if (!auto) {
      panel.push(
        answerBox(current.answer),
        h('div', { class: 'tc-judge' },
          h('button', { class: 'btn tc-correct', onclick: () => send('host:hr-judge', { correct: true }) }, icon('circle-check'), ' صح'),
          h('button', { class: 'btn tc-skip', onclick: () => send('host:hr-judge', { correct: false }) }, icon('circle-x'), ' غلط'),
        ),
        h('p', { class: 'hint center kbd-hint' }, 'الكيبورد: C = صح · X = غلط'),
      );
    } else {
      panel.push(h('p', { class: 'hint center' }, 'التحكيم الآلي ينتظر إجابة اللاعب من جواله…'));
    }
  } else if (phase === 'missed') {
    panel.push(
      h('div', { class: 'sj-result none' }, 'الفريقين غلطوا'),
      answerBox(current.answer, { always: true }),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary', onclick: () => send('host:hr-new') }, icon('refresh-cw'), ' سؤال ثاني لنفس الحرف'),
        h('button', { class: 'btn', onclick: () => send('host:hr-release') }, icon('undo-2'), ' رجوع للحروف'),
      ),
    );
  } else {
    const open = ['red', 'blue'].filter((t) => !current.locked.includes(t));
    panel.push(h('div', { class: 'hr-status' }, status));
    if (!auto) {
      panel.push(
        answerBox(current.answer),
        h('div', { class: 'hr-manual' },
          h('span', { class: 'hint' }, 'أحد ما عنده جوال؟ '),
          open.map((team) => h('button', { class: `btn small team-btn ${team}`, onclick: () => send('host:hr-buzz', { team }) }, `${teamShort(team)} ضغط`))),
      );
    }
    panel.push(
      h('div', { class: 'actions' },
        h('button', { class: 'btn', onclick: () => send('host:hr-new') }, icon('refresh-cw'), ' سؤال ثاني'),
        h('button', { class: 'btn ghost', onclick: () => send('host:hr-release') }, icon('undo-2'), ' رجوع للحروف'),
      ),
      !auto ? h('p', { class: 'hint center kbd-hint' }, 'N = سؤال ثاني') : null,
    );
  }
  if (state.canUndo && phase !== 'answer') {
    panel.push(h('div', { class: 'actions' }, h('button', { class: 'btn small', onclick: () => send('host:hr-undo') }, icon('undo-2'), ' تراجع عن آخر حكم')));
  } else if (state.canUndo) {
    panel.push(h('div', { class: 'actions' }, h('button', { class: 'btn small ghost', onclick: () => send('host:hr-undo') }, icon('undo-2'), ' تراجع')));
  }
  return h('section', { class: 'hr-panel' }, panel);
}

function renderQuestion() {
  return h('main', { class: 'stage hr-stage' },
    scoreboardEl(state),
    h('div', { class: 'hr-split' },
      h('div', { class: 'hr-main' }, hrBoard(state, { current: state.current.cell }), hrSides()),
      questionPanel(),
    ),
  );
}

function renderRoundOver() {
  const last = Boolean(state.matchWinner);
  return h('main', { class: 'stage hr-stage' },
    h('div', { class: `verdict tc-verdict ${state.result.winner}` }, hrRoundTitle(state.result)),
    hrLastEvent(state.lastEvent),
    scoreboardEl(state),
    h('div', { class: 'hr-main' }, hrBoard(state)),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary big tc-main-btn', onclick: () => send('host:hr-next') },
        last ? ['النتيجة النهائية ', icon('trophy')] : ['الجولة الجاية ', icon('hexagon')]),
      h('button', { class: 'btn', onclick: () => send('host:hr-undo') }, icon('undo-2'), ' تراجع عن الحكم'),
    ),
  );
}

function renderFinal() {
  const winner = state.matchWinner;
  return h('main', { class: 'stage narrow final' },
    winner ? confetti() : null,
    h('div', { class: 'trophy' }, winner ? icon('trophy') : icon('handshake')),
    h('h1', { class: 'winner-name' }, winner ? `${teamLabel(winner)} فاز!` : 'تعادل!'),
    winner ? teamHeroes(state.teams[winner]) : null,
    scoreboardEl(state),
    h('div', { class: 'actions' }, h('button', { class: 'btn primary big', onclick: () => act('host:restart') }, 'لعبة جديدة ', icon('repeat'))),
  );
}

/* ---------- Render ---------- */

const SCREENS = {
  pick: renderPick,
  question: renderQuestion,
  answer: renderQuestion,
  missed: renderQuestion,
  roundOver: renderRoundOver,
  final: renderFinal,
};

function render() {
  if (state.phase === 'lobby') {
    prefs.answer = false;
    app.replaceChildren(topbar(), renderLobby());
    return;
  }
  // Redraw only when something on screen changed (not when a phone reconnects).
  const key = JSON.stringify([state.phase, state.step, state.score, state.board, state.current, state.lastEvent,
    state.canUndo, state.settings, state.phase === 'final' && state.teams, prefs]);
  if ($('#hr-root')?.dataset.key === key) return;
  const main = SCREENS[state.phase]();
  main.id = 'hr-root';
  main.dataset.key = key;
  app.replaceChildren(topbar(), main);
}

HOST_GAMES.letters = { render, updateLobby, sounds };
})();
