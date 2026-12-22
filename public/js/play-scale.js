/* global $, h, emit, socket, toast, state, session, app, screenKey, timerEl, standingsList, confetti, PLAY_GAMES, sfx, icon,
   wlCategoryBadge, wlRulesList, wlDial, wlMoveNeedle, wlResultsList, wlRoundTitle */
'use strict';

// Player screens for «المقياس» (Wavelength):
// - Psychic sees the secret target zone on the open dial and writes a clue.
// - Guessers move the live semicircular needle via slider or tap-on-dial and lock in.
(() => {
let lastClueStep = -1;
let localDialValue = 50;
let lastGuessStep = -1;

function topbar() {
  return h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, 'المقياس ', icon('compass')),
    h('div', { class: 'pill' }, session.name),
  );
}

function renderLobby() {
  return h('main', { class: 'stage narrow' },
    h('div', { class: 'card center' },
      h('div', { class: 'wave' }, icon('compass')),
      h('h2', {}, 'جاهز في الغرفة'),
      h('p', { class: 'muted' }, 'كل جولة واحد يعطي تلميح، والبقية يحرّكون المؤشر عشان يصيبون المنطقة الذهبية!'),
      h('p', { class: 'pill' }, `${state.playerCount} لاعبين في الغرفة`),
      h('details', { class: 'rules' }, h('summary', {}, 'طريقة اللعب'), wlRulesList()),
    ),
  );
}

function renderClue() {
  const { round, me } = state;
  if (!me.inRound) {
    return h('main', { class: 'stage narrow' },
      h('div', { class: 'card center' },
        h('h2', {}, 'جولة شغّالة'),
        h('p', { class: 'muted' }, 'بتنضم تلقائياً من الجولة الجاية!'),
      ),
    );
  }
  if (me.isPsychic) {
    if (lastClueStep !== state.step) lastClueStep = state.step;
    const input = h('input', {
      id: 'wl-clue-input',
      type: 'text',
      maxlength: state.rules.maxClueLength,
      placeholder: 'اكتب تلميحك هنا (مثلاً: البيك، المريخ، الشاهي…)',
      autocomplete: 'off',
      enterkeyhint: 'send',
    });
    const submitBtn = h('button', { type: 'submit', class: 'btn primary big' }, icon('send'), ' أرسل التلميح');
    const form = h('form', {
      class: 'my-answer-form',
      onsubmit: async (e) => {
        e.preventDefault();
        const clue = input.value.trim();
        if (!clue) {
          toast('اكتب تلميحك أول');
          return;
        }
        submitBtn.disabled = true;
        const res = await emit(socket, 'player:wl-clue', { clue });
        submitBtn.disabled = false;
        if (!res.ok) toast(res.error);
      },
    },
    input,
    submitBtn);

    return h('main', { class: 'stage narrow wl-stage' },
      h('p', { class: 'muted center' }, wlRoundTitle(state)),
      h('div', { class: 'banner good' }, icon('sparkles'), ' أنت المرشد هالجولة! لا توري أحد جوالك'),
      wlCategoryBadge(round.categoryId, round.categoryName),
      wlDial({ left: round.left, right: round.right, target: round.target, rules: state.rules }),
      h('p', { class: 'hint center' }, 'اكتب شي يقع بالمنطقة الذهبية (4 نقاط) بين الطرفين:'),
      form,
      h('div', { class: 'actions' },
        h('button', {
          type: 'button',
          class: 'btn small ghost',
          onclick: async () => {
            const res = await emit(socket, 'player:wl-skip', { step: state.step });
            if (!res.ok) toast(res.error);
          },
        }, icon('skip-forward'), ' غيّر المقياس')),
    );
  }

  return h('main', { class: 'stage narrow wl-stage' },
    h('p', { class: 'muted center' }, wlRoundTitle(state)),
    wlCategoryBadge(round.categoryId, round.categoryName),
    h('div', { class: 'card center' },
      h('div', { class: 'wave' }, icon('hourglass')),
      h('h2', {}, `${round.psychic.name} هو المرشد هالجولة`),
      h('p', { class: 'muted' }, `المقياس: «${round.left}» ↔ «${round.right}»`),
      h('p', { class: 'hint' }, 'انتظر تلميحه وبعدها حرّك مؤشرك!'),
    ),
  );
}

function renderGuess() {
  const { round, me } = state;
  if (!me.inRound) {
    return h('main', { class: 'stage narrow' },
      h('div', { class: 'card center' }, h('h2', {}, 'جولة شغّالة'), h('p', { class: 'muted' }, 'بتنضم من الجولة الجاية!')));
  }
  if (me.isPsychic) {
    return h('main', { class: 'stage narrow wl-stage' },
      h('p', { class: 'muted center' }, wlRoundTitle(state)),
      timerEl(round.endsAt),
      h('div', { class: 'card wl-clue-card compact' },
        h('small', { class: 'muted' }, 'تلميحك'),
        h('h2', { class: 'question small' }, `«${round.clue}»`),
      ),
      wlDial({ left: round.left, right: round.right, target: round.target, rules: state.rules }),
      h('p', { class: 'center' }, h('b', {}, `${round.guessedCount} من ${round.guesserCount}`), ' ثبّتوا مؤشرهم…'),
    );
  }

  if (lastGuessStep !== state.step) {
    lastGuessStep = state.step;
    localDialValue = round.myGuess !== null && round.myGuess !== undefined ? round.myGuess : 50;
  }

  const locked = round.myGuess !== null && round.myGuess !== undefined;
  let dialRoot = null;
  const slider = h('input', {
    type: 'range',
    class: 'wl-slider',
    min: 0,
    max: 100,
    value: localDialValue,
    dir: 'ltr',
    'aria-label': 'المقياس',
  });
  const btn = h('button', {
    type: 'button',
    class: 'btn primary big',
    onclick: async () => {
      btn.disabled = true;
      const res = await emit(socket, 'player:wl-guess', { value: localDialValue });
      btn.disabled = false;
      if (!res.ok) toast(res.error);
      else toast('انثبّت مؤشرك!', 'ok');
    },
  }, icon('check'), locked ? ' عدّل التثبيت' : ' ثبّت المؤشر');

  const updateVal = (val) => {
    localDialValue = val;
    slider.value = val;
    if (dialRoot) wlMoveNeedle(dialRoot, val);
  };
  slider.addEventListener('input', () => updateVal(Number(slider.value)));

  dialRoot = wlDial({
    left: round.left,
    right: round.right,
    target: null,
    needle: localDialValue,
    rules: state.rules,
    onPick: (val) => updateVal(val),
  });

  return h('main', { class: 'stage narrow wl-stage' },
    h('p', { class: 'muted center' }, wlRoundTitle(state)),
    timerEl(round.endsAt),
    h('div', { class: 'card wl-clue-card compact' },
      h('small', { class: 'muted' }, `تلميح ${round.psychic.name}`),
      h('h2', { class: 'question small' }, `«${round.clue}»`),
    ),
    locked ? h('div', { class: 'banner good' }, icon('circle-check'), ' ثبّتّ مؤشرك! تقدر تعدله لين الكل يخلص') : null,
    dialRoot,
    slider,
    btn,
    h('p', { class: 'hint center' }, `${round.guessedCount} من ${round.guesserCount} ثبّتوا مؤشرهم`),
  );
}

function renderReveal() {
  const { round, me } = state;
  if (round.aborted) {
    return h('main', { class: 'stage narrow' },
      h('div', { class: 'verdict bad' }, 'المرشد طلع من الغرفة، ننتقل للجولة الجاية'));
  }
  const myEntry = round.result?.entries?.find((e) => e.id === me.id);
  const myPts = me.isPsychic ? round.result?.psychicPoints ?? 0 : myEntry?.points ?? 0;
  return h('main', { class: 'stage narrow wl-stage' },
    h('div', { class: `verdict ${myPts >= 3 ? 'good' : myPts > 0 ? 'info' : 'bad'}` },
      myPts === 4 ? [icon('sparkles'), ' بالصميم! 4 نقاط!']
        : myPts > 0 ? [icon('circle-check'), ` كسبت ${pointsText(myPts)}!`]
          : 'هالمرة بعيدة — الجاية أحسن!'),
    wlDial({
      left: round.left,
      right: round.right,
      target: round.target,
      pins: round.result?.entries ?? [],
      rules: state.rules,
    }),
    wlResultsList(round.result, round.psychic),
    h('p', { class: 'hint center' }, 'المضيف ينقلكم للجولة الجاية…'),
  );
}

function renderFinal() {
  return h('main', { class: 'stage narrow final' },
    state.isWinner ? confetti() : null,
    h('div', { class: 'trophy' }, state.isWinner ? icon('trophy') : icon('compass')),
    h('h1', { class: 'winner-name' }, state.isWinner ? 'فزت!' : `المركز ${state.me.rank}`),
    h('p', { class: 'muted center' }, `نقاطك: ${state.me.score}`),
    standingsList(state.standings, { highlightId: session.playerId, showGain: false }),
    h('p', { class: 'hint center' }, 'المضيف يقدر يبدأ لعبة جديدة أو يغيّر اللعبة'),
  );
}

const SCREENS = {
  lobby: renderLobby,
  clue: renderClue,
  guess: renderGuess,
  reveal: renderReveal,
  final: renderFinal,
};

function render() {
  // Don't interrupt the Psychic while typing or a Guesser while dragging the slider on unrelated count updates.
  const typingClue = state.phase === 'clue' && state.me?.isPsychic && document.activeElement?.id === 'wl-clue-input';
  const dragging = state.phase === 'guess' && !state.me?.isPsychic && document.activeElement?.classList?.contains('wl-slider');
  const key = JSON.stringify([
    state.phase,
    state.step,
    state.playerCount,
    state.me?.isPsychic,
    state.round?.myGuess,
    typingClue || dragging ? null : state.round?.guessedCount,
  ]);
  if (screenKey === key) return;
  screenKey = key;
  app.replaceChildren(topbar(), SCREENS[state.phase]());
}

function sounds(prev, next) {
  if (prev.phase === next.phase && prev.step === next.step) return;
  if (next.phase === 'clue' && next.me?.isPsychic) sfx.play('turn');
  else if (next.phase === 'guess' && !next.me?.isPsychic) sfx.play('turn');
  else if (next.phase === 'reveal') sfx.play('reveal');
}

PLAY_GAMES.scale = { render, sounds };
})();
